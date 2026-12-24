import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { eventDates } from '../src/lib/calendar.ts';
import { decodeInvitePayloadAsync, encodeInviteCompactAsync } from '../src/lib/codec.ts';
import { createDefaultInvite, futureDateIso } from '../src/lib/defaults.ts';
import { formatTicketDate } from '../src/lib/id.ts';
import { MAX_OPTIONS, TEMPLATES } from '../src/lib/library.ts';
import { buildTelegramShareUrl } from '../src/lib/telegram.ts';

process.env.TELEGRAM_BOT_TOKEN = 'test';
process.env.APP_URL = 'https://example.com/invite';
const { encodeCompact, handleCallback, handleMessage, parseCustomOptions, parseDate, parseTime, splitEmoji } =
  await import('./index.mjs');

let calls = [];
let failSending = false;
let networkFails = 0;
globalThis.fetch = async (url, init) => {
  if (networkFails-- > 0) throw new TypeError('fetch failed');
  const method = String(url).split('/').pop();
  calls.push({ method, ...JSON.parse(init.body) });
  return Response.json({ ok: !(failSending && method === 'sendMessage'), result: {} });
};

const user = { id: 1, first_name: 'Іван', username: 'ivan_test' };
const chat = { id: 1, type: 'private' };
let state;
beforeEach(() => {
  calls = [];
  failSending = false;
  networkFails = 0;
  state = { offset: 0, sessions: {} };
});

const say = (text, extra) => handleMessage(state, { chat, from: user, text, ...extra });
const press = (data) => handleCallback(state, { id: '1', from: user, message: { chat }, data });
const session = () => state.sessions[chat.id];

/** Запрошення з останнього повідомлення бота, прочитане кодеком сайту */
async function lastInvite() {
  const url = calls.at(-1).reply_markup.inline_keyboard[0][0].web_app.url;
  return decodeInvitePayloadAsync(new URL(url).searchParams.get('d'));
}

test('майстер збирає запрошення, яке сайт читає без втрат', async () => {
  await say('/new');
  await say('Оля');
  await press('skip:sender_keep');
  await say('Підемо в кіно?');
  await press('med:cassette');
  await say('🍕 Піца, Суші');
  await say('🏳️‍🌈 Парад; 1 година прогулянки');
  await press(`dt:${futureDateIso(2)}`);
  await say('9.05');
  await say('Кавʼярня на розі');
  await press('th:lavender');
  await press('dg:0');

  const invite = await lastInvite();
  assert.equal(invite.recipientName, 'Оля');
  assert.equal(invite.senderName, 'Іван');
  assert.equal(invite.senderUsername, 'ivan_test');
  assert.equal(invite.questionText, 'Підемо в кіно?');
  assert.equal(invite.media.type, 'voice');
  assert.equal(invite.media.audioTheme, 'cassette');
  assert.deepEqual(
    invite.stages.map((s) => s.options.map((o) => [o.emoji, o.label])),
    [
      [['🍕', 'Піца'], ['🍣', 'Суші']],
      [['🏳️‍🌈', 'Парад'], ['🚶', '1 година прогулянки']],
    ],
  );
  assert.equal(invite.ticket.date, futureDateIso(2));
  assert.equal(invite.ticket.time, '09:05');
  assert.equal(invite.ticket.location, 'Кавʼярня на розі');
  assert.equal(invite.ticket.locationEmoji, '☕');
  assert.equal(invite.theme, 'lavender');
  assert.equal(invite.dodgingNo, false);
  assert.equal(session(), undefined);
});

test('усі шаблони є в меню й рахують дату від сьогодні', async () => {
  await say('/start');
  const menu = calls.at(-2).reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  for (const { id, days, title } of TEMPLATES) {
    assert.ok(menu.includes(`tpl:${id}`), id);
    await press(`tpl:${id}`);
    const { senderName, ticket } = await lastInvite();
    assert.deepEqual([senderName, ticket.date, ticket.title], ['Іван', futureDateIso(days), title]);
  }
});

test('кнопка зі старого повідомлення лише повторює крок', async () => {
  await press('wiz:start');
  const before = structuredClone({ ...session().draft, st: [['Їжа', [['🍕', 'Піца']]]] });
  session().draft = structuredClone(before);
  for (const [step, data] of [
    ['question', 'q:99'],
    ['media', 'med:hearts'],
    ['stage1', 's1:classic'],
    ['stage2', 's2:route'],
    ['theme', 'th:x'],
  ]) {
    session().step = step;
    await press(data);
    assert.equal(session().step, step, data);
  }
  assert.deepEqual(session().draft, before);
});

test('незнайоме слово отримує запасний смайлик', async () => {
  assert.deepEqual(parseCustomOptions('Абвгд'), [['✨', 'Абвгд']]);
  await press('wiz:start');
  session().step = 'location';
  await say('Абвгд');
  assert.deepEqual([session().draft.le, session().draft.lo], ['📍', 'Абвгд']);
});

test('у посиланнях «поділитися» пробіли не стають плюсами', async () => {
  await press('tpl:dinner');
  const fromBot = calls.at(-1).reply_markup.inline_keyboard[1][0].url;
  const fromSite = buildTelegramShareUrl('https://example.com/', 'Я кажу ТАК на «Романтичний вечір»');
  for (const url of [fromBot, fromSite]) assert.match(url, /^https:\/\/t\.me\/share\/url\?url=[^+]+%20[^+]+$/);
});

test('невдала відповідь повторює крок, а не губить чернетку', async () => {
  await say('/new');
  for (const answer of ['Оля', 'Іван', 'Підемо?']) await say(answer);
  await say(undefined, { sticker: {} });
  await say('http://example.com/a.jpg');
  assert.equal(session().step, 'media');
  await say('https://example.com/a.jpg');
  assert.equal(session().draft.mu, 'https://example.com/a.jpg');

  // Кнопки етапу 2 натиснули двічі: другий вибір замінює перший
  await press('s1:food');
  await press('s2:fun');
  await press('s2:place');
  assert.equal(session().draft.st.length, 2);
  assert.equal(session().draft.st[1][0], 'Куди підемо?');

  await say('31.02.2099');
  assert.equal(session().step, 'date');
  await press('dt:2020-01-01');
  assert.equal(session().step, 'date');

  session().step = 'dodge';
  failSending = true;
  await press('dg:1');
  assert.ok(session(), 'чернетка лишається, якщо Telegram не прийняв повідомлення');
});

test('збій мережі: повідомлення надсилається ще раз', async () => {
  networkFails = 1;
  await say('/cancel');
  assert.deepEqual(calls.map((c) => c.method), ['sendMessage']);
});

test('конструктор із клавіатури повертає посилання в чат', async () => {
  const invite = { ...createDefaultInvite(), recipientName: '<Оля>', senderUsername: 'ivan_test' };
  const url = `https://evil.example/?d=${await encodeInviteCompactAsync(invite)}`;
  await say(undefined, { web_app_data: { data: JSON.stringify({ url }) } });
  assert.match(calls.at(-1).text, /&lt;Оля&gt;/);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /evil\.example/);
  assert.equal((await lastInvite()).recipientName, '<Оля>');

  await say(undefined, { web_app_data: { data: 'зламано' } });
  assert.match(calls.at(-1).text, /Не вдалося прочитати/);
});

test('у групах бот мовчить', async () => {
  const group = { id: -5, type: 'group' };
  await handleMessage(state, { chat: group, from: user, text: '/start' });
  await handleCallback(state, { id: '1', from: user, message: { chat: group }, data: 'wiz:start' });
  assert.equal(calls.length, 0);
});

test('розбір дати, часу й емодзі', () => {
  assert.equal(parseDate('25.12.2099'), '2099-12-25');
  assert.equal(parseDate('5/1/99'), '2099-01-05');
  assert.equal(parseDate(futureDateIso(0)), futureDateIso(0));
  for (const bad of ['31.02.2099', '25.13.2099', '2020-01-01', '1.1.202', 'завтра']) {
    assert.equal(parseDate(bad), null, bad);
  }
  assert.equal(parseTime('9.05'), '09:05');
  for (const bad of ['24:00', '18:60', '7', '118:30']) assert.equal(parseTime(bad), null, bad);
  assert.deepEqual(splitEmoji('❤️Серце', '✨'), ['❤️', 'Серце']);
  assert.deepEqual(splitEmoji('2 піци', '✨'), ['✨', '2 піци']);
  assert.deepEqual(splitEmoji('Піца 🍕', '✨'), ['🍕', 'Піца']);
  assert.deepEqual(parseCustomOptions('Піца, 🍰 Торт, Суші 🍙')[2], ['🍙', 'Суші']);
  assert.equal(parseCustomOptions('1,2,3,4,5,6,7,8,9').length, MAX_OPTIONS);
});

test('дата без року — найближча, а на квитку — з днем тижня', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T12:00') });
  assert.equal(parseDate('23.12'), '2026-12-23');
  assert.equal(parseDate('5.1'), '2027-01-05');
  assert.equal(parseDate('31.02'), null);
  assert.equal(formatTicketDate('2027-01-16'), 'субота, 16 січня');
});

test('сайт зберігає свої підписи й порожні поля, а старі посилання відкриваються', async () => {
  const invite = createDefaultInvite();
  invite.questionYesLabel = 'Авжеж';
  invite.questionNoLabel = 'Нізащо';
  invite.introHint = '';
  invite.ticket = { ...invite.ticket, header: 'квиток', time: '', note: '' };
  const decoded = await decodeInvitePayloadAsync(await encodeInviteCompactAsync(invite));
  assert.equal(decoded.questionYesLabel, 'Авжеж');
  assert.equal(decoded.questionNoLabel, 'Нізащо');
  assert.equal(decoded.introHint, '');
  assert.deepEqual([decoded.ticket.header, decoded.ticket.time, decoded.ticket.note], ['квиток', '', '']);

  const old = { r: 'Оля', q: 'Підемо?', mt: 'image', mp: 'cats', st: [['Їжа', [['🍕', 'Піца']]]], dt: '2026-01-02' };
  const opened = await decodeInvitePayloadAsync(encodeCompact(old));
  assert.equal(opened.questionYesLabel, 'Звісно');
  assert.equal(opened.ticket.date, '2026-01-02');
  assert.equal(opened.stages[0].options[0].label, 'Піца');

  for (const broken of ['', 'z', 'zAAAA', 'jbm90', 'k3j4h5g6']) {
    assert.equal(await decodeInvitePayloadAsync(broken), null, broken);
  }
});

test('подія в календарі', () => {
  const ticket = { date: '2026-12-31', time: '23:30' };
  assert.deepEqual(eventDates(ticket), ['20261231T233000', '20270101T013000']);
  assert.deepEqual(eventDates({ ...ticket, time: '00:30' }), ['20261231T003000', '20261231T023000']);
  assert.deepEqual(eventDates({ ...ticket, time: '' }), ['20261231', '20270101']);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { eventDates } from '../src/lib/calendar.ts';
import { decodeInvitePayloadAsync, encodeInviteCompactAsync, fromCompact, toCompact } from '../src/lib/codec.ts';
import { createDefaultInvite, createNewInvite, futureDateIso } from '../src/lib/defaults.ts';
import { formatTicketDate } from '../src/lib/id.ts';
import { MAX_OPTIONS, newStage, START_OPTIONS, TEMPLATES } from '../src/lib/library.ts';
import { buildTelegramShareUrl } from '../src/lib/telegram.ts';

process.env.TELEGRAM_BOT_TOKEN = 'test';
process.env.APP_URL = 'https://example.com/invite';
process.env.OWNER_IDS = '1, 2';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-notes-'));
const NOTES = (process.env.NOTES_PATH = path.join(folder, 'Блокнот.md'));
after(() => fs.rmSync(folder, { recursive: true }));
Object.assign(process.env, { VOICE_PYTHON: 'python', VOICE_MODEL: 'model' });
const {
  encodeCompact,
  handleCallback,
  handleMessage,
  handleMissed,
  handleUpdate,
  parseCustomOptions,
  parseDate,
  parseTime,
  postpone,
  splitEmoji,
  voicesDone,
} = await import('./index.mjs');
const { speech } = await import('./voice.mjs');

let calls = [];
let failSending = false;
let editError = '';
let networkFails = 0;
let connection;
let chatClosed = false;
globalThis.fetch = async (url, init) => {
  if (networkFails-- > 0) throw new TypeError('fetch failed');
  const method = String(url).split('/').pop();
  // Голосове завантажують за адресою з getFile, і тут його вміст — це його ж file_id
  if (!init.body) return new Response(method);
  const payload = JSON.parse(init.body);
  calls.push({ method, ...payload });
  if (editError && method === 'editMessageText') return Response.json({ ok: false, description: editError });
  if (chatClosed && payload.business_connection_id && method === 'sendMessage') return Response.json({ ok: false });
  const results = { getFile: { file_path: `voice/${payload.file_id}` }, getBusinessConnection: connection };
  return Response.json({ ok: !(failSending && method === 'sendMessage'), result: results[method] ?? {} });
};

const user = { id: 1, first_name: 'Іван', username: 'ivan_test' };
const chat = { id: 1, type: 'private' };
let state;
beforeEach(() => {
  calls = [];
  failSending = false;
  editError = '';
  networkFails = 0;
  connection = { user: { id: 1 }, user_chat_id: 1 };
  chatClosed = false;
  state = { offset: 0, sessions: {} };
  fs.rmSync(NOTES, { recursive: true, force: true });
});

const say = (text, extra) => handleMessage(state, { chat, from: user, text, ...extra });
const press = (data) => handleCallback(state, { id: '1', from: user, message: { chat, message_id: 7 }, data });
const session = () => state.sessions[chat.id];
const buttons = () => calls.at(-1).reply_markup.inline_keyboard.flat();
const labels = () => buttons().map((b) => b.text);
const methods = () => calls.map((c) => c.method);
const lastText = () => calls.at(-1).text;
const tap = (label) => press(buttons().find((b) => b.text === label).callback_data);
const notes = () => fs.readFileSync(NOTES, 'utf8');

/** Повідомлення в чаті, до якого власник підключив бота */
const friend = { id: 5, first_name: '<Оля>' };
const voice = { file_id: 'a', duration: 67 };
const now = () => Math.floor(Date.now() / 1000);
const inChat = (extra) => ({
  business_message: { business_connection_id: 'c', chat: friend, from: friend, message_id: 9, date: now(), ...extra },
});
async function receive(extra) {
  await handleUpdate(state, inChat(extra));
  await voicesDone();
}

/** Відповідає кнопками аж до програми, а із шаблоном — до готового запрошення */
async function answer(start = 'wiz:start') {
  for (const data of [start, 'skip:who', `dt:${futureDateIso(2)}`, 'tm:19:00', 'loc:park']) await press(data);
}

/** Запрошення з останнього повідомлення бота, прочитане кодеком сайту */
async function lastInvite() {
  const { url } = buttons().find((b) => b.text.includes('Подивитись')).web_app;
  return decodeInvitePayloadAsync(new URL(url).searchParams.get('d'));
}

test('чотири питання дають запрошення, яке сайт читає без втрат', async () => {
  const date = futureDateIso(3);
  await say('/new');
  await say('Оля');
  await say(`${date.slice(8)}.${date.slice(5, 7)} о 9.05`);
  await say('Кавʼярня на розі');
  await press('set:food');
  await say('🏳️‍🌈 Парад; 1 година прогулянки');
  await press('done:plan');

  const invite = await lastInvite();
  assert.deepEqual([invite.recipientName, invite.senderName, invite.senderUsername], ['Оля', 'Іван', 'ivan_test']);
  assert.deepEqual([invite.questionText, invite.theme, invite.dodgingNo], ['Ти підеш зі мною на побачення?', 'rose', true]);
  assert.deepEqual(
    invite.stages.map((s) => [s.title, s.options.length, s.options[0].emoji, s.options[0].label, s.own]),
    [
      ['Що будемо їсти?', START_OPTIONS, '🍕', 'Піца', true],
      ['Що оберемо?', 2, '🏳️‍🌈', 'Парад', true],
    ],
  );
  const { ticket } = invite;
  assert.deepEqual([ticket.date, ticket.time, ticket.locationEmoji, ticket.location], [date, '09:05', '☕', 'Кавʼярня на розі']);
  assert.equal(ticket.otherDay, true);
  assert.equal(session(), undefined);

  // Перше повідомлення чисте, щоб його переслати; кнопки — у другому
  const [clean, summary] = calls.slice(-2);
  assert.equal(clean.reply_markup, undefined);
  const [, link] = clean.text.match(/^Маю для тебе особливе запрошення 💌\n\n<a href="([^"]+)"><b>Відкрити запрошення<\/b><\/a>$/);
  const [[send], [edit]] = summary.reply_markup.inline_keyboard;
  assert.equal(send.style, 'primary');
  assert.equal(edit.web_app.url, link.replace('?d=', '?edit='));

  // Друге натискання на «Готово» не починає нове запрошення
  calls = [];
  await press('done:plan');
  assert.deepEqual(methods(), ['answerCallbackQuery']);
  assert.match(calls[0].text, /вже не діє/);
});

test('шаблон питає, кого, коли й де, а місце лише підказує', async () => {
  await say('/start');
  const menu = buttons().map((b) => b.callback_data);
  for (const { id, title, place, question } of TEMPLATES) {
    assert.ok(menu.includes(`tpl:${id}`), id);
    await answer(`tpl:${id}`);
    const { senderName, questionText, stages, ticket } = await lastInvite();
    assert.deepEqual([senderName, questionText, stages.length], ['Іван', question, 2], id);
    assert.deepEqual([ticket.title, ticket.date, ticket.location], [title, futureDateIso(2), 'Парк у центрі'], id);

    for (const data of [`tpl:${id}`, 'skip:who', `dt:${futureDateIso(2)}`, 'tm:19:00']) await press(data);
    assert.ok(labels()[0].endsWith(place), id);
    await press('keep:place');
    assert.equal((await lastInvite()).ticket.location, place);
  }
});

test('«← Назад» веде на крок раніше, а відповідь лишається кнопкою', async () => {
  await say('/new');
  await say('Оля');
  await press(`dt:${futureDateIso(9)}`);
  await say('19:15');
  await say('Кавʼярня на розі');
  const before = structuredClone(session().draft);
  for (const step of ['place', 'hour', 'day', 'who']) {
    await press(buttons().at(-1).callback_data);
    assert.equal(session().step, step);
    assert.equal(buttons()[0].callback_data, `keep:${step}`);
    assert.equal(calls.at(-1).method, 'editMessageText', 'питання змінюється в тому самому повідомленні');
  }
  for (let i = 0; i < 4; i++) await press(buttons()[0].callback_data);
  assert.equal(session().step, 'plan');
  assert.deepEqual(session().draft, before);

  await press('go:who');
  await press(buttons().at(-1).callback_data);
  assert.equal(session(), undefined);
  assert.equal(buttons()[0].callback_data, 'wiz:start', 'з першого кроку — у меню');
});

test('галочки додають і прибирають набори, свої варіанти теж', async () => {
  const titles = () => session().draft.st.map(([title]) => title);
  await answer();
  assert.ok(labels().includes('Без програми ⏭️'));
  for (const id of ['food', 'fun', 'food']) await press(`set:${id}`);
  assert.deepEqual(titles(), ['Чим займемося?']);
  assert.deepEqual(labels().filter((text) => text.startsWith('✅')), ['✅ Дозвілля']);
  assert.ok(labels().includes('Готово'));

  for (const own of ['Піца', 'Кіно', 'Парк']) await say(own);
  assert.deepEqual(titles(), ['Чим займемося?', 'Що оберемо?', 'Що зробимо після?']);
  assert.equal(session().draft.st[2][1][0][1], 'Парк');
  await press('set:own1');
  assert.deepEqual(titles(), ['Чим займемося?', 'Що зробимо після?']);

  // Без програми запрошення теж повне: після «Так» одразу квиток
  await answer();
  await press('done:plan');
  assert.deepEqual((await lastInvite()).stages, []);
});

test('/start пропонує продовжити незакінчене запрошення', async () => {
  await say('/new');
  await say('<Оля>');
  await say('/start');
  assert.match(calls.at(-1).text, /&lt;Оля&gt;/);
  const [resume, restart] = buttons();
  await press(resume.callback_data);
  assert.deepEqual([session().step, session().draft.r], ['day', '<Оля>']);
  await press(restart.callback_data);
  assert.equal(session(), undefined);
  assert.equal(buttons()[0].callback_data, 'wiz:start');

  // У щойно початому ще нема чого продовжувати
  await say('/new');
  await say('/start');
  assert.equal(session(), undefined);
});

test('новорічна листівка: імʼя, слова — і посилання, яке сайт читає без втрат', async () => {
  const words = 'Хай рік буде теплим 💛\n\nІ щоб <тихо> & спокійно!';
  await say('/start');
  await tap('🎄 Новорічна листівка');
  assert.match(lastText(), /Крок 1 з 2 · Кому листівка\?/);
  await say('<Оля>');
  assert.match(lastText(), /Крок 2 з 2 · Що написати\?/);

  // Задовгі слова не обрізаються мовчки, а смайлик — це один символ
  await say('💛'.repeat(601));
  assert.match(calls.at(-2).text, /не більше 600 символів, а тут 601/);
  assert.equal(session().step, 'words');

  // «Назад», кнопка давнього запрошення й /start нічого не гублять
  await tap('← Назад');
  assert.equal(session().step, 'who');
  await tap('✓ <Оля>');
  for (const data of ['done:plan', 'loc:park', 'keep:words', 'go:day']) await press(data);
  assert.deepEqual(session().draft, { th: 'night', gr: '', r: '<Оля>' });
  await say('/start');
  assert.match(lastText(), /незакінчена листівка для: <b>&lt;Оля&gt;<\/b>/);
  await tap('▶️ Продовжити');

  // Telegram не прийняв повідомлення: набирати слова знову не треба
  failSending = true;
  await say(words);
  failSending = false;
  await say('/start');
  await tap('▶️ Продовжити');
  await tap('✓ Хай рік буде теплим 💛 І щоб <тихо> & спо');

  const card = await lastInvite();
  assert.deepEqual([card.recipientName, card.greeting, card.theme], ['<Оля>', words, 'night']);
  assert.equal(session(), undefined);
  const [clean, summary] = calls.slice(-2);
  assert.equal(clean.reply_markup, undefined);
  const { url } = summary.reply_markup.inline_keyboard[0][0].web_app;
  assert.ok(url.startsWith('https://example.com/invite/card.html?d='));
  assert.equal(clean.text, `Маю для тебе дещо новорічне 🎄\n\n<a href="${url}"><b>Відкрити листівку</b></a>`);

  // У запрошенні слів листівки немає
  await answer('wiz:start');
  await press('keep:words');
  await press('done:plan');
  assert.equal((await lastInvite()).greeting, undefined);
});

test('чернетка попередньої версії бота починається заново', async () => {
  const old = { step: 'location', draft: { r: 'Оля', st: [['Їжа', [['🍕', 'Піца']]]] } };
  state.sessions[chat.id] = structuredClone(old);
  await say('/start');
  assert.equal(session(), undefined);
  assert.equal(buttons()[0].callback_data, 'wiz:start');

  state.sessions[chat.id] = structuredClone(old);
  calls = [];
  await press('th:mint');
  assert.equal(session(), undefined);
  assert.deepEqual(methods(), ['answerCallbackQuery']);
});

test('точка й посилання з карт дають на квитку кнопку «Карта»', async () => {
  await press('wiz:start');
  const point = { latitude: 50.45, longitude: 30.52 };
  const pointUrl = 'https://www.google.com/maps/search/?api=1&query=50.45%2C30.52';
  for (const [text, extra, expected] of [
    [undefined, { location: point }, ['📍', 'Місце на карті', pointUrl]],
    [undefined, { location: point, venue: { title: 'Кавʼярня' } }, ['☕', 'Кавʼярня', pointUrl]],
    ['Піцерія\nвул. Довга, 1\nhttps://maps.app.goo.gl/abc', {}, ['🍕', 'Піцерія вул. Довга, 1', 'https://maps.app.goo.gl/abc']],
    ['Абвгд', {}, ['📍', 'Абвгд', undefined]],
  ]) {
    session().step = 'place';
    await say(text, extra);
    const { le, lo, lu } = session().draft;
    assert.deepEqual([le, lo, lu], expected);
  }
  assert.deepEqual(parseCustomOptions('Абвгд'), [['✨', 'Абвгд']]);
});

test('невдала відповідь і старі кнопки повторюють крок, а не гублять чернетку', async () => {
  await say('/new');
  await say(undefined, { sticker: {} });
  assert.equal(session().step, 'who');
  await say('Оля');
  for (const bad of ['31.02.2099', 'завтра', '18:30', `${futureDateIso(1)} 25:00`]) {
    await say(bad);
    assert.equal(session().step, 'day', bad);
  }
  for (const data of ['med:cats', 'set:classic', 'loc:cafe', 'go:dodge', 'keep:plan', 'keep:hour']) {
    await press(data);
    assert.equal(session().step, 'day', data);
  }
  await press('dt:2020-01-01');
  assert.equal(session().step, 'day');
  assert.match(calls.at(-1).text, /вже минула/);

  // «Готово» з давнього повідомлення не пропускає питань
  await press('done:plan');
  assert.equal(session().step, 'day');

  await answer();
  failSending = true;
  await press('done:plan');
  assert.ok(session(), 'чернетка лишається, якщо Telegram не прийняв повідомлення');
});

test('подвійне натискання не дублює питання, а незмінне повідомлення замінює нове', async () => {
  await press('wiz:start');
  calls = [];
  editError = 'Bad Request: message is not modified';
  await press('skip:who');
  assert.deepEqual(methods(), ['answerCallbackQuery', 'editMessageText']);
  editError = "Bad Request: message can't be edited";
  await press('skip:who');
  assert.equal(calls.at(-1).method, 'sendMessage');
});

test('на сьогодні бот пропонує лише час, який ще попереду', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T18:10') });
  for (const data of ['wiz:start', 'skip:who', 'dt:2026-12-23']) await press(data);
  assert.deepEqual(labels(), ['18:30', '19:00', '19:30', '20:00', '21:00', '← Назад']);
});

test('у посиланнях «поділитися» пробіли не стають плюсами', async () => {
  await answer('tpl:dinner');
  const fromBot = buttons()[0].url;
  const fromSite = buildTelegramShareUrl('https://example.com/', 'Я кажу ТАК на «Романтичний вечір»');
  for (const url of [fromBot, fromSite]) assert.match(url, /^https:\/\/t\.me\/share\/url\?url=[^+]+%20[^+]+$/);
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

test('чужим і в групах бот мовчить, а власник має той самий блокнот з обох акаунтів', async () => {
  for (const other of [{ id: 5, type: 'private' }, { id: -1, type: 'group' }, undefined]) {
    for (const text of ['/start', '/notes', 'Думка']) await handleMessage(state, { chat: other, from: user, text });
    for (const data of ['wiz:start', 'nb:all']) {
      await handleCallback(state, { id: '1', from: user, message: { chat: other }, data });
    }
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(state, { offset: 0, sessions: {} });
  assert.equal(fs.existsSync(NOTES), false);

  await say('Думка');
  await handleMessage(state, { chat: { id: 2, type: 'private' }, from: user, text: '/notes' });
  assert.equal(calls.at(-1).chat_id, 2);
  assert.deepEqual(labels(), ['📥 Нове · 1', '➕ Новий розділ']);
});

test('блокнот: записати, перенести, дописати в розділ, змінити, прибрати й повернути', async () => {
  fs.writeFileSync(NOTES, '# Мій\n\n## 📥 Нове\n\n## 🎁 Подарунки\n- <Книга>\n- Чай\n');
  await say('Какао\nз маршмелоу');
  assert.match(lastText(), /^✅ Записано · <b>📥 Нове<\/b>\n\nКакао\nз маршмелоу\n/);
  await tap('🎁 Подарунки');
  assert.match(lastText(), /^✅ Перенесено · <b>🎁 Подарунки/);
  assert.equal(notes(), '# Мій\n\n## 📥 Нове\n\n## 🎁 Подарунки\n- <Книга>\n- Чай\n- Какао\n  з маршмелоу\n');

  // Перенесення не змінює, куди піде наступна думка, а відкритий розділ — змінює
  await say('Думка');
  assert.match(lastText(), /^✅ Записано · <b>📥 Нове/);
  await tap('🗑 Прибрати');
  await tap('← 📥 Нове');
  assert.match(lastText(), /Тут ще порожньо/);
  await tap('← Усі розділи');
  await tap('🎁 Подарунки · 3');
  assert.match(lastText(), /1\. &lt;Книга&gt;\n2\. Чай\n3\. Какао\nз маршмелоу\n/);
  await say(undefined, { caption: 'Шарф', photo: [] });
  assert.match(lastText(), /^✅ Записано · <b>🎁 Подарунки/);

  await tap('← 🎁 Подарунки');
  await tap('2');
  await tap('✏️ Змінити');
  assert.match(lastText(), /<code>Чай<\/code>/);
  await say('Чай із жасмином');
  assert.match(lastText(), /^✅ Змінено · <b>🎁 Подарунки<\/b>\n\nЧай із жасмином/);
  const before = notes();
  assert.match(before, /- <Книга>\n- Чай із жасмином\n- Какао\n {2}з маршмелоу\n- Шарф\n$/);

  await tap('🗑 Прибрати');
  assert.doesNotMatch(notes(), /жасмин/);
  await tap('↩️ Повернути');
  assert.equal(notes(), before, 'запис повертається на своє місце');

  await say(undefined, { sticker: {} });
  assert.match(lastText(), /лише текст/);
  assert.equal(notes(), before);
});

test('кнопка з давнього повідомлення не чіпає іншого запису', async () => {
  fs.writeFileSync(NOTES, '## А\n- раз\n- два\n');
  await say('/notes');
  await tap('А · 2');
  const [{ callback_data: once }] = buttons();
  await press(once);
  const remove = buttons().find((b) => b.text === '🗑 Прибрати').callback_data;

  // Тим часом файл змінили на компʼютері
  const edited = '## А\n- нуль\n- раз\n- два\n';
  fs.writeFileSync(NOTES, edited);
  await press(once);
  assert.match(lastText(), /\n\nраз$/);
  await press(remove);
  assert.equal(notes(), '## А\n- нуль\n- два\n');
  for (const data of [once, remove, remove.replace('del', 'edit'), 'nb:undo:0', 'nb:open:0', 'nb:move:0:0']) {
    calls = [];
    await press(data);
    assert.match(calls[0].text, /вже немає/, data);
    assert.ok(labels().includes('А · 2'), data);
  }
  assert.equal(notes(), '## А\n- нуль\n- два\n');
});

test('текст дістається тому, що відкрили останнім: запрошенню чи блокноту', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T12:00') });
  await say('/new');
  await say('Оля');
  await say('📒 Блокнот');
  await say('Купити квіти');
  assert.equal(session().step, 'day');
  assert.equal(notes(), '## 📥 Нове\n- Купити квіти\n');

  await say('/start');
  await tap('▶️ Продовжити');
  await say('25.12');
  assert.equal(session().step, 'hour');
  assert.equal(notes(), '## 📥 Нове\n- Купити квіти\n');

  // Закинуте запрошення не перехоплює думок, але продовжити його можна
  t.mock.timers.tick(61 * 60 * 1000);
  await say('18:30');
  assert.equal(session().step, 'hour');
  assert.match(notes(), /- 18:30\n$/);
  await say('/start');
  assert.match(lastText(), /незакінчене запрошення для: <b>Оля/);
});

test('забута «Змінити» не затирає запису', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T12:00') });
  const edit = async () => {
    fs.writeFileSync(NOTES, '## А\n\n## Б\n- раз\n');
    await say('/notes');
    for (const label of ['Б · 1', '1', '✏️ Змінити']) await tap(label);
  };
  for (const forget of [() => t.mock.timers.tick(61 * 60 * 1000), () => press('nb:all'), () => say('/cancel')]) {
    await edit();
    await forget();
    await say('нове');
    assert.match(notes(), /- раз\n/);
    assert.match(notes(), /- нове\n/);
  }
  await edit();
  await say('/new');
  await say('Оля');
  assert.match(notes(), /- раз\n$/);
});

test('новий розділ, а довгий розділ — сторінками, які Telegram приймає', async () => {
  await say('/notes');
  await tap('➕ Новий розділ');
  await say('🎬  Фільми\nразом');
  assert.match(lastText(), /^<b>🎬 Фільми разом<\/b>\n\nТут ще порожньо/);
  await say('Шрек');
  assert.equal(notes(), '## 📥 Нове\n\n## 🎬 Фільми разом\n- Шрек\n');

  const long = Array.from({ length: 100 }, (_, i) => `- ${i + 1} ${(i % 10 ? 'я' : '😺').repeat(i % 10 ? 60 : 2000)}`);
  fs.writeFileSync(NOTES, `## А\n${long.join('\n')}\n`);
  await say('/notes');
  await tap('А · 100');
  const seen = [];
  for (;;) {
    assert.ok(lastText().replace(/<[^>]+>/g, '').length <= 4096);
    assert.ok(lastText().isWellFormed());
    assert.ok(buttons().length <= 100);
    seen.push(...labels().filter((label) => /^\d+$/.test(label)).map(Number));
    if (!labels().includes('Наступні ›')) break;
    await tap('Наступні ›');
  }
  assert.deepEqual(seen, long.map((_, i) => i + 1));
  await tap('‹ Попередні');
  assert.ok(labels().includes('Наступні ›'));
});

test('збій із файлом блокнота видно, і бот працює далі', async () => {
  fs.mkdirSync(NOTES);
  await handleUpdate(state, { message: { chat, from: user, text: 'Думка' } });
  assert.match(lastText(), /не зберіг/);
  await handleUpdate(state, { callback_query: { id: '1', from: user, message: { chat, message_id: 7 }, data: 'nb:all' } });
  assert.match(lastText(), /не зберіг/);
  await handleUpdate(state, { message: { chat, from: user, text: '/start' } });
  assert.equal(buttons()[0].callback_data, 'wiz:start');
});

test('голосове й кружок стають текстом, а кнопка кладе його в блокнот', async (t) => {
  const heard = { a: 'Купити <квіти>', b: 'Кіно о сьомій' };
  t.mock.method(speech, 'recognize', async (bytes) => heard[bytes]);
  await say('/new');
  await say(undefined, { message_id: 3, voice: { file_id: 'a', duration: 5 } });
  assert.equal(calls.find((c) => c.method === 'setMessageReaction').message_id, 3);
  await voicesDone();
  assert.equal(lastText(), 'Купити &lt;квіти&gt;');
  assert.equal(calls.at(-1).reply_parameters.message_id, 3);
  assert.equal(session().step, 'who', 'питання про запрошення далі чекає на відповідь');

  // Після дотику Telegram повертає текст уже без розмітки. Подвійний дотик не дублює запису
  const [{ callback_data: data }] = buttons();
  for (let i = 0; i < 2; i++) {
    await handleCallback(state, { id: '1', from: user, message: { chat, message_id: 7, text: heard.a }, data });
    assert.match(lastText(), /^✅ Записано · <b>📥 Нове<\/b>\n\nКупити &lt;квіти&gt;/);
    assert.equal(notes(), '## 📥 Нове\n- Купити <квіти>\n');
  }
  // Давнього повідомлення Telegram уже не показує
  await press(data);
  assert.equal(notes(), '## 📥 Нове\n- Купити <квіти>\n');

  await say(undefined, { message_id: 4, video_note: { file_id: 'b', duration: 5 } });
  await voicesDone();
  assert.equal(lastText(), heard.b);
});

test('без дозволу голосове з підключеного чату бачить лише власник, а решту листування бот не чіпає', async (t) => {
  const recognize = t.mock.method(speech, 'recognize', async () => 'Привіт');
  const connect = (extra) => handleUpdate(state, { business_connection: { ...connection, is_enabled: true, ...extra } });
  await connect({ rights: { can_reply: true } });
  assert.match(lastText(), /Підключено/);
  assert.doesNotMatch(lastText(), /⚠️/);
  await connect();
  assert.match(lastText(), /⚠️.*дозвіл «Відповідати»/);

  calls = [];
  await receive({ text: '/start' });
  assert.equal(calls.length, 0);
  await receive({ voice });
  assert.equal(calls.at(-1).chat_id, 1);
  assert.match(lastText(), /^🎙 <b>&lt;Оля&gt;<\/b>, \d\d\.\d\d, \d\d:\d\d · 1:07\nПривіт$/);
  assert.deepEqual(labels(), ['📒 У блокнот', '💬 Показувати обом у чаті']);

  // Власні голосові й чати чужих людей, які підключили бота до себе
  await receive({ voice, from: user });
  state.shared = { [friend.id]: true };
  connection = { user: { id: 6 }, user_chat_id: 6 };
  await receive({ voice });
  await connect();
  await handleUpdate(state, { business_message: { voice } });
  await voicesDone();
  assert.equal(recognize.mock.callCount(), 1);
  assert.ok(calls.every(({ chat_id = 1 }) => chat_id === 1), 'нікому іншому бот не пише');
});

test('з дозволу власника текст голосових обох зʼявляється прямо в чаті, і лише в цьому', async (t) => {
  t.mock.method(speech, 'recognize', async () => 'Я <3 тебе');
  await receive({ voice });
  await tap('💬 Показувати обом у чаті');
  assert.match(lastText(), /Бачите його обоє/);

  for (const extra of [{ voice }, { voice, from: user }, { video_note: voice }]) {
    calls = [];
    await receive(extra);
    const [shown, ...rest] = calls.filter((c) => c.method === 'sendMessage');
    assert.equal(rest.length, 0);
    assert.deepEqual([shown.chat_id, shown.business_connection_id, shown.reply_parameters], [5, 'c', { message_id: 9 }]);
    assert.match(shown.text, /розшифровка:<\/i>\n<blockquote expandable>Я &lt;3 тебе<\/blockquote>$/);
    assert.equal(shown.reply_markup, undefined, 'кнопки бота побачив би й співрозмовник');
  }

  const other = { id: 7, first_name: 'Ігор' };
  await receive({ voice, chat: other, from: other });
  assert.equal(calls.at(-1).chat_id, 1);

  // «Керувати ботом» угорі того чату веде до тієї самої кнопки
  await say('/start bizChat5');
  await tap('🙈 Показувати лише мені');
  assert.deepEqual(labels(), ['💬 Показувати обом у чаті']);
  await receive({ voice });
  assert.equal(calls.at(-1).chat_id, 1);
});

test('про збій, тишу й закритий чат дізнається лише власник, і текст не губиться', async (t) => {
  const recognize = t.mock.method(speech, 'recognize', async () => 'Привіт');
  state.shared = { [friend.id]: true };
  chatClosed = true;
  await receive({ voice });
  const [refused, saved, reason] = calls.filter((c) => c.method === 'sendMessage');
  assert.deepEqual([refused.chat_id, saved.chat_id, reason.chat_id], [5, 1, 1]);
  assert.match(saved.text, /Привіт$/);
  assert.match(reason.text, /не потрапив/);

  chatClosed = false;
  calls = [];
  recognize.mock.mockImplementationOnce(async () => '');
  await receive({ voice });
  assert.match(lastText(), /Слів тут не чути/);
  recognize.mock.mockImplementationOnce(async () => {
    throw new Error('зламаний запис');
  });
  await receive({ voice });
  assert.match(lastText(), /Не вдалося/);
  assert.ok(calls.every(({ chat_id = 1 }) => chat_id === 1));
});

test('після вимкнення бот бере з кожного чату лише два останні голосові, а свіжі всі', async (t) => {
  const heard = [];
  t.mock.method(speech, 'recognize', async (bytes) => {
    heard.push(`${bytes}`);
    return 'Привіт';
  });
  const old = (file_id, extra) => inChat({ voice: { file_id, duration: 1 }, date: now() - 600, ...extra });
  const other = { id: 7, first_name: 'Ігор' };
  // Тут текст бачать обоє, тож і власне голосове — одне з двох
  state.shared = { [other.id]: true };
  const backlog = [
    old('a'),
    old('b'),
    old('c', { chat: other, from: other }),
    old('d', { voice: undefined, video_note: { file_id: 'd', duration: 1 } }),
    old('e'),
    // Той самий співрозмовник, але в іншому акаунті власника
    old('f', { business_connection_id: 'second' }),
    old('g', { chat: other, from: user }),
  ];
  assert.ok(backlog.every((update) => postpone(state, update)));
  await handleMissed(state);
  await handleMissed(state);
  await voicesDone();
  assert.deepEqual(heard, ['d', 'e', 'c', 'g', 'f']);

  const others = [
    inChat({ voice }),
    old('h', { voice: undefined }),
    // Текст із цього чату бачить лише власник, тому його голосове не має витісняти чужих
    old('i', { from: user }),
    { message: { voice, date: 0 } },
    { callback_query: {} },
  ];
  for (const update of others) assert.equal(postpone(state, update), false);
});

test('голосові йдуть по черзі, збій одного не зупиняє решти, а довгий текст ділиться', async (t) => {
  const long = Array.from({ length: 1500 }, (_, i) => `слово${i}`).join(' ');
  const { promise, resolve } = Promise.withResolvers();
  const started = [];
  t.mock.method(speech, 'recognize', async (bytes) => {
    started.push(`${bytes}`);
    if (started.length > 1) return started.length === 2 ? '' : long;
    await promise;
    throw new Error('зламаний запис');
  });
  for (const file_id of ['a', 'b', 'c']) await say(undefined, { voice: { file_id, duration: 1 } });
  // Поки перше розпізнається, бот відповідає, а друге чекає
  await say('Думка');
  assert.match(notes(), /Думка/);
  await sleep(20);
  assert.deepEqual(started, ['a']);

  calls = [];
  resolve();
  await voicesDone();
  assert.deepEqual(started, ['a', 'b', 'c']);
  const [failed, silent, ...parts] = calls.filter((c) => c.method === 'sendMessage');
  assert.match(failed.text, /Не вдалося/);
  assert.match(silent.text, /Слів тут не чути/);
  assert.deepEqual(silent.reply_markup.inline_keyboard, []);
  assert.ok(parts.every(({ text }) => text.length <= 4096));
  assert.equal(parts.map(({ text }) => text).join(' '), long);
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

test('дозволи й дати на вибір їдуть у посиланні, а старі запрошення їх не отримують', async () => {
  const allowed = ({ stages, ticket }) => [stages.map((s) => [s.multiple, s.own]), ticket.extraDates, ticket.otherDay];
  const old = { q: 'Підемо?', st: [['Їжа', [['🍕', 'Піца']]]], dt: '2026-01-02' };
  assert.deepEqual(allowed(fromCompact(old)), [[[false, false]], [], false]);
  // Стандартне запрошення досі дає те саме посилання, що й до появи дозволів
  const { st, ds, od } = toCompact(createDefaultInvite());
  assert.deepEqual([st.map((stage) => stage.length), ds, od], [[2, 2], undefined, undefined]);

  const pairs = [[false, false], [true, false], [false, true], [true, true]];
  const dates = ['2027-01-16', '2027-01-17', '2027-01-23'];
  const invite = createNewInvite();
  invite.stages = pairs.map(([multiple, own]) => ({ ...newStage('Їжа', ['Піца']), multiple, own }));
  invite.ticket.extraDates = dates;
  const decoded = await decodeInvitePayloadAsync(await encodeInviteCompactAsync(invite));
  assert.deepEqual(allowed(decoded), [pairs, dates, true]);
  assert.deepEqual(toCompact(decoded), toCompact(invite));

  const { ticket } = fromCompact({ ds: ['завтра', 5, null, ...dates, '2027-01-24'] });
  assert.deepEqual(ticket.extraDates, dates);
});

test('подія в календарі', () => {
  const ticket = { date: '2026-12-31', time: '23:30' };
  assert.deepEqual(eventDates(ticket), ['20261231T233000', '20270101T013000']);
  assert.deepEqual(eventDates({ ...ticket, time: '00:30' }), ['20261231T003000', '20261231T023000']);
  assert.deepEqual(eventDates({ ...ticket, time: '' }), ['20261231', '20270101']);
});

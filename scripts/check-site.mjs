// Проходить сайт у справжньому Chrome, як на GitHub Pages: запрошення, конструктор, вузькі екрани.
// npm run check:site спершу збирає dist. Знімки екрана — у тимчасовій папці, шлях наприкінці.
// Швидше — частинами одночасно: node scripts/check-site.mjs 1/4, 2/4, 3/4 і 4/4
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, servePages, sleep } from './cdp.mjs';

const shots = path.join(os.tmpdir(), 'tg-date-invite-shots');
fs.mkdirSync(shots, { recursive: true });
// Посилання збирає той самий код, що й у бота; сам бот не запускається
process.env.TELEGRAM_BOT_TOKEN = 'test';
const { encodeCompact } = await import('../bot/index.mjs');
const { decodeInvitePayloadAsync } = await import('../src/lib/codec.ts');

const dist = path.join(import.meta.dirname, '..', 'dist');
const [part, parts] = (process.argv[2] ?? '1/1').split('/').map(Number);
assert.ok(part >= 1 && part <= parts, 'частину вказують так: 2/4');
const pages = await servePages(dist);
const chrome = await launch();
let failed = 0;
let count = 0;
const step = async (name, fn) => {
  if (count++ % parts !== part - 1) return;
  try { await fn(); console.log('✔', name); } catch (e) { failed++; console.log('✘', name, '\n ', e.message.slice(0, 900)); }
};

const base = {
  r: 'Оля', s: 'Іван', q: 'Підемо гуляти?', cp: 'Я для тебе щось підготував.', th: 'peach', dg: 1,
  mt: 'voice', at: 'cassette', al: 'Для тебе',
  st: [['Їжа', [['🍕', 'Піца'], ['🍣', 'Суші']]], ['Потім', [['🎬', 'Кіно'], ['☕', 'Кава']]]],
  ti: 'Прогулянку', dt: '2027-01-05', tm: '16:00', lo: 'Парк', le: '🌳', no: 'До зустрічі!',
};
const link = (c, extra = '') => `${pages.base}?d=${encodeCompact(c)}${extra}`;
/** Файли календаря, які сторінка віддала на завантаження */
const keepIcs = 'window.__ics = []; const c = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => window.__ics.push(t)); return c.call(URL, b); };';
const reload = async (p) => {
  await p.evaluate('window.__old = true; location.reload()');
  await p.waitFor('!window.__old && !!document.querySelector("#root button")', 'перезавантаження');
};
/** Посилання з вікна «Запрошення готове!» */
const readyLink = async (p) => {
  await p.tap('Копіювати посилання');
  return new URL(await p.waitFor('window.__copied', 'скопійоване посилання'));
};

await step('картинка посилання: лежить на сайті, розмір і вага підходять месенджерам', () => {
  for (const [page, title, picture] of [
    ['index.html', 'Особливе запрошення 💌', 'og.png'],
    ['card.html', 'Новорічна листівка 🎄', 'og-card.png'],
  ]) {
    const html = fs.readFileSync(path.join(dist, page), 'utf8');
    for (const tag of [`<title>${title}</title>`, `og:title" content="${title}"`]) assert.ok(html.includes(tag), tag);
    const [, file] = html.match(/og:image" content="https:\/\/[^"]+\/tg-date-invite\/([^"]+)"/);
    assert.equal(file, picture);
    const png = fs.readFileSync(path.join(dist, file));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.ok(png.length < 600_000, `${png.length} байтів`);
  }
});

await step('телефон: від серця до відповіді без username', async () => {
  const p = await chrome.newPage(link(base, '#tgWebAppData=secret%3D1&tgWebAppVersion=8.0&tgWebAppPlatform=ios'), { mobile: true, init: keepIcs });
  await p.waitText('Для: Оля');
  assert.equal(await p.evaluate('window.__seen.has("studio-layout")'), false, 'конструктор блимнув');
  assert.equal(await p.evaluate('window.Telegram.WebApp.platform'), 'ios');
  await p.evaluate(`window.__escape = []; new MutationObserver(() => {
    if (!document.querySelector('.ticket-paper') && /конструктор|своє запрошення/i.test(document.body.innerText)) window.__escape.push(document.body.innerText);
  }).observe(document.body, { childList: true, subtree: true, characterData: true })`);
  await p.tap('.intro-heart-btn');
  await p.waitText('Я для тебе щось підготував.');
  await p.shot(path.join(shots, '1-card.png'));
  await p.tap('Так');
  await p.waitText('Підемо гуляти?');
  await p.tap('.dodge-no-btn');
  await p.waitText('Спроб натиснути «Подумаю»: 1');
  await sleep(300);
  await p.tap('.dodge-no-btn');
  await p.waitText('Спроб натиснути «Подумаю»: 2');
  await p.shot(path.join(shots, '2-dodge.png'));
  await p.tap('Звісно');
  await p.waitText('Етап 1 з 2');
  // Подвійний тап по варіанту: другий дотик буває і до зміни етапу, і одразу після неї
  await sleep(450);
  await p.evaluate(`new Promise((done) => {
    const option = () => document.querySelector('.plan-option-btn');
    new MutationObserver((_, o) => {
      if (!/Етап 2/i.test(document.body.innerText)) return;
      o.disconnect(); option().click(); done();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    option().click(); option().click();
  })`);
  await sleep(700);
  assert.match(await p.text(), /Етап 2 з 2/i);
  await p.tap('Кіно');
  await p.waitText('Надіслати відповідь');
  await sleep(1500);
  const text = await p.text();
  for (const t of ['вівторок, 5 січня', '16:00', 'Парк', '🍕 Піца', '🎬 Кіно', 'Щоб вибір дійшов до мене']) assert.ok(text.includes(t), t);
  assert.equal(await p.evaluate('[...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Надіслати")'), false);
  await p.fill('.ticket-actions input', 'Чекаю & радію 100%');
  await p.shot(path.join(shots, '3-ticket.png'));
  assert.deepEqual(await p.evaluate('window.__escape'), [], 'випадковий вихід до квитка');
  assert.equal(await p.evaluate(`[...document.querySelectorAll('button')].at(-1).innerText.trim()`), 'Створити своє запрошення');
  const tgOpen = 'window.__tg = []; window.Telegram.WebApp.openTelegramLink = (u) => window.__tg.push(u)';
  await p.evaluate(tgOpen);
  await p.tap('.ticket-actions .btn-primary');
  const [url] = await p.waitFor('window.__tg.length && window.__tg');
  const share = new URL(url);
  assert.equal(share.origin + share.pathname, 'https://t.me/share/url');
  assert.equal(share.searchParams.get('url'), pages.base);
  assert.equal(share.searchParams.get('text'),
    'Я кажу ТАК на «Прогулянку» (вівторок, 5 січня, 16:00)! 💖\nМісце: 🌳 Парк\nЇжа: 🍕 Піца\nПотім: 🎬 Кіно\nКнопка «Подумаю» тікала 2×\nКоментар: Чекаю & радію 100%');
  assert.doesNotMatch(url, /tgWebAppData|secret|\+/);
  // Файл календаря Mini App не завантажить, тож відкриває квиток з усіма відповідями у звичайному браузері
  await p.evaluate('window.Telegram.WebApp.openLink = (u) => window.__tg.push(u)');
  await p.tap('Додати в календар'); await p.tap('Apple / .ics');
  const [, outside] = await p.waitFor('window.__tg.length === 2 && window.__tg');
  assert.doesNotMatch(outside, /tgWebAppData|secret/);
  assert.deepEqual(await p.evaluate('window.__ics'), []);
  assert.deepEqual(p.requests.filter((r) => /\/api\//.test(r)), []);
  assert.deepEqual(p.logs, []);
  await p.close();

  const safari = await chrome.newPage(outside, { mobile: true, init: keepIcs });
  await safari.waitText('Принтер квитків');
  for (const t of ['🍕 Піца', '🎬 Кіно']) assert.ok((await safari.text()).includes(t), t);
  assert.equal(await safari.evaluate('document.querySelector(".ticket-actions input").value'), 'Чекаю & радію 100%');
  assert.equal(await safari.evaluate('location.hash'), '', 'відповідь уже на пристрої');
  await sleep(1500);
  await safari.shot(path.join(shots, '20-calendar.png'));
  const seen = await safari.evaluate(`(() => { const r = document.activeElement.getBoundingClientRect();
    return { text: document.activeElement.innerText, inside: r.top >= 0 && r.bottom <= innerHeight }; })()`);
  assert.deepEqual(seen, { text: 'Apple / .ics', inside: true });
  await safari.tap('Apple / .ics');
  assert.match((await safari.waitFor('window.__ics.length && window.__ics'))[0], /DTSTART:20270105T160000/);
  await safari.waitText('Файл не зʼявився?');
  assert.deepEqual(safari.logs, []);
  await safari.close();
});

await step('компʼютер: username, миша, календар', async () => {
  const p = await chrome.newPage(link({ ...base, u: 'ivan_test', lu: 'maps.example/x' }), { init: keepIcs });
  assert.equal(p.requests.some((r) => r.includes('telegram.org')), false, 'у браузері скрипт Telegram зайвий');
  await p.tap('.intro-heart-btn');
  await p.tap('Так');
  await p.waitText('Підемо гуляти?');
  const no = await p.locate('.dodge-no-btn');
  await p.s('Input.dispatchMouseEvent', { type: 'mouseMoved', ...no });
  await p.waitText('Спроб натиснути «Подумаю»: 1');
  await p.tap('Звісно'); await p.tap('Суші'); await p.waitText('Етап 2 з 2'); await p.tap('Кава');
  await p.waitText('Відповісти в Telegram');
  assert.equal(await p.evaluate('document.querySelector(".ticket-actions .btn-primary").target'), '', 'нове вікно вбудований браузер може й не відкрити');
  await p.tap('.ticket-actions .btn-primary');
  await p.tap('Карта');
  await p.tap('Додати в календар');
  await p.tap('Google Calendar');
  await p.tap('Apple / .ics');
  const opened = await p.waitFor('window.__opened.length >= 3 && window.__opened');
  assert.match(opened[0], /^https:\/\/t\.me\/ivan_test\?text=/);
  assert.equal(opened[1], 'https://maps.example/x');
  assert.match(opened[2], /dates=20270105T160000%2F20270105T180000/);
  const [ics] = await p.waitFor('window.__ics.length && window.__ics');
  assert.match(ics, /DTSTAMP:\d{8}T\d{6}Z\r\nDTSTART:20270105T160000\r\nDTEND:20270105T180000\r\n/);
  // Хто перейде з вбудованого браузера у звичайний через його меню, забере відповідь в адресі
  assert.match(await p.evaluate('location.hash'), /^#a=[\w-]+$/);
  await sleep(1300);
  await p.shot(path.join(shots, '4-desktop-ticket.png'));
  // «Ще раз» починає спочатку
  await p.tap('Ще раз');
  await p.waitText('Для: Оля');
  assert.deepEqual(p.logs, []);
  await p.close();
});

// Усе, що дозволяє нове запрошення: на першому етапі кілька відповідей і своя, на другому своя, дати на вибір.
// Минулі дати сайт не пропонує, тож тут вони далекі
const rich = {
  ...base, u: 'ivan_test', dt: '2099-01-05', ds: ['2099-01-09', '2099-01-07'], od: 1,
  st: [[...base.st[0], 3], [...base.st[1], 2]],
};
/** Текст відповіді з посилання t.me, яке відкрила остання кнопка */
const lastReply = async (p) =>
  new URL(await p.waitFor('window.__opened.at(-1)', 'посилання на чат')).searchParams.get('text');

await step('кілька відповідей, свій варіант і вибір дати', async () => {
  const p = await chrome.newPage(link(rich), { mobile: true });
  await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.tap('Звісно');
  await p.waitText('Коли тобі зручно?');
  const options = () => p.evaluate(`[...document.querySelectorAll('.plan-option-btn')].map((b) => b.children[1].innerText)`);
  assert.deepEqual(await options(), ['понеділок, 5 січня', 'середа, 7 січня', 'пʼятниця, 9 січня']);
  assert.match(await p.text(), /Етап 1 з 3/i);
  await p.shot(path.join(shots, '14-date.png'));
  await p.tap('пʼятниця, 9 січня');

  await p.waitText('Можна обрати кілька');
  assert.equal(await p.evaluate('document.querySelector(".guest-field button").disabled'), true, 'без вибору далі не можна');
  await p.tap('Піца'); await p.tap('Суші');
  await p.waitText('Далі · обрано 2');
  await p.tap('Суші');
  await p.fill('.guest-field input', 'Вареники');
  await p.waitText('Далі · обрано 2');
  await p.shot(path.join(shots, '15-several.png'));
  await p.tap('Далі');

  await p.waitText('Етап 3 з 3');
  await sleep(450);
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await p.s('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await p.fill('.guest-field input', 'Ковзанка');
  await p.s('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await p.waitText('Відповісти в Telegram');
  await sleep(1500);
  for (const t of ['пʼятниця, 9 січня', '16:00', '🍕 Піца', '🥟 Вареники', '⛸️ Ковзанка']) assert.ok((await p.text()).includes(t), t);
  await p.shot(path.join(shots, '16-rich-ticket.png'));
  await p.tap('Відповісти в Telegram');
  assert.equal(await lastReply(p),
    'Я кажу ТАК на «Прогулянку» (пʼятниця, 9 січня, 16:00)! 💖\nМісце: 🌳 Парк\nЇжа: 🍕 Піца, 🥟 Вареники\nПотім: ⛸️ Ковзанка');
  await p.tap('Додати в календар'); await p.tap('Google Calendar');
  assert.match(await p.waitFor('window.__opened[1]'), /dates=20990109T160000%2F20990109T180000/);

  // Свій день замінює на квитку і дату, і час, а календаря для нього немає
  await p.tap('Ще раз'); await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.tap('Звісно');
  await p.waitText('Коли тобі зручно?');
  await sleep(450);
  await p.fill('.guest-field input', 'у неділю о 15:00');
  await p.tap('Далі'); await p.waitText('Етап 2 з 3'); await p.tap('Далі · обрано 2');
  await p.waitText('Етап 3 з 3'); await sleep(450); await p.tap('Далі');
  await p.waitText('у неділю о 15:00');
  assert.doesNotMatch(await p.text(), /16:00|9 січня|календар/);
  assert.deepEqual(p.logs, []);
  await p.close();
});

await step('закрили й відкрили: відповідь на місці', async () => {
  const p = await chrome.newPage(link(rich), { mobile: true });
  await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.waitText('Підемо гуляти?');
  await reload(p);
  await p.waitText('Для: Оля');
  await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.tap('Звісно');
  await p.tap('середа, 7 січня');
  await p.waitText('Можна обрати кілька');
  await p.tap('Піца');
  await p.fill('.guest-field input', 'Вареники');
  await reload(p);
  // Посеред плану — на тому самому етапі, а вибір видно
  await p.waitText('Етап 2 з 3');
  await p.waitText('Далі · обрано 2');
  await p.tap('Далі'); await p.waitText('Етап 3 з 3'); await p.tap('Кава');
  await p.waitText('Принтер квитків');
  await p.fill('.ticket-actions input', 'Чекаю');
  await reload(p);
  await p.waitText('Принтер квитків');
  await p.tap('Відповісти в Telegram');
  assert.equal(await lastReply(p),
    'Я кажу ТАК на «Прогулянку» (середа, 7 січня, 16:00)! 💖\nМісце: 🌳 Парк\nЇжа: 🍕 Піца, 🥟 Вареники\nПотім: ☕ Кава\nКоментар: Чекаю');
  // Після «Apple» відповідь є ще й в адресі, і стара вона нову не затирає
  await p.tap('Додати в календар'); await p.tap('Apple / .ics'); await p.waitText('Файл не зʼявився?');
  await p.fill('.ticket-actions input', 'Чекаю дуже');
  await reload(p);
  await p.waitText('Принтер квитків');
  assert.equal(await p.evaluate('document.querySelector(".ticket-actions input").value'), 'Чекаю дуже');
  await p.tap('Apple / .ics'); await p.waitText('Файл не зʼявився?');
  await p.tap('Ще раз');
  await reload(p);
  await p.waitText('Для: Оля');

  // Інше запрошення на тому ж пристрої починається спочатку, а чужа відповідь в адресі його не ламає
  for (const other of [link({ ...rich, r: 'Марта' }), link({ ...rich, r: 'Марта' }, '#a=e30')]) {
    await p.evaluate(`window.__old = true; location.href = ${JSON.stringify(other)}; location.hash.startsWith('#a=') && location.reload()`);
    await p.waitFor('!window.__old && document.body.innerText.toUpperCase().includes("ДЛЯ: МАРТА")', 'інше запрошення');
    assert.equal(await p.evaluate('location.hash'), '');
  }
  assert.deepEqual(p.logs, []);
  await p.close();
});

await step('«Інший день або час» замість мовчазної відмови', async () => {
  const p = await chrome.newPage(link(rich), { mobile: true });
  await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.waitText('Підемо гуляти?');
  for (let i = 1; i <= 3; i++) {
    assert.doesNotMatch(await p.text(), /Інший день/);
    await sleep(300);
    await p.tap('.dodge-no-btn');
    await p.waitText(`Спроб натиснути «Подумаю»: ${i}`);
  }
  await sleep(300);
  await p.shot(path.join(shots, '17-offer.png'));
  await p.tap('Інший день або час');
  await p.waitText('Коли тобі зручніше?');
  await p.fill('.guest-field input', 'у неділю');
  await reload(p);
  await p.waitText('Коли тобі зручніше?');
  await p.fill('.guest-field input', 'у неділю після 15:00');
  await p.shot(path.join(shots, '18-other.png'));
  await p.tap('Відповісти в Telegram');
  assert.equal(await lastReply(p),
    'Хочу на «Прогулянку», але краще в інший день або час: у неділю після 15:00 💌\nМісце: 🌳 Парк\nКнопка «Подумаю» тікала 3×');
  await p.evaluate('document.querySelector(".guest-field input").focus()');
  await p.s('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await p.waitFor('window.__opened.length === 2 && window.__opened[0] === window.__opened[1]', 'Enter працює, як посилання');
  // Повернулись і погодились: вписаний день усе одно доходить
  await p.tap('Назад'); await p.tap('Звісно'); await p.tap('середа, 7 січня');
  await p.waitText('Можна обрати кілька'); await p.tap('Піца'); await p.tap('Далі');
  await p.waitText('Етап 3 з 3'); await p.tap('Кава');
  await p.waitText('Принтер квитків');
  await p.tap('Відповісти в Telegram');
  await p.waitFor('window.__opened.length === 3', 'відповідь із квитка');
  assert.equal(await lastReply(p),
    'Я кажу ТАК на «Прогулянку» (середа, 7 січня, 16:00)! 💖\nІнший день або час: у неділю після 15:00\nМісце: 🌳 Парк\nЇжа: 🍕 Піца\nПотім: ☕ Кава\nКнопка «Подумаю» тікала 3×');
  assert.deepEqual(p.logs, []);
  await p.close();

  // Спокійна кнопка веде туди одразу, а старе запрошення відповідає, як і раніше
  for (const [c, screen] of [[rich, 'Коли тобі зручніше?'], [base, 'Почекай, ти справді хочеш піти?']]) {
    const calm = await chrome.newPage(link({ ...c, dg: 0 }), { mobile: true });
    await calm.tap('.intro-heart-btn'); await calm.tap('Так'); await calm.waitText('Підемо гуляти?');
    await calm.tap('Подумаю');
    await calm.waitText(screen);
    await calm.close();
  }
});

await step('вузький екран: кнопка-втікачка не вилазить за край', async () => {
  for (const width of [320, 360, 390]) {
    const p = await chrome.newPage(link({ ...base, nl: 'Не цього разу, дякую' }), { mobile: true, width, height: 640 });
    await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.waitText('Підемо гуляти?');
    const out = [];
    for (let i = 0; i <= 7; i++) {
      await sleep(320);
      const r = await p.evaluate(`(() => { const r = document.querySelector('.dodge-no-btn').getBoundingClientRect(); return { l: r.left, r: r.right, t: document.querySelector('.dodge-no-btn').innerText }; })()`);
      if (r.l < 0 || r.r > width) out.push(`${width}px, стрибок ${i}: «${r.t}» ${r.l.toFixed(0)}…${r.r.toFixed(0)}`);
      if (i === 4) await p.shot(path.join(shots, `dodge-${width}.png`));
      await p.evaluate(`document.querySelector('.dodge-no-btn').click()`);
    }
    const scroll = await p.evaluate('document.documentElement.scrollWidth');
    assert.deepEqual(out, []);
    assert.ok(scroll <= width, `сторінка ширша за екран: ${scroll}`);
    await p.close();
  }
});

await step('без часу й дати немає хибних рядків', async () => {
  const p = await chrome.newPage(link({ ...base, st: [], dt: '', tm: '' }));
  await p.tap('.intro-heart-btn'); await p.tap('Так'); await p.tap('Звісно');
  await p.waitText('Надіслати відповідь');
  const text = await p.text();
  assert.ok(text.includes('Скоро'));
  assert.doesNotMatch(text, /18:30|календар/);
  await p.close();
});

await step('зіпсоване посилання: зрозуміле повідомлення замість конструктора', async () => {
  const p = await chrome.newPage(`${pages.base}?d=${encodeCompact(base).slice(0, 60)}`, { mobile: true });
  await p.waitText('Не вдалося відкрити запрошення');
  assert.equal(await p.evaluate('window.__seen.has("studio-layout")'), false);
  await p.shot(path.join(shots, '5-broken.png'));
  await p.tap('Створити своє запрошення');
  await p.waitText('Створи своє Telegram-запрошення');
  assert.equal(await p.evaluate('location.search'), '');
  await p.close();
});

const cardLink = (c, extra = '') => `${pages.base}card.html?d=${encodeCompact(c)}${extra}`;
const dusk = (p) => p.evaluate("getComputedStyle(document.querySelector('.card-dusk')).opacity");
await step('новорічна листівка: темне вікно, світло, слова', async () => {
  const gr = 'Олю, хай рік буде теплим 💛\n\nІ щоб <тихо> & спокійно!';
  const title = (page) => page.evaluate('document.querySelector(".card-sheet h1").innerText');
  const words = (page) => page.evaluate('document.querySelector(".card-words").innerText');
  const p = await chrome.newPage(cardLink({ r: 'Оля', gr }, '#tgWebAppVersion=8.0&tgWebAppPlatform=android'), { mobile: true });
  await p.waitText('Увімкни світло');
  await sleep(600);
  assert.equal((await p.text()).trim(), 'Увімкни світло', 'поки у вікні темно, не видно ні імені, ні слів');
  // Відʼємні затримки: сніг уже посеред екрана, а не чекає вгорі
  assert.ok(await p.evaluate(`[...document.querySelectorAll('.snow-bg span')].filter((f) => f.getBoundingClientRect().top > innerHeight / 3).length > 8`));
  await p.shot(path.join(shots, '21-dark-window.png'));
  // Світло вмикається дотиком будь-де, а не лише на кнопці
  await p.tapAt({ x: 60, y: 60 });
  await p.waitText('З Новим роком');
  await sleep(2600);
  assert.equal(await dusk(p), '0', 'світло горить');
  assert.match(await title(p), /^З Новим роком,\s+Олю!$/);
  assert.equal(await words(p), gr.replace('Олю, х', 'Х'), 'імʼя не повторюється');
  const shift = await p.evaluate(`(() => {
    const box = document.querySelector('.card-words');
    const line = document.createRange();
    line.selectNodeContents(box.firstChild);
    const [a, b] = [line, box].map((r) => r.getBoundingClientRect());
    return Math.abs(a.left + a.right - b.left - b.right) / 2;
  })()`);
  assert.ok(shift < 1, `смайлик зсунув слова з середини на ${shift} px`);
  await p.shot(path.join(shots, '22-greeting.png'));
  await p.tap('Ще раз');
  await p.waitText('Увімкни світло');
  assert.notEqual(await dusk(p), '0', 'знову темно');
  assert.deepEqual(p.logs, []);
  await p.close();

  // Без імені, з темним першим кадром і без руху, якщо людина його вимкнула
  const calm = await chrome.newPage(cardLink({ gr }), { mobile: true });
  await calm.waitText('Увімкни світло');
  assert.equal(await calm.evaluate('document.documentElement.dataset.theme'), 'card');
  const top = () => calm.evaluate(`document.querySelector('.snow-bg span').getBoundingClientRect().top`);
  await calm.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(200);
  const before = await top();
  await sleep(400);
  assert.equal(await top(), before, 'сніг завмер');
  await calm.tap('.card-switch');
  await calm.waitText('З Новим роком!');
  assert.equal(await dusk(calm), '0', 'світло без блимання');
  assert.equal(await words(calm), gr);
  await calm.close();
});

await step('старе посилання з #data= відкривається', async () => {
  const p = await chrome.newPage(`${pages.base}#data=${encodeCompact(base)}`);
  await p.waitText('Для: Оля');
  await p.close();
});

await step('telegram.org недоступний: запрошення все одно працює', async () => {
  const p = await chrome.newPage(link(base), { blocked: ['*telegram.org*', '*fonts.g*'] });
  await p.waitText('Для: Оля');
  await p.tap('.intro-heart-btn');
  await p.waitText('Я для тебе');
  await p.close();
});

await step('конструктор без сервера: поля, публікація, перегляд', async () => {
  const p = await chrome.newPage(pages.base);
  await p.waitText('Створи своє Telegram-запрошення');
  const setNth = async (n, v) => {
    await p.evaluate(`(() => { const el = document.querySelectorAll('.panel-card input')[${n}]; el.id = 'f${n}'; })()`);
    await p.fill(`#f${n}`, v);
  };
  await setNth(0, 'Марта'); await setNth(1, 'Іван');
  assert.doesNotMatch(await p.text(), /Кнопка відмови/);
  await p.evaluate('document.querySelector(".more summary").click()');
  await p.waitText('Кнопка відмови');
  await setNth(5, 'Авжеж'); await setNth(6, 'Не цього разу');
  assert.equal(await p.evaluate('document.querySelector("[role=switch]").getAttribute("aria-checked")'), 'true');
  await p.shot(path.join(shots, '6-constructor.png'));
  await p.tap('.step-tab:nth-child(2)');
  await p.waitText('Налаштуй екран запрошення');
  const media = await p.text();
  assert.ok(media.includes('Сайт працює без сервера'));
  assert.doesNotMatch(media, /Кружок|Записати|Обрати фото/);
  await p.shot(path.join(shots, '7-media.png'));
  await p.tap('Картинка');
  await p.fill('input[placeholder$="photo.jpg"]', 'http://photo.test/cat.jpg');
  await p.waitText('Посилання має починатися з https://');
  await p.fill('input[placeholder$="photo.jpg"]', 'https://photo.test/cat.jpg');
  await p.waitText('За цим посиланням немає картинки');
  assert.equal(await p.evaluate('!!document.querySelector(".iphone-screen .media-photo-img")'), false, 'замість зламаного фото — наліпка');
  await p.tap('.step-tab:nth-child(4)');
  await p.waitText('Твій username у Telegram');
  assert.doesNotMatch(await p.text(), /Chat ID/);
  await p.fill('input[placeholder="username"]', 'https://t.me/Ivan_Test');
  assert.equal(await p.evaluate('document.querySelector("input[placeholder=username]").value'), 'Ivan_Test');
  await p.fill('input[placeholder="Наприклад: Парк Шевченка"]', 'Кафе');
  await p.tap('Знайти на карті');
  const mapUrl = (place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
  assert.deepEqual(await p.evaluate('window.__opened'), [mapUrl('Кафе')]);
  await p.fill('input[placeholder="Наприклад: Парк Шевченка"]', 'Чай & кава');
  await p.shot(path.join(shots, '8-ticket-step.png'));
  await p.tap('Створити запрошення й отримати посилання');
  await p.waitText('Запрошення готове!');
  await sleep(300);
  await p.shot(path.join(shots, '9-modal.png'));
  const url = await readyLink(p);
  assert.equal(url.origin + url.pathname, pages.base);
  // Вбудований браузер, де Clipboard API закрито
  await p.evaluate(`navigator.clipboard.writeText = () => Promise.reject(new Error('заборонено'));
    document.execCommand = () => { window.__copied = document.activeElement.value; return true; }; window.__copied = ''`);
  assert.equal((await readyLink(p)).href, url.href);
  const invite = await decodeInvitePayloadAsync(url.searchParams.get('d'));
  assert.equal(invite.recipientName, 'Марта');
  assert.equal(invite.questionYesLabel, 'Авжеж');
  assert.equal(invite.questionNoLabel, 'Не цього разу');
  assert.equal(invite.senderUsername, 'Ivan_Test');
  assert.equal(invite.media.url, 'https://photo.test/cat.jpg');
  assert.equal(invite.ticket.locationUrl, mapUrl('Чай & кава'), 'карта йде за новою назвою');
  await p.tap('Відкрити');
  await p.waitText('Для: Марта');
  await p.tap('.intro-heart-btn'); await p.tap('Так');
  await p.waitText('Не цього разу');
  await p.tap('Назад до конструктора');
  await p.waitText('Створи своє Telegram-запрошення');
  await p.tap('Мої');
  await p.waitText('Відповідь прийде тобі звичайним повідомленням у Telegram');
  assert.doesNotMatch(await p.text(), /Оновити відповіді|сказала/);
  await p.shot(path.join(shots, '10-my.png'));
  assert.deepEqual(p.requests.filter((r) => /\/api\//.test(r)), []);
  assert.deepEqual(p.logs, []);
  await p.close();
});

await step('конструктор: смайлик сам, панель, готові варіанти, порядок, межа', async () => {
  const p = await chrome.newPage(pages.base, { mobile: true });
  await p.waitText('Створи своє Telegram-запрошення');
  await p.tap('Сходимо разом у кіно?');
  await p.tap('[aria-label="Додати смайлик: Головне питання"]');
  await p.tap('🎬');
  await p.waitFor('!document.querySelector("dialog")', 'панель закрилась');

  await p.tap('.step-tab:nth-child(2)');
  await p.tap('Картинка');
  await p.tap('Смайлик');
  await p.fill('dialog input', '🦔');
  await p.tap('.emoji-scroll button');
  await p.waitFor('document.querySelector(".iphone-screen .media-sticker").innerText === "🦔"', 'великий смайлик у превʼю');

  await p.tap('.step-tab:nth-child(3)');
  await p.waitText('Запропонуй план');
  const rows = (stage = 1) => p.evaluate(`[...document.querySelectorAll('.stage-card')[${stage - 1}].querySelectorAll('.option-row')].map((r) => r.querySelector('.emoji-btn').innerText + ' ' + r.querySelector('input').value)`);
  const first = '.option-row input';
  const chips = (block) => p.evaluate(`[...document.querySelectorAll('.preset-strip')].at(${block}).innerText`);

  await p.fill(first, 'Вареники з сиром');
  assert.equal((await rows())[0], '🥟 Вареники з сиром');
  await p.tap('.emoji-btn');
  await p.waitText('Смайлик для «Вареники з сиром»');
  assert.equal(await p.evaluate('document.querySelector(".emoji-fit .emoji-grid").innerText.replace(/\\s/g, "")'), '🥟🧀');
  assert.equal(await p.evaluate('document.querySelector(".emoji-tabs [aria-pressed=true]").title'), 'Їжа');
  await p.shot(path.join(shots, '11-picker.png'));
  await p.fill('dialog input', 'подарун');
  await p.tap('.emoji-scroll button');
  await p.waitFor('!document.querySelector("dialog")', 'панель закрилась');
  await p.fill(first, 'Суп');
  assert.equal((await rows())[0], '🎁 Суп', 'обраний вручну смайлик лишається');

  await p.tap('.emoji-btn');
  await p.waitFor('document.querySelector("dialog")?.open', 'панель відкрилась');
  await p.tapAt({ x: 195, y: 20 });
  await p.waitFor('!document.querySelector("dialog")', 'дотик повз панель її закриває');

  await p.tap('Тако');
  assert.equal((await rows()).at(-1), '🌮 Тако');
  assert.doesNotMatch(await chips(0), /Тако/);
  await p.tap('.stage-card .preset-chip:last-child');
  await p.s('Input.insertText', { text: 'Плов' });
  assert.equal((await rows()).at(-1), '🥘 Плов', 'порожній рядок одразу з курсором');
  await p.tap('Рамен'); await p.tap('Салат');
  await p.waitText('Це максимум: 8 варіантів');
  assert.equal((await rows()).length, 8);
  await p.waitFor('document.querySelectorAll(".iphone-screen .dense .plan-option-btn").length === 8', 'вісім варіантів у превʼю');
  await p.tap('[aria-label="Змінити порядок варіантів"]');
  await p.tap('[aria-label="Вниз"]');
  assert.deepEqual((await rows()).slice(0, 2), ['🍔 Бургери', '🎁 Суп']);
  await p.shot(path.join(shots, '12-stage.png'));
  await p.tap('[aria-label="Змінити порядок варіантів"]');
  await p.tap('[aria-label="Видалити варіант"]');
  assert.equal((await rows()).length, 7);

  await p.tap('Фільм');
  assert.deepEqual(await rows(3), ['😂 Комедія', '💘 Романтика', '🐉 Фентезі', '🧸 Мультфільм']);
  assert.doesNotMatch(await chips(-1), /Фільм/);
  await p.tap('Обрати кілька');
  await p.waitFor(`document.querySelector('.iphone-screen .viewer-sub')?.innerText === 'Можна обрати кілька'`, 'дозвіл видно у превʼю');
  await p.tap('Вписати своє');
  await p.tap('Свій етап');
  await p.s('Input.insertText', { text: 'Що взяти?' });
  await p.waitFor('document.querySelector(".iphone-screen .viewer-title").innerText === "Що взяти?"', 'назва одразу у превʼю');
  assert.match(await p.evaluate('document.querySelector(".iphone-screen .plan-options").innerText'), /Варіант/);

  await p.tap('.step-tab:nth-child(4)');
  await p.fill('input[placeholder="Наприклад: Парк Шевченка"]', 'Котокафе');
  assert.equal(await p.evaluate('document.querySelector(".place-row .emoji-btn").innerText'), '🐱');
  await p.tap('Ще дата на вибір'); await p.tap('Ще дата на вибір'); await p.tap('Ще дата на вибір');
  await p.waitFor(`document.querySelector('.iphone-screen .viewer-title')?.innerText === 'Коли тобі зручно?'`, 'вибір дати у превʼю');
  assert.doesNotMatch(await p.text(), /Ще дата на вибір/, 'разом чотири дати');
  await p.tap('[aria-label="Прибрати дату"]');
  await p.shot(path.join(shots, '19-dates.png'));
  await p.tap('Створити запрошення й отримати посилання');
  await p.waitText('Запрошення готове!');
  const invite = await decodeInvitePayloadAsync((await readyLink(p)).searchParams.get('d'));
  assert.equal(invite.questionText, 'Сходимо разом у кіно? 🎬');
  assert.equal(invite.media.preset, '🦔');
  assert.deepEqual([invite.ticket.locationEmoji, invite.ticket.location], ['🐱', 'Котокафе']);
  assert.deepEqual(invite.stages.map((s) => [s.title, s.options.length]),
    [['Що будемо їсти?', 7], ['Що зробимо після?', 3], ['Що будемо дивитись?', 4], ['Що взяти?', 2]]);
  assert.deepEqual(invite.stages.map((s) => [s.multiple, s.own]), [[false, true], [false, true], [true, false], [false, true]]);
  const day = (n) => new Date(Date.parse(invite.ticket.date) + n * 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual([invite.ticket.extraDates, invite.ticket.otherDay], [[day(2), day(3)], true]);
  assert.deepEqual(p.logs, []);
  await p.close();
});

await step('чернетка переживає перезавантаження, «Повернути» вертає видалене', async () => {
  const p = await chrome.newPage(pages.base, { mobile: true });
  await p.waitText('Створи своє Telegram-запрошення');
  const draft = () => p.evaluate(`JSON.parse(localStorage.getItem('tg_date_invite_draft_v1'))`);
  const place = 'input[placeholder="Наприклад: Парк Шевченка"]';
  await p.fill('.panel-card input', 'Марта');
  await p.tap('Кіновечір');
  assert.equal((await draft()).ticket.title, 'Кіновечір');
  await p.tap('Повернути');
  assert.deepEqual([(await draft()).ticket.title, (await draft()).recipientName], ['Побачення', 'Марта']);

  await p.tap('.step-tab:nth-child(4)');
  await p.fill(place, 'Котокафе');
  await p.tap('.step-tab:nth-child(1)');
  await p.tap('Кава й парк');
  await p.evaluate('location.reload()');
  await p.waitFor('window.performance.getEntriesByType("navigation")[0].type === "reload" && !!document.querySelector(".step-tab")', 'перезавантаження');
  assert.equal(await p.evaluate('document.querySelector(".panel-card input").value'), 'Марта');
  await p.tap('.step-tab:nth-child(4)');
  assert.equal(await p.evaluate(`document.querySelector('${place}').value`), 'Котокафе', 'шаблон не чіпає своє місце');

  await p.tap('.step-tab:nth-child(3)');
  const before = (await draft()).stages;
  await p.tap('[aria-label="Видалити варіант"]');
  assert.equal((await draft()).stages[0].options.length, before[0].options.length - 1);
  await p.tap('Повернути');
  await p.tap('[aria-label="Видалити етап"]');
  assert.equal((await draft()).stages.length, before.length - 1);
  await p.shot(path.join(shots, '13-undo.png'));
  await p.tap('Повернути');
  assert.deepEqual((await draft()).stages, before);

  await p.tap('.step-tab:nth-child(4)');
  await p.tap('Створити запрошення й отримати посилання');
  await p.waitText('Запрошення готове!');
  await p.tap('.modal-close');
  await p.evaluate(`document.querySelectorAll('.nav-pill')[1].click()`);
  await p.tap('[aria-label="Видалити запрошення"]');
  await p.waitText('Поки що немає запрошень');
  await p.tap('Повернути');
  await p.waitText('Копіювати посилання');

  await p.evaluate(`document.querySelectorAll('.nav-pill')[0].click()`);
  await p.tap('Почати спочатку');
  assert.deepEqual([(await draft()).recipientName, (await draft()).ticket.title], ['', 'Побачення']);
  await p.evaluate(`document.querySelectorAll('.nav-pill')[1].click()`);
  await p.tap('Змінити копію');
  assert.equal(await p.evaluate('document.querySelector(".panel-card input").value'), 'Марта');
  await p.tap('Повернути');
  assert.equal(await p.evaluate('document.querySelector(".panel-card input").value'), '');
  assert.deepEqual(p.logs, []);
  await p.close();
});

await step('?edit= з бота відкриває конструктор із готовим запрошенням', async () => {
  const p = await chrome.newPage(`${pages.base}?u=ivan_test&edit=${encodeCompact(base)}`, { mobile: true });
  await p.waitText('Відкрито копію для змін');
  const recipient = () => p.evaluate('document.querySelector(".panel-card input").value');
  assert.equal(await recipient(), 'Оля');
  assert.equal(await p.evaluate('location.search'), '?u=ivan_test');
  await p.fill('.panel-card input', 'Марта');
  await p.evaluate('location.reload()');
  await p.waitFor('window.performance.getEntriesByType("navigation")[0].type === "reload" && !!document.querySelector(".step-tab")', 'перезавантаження');
  assert.equal(await recipient(), 'Марта', 'правки не губляться');
  await p.close();

  const broken = await chrome.newPage(`${pages.base}?edit=zAAAA`, { mobile: true });
  await broken.waitText('Не вдалося відкрити запрошення');
  await broken.close();
});

const tgStub = `window.__events = []; window.TelegramWebviewProxy = { postEvent: (t, d) => window.__events.push([t, d]) };`;
await step('конструктор із клавіатури бота: посилання йде в чат', async () => {
  const p = await chrome.newPage(`${pages.base}?u=ivan_test#tgWebAppVersion=8.0&tgWebAppPlatform=tdesktop`, { init: tgStub });
  await p.waitText('Створи своє Telegram-запрошення');
  await p.tap('.step-tab:nth-child(4)');
  await p.waitText('Твій username у Telegram');
  assert.equal(await p.evaluate('document.querySelector("input[placeholder=username]").value'), 'ivan_test');
  await p.tap('Створити запрошення й отримати посилання');
  const sent = await p.waitFor('window.__events.find(([t]) => t === "web_app_data_send")');
  assert.ok(await p.evaluate(`window.__events.some(([t, d]) => t === 'web_app_setup_swipe_behavior' && d.includes('false'))`), 'сайт не згортається свайпом');
  const { url } = JSON.parse(JSON.parse(sent[1]).data);
  const invite = await decodeInvitePayloadAsync(new URL(url).searchParams.get('d'));
  assert.equal(invite.senderUsername, 'ivan_test');
  await p.close();
});

await step('конструктор із меню бота: даних у чат не шле, показує посилання', async () => {
  const user = encodeURIComponent(encodeURIComponent(JSON.stringify({ id: 7, first_name: 'Іван', username: 'ivan_menu' })));
  const p = await chrome.newPage(`${pages.base}#tgWebAppData=user%3D${user}%26hash%3Dabc&tgWebAppVersion=8.0&tgWebAppPlatform=android`, { init: tgStub });
  await p.waitText('Створи своє Telegram-запрошення');
  assert.equal(await p.evaluate('document.querySelectorAll(".panel-card input")[1].value'), 'Іван');
  await p.tap('.step-tab:nth-child(4)');
  await p.tap('Створити запрошення й отримати посилання');
  await p.waitText('Запрошення готове!');
  assert.equal(await p.evaluate('window.__events.some(([t]) => t === "web_app_data_send")'), false);
  assert.equal((await decodeInvitePayloadAsync((await readyLink(p)).searchParams.get('d'))).senderUsername, 'ivan_menu');
  await p.close();
});

// Елемент стирчить за край екрана або своєї картки. Обрізане навмисно (overflow: hidden) не рахуємо
const overflow = (width) => `(() => {
  const name = (e) => (e.className?.baseVal ?? e.className ?? '').toString().trim().split(/\\s+/).join('.') || e.tagName.toLowerCase();
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible' && !p.matches('body > #root > * .viewer-inner, .viewer-inner:not(.preview-mode), .viewer-fullscreen')) return true; return false; };
  const out = new Set();
  for (const e of document.querySelectorAll('#root *')) {
    if (!e.getClientRects().length || clipped(e) || e.closest('svg')) continue;
    const r = e.getBoundingClientRect();
    if (e.matches('.btn, .step-tab, .seg-btn, .jump-pill, .nav-pill') && e.scrollWidth > e.clientWidth + 1) out.add('обрізаний напис: «' + e.innerText.trim() + '»');
    if (e.matches('.plan-check, .plan-emoji, .icon-btn, .modal-close') && Math.abs(r.width - r.height) > 1) out.add('сплюснуте .' + name(e) + ' ' + r.width.toFixed(0) + '×' + r.height.toFixed(0));
    if (r.right > ${width} + 0.5 || r.left < -0.5) out.add('екран: .' + name(e) + ' ' + r.left.toFixed(0) + '…' + r.right.toFixed(0));
    const card = e.parentElement.closest('.panel-card, .skin-card, .btn, .modal-card, .step-tab, .seg-btn, .preset-img-btn');
    // Диски крутяться: рамка повернутого кола більша за саме коло
    if (card && r.width && getComputedStyle(e).position !== 'absolute' && !e.matches('.vinyl-disc, .cd-disc')) {
      const c = card.getBoundingClientRect();
      if (r.right > c.right + 0.5 || r.left < c.left - 0.5) out.add('картка .' + name(card) + ': .' + name(e) + ' на ' + Math.max(r.right - c.right, c.left - r.left).toFixed(0) + 'px');
    }
  }
  if (document.documentElement.scrollWidth > ${width}) out.add('сторінка ' + document.documentElement.scrollWidth + 'px');
  return [...out].slice(0, 6);
})()`;

const long = {
  ...base, r: 'Олександра-Катерина', q: 'Підеш зі мною на романтичну вечерю?', th: 'rose', nl: 'Не цього разу, дякую',
  dt: '2099-01-05', ds: ['2099-01-07', '2099-01-08', '2099-01-09'], od: 1,
  st: [['Що будемо їсти цього чудового вечора?', [['🧀', 'Сирна тарілка'], ['🍓', 'Полуниця й солодощі'], ['🍿', 'Карамельний попкорн']], 3],
    ['Чим займемось після вечері?', [['🚶', 'Вечірня прогулянка містом'], ['🎬', 'Кіно'], ['🍰', 'Десерт і кава'], ['🎲', 'Настолки'], ['🎳', 'Боулінг'], ['⛸️', 'Ковзанка'], ['🎤', 'Караоке'], ['🖼️', 'Виставка']], 2]],
  ti: 'Побачення за кавою', lo: 'Затишний ресторанчик на Подолі', le: '🕯️', lu: 'maps.example/x',
};
for (const width of [320, 360, 390]) {
  await step(`вузький екран ${width}: усе влазить`, async () => {
    const found = [];
    const check = async (p, where) => {
      await sleep(650);
      const r = await p.evaluate(overflow(width));
      if (r.length) found.push(`${width}px, ${where}: ${r.join(' | ')}`);
    };
    const p = await chrome.newPage(pages.base, { mobile: true, width, height: 800 });
    await p.waitFor(`!!document.querySelector('.step-tab')`);
    for (let i = 1; i <= 4; i++) {
      await p.evaluate(`document.querySelector('.step-tab:nth-child(${i})').click()`);
      await p.evaluate(`document.querySelectorAll('details').forEach((el) => { el.open = true; })`);
      if (i === 4) for (let n = 0; n < 3; n++) await p.tap('Ще дата на вибір');
      await check(p, `крок ${i}`);
      if (i !== 2) continue;
      const tabs = await p.evaluate(`document.querySelectorAll('.seg-btn').length`);
      for (let t = 0; t < tabs; t++) {
        await p.evaluate(`document.querySelectorAll('.seg-btn')[${t}].click()`);
        await check(p, `крок 2, вкладка ${t + 1}`);
      }
    }
    // Панель смайликів на варіанті з довгою назвою
    await p.evaluate(`document.querySelector('.step-tab:nth-child(3)').click()`);
    await p.fill('.option-row input', 'Карамельний попкорн і ще щось дуже довге');
    await p.tap('.emoji-btn');
    await check(p, 'панель смайликів');
    await p.shot(path.join(shots, `picker-${width}.png`));
    await p.tap('.emoji-sheet [aria-label="Закрити"]');
    await p.waitFor('!document.querySelector("dialog")', 'панель закрилась');
    await p.tap('.step-tab:nth-child(4)');
    await p.tap('.panel-card .btn-primary');
    await p.waitText('Запрошення готове!');
    await check(p, 'запрошення готове');
    await p.shot(path.join(shots, `ready-${width}.png`));
    await p.evaluate(`document.querySelector('.modal-close').click()`);
    await p.evaluate(`document.querySelectorAll('.nav-pill')[1].click()`);
    await check(p, '«Мої»');
    await p.close();

    const v = await chrome.newPage(link(long), { mobile: true, width, height: 740 });
    await v.waitFor(`!!document.querySelector('.intro-heart-btn')`, 'серце');
    await check(v, 'серце');
    await v.tap('.intro-heart-btn'); await v.waitText('Так'); await check(v, 'картка');
    await v.tap('Так'); await v.waitText('романтичну'); await check(v, 'питання');
    for (let i = 0; i < 3; i++) { await v.tap('.dodge-no-btn'); await sleep(300); }
    await check(v, 'питання з іншим часом');
    await v.tap('Інший день або час'); await v.waitText('Хочу, але краще'); await check(v, 'інший час');
    await v.shot(path.join(shots, `other-${width}.png`));
    await v.tap('Назад');
    await v.tap('Звісно'); await v.waitText('Коли тобі зручно?'); await check(v, 'вибір дати');
    await v.shot(path.join(shots, `date-${width}.png`));
    await v.tap('пʼятниця'); await v.waitText('чудового');
    await v.tap('Полуниця'); await v.fill('.guest-field input', 'Щось дуже довге, що людина вписала сама'); await check(v, 'етап');
    await v.shot(path.join(shots, `several-${width}.png`));
    await v.tap('Далі'); await v.waitText('Чим займемось'); await check(v, 'етап із 8 варіантів');
    await v.shot(path.join(shots, `dense-${width}.png`));
    await v.tap('Кіно'); await v.waitFor(`!!document.querySelector('.ticket-actions')`, 'квиток'); await sleep(1500);
    await v.tap('Додати в календар'); await v.tap('Apple / .ics'); await v.waitText('Файл не зʼявився?');
    await check(v, 'квиток');
    await v.shot(path.join(shots, `ticket-${width}.png`));
    await v.close();

    // Найдовші слова, які приймає бот, ще й без жодного пробілу посередині
    const gr = `Олександра-Катерина, ${'нехай усе буде добре. '.repeat(23)}\n${'довго'.repeat(14)}`;
    const c = await chrome.newPage(cardLink({ r: 'Олександра-Катерина', gr }), { mobile: true, width, height: 740 });
    await c.waitText('Увімкни світло'); await check(c, 'темне вікно');
    await c.tap('.card-switch'); await c.waitText('З Новим роком'); await sleep(1800); await check(c, 'листівка');
    await c.shot(path.join(shots, `card-${width}.png`));
    await c.tap('Ще раз'); await c.waitText('Увімкни світло');
    await c.close();
    assert.deepEqual(found, []);
  });
}

await chrome.close();
pages.server.close();
console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nУсе гаразд', `\nЗнімки екрана: ${shots}`);
process.exit(failed ? 1 : 0);

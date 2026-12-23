import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import zlib from 'node:zlib';
import { futureDateIso } from '../src/lib/defaults.ts';
import { formatTicketDate } from '../src/lib/id.ts';

const STATE_PATH = path.join(import.meta.dirname, '.state.json');

try {
  process.loadEnvFile(path.join(import.meta.dirname, '..', '.env'));
} catch {
  // Без .env змінні можуть прийти з оточення; відсутній токен перевіряє main()
}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = (process.env.APP_URL || 'https://savok132.github.io/tg-date-invite').replace(/\/$/, '');
const NEW_INVITE_LABEL = '✨ Нове запрошення в боті';

// ---------- Дані запрошення (той самий компактний формат, що в src/lib/codec.ts) ----------

const QUESTIONS = [
  'Ти підеш зі мною на побачення?',
  'Підемо на романтичну вечерю?',
  'Вирвемося на каву й прогулянку?',
];

const STAGE1_PRESETS = {
  classic: ['Що будемо їсти?', [['🍕', 'Піца'], ['🍔', 'Бургери'], ['🍝', 'Паста'], ['🍣', 'Суші']]],
  dinner: ['Що будемо їсти?', [['🍝', 'Паста'], ['🍕', 'Піца'], ['🍷', 'Вино й закуски']]],
  coffee: ['Що візьмемо із собою?', [['☕', 'Лате'], ['🍵', 'Матча'], ['🍫', 'Какао']]],
  cinema: ['Які снеки взяти?', [['🍿', 'Попкорн'], ['🍕', 'Піца'], ['🍓', 'Солодощі']]],
};

const STAGE2_PRESETS = {
  walk: ['Що зробимо після?', [['🌙', 'Прогулянка'], ['🎬', 'Кіно'], ['☕', 'Десерт і кава']]],
  cinema: ['Що будемо дивитись?', [['💘', 'Ромком'], ['🍿', 'Трилер'], ['🌙', 'Аніме']]],
  route: ['Куди підемо?', [['🌳', 'У парк'], ['🌅', 'На набережну'], ['🎨', 'На виставку']]],
};

const THEME_LABELS = {
  rose: '🌸 Рожевий',
  peach: '🍑 Персиковий',
  lavender: '💜 Лавандовий',
  cream: '🤍 Кремовий',
};

const MEDIA_OPTIONS = {
  vinyl: { label: '🎙️ Вініл', mt: 'voice', at: 'vinyl' },
  cd: { label: '💿 CD-диск', mt: 'voice', at: 'cd' },
  cassette: { label: '📼 Касета', mt: 'voice', at: 'cassette' },
  cats: { label: '🐱 Котики', mt: 'image', mp: 'cats' },
  hearts: { label: '💌 Листівка', mt: 'image', mp: 'couple-hearts' },
  cinema: { label: '🎬 Кіно', mt: 'image', mp: 'cinema' },
  coffee: { label: '☕ Кава', mt: 'image', mp: 'coffee' },
};

// `days` — через скільки днів побачення: дату рахуємо в момент натискання, а не під час запуску бота.
// `ti` стоїть і після «твій квиток на», і окремо в календарі, тож має годитися для обох місць
const QUICK_TEMPLATES = {
  dinner: {
    days: 2,
    ti: 'Романтичний вечір',
    q: 'Підеш зі мною на романтичну вечерю?',
    th: 'rose',
    mt: 'voice',
    at: 'vinyl',
    st: [STAGE1_PRESETS.dinner, STAGE2_PRESETS.walk],
    tm: '19:30',
    lo: 'Затишний ресторанчик',
    le: '🕯️',
    no: 'Столик уже чекає на нас!',
  },
  coffee: {
    days: 1,
    ti: 'Побачення за кавою',
    q: 'Вирвемося на каву й прогулянку вдвох?',
    th: 'peach',
    mt: 'image',
    mp: 'coffee',
    st: [STAGE1_PRESETS.coffee, STAGE2_PRESETS.route],
    tm: '16:00',
    lo: 'Улюблена кавʼярня',
    le: '☕',
    no: 'Теплі розмови гарантовані!',
  },
  cinema: {
    days: 3,
    ti: 'Кіновечір',
    q: 'Влаштуємо затишний кіновечір удвох?',
    th: 'lavender',
    mt: 'image',
    mp: 'cinema',
    st: [STAGE2_PRESETS.cinema, STAGE1_PRESETS.cinema],
    tm: '20:00',
    lo: 'Найкращі місця в залі',
    le: '🎬',
    no: 'Попкорн і плед — з мене!',
  },
};

function newDraft(user) {
  return {
    u: user?.username || '',
    s: user?.first_name || '',
    q: QUESTIONS[0],
    ti: 'Побачення',
    th: 'rose',
    dg: 1,
    mt: 'voice',
    at: 'vinyl',
    al: 'Для тебе',
    mp: 'cats',
    st: [],
    dt: futureDateIso(2),
    tm: '18:30',
    lo: 'Парк у центрі',
    le: '🌳',
    no: 'Візьми гарний настрій — решту я беру на себе!',
  };
}

export function encodeCompact(compact) {
  const raw = Buffer.from(JSON.stringify(compact));
  const deflated = zlib.deflateRawSync(raw, { level: 9 });
  return deflated.length < raw.length
    ? `z${deflated.toString('base64url')}`
    : `j${raw.toString('base64url')}`;
}

/** Дані від вебконструктора. Беремо з них лише вміст ?d=, а саме посилання бот збирає сам */
function parseWebAppData(raw) {
  try {
    const encoded = new URL(JSON.parse(raw).url).searchParams.get('d');
    const body = Buffer.from(encoded.slice(1), 'base64url');
    const compact = JSON.parse(encoded[0] === 'z' ? zlib.inflateRawSync(body) : body);
    return typeof compact === 'object' ? compact : null;
  } catch {
    return null;
  }
}

// ---------- Розбір того, що пише людина ----------

/** Обрізає за символами, щоб не розрізати емодзі навпіл */
const cut = (text, max) => [...text].slice(0, max).join('');

/** 25.12, 25.12.2026, 25.12.26 або 2026-12-25 → ISO; null — такої дати немає або вона вже минула */
export function parseDate(raw) {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const eu = s.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/);
  if (!iso && !eu) return null;
  const today = futureDateIso(0);
  const thisYear = Number(today.slice(0, 4));
  const [year, month, day] = iso ? iso.slice(1) : [eu[3]?.padStart(4, '20'), eu[2], eu[1]];
  // Без року — найближча така дата
  for (const y of year ? [year] : [thisYear, thisYear + 1]) {
    const date = `${y}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    // 31.02 Date мовчки переносить на березень, тому звіряємо результат із введеним
    const real = new Date(Date.UTC(y, month - 1, day)).toISOString().slice(0, 10);
    if (real === date && date >= today) return date;
  }
  return null;
}

/** 9:05 або 9.05 → 09:05; null — такого часу не буває */
export function parseTime(raw) {
  const m = raw.trim().match(/^([01]?\d|2[0-3])[:.]([0-5]\d)$/);
  return m && `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** «🍕 Піца» → ['🍕', 'Піца']; без емодзі на початку беремо запасний */
export function splitEmoji(raw, fallback) {
  const text = raw.trim();
  const m = text.match(/^(\p{RGI_Emoji}|\p{Extended_Pictographic}\uFE0F?)\s*(.+)$/sv);
  return m ? [m[1], m[2]] : [fallback, text];
}

export function parseCustomOptions(raw) {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((item) => splitEmoji(cut(item, 40), '✨'));
}

/** 2026-12-26 → 26.12 */
const dayMonth = (iso) => iso.slice(5).split('-').reverse().join('.');

// ---------- Telegram ----------

const log = (...args) => console.log(new Date().toLocaleTimeString(), ...args);

const btn = (text, callback_data) => ({ text, callback_data });

const escapeHtml = (raw) =>
  String(raw ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function tgCall(method, payload = {}, timeoutMs = 15_000, retries = 1) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json();
    if (!data.ok) log(`[TG ${method}]`, data.description || 'error');
    return data;
  } catch (err) {
    log(`[TG ${method}]`, err.message);
    if (!retries) return { ok: false };
    // Без повтору людина не побачила б наступного питання, і її відповідь записалася б не туди
    await sleep(1000);
    return tgCall(method, payload, timeoutMs, retries - 1);
  }
}

const say = (chatId, text, extra) =>
  tgCall('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text, ...extra });

async function sendMainMenu(chatId, user) {
  await say(
    chatId,
    [
      '💌 <b>Привіт!</b>',
      '',
      'Створюй запрошення прямо тут, у боті, <b>або</b> у вебконструкторі.',
      '',
      '<i>Кнопка «🎨 Вебконструктор» унизу сама надсилає готове посилання в цей чат.</i>',
      '',
      `Твій Chat ID: <code>${chatId}</code>`,
    ].join('\n'),
    {
      reply_markup: {
        inline_keyboard: [
          [btn('✨ Створити запрошення в боті', 'wiz:start')],
          [btn('🍝 Вечеря', 'tpl:dinner'), btn('☕ Кава', 'tpl:coffee'), btn('🎬 Кіно', 'tpl:cinema')],
          [{ text: '🎨 Відкрити вебконструктор', web_app: { url: APP_URL } }],
        ],
      },
    },
  );

  // Лише з кнопки клавіатури працює sendData() назад у бота. Користувача Telegram туди
  // не передає (initData порожній), тому username для прямої відповіді додаємо в адресу.
  const url = user?.username ? `${APP_URL}/?u=${user.username}` : APP_URL;
  await say(chatId, '👇 Кнопка швидкого запуску конструктора:', {
    reply_markup: {
      keyboard: [[{ text: '🎨 Вебконструктор', web_app: { url } }], [{ text: NEW_INVITE_LABEL }]],
      resize_keyboard: true,
      is_persistent: true,
    },
  });
}

/** Крок майстра → [текст, кнопки] */
const PROMPTS = {
  recipient: () => [
    '<b>Крок 1/10 · Кого запрошуєш?</b>\nНапиши імʼя (наприклад: <i>Оля</i>) або натисни «Пропустити».',
    [[btn('Пропустити ⏭️', 'skip:recipient')]],
  ],
  sender: ({ s }) => [
    '<b>Крок 2/10 · Від кого запрошення?</b>\nНапиши своє імʼя або натисни кнопку нижче.',
    [[...(s ? [btn(`Я: ${s}`, 'skip:sender_keep')] : []), btn('Без підпису ⏭️', 'skip:sender_empty')]],
  ],
  question: () => [
    '<b>Крок 3/10 · Головне питання</b>\nОбери варіант або напиши своє питання.',
    QUESTIONS.map((question, i) => [btn(question, `q:${i}`)]),
  ],
  media: () => [
    '<b>Крок 4/10 · Екран запрошення</b>\nОбери анімацію чи картинку або надішли пряме посилання на фото (<code>https://…</code>).',
    [['vinyl', 'cd', 'cassette'], ['cats', 'hearts'], ['cinema', 'coffee']].map((row) =>
      row.map((key) => btn(MEDIA_OPTIONS[key].label, `med:${key}`)),
    ),
  ],
  stage1: () => [
    '<b>Крок 5/10 · Етап 1 (Їжа / вибір)</b>\nОбери готовий набір або напиши свої варіанти через кому (до 5 штук), наприклад:\n<code>🍕 Піца, 🍣 Суші, 🍝 Паста</code>',
    [
      [btn('🍕 Піца / Бургери / Паста / Суші', 's1:classic')],
      [btn('🍝 Вечеря', 's1:dinner'), btn('☕ Кава', 's1:coffee'), btn('🍿 Снеки', 's1:cinema')],
    ],
  ],
  stage2: () => [
    '<b>Крок 6/10 · Етап 2 (Продовження)</b>\nОбери набір, напиши свої варіанти через кому або пропусти.',
    [
      [btn('🌙 Прогулянка / Кіно / Десерт', 's2:walk')],
      [btn('💘 Жанр кіно', 's2:cinema'), btn('🌳 Маршрут', 's2:route')],
      [btn('Без другого етапу ⏭️', 's2:none')],
    ],
  ],
  date: () => [
    `<b>Крок 7/10 · Дата побачення</b>\nНатисни кнопку або напиши дату (наприклад: <code>${dayMonth(futureDateIso(4))}</code>).`,
    [
      ['Сьогодні', 'Завтра'].map((label, days) => {
        const iso = futureDateIso(days);
        return btn(`${label} (${dayMonth(iso)})`, `dt:${iso}`);
      }),
      ...[2, 3].map((days) => {
        const iso = futureDateIso(days);
        return [btn(formatTicketDate(iso), `dt:${iso}`)];
      }),
    ],
  ],
  time: () => [
    '<b>Крок 8/10 · Час зустрічі</b>\nНатисни кнопку або напиши час (наприклад: <code>19:15</code>).',
    [['16:00', '18:00', '18:30'], ['19:30', '20:00', '21:00']].map((row) =>
      row.map((tm) => btn(tm, `tm:${tm}`)),
    ),
  ],
  location: () => [
    '<b>Крок 9/10 · Місце зустрічі</b>\nНапиши, де зустрічаєтесь (наприклад: <i>☕ Кавʼярня на розі</i> або <i>Італійський ресторан</i>).',
    [[btn('🌳 Парк у центрі', 'loc:park')]],
  ],
  theme: () => [
    '<b>Крок 10/10 · Оформлення</b>\nОбери колір:',
    [['rose', 'peach'], ['lavender', 'cream']].map((row) =>
      row.map((key) => btn(THEME_LABELS[key], `th:${key}`)),
    ),
  ],
  dodge: () => [
    '<b>І останнє</b>\nЗробити так, щоб кнопка <b>«Подумаю» тікала</b> від курсора й пальця? 😉',
    [[btn('Так, нехай тікає! 😉', 'dg:1'), btn('Ні, звичайна', 'dg:0')]],
  ],
};

function sendStepPrompt(chatId, session) {
  const [text, inline_keyboard] = PROMPTS[session.step](session.draft);
  return say(chatId, text, { reply_markup: { inline_keyboard } });
}

function startWizard(state, chatId, user) {
  state.sessions[chatId] = { step: 'recipient', draft: newDraft(user) };
  return sendStepPrompt(chatId, state.sessions[chatId]);
}

async function sendFinishedInvite(chatId, compact) {
  // ?d=, а не #hash: Telegram web_app перезаписує хеш своїм #tgWebAppData=...
  const webUrl = `${APP_URL}/?d=${encodeCompact(compact)}`;
  const shareText = encodeURIComponent('Маю для тебе особливе запрошення 💌');
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(webUrl)}&text=${shareText}`;
  const when = [compact.dt && formatTicketDate(compact.dt), compact.tm].filter(Boolean).join(', ');

  const sent = await say(
    chatId,
    [
      '🎉 <b>Запрошення готове!</b>',
      '',
      compact.r ? `Для: <b>${escapeHtml(compact.r)}</b>` : null,
      `Питання: <i>${escapeHtml(compact.q)}</i>`,
      when ? `📅 Коли: <b>${escapeHtml(when)}</b>` : null,
      compact.lo ? `📍 Місце: ${escapeHtml(compact.le)} <b>${escapeHtml(compact.lo)}</b>` : null,
      `🎨 Колір: ${escapeHtml(THEME_LABELS[compact.th] ?? compact.th)}`,
      `🏃 Кнопка «${escapeHtml(compact.nl || 'Подумаю')}»: ${compact.dg ? 'тікає 😉' : 'звичайна'}`,
      '',
      `<a href="${webUrl}">Відкрити запрошення 💌</a>`,
      `<code>${webUrl}</code>`,
      '',
      '<i>Свій вибір людина надішле тобі сама — кнопкою на квитку в кінці запрошення.</i>',
    ]
      .filter((line) => line !== null)
      .join('\n'),
    {
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: '💌 Відкрити запрошення прямо тут', web_app: { url: webUrl } }],
          [{ text: '📤 Надіслати в чат Telegram', url: shareUrl }],
          [btn('✨ Створити ще одне', 'wiz:start')],
        ],
      },
    },
  );
  // Якщо Telegram не прийняв оформлене повідомлення, віддаємо хоча б саме посилання
  return sent.ok ? sent : tgCall('sendMessage', { chat_id: chatId, text: webUrl });
}

/** Чернетку видаляємо лише після вдалої відправки: збій мережі не має зʼїсти зібране запрошення */
async function finishWizard(state, chatId, compact) {
  const sent = await sendFinishedInvite(chatId, compact);
  if (sent.ok) delete state.sessions[chatId];
}

export async function handleCallback(state, cq) {
  const chat = cq.message?.chat;
  // Кнопки web_app Telegram дозволяє лише в особистому чаті
  if (chat?.type !== 'private') return;
  await tgCall('answerCallbackQuery', { callback_query_id: cq.id });

  const [, key, value] = (cq.data || '').match(/^(\w+):(.+)$/) ?? [];

  if (key === 'tpl' && QUICK_TEMPLATES[value]) {
    const { days, ...template } = QUICK_TEMPLATES[value];
    return finishWizard(state, chat.id, { ...newDraft(cq.from), ...template, dt: futureDateIso(days) });
  }

  const session = state.sessions[chat.id];
  if (key === 'wiz' || !session) return startWizard(state, chat.id, cq.from);
  const { draft } = session;

  switch (key) {
    case 'skip':
      if (value === 'recipient') draft.r = '';
      if (value === 'sender_empty') draft.s = '';
      session.step = value === 'recipient' ? 'sender' : 'question';
      break;
    case 'q':
      draft.q = QUESTIONS[value];
      session.step = 'media';
      break;
    case 'med': {
      const { mt, at = draft.at, mp = draft.mp } = MEDIA_OPTIONS[value];
      Object.assign(draft, { mt, at, mp, mu: undefined });
      session.step = 'stage1';
      break;
    }
    case 's1':
      draft.st = [STAGE1_PRESETS[value]];
      session.step = 'stage2';
      break;
    case 's2':
      draft.st = [...draft.st.slice(0, 1), ...(value === 'none' ? [] : [STAGE2_PRESETS[value]])];
      session.step = 'date';
      break;
    case 'dt': {
      // Кнопку могли натиснути через кілька днів, коли її дата вже минула
      const date = parseDate(value);
      if (date) draft.dt = date;
      else await say(chat.id, 'Ця дата вже минула, обери нову.');
      session.step = date ? 'time' : 'date';
      break;
    }
    case 'tm':
      draft.tm = value;
      session.step = 'location';
      break;
    case 'loc':
      Object.assign(draft, { lo: 'Парк у центрі', le: '🌳' });
      session.step = 'theme';
      break;
    case 'th':
      draft.th = value;
      session.step = 'dodge';
      break;
    case 'dg':
      draft.dg = Number(value);
      return finishWizard(state, chat.id, draft);
  }
  return sendStepPrompt(chat.id, session);
}

/** Записує текстову відповідь у чернетку. Якщо вона не підходить, повертає підказку, що не так */
function applyText(session, text) {
  const { draft, step } = session;
  switch (step) {
    case 'recipient':
      draft.r = cut(text, 40);
      session.step = 'sender';
      return null;
    case 'sender':
      draft.s = cut(text, 40);
      session.step = 'question';
      return null;
    case 'question':
      draft.q = cut(text, 120);
      session.step = 'media';
      return null;
    case 'media':
      if (!/^https:\/\/\S+$/.test(text) || text.length > 280) {
        return 'Натисни кнопку або надішли пряме посилання на фото: воно починається з https:// і не довше за 280 символів.';
      }
      Object.assign(draft, { mt: 'image', mu: text });
      session.step = 'stage1';
      return null;
    case 'stage1':
    case 'stage2': {
      const options = parseCustomOptions(text);
      if (!options.length) return 'Напиши хоча б 1 варіант або натисни кнопку.';
      draft.st = step === 'stage1'
        ? [['Що оберемо?', options]]
        : [...draft.st.slice(0, 1), ['Що зробимо після?', options]];
      session.step = step === 'stage1' ? 'stage2' : 'date';
      return null;
    }
    case 'date': {
      const date = parseDate(text);
      if (!date) return `Потрібна сьогоднішня або майбутня дата, наприклад ${dayMonth(futureDateIso(4))}.`;
      draft.dt = date;
      session.step = 'time';
      return null;
    }
    case 'time': {
      const time = parseTime(text);
      if (!time) return 'Потрібен час від 00:00 до 23:59, наприклад 18:30.';
      draft.tm = time;
      session.step = 'location';
      return null;
    }
    case 'location':
      [draft.le, draft.lo] = splitEmoji(cut(text, 80), '📍');
      session.step = 'theme';
      return null;
    default:
      return 'Тут потрібно натиснути кнопку.';
  }
}

export async function handleMessage(state, msg) {
  if (msg.chat?.type !== 'private') return;
  const chatId = msg.chat.id;

  // Вебконструктор, відкритий кнопкою клавіатури, повертає готове запрошення сюди
  if (msg.web_app_data) {
    const compact = parseWebAppData(msg.web_app_data.data);
    return compact
      ? sendFinishedInvite(chatId, compact)
      : say(chatId, 'Не вдалося прочитати запрошення з конструктора. Спробуй створити його ще раз.');
  }

  const text = (msg.text || '').trim();
  if (text.startsWith('/new') || text === NEW_INVITE_LABEL) return startWizard(state, chatId, msg.from);

  if (text.startsWith('/cancel')) {
    delete state.sessions[chatId];
    return say(chatId, 'Скасовано. Щоб почати заново — натисни /new');
  }

  const session = state.sessions[chatId];
  if (!session || text.startsWith('/start') || text.startsWith('/help')) {
    delete state.sessions[chatId];
    return sendMainMenu(chatId, msg.from);
  }

  const problem = text
    ? applyText(session, text)
    : 'Фото, голосові й стікери сюди не додаються: напиши текстом або натисни кнопку.';
  if (problem) await say(chatId, problem);
  return sendStepPrompt(chatId, session);
}

// ---------- Запуск ----------

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  } catch {
    return { offset: 0, sessions: {} };
  }
}

async function main() {
  if (!TOKEN) {
    console.error('TELEGRAM_BOT_TOKEN не знайдено у .env');
    process.exit(1);
  }
  log(`Бот стартує (long polling). Сайт: ${APP_URL}`);

  await tgCall('deleteWebhook');
  await tgCall('setMyCommands', {
    commands: [
      { command: 'start', description: 'Головне меню та створення запрошення' },
      { command: 'new', description: 'Створити нове запрошення прямо в боті' },
      { command: 'cancel', description: 'Скасувати створення запрошення' },
    ],
  });
  await tgCall('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Конструктор', web_app: { url: APP_URL } },
  });

  const state = loadState();
  while (true) {
    const { ok, result } = await tgCall(
      'getUpdates',
      { offset: state.offset, timeout: 25, allowed_updates: ['message', 'callback_query'] },
      35_000,
    );
    if (!ok) {
      await sleep(3000);
      continue;
    }
    for (const { update_id, message, callback_query } of result) {
      state.offset = update_id + 1;
      log(callback_query ? `кнопка ${callback_query.data}` : 'повідомлення');
      try {
        if (callback_query) await handleCallback(state, callback_query);
        else if (message) await handleMessage(state, message);
        fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
      } catch (err) {
        log('[помилка обробки]', err);
      }
    }
  }
}

// У Node до 24.2 import.meta.main ще немає: там файл запускають лише напряму
if (import.meta.main ?? true) main();

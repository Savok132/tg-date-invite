import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT_DIR = path.resolve(process.cwd());
const ENV_PATH = path.join(ROOT_DIR, '.env');
const STATE_PATH = path.join(ROOT_DIR, 'bot', '.state.json');

function loadEnvFile() {
  const env = { ...process.env };
  if (fs.existsSync(ENV_PATH)) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf-8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!(key in env) || !env[key]) env[key] = val;
    }
  }
  return env;
}

const env = loadEnvFile();
const TOKEN = env.TELEGRAM_BOT_TOKEN;
const BOT_USERNAME = env.TELEGRAM_BOT_USERNAME || 'Forlovecon_bot';
const SHORT_NAME = env.MINI_APP_SHORT_NAME || 'invite';
const APP_URL = (env.APP_URL || 'https://savok132.github.io/tg-date-invite').replace(/\/$/, '');
const DEFAULT_CHAT_ID = env.DEFAULT_NOTIFY_CHAT_ID || '';

if (!TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN не знайдено у .env');
  process.exit(1);
}

const API_BASE = `https://api.telegram.org/bot${TOKEN}`;

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function futureDateIso(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDateInput(raw) {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const eu = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (eu) {
    const year = eu[3].length === 2 ? `20${eu[3]}` : eu[3];
    return `${year}-${eu[2].padStart(2, '0')}-${eu[1].padStart(2, '0')}`;
  }
  return null;
}

function formatDateRu(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function parseCustomOptions(raw) {
  const items = raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  return items.map((item) => {
    const match = item.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.+)$/u);
    if (match) return [match[1], match[2].trim()];
    return ['✨', item];
  });
}

function encodeCompact(compact) {
  const json = JSON.stringify(compact);
  const raw = Buffer.from(json, 'utf-8');
  const deflated = zlib.deflateRawSync(raw, { level: 9 });
  const encoded = deflated.length < raw.length
    ? `z${deflated.toString('base64url')}`
    : `j${raw.toString('base64url')}`;
  return encoded;
}

function buildLinks(compact) {
  const encoded = encodeCompact(compact);
  // ?d= (query param), бо Telegram web_app перезаписує #hash своїм #tgWebAppData=...
  const webUrl = `${APP_URL}/?d=${encoded}`;
  const tgMiniAppUrl = encoded.length <= 512
    ? `https://t.me/${BOT_USERNAME}/${SHORT_NAME}?startapp=${encoded}`
    : null;
  return { encoded, webUrl, tgMiniAppUrl };
}

function loadState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      return JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
    }
  } catch {
    // ignore corrupt state
  }
  return { offset: 0, sessions: {} };
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

async function tgCall(method, payload = {}) {
  try {
    const res = await fetch(`${API_BASE}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json();
    if (!data.ok) {
      console.error(`[${new Date().toLocaleTimeString()}] [TG ${method}]`, data.description || 'error');
    }
    return data;
  } catch (err) {
    console.error(`[${new Date().toLocaleTimeString()}] [TG ${method} err]`, err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

const DEFAULT_STAGE1_PRESETS = {
  classic: ['Що будемо їсти?', [['🍕', 'Піца'], ['🍔', 'Бургери'], ['🍝', 'Паста'], ['🍣', 'Суші']]],
  dinner: ['Що будемо їсти?', [['🍝', 'Паста'], ['🍕', 'Піца'], ['🍷', 'Вино і закуски']]],
  coffee: ['Що візьмемо з собою?', [['☕', 'Лате'], ['🍵', 'Матча'], ['🍫', 'Какао']]],
  cinema: ['Які снеки взяти?', [['🍿', 'Попкорн'], ['🍕', 'Піца'], ['🍓', 'Солодощі']]],
};

const DEFAULT_STAGE2_PRESETS = {
  walk: ['Що зробимо після?', [['🌙', 'Прогулянка'], ['🎬', 'Кіно'], ['☕', 'Десерт і кава']]],
  cinema: ['Що будемо дивитись?', [['💘', 'Ромком'], ['🍿', 'Трилер'], ['🌙', 'Аніме']]],
  route: ['Куди підемо?', [['🌳', 'У парк'], ['🌅', 'На набережну'], ['🎨', 'На виставку']]],
};

const THEME_LABELS = {
  rose: '🌸 Рожевий',
  peach: '🍑 Персик',
  lavender: '💜 Лаванда',
  cream: '🤍 Кремовий',
};

const MEDIA_OPTIONS = {
  vinyl: { mt: 'voice', at: 'vinyl', label: '🎙️ Вінілова платівка' },
  cd: { mt: 'voice', at: 'cd', label: '💿 CD-диск' },
  cassette: { mt: 'voice', at: 'cassette', label: '📼 Касета' },
  cats: { mt: 'image', mp: 'cats', label: '🐱 Котики' },
  hearts: { mt: 'image', mp: 'couple-hearts', label: '💌 Листівка' },
  cinema: { mt: 'image', mp: 'cinema', label: '🎬 Кіно' },
  coffee: { mt: 'image', mp: 'coffee', label: '☕ Кава' },
};

const QUICK_TEMPLATES = {
  dinner: {
    ti: 'Вечеря',
    q: 'Підемо зі мною на романтичну вечерю?',
    th: 'rose',
    mt: 'voice',
    at: 'vinyl',
    al: 'Для тебе',
    st: [DEFAULT_STAGE1_PRESETS.dinner, DEFAULT_STAGE2_PRESETS.walk],
    dt: futureDateIso(2),
    tm: '19:30',
    lo: 'Затишна траторія',
    le: '🕯️',
    no: 'Столик уже чекає на нас!',
  },
  coffee: {
    ti: 'Прогулянка',
    q: 'Вирвемося на каву й прогулянку вдвох?',
    th: 'peach',
    mt: 'image',
    mp: 'coffee',
    at: 'cd',
    st: [DEFAULT_STAGE1_PRESETS.coffee, DEFAULT_STAGE2_PRESETS.route],
    dt: futureDateIso(1),
    tm: '16:00',
    lo: 'Улюблена кавʼярня',
    le: '🌳',
    no: 'Теплі розмови гарантовані!',
  },
  cinema: {
    ti: 'Кіновечір',
    q: 'Влаштуємо затишний кіновечір удвох?',
    th: 'lavender',
    mt: 'image',
    mp: 'cinema',
    at: 'cassette',
    al: 'Кіновечір',
    st: [DEFAULT_STAGE2_PRESETS.cinema, DEFAULT_STAGE1_PRESETS.cinema],
    dt: futureDateIso(3),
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
    q: 'Ти підеш зі мною на побачення?',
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

async function sendMainMenu(chatId, firstName) {
  const name = escapeHtml(firstName || 'привіт');
  await tgCall('sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text: [
      `💌 <b>Привіт, ${name}!</b>`,
      '',
      'Збирай запрошення прямо тут у боті <b>або</b> у візуальному веб-конструкторі внизу — після створення посилання одразу прийде сюди в чат!',
      '',
      '<i>Порада: кнопка внизу «🎨 Веб-конструктор (шле силку сюди)» автоматично відправляє готове посилання в цей чат.</i>',
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [
        [{ text: '✨ Зібрати запрошення в боті', callback_data: 'wiz:start' }],
        [
          { text: '🍝 Вечеря', callback_data: 'tpl:dinner' },
          { text: '☕ Кава', callback_data: 'tpl:coffee' },
          { text: '🎬 Кіно', callback_data: 'tpl:cinema' },
        ],
        [{ text: '🎨 Відкрити Mini App-конструктор', web_app: { url: APP_URL } }],
      ],
    },
  });

  // Persistent Reply Keyboard button — єдиний тип кнопки Telegram, де працює sendData() назад у бота!
  await tgCall('sendMessage', {
    chat_id: chatId,
    text: '👇 Кнопка швидкого запуску конструктора:',
    reply_markup: {
      keyboard: [
        [{ text: '🎨 Веб-конструктор (шле силку сюди)', web_app: { url: APP_URL } }],
        [{ text: '✨ Нове запрошення в боті' }],
      ],
      resize_keyboard: true,
      is_persistent: true,
    },
  });
}

async function sendStepPrompt(chatId, session) {
  const step = session.step;
  const senderLabel = session.draft.s || 'Пропустити';

  if (step === 'recipient') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 1/10 · Кого запрошуєш?</b>\nНапиши імʼя (наприклад: <i>Оля</i>) або натисни «Пропустити».',
      reply_markup: {
        inline_keyboard: [[{ text: 'Пропустити ⏭️', callback_data: 'skip:recipient' }]],
      },
    });
  }

  if (step === 'sender') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 2/10 · Від кого запрошення?</b>\nНапиши своє імʼя або обери кнопку нижче.',
      reply_markup: {
        inline_keyboard: [
          [
            ...(session.draft.s ? [{ text: `Я: ${senderLabel}`, callback_data: 'skip:sender_keep' }] : []),
            { text: 'Без підпису ⏭️', callback_data: 'skip:sender_empty' },
          ],
        ],
      },
    });
  }

  if (step === 'question') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 3/10 · Головне питання</b>\nОбери варіант або напиши своє питання.',
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Ти підеш зі мною на побачення?', callback_data: 'q:0' }],
          [{ text: 'Підемо на романтичну вечерю?', callback_data: 'q:1' }],
          [{ text: 'Вирвемося на каву й прогулянку?', callback_data: 'q:2' }],
        ],
      },
    });
  }

  if (step === 'media') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 4/10 · Екран запрошення</b>\nОбери анімацію чи картинку (або надішли пряме <code>https://</code> посилання на фото).',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🎙️ Вініл', callback_data: 'med:vinyl' },
            { text: '💿 CD-диск', callback_data: 'med:cd' },
            { text: '📼 Касета', callback_data: 'med:cassette' },
          ],
          [
            { text: '🐱 Котики', callback_data: 'med:cats' },
            { text: '💌 Листівка', callback_data: 'med:hearts' },
          ],
          [
            { text: '🎬 Кіно', callback_data: 'med:cinema' },
            { text: '☕ Кава', callback_data: 'med:coffee' },
          ],
        ],
      },
    });
  }

  if (step === 'stage1') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 5/10 · Етап 1 (Їжа / вибір)</b>\nОбери готовий набір або напиши свої варіанти через кому (до 5 штук), наприклад:\n<code>🍕 Піца, 🍣 Суші, 🍝 Паста</code>',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🍕 Піца / Бургери / Паста / Суші', callback_data: 's1:classic' }],
          [
            { text: '🍝 Вечеря', callback_data: 's1:dinner' },
            { text: '☕ Кава', callback_data: 's1:coffee' },
            { text: '🍿 Снеки', callback_data: 's1:cinema' },
          ],
        ],
      },
    });
  }

  if (step === 'stage2') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 6/10 · Етап 2 (Продовження)</b>\nОбери набір, напиши свої варіанти через кому або пропусти.',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🌙 Прогулянка / Кіно / Десерт', callback_data: 's2:walk' }],
          [
            { text: '💘 Жанр кіно', callback_data: 's2:cinema' },
            { text: '🌳 Маршрут', callback_data: 's2:route' },
          ],
          [{ text: 'Без 2-го етапу ⏭️', callback_data: 's2:none' }],
        ],
      },
    });
  }

  if (step === 'date') {
    const d0 = futureDateIso(0);
    const d1 = futureDateIso(1);
    const d2 = futureDateIso(2);
    const d3 = futureDateIso(3);
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 7/10 · Дата побачення</b>\nОбери кнопку або напиши дату (наприклад: <code>25.12.2026</code>).',
      reply_markup: {
        inline_keyboard: [
          [
            { text: `Сьогодні (${formatDateRu(d0).slice(0, 5)})`, callback_data: `dt:${d0}` },
            { text: `Завтра (${formatDateRu(d1).slice(0, 5)})`, callback_data: `dt:${d1}` },
          ],
          [
            { text: `+2 дні (${formatDateRu(d2).slice(0, 5)})`, callback_data: `dt:${d2}` },
            { text: `+3 дні (${formatDateRu(d3).slice(0, 5)})`, callback_data: `dt:${d3}` },
          ],
        ],
      },
    });
  }

  if (step === 'time') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 8/10 · Час зустрічі</b>\nОбери кнопку або напиши час (наприклад: <code>19:15</code>).',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '16:00', callback_data: 'tm:16:00' },
            { text: '18:00', callback_data: 'tm:18:00' },
            { text: '18:30', callback_data: 'tm:18:30' },
          ],
          [
            { text: '19:30', callback_data: 'tm:19:30' },
            { text: '20:00', callback_data: 'tm:20:00' },
            { text: '21:00', callback_data: 'tm:21:00' },
          ],
        ],
      },
    });
  }

  if (step === 'location') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 9/10 · Місце зустрічі</b>\nНапиши, де зустрічаєтесь (наприклад: <i>Парк у центрі</i> або <i>Італійський ресторан</i>).',
      reply_markup: {
        inline_keyboard: [[{ text: '🌳 Парк у центрі', callback_data: 'loc:park' }]],
      },
    });
  }

  if (step === 'theme') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: '<b>Крок 10/10 · Тема і кнопка «Ні»</b>\nОбери колір оформлення:',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🌸 Рожевий', callback_data: 'th:rose' },
            { text: '🍑 Персик', callback_data: 'th:peach' },
          ],
          [
            { text: '💜 Лаванда', callback_data: 'th:lavender' },
            { text: '🤍 Кремовий', callback_data: 'th:cream' },
          ],
        ],
      },
    });
  }

  if (step === 'dodge') {
    return tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: 'Зробити так, щоб кнопка <b>«Подумаю» тікала</b> від курсора й пальця? 😉',
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Так, нехай тікає! 😉', callback_data: 'dg:1' },
            { text: 'Ні, звичайна', callback_data: 'dg:0' },
          ],
        ],
      },
    });
  }
}

async function sendFinishedInvite(chatId, compact) {
  const { encoded, webUrl, tgMiniAppUrl } = buildLinks(compact);
  const summaryLines = [
    `🎉 <b>Запрошення готове!</b>`,
    '',
    compact.r ? `Для: <b>${escapeHtml(compact.r)}</b>` : '',
    `Питання: <i>${escapeHtml(compact.q)}</i>`,
    `📅 Дата: <b>${escapeHtml(formatDateRu(compact.dt))}</b> о <b>${escapeHtml(compact.tm)}</b>`,
    `📍 Місце: ${escapeHtml(compact.le || '📍')} <b>${escapeHtml(compact.lo)}</b>`,
    `🎨 Тема: ${THEME_LABELS[compact.th] || compact.th}`,
    `🏃 Кнопка «Ні»: ${compact.dg ? 'тікає 😉' : 'звичайна'}`,
    '',
    `<b>Посилання для Telegram Web і браузера:</b>`,
    `<a href="${webUrl}">Відкрити запрошення 💌</a>`,
    `<code>${webUrl}</code>`,
    tgMiniAppUrl
      ? `\n<b>Коротке Mini App посилання</b> <i>(працює після /newapp «${escapeHtml(SHORT_NAME)}» у @BotFather)</i>:\n<code>${tgMiniAppUrl}</code>`
      : `\n<i>Довжина коду: ${encoded.length} символів — використовуй пряме посилання вище (працює 24/7 прямо в Telegram Web!).</i>`,
  ].filter(Boolean);

  const shareText = encodeURIComponent('Я підготував для тебе особливе запрошення 💌');
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(webUrl)}&text=${shareText}`;

  await tgCall('sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    text: summaryLines.join('\n'),
    reply_markup: {
      inline_keyboard: [
        [{ text: '💌 Відкрити запрошення прямо тут', web_app: { url: webUrl } }],
        [{ text: '📤 Надіслати в чат Telegram', url: shareUrl }],
        [{ text: '✨ Зібрати ще одне', callback_data: 'wiz:start' }],
      ],
    },
  });
}

async function handleCallback(state, cq) {
  const chatId = cq.message?.chat?.id;
  const user = cq.from;
  const data = cq.data || '';
  if (!chatId) return;

  await tgCall('answerCallbackQuery', { callback_query_id: cq.id });

  if (data === 'wiz:start') {
    state.sessions[chatId] = { step: 'recipient', draft: newDraft(user) };
    saveState(state);
    return sendStepPrompt(chatId, state.sessions[chatId]);
  }

  if (data.startsWith('tpl:')) {
    const key = data.slice(4);
    const tpl = QUICK_TEMPLATES[key];
    if (!tpl) return;
    const compact = {
      ...newDraft(user),
      ...tpl,
    };
    delete state.sessions[chatId];
    saveState(state);
    return sendFinishedInvite(chatId, compact);
  }

  const session = state.sessions[chatId];
  if (!session) {
    state.sessions[chatId] = { step: 'recipient', draft: newDraft(user) };
    saveState(state);
    return sendStepPrompt(chatId, state.sessions[chatId]);
  }

  if (data === 'skip:recipient') {
    session.draft.r = '';
    session.step = 'sender';
  } else if (data === 'skip:sender_keep') {
    session.step = 'question';
  } else if (data === 'skip:sender_empty') {
    session.draft.s = '';
    session.step = 'question';
  } else if (data.startsWith('q:')) {
    const questions = [
      'Ти підеш зі мною на побачення?',
      'Підемо на романтичну вечерю?',
      'Вирвемося на каву й прогулянку?',
    ];
    session.draft.q = questions[Number(data.slice(2))] || questions[0];
    session.step = 'media';
  } else if (data.startsWith('med:')) {
    const opt = MEDIA_OPTIONS[data.slice(4)];
    if (opt) {
      session.draft.mt = opt.mt;
      if (opt.at) session.draft.at = opt.at;
      if (opt.mp) session.draft.mp = opt.mp;
      delete session.draft.mu;
    }
    session.step = 'stage1';
  } else if (data.startsWith('s1:')) {
    const preset = DEFAULT_STAGE1_PRESETS[data.slice(3)];
    if (preset) session.draft.st = [preset];
    session.step = 'stage2';
  } else if (data.startsWith('s2:')) {
    const key = data.slice(3);
    if (key !== 'none' && DEFAULT_STAGE2_PRESETS[key]) {
      session.draft.st = [...(session.draft.st || []), DEFAULT_STAGE2_PRESETS[key]];
    }
    session.step = 'date';
  } else if (data.startsWith('dt:')) {
    session.draft.dt = data.slice(3);
    session.step = 'time';
  } else if (data.startsWith('tm:')) {
    session.draft.tm = data.slice(3);
    session.step = 'location';
  } else if (data === 'loc:park') {
    session.draft.lo = 'Парк у центрі';
    session.draft.le = '🌳';
    session.step = 'theme';
  } else if (data.startsWith('th:')) {
    session.draft.th = data.slice(3);
    session.step = 'dodge';
  } else if (data.startsWith('dg:')) {
    session.draft.dg = data.slice(3) === '1' ? 1 : 0;
    const finished = { ...session.draft };
    delete state.sessions[chatId];
    saveState(state);
    return sendFinishedInvite(chatId, finished);
  }

  saveState(state);
  return sendStepPrompt(chatId, session);
}

async function handleMessage(state, msg) {
  const chatId = msg.chat?.id;
  if (!chatId) return;

  // Handle web_app_data from Reply Keyboard web_app button (Constructor sends created link right back to Telegram!)
  if (msg.web_app_data?.data) {
    try {
      const payload = JSON.parse(msg.web_app_data.data);
      if (payload.action === 'created_invite' && payload.url) {
        const webUrl = String(payload.url);
        const shareText = encodeURIComponent('Я підготував для тебе особливе запрошення 💌');
        const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(webUrl)}&text=${shareText}`;
        const lines = [
          `🎉 <b>Отримав посилання з веб-конструктора!</b>`,
          '',
          payload.recipient ? `Для: <b>${escapeHtml(payload.recipient)}</b>` : '',
          payload.title ? `Подія: <b>${escapeHtml(payload.title)}</b>` : '',
          payload.date ? `📅 Дата: <b>${escapeHtml(formatDateRu(payload.date))}</b>${payload.time ? ` о <b>${escapeHtml(payload.time)}</b>` : ''}` : '',
          payload.location ? `📍 Місце: ${escapeHtml(payload.locationEmoji || '📍')} <b>${escapeHtml(payload.location)}</b>` : '',
          '',
          `<b>Посилання для Telegram Web і браузера:</b>`,
          `<a href="${webUrl}">Відкрити запрошення 💌</a>`,
          `<code>${webUrl}</code>`,
          payload.tgUrl ? `\n<b>Коротке Mini App посилання:</b>\n<code>${payload.tgUrl}</code>` : '',
        ].filter(Boolean);
        await tgCall('sendMessage', {
          chat_id: chatId,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          text: lines.join('\n'),
          reply_markup: {
            inline_keyboard: [
              [{ text: '💌 Відкрити запрошення прямо тут', web_app: { url: webUrl } }],
              [{ text: '📤 Надіслати в чат Telegram', url: shareUrl }],
              [{ text: '✨ Зібрати ще одне', callback_data: 'wiz:start' }],
            ],
          },
        });
        console.log(`[${new Date().toLocaleTimeString()}] forwarded created_invite to chat=${chatId}`);
        return;
      }
      const notifyTarget = DEFAULT_CHAT_ID || chatId;
      await tgCall('sendMessage', {
        chat_id: notifyTarget,
        parse_mode: 'HTML',
        text: `💌 <b>Відповідь із Mini App!</b>\n${escapeHtml(JSON.stringify(payload, null, 2))}`,
      });
    } catch (err) {
      console.error('[web_app_data err]', err);
    }
    return;
  }

  const text = (msg.text || '').trim();

  if (text.startsWith('/start') || text.startsWith('/help')) {
    delete state.sessions[chatId];
    saveState(state);
    return sendMainMenu(chatId, msg.from?.first_name);
  }

  if (text.startsWith('/new') || text === '✨ Нове запрошення в боті') {
    state.sessions[chatId] = { step: 'recipient', draft: newDraft(msg.from) };
    saveState(state);
    return sendStepPrompt(chatId, state.sessions[chatId]);
  }

  if (text.startsWith('/cancel')) {
    delete state.sessions[chatId];
    saveState(state);
    return tgCall('sendMessage', {
      chat_id: chatId,
      text: 'Скасовано. Щоб почати заново — натисни /new',
    });
  }

  const session = state.sessions[chatId];
  if (!session) {
    return sendMainMenu(chatId, msg.from?.first_name);
  }

  // Helpful notice if user sends raw media while in static GitHub Pages mode
  if (msg.photo || msg.voice || msg.video_note || msg.audio || msg.video) {
    if (session.step === 'media') {
      await tgCall('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: 'ℹ️ У режимі <b>GitHub Pages</b> Telegram-файли напряму не зберігаються (щоб токен бота не потрапляв у браузер).\nОбери один зі скінів нижче (<b>Вініл / CD / Касета / Котики / Листівка</b>) або надішли пряме <code>https://</code> посилання на фото.',
      });
      return sendStepPrompt(chatId, session);
    }
  }

  if (!text) return;

  switch (session.step) {
    case 'recipient':
      session.draft.r = text.slice(0, 40);
      session.step = 'sender';
      break;
    case 'sender':
      session.draft.s = text.slice(0, 40);
      session.step = 'question';
      break;
    case 'question':
      session.draft.q = text.slice(0, 120);
      session.step = 'media';
      break;
    case 'media':
      if (text.startsWith('https://')) {
        session.draft.mt = 'image';
        session.draft.mu = text.slice(0, 280);
        session.step = 'stage1';
      } else {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: 'Обери кнопку нижче або надішли посилання, що починається з https://',
        });
      }
      break;
    case 'stage1': {
      const opts = parseCustomOptions(text);
      if (!opts.length) {
        await tgCall('sendMessage', { chat_id: chatId, text: 'Напиши хоча б 1 варіант через кому або натисни кнопку.' });
        return;
      }
      session.draft.st = [['Що оберемо?', opts]];
      session.step = 'stage2';
      break;
    }
    case 'stage2': {
      const opts = parseCustomOptions(text);
      if (opts.length) {
        session.draft.st = [...(session.draft.st || []), ['Що зробимо після?', opts]];
      }
      session.step = 'date';
      break;
    }
    case 'date': {
      const parsed = parseDateInput(text);
      if (!parsed) {
        await tgCall('sendMessage', { chat_id: chatId, text: 'Вкажи дату як 25.12.2026 або натисни кнопку нижче.' });
        return;
      }
      session.draft.dt = parsed;
      session.step = 'time';
      break;
    }
    case 'time': {
      const m = text.match(/^(\d{1,2})[:.](\d{2})$/);
      if (!m) {
        await tgCall('sendMessage', { chat_id: chatId, text: 'Вкажи час як 18:30 або натисни кнопку нижче.' });
        return;
      }
      session.draft.tm = `${m[1].padStart(2, '0')}:${m[2]}`;
      session.step = 'location';
      break;
    }
    case 'location':
      session.draft.lo = text.slice(0, 80);
      session.step = 'theme';
      break;
    default:
      return;
  }

  saveState(state);
  return sendStepPrompt(chatId, session);
}

async function setupBotMeta() {
  await tgCall('setMyCommands', {
    commands: [
      { command: 'start', description: 'Головне меню та створення запрошення' },
      { command: 'new', description: 'Зібрати нове запрошення прямо в боті' },
      { command: 'cancel', description: 'Скасувати поточне створення' },
    ],
  });
  await tgCall('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Конструктор',
      web_app: { url: APP_URL },
    },
  });
}

async function main() {
  console.log(`InviteTG Bot (@${BOT_USERNAME}) стартує у режимі long polling…`);
  console.log(`Frontend URL: ${APP_URL}`);
  await tgCall('deleteWebhook', { drop_pending_updates: false });
  await setupBotMeta();

  const state = loadState();

  while (true) {
    try {
      const res = await fetch(`${API_BASE}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offset: state.offset,
          timeout: 25,
          allowed_updates: ['message', 'callback_query'],
        }),
        signal: AbortSignal.timeout(35_000),
      });
      const data = await res.json();
      if (!data.ok) {
        console.error(`[${new Date().toLocaleTimeString()}] [getUpdates]`, data.description || 'not ok');
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      for (const upd of data.result || []) {
        state.offset = upd.update_id + 1;
        const ts = new Date().toLocaleTimeString();
        if (upd.callback_query) {
          console.log(`[${ts}] cb=${upd.callback_query.data} from=${upd.callback_query.from?.id}`);
          await handleCallback(state, upd.callback_query);
        } else if (upd.message) {
          console.log(`[${ts}] msg="${(upd.message.text || '').slice(0, 40)}" from=${upd.message.from?.id}`);
          await handleMessage(state, upd.message);
        }
        saveState(state);
      }
    } catch (err) {
      console.error('[poll error]', err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

void main();

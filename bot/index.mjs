import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import zlib from 'node:zlib';
import { OWN, toCompact } from '../src/lib/codec.ts';
import { createNewInvite, futureDateIso } from '../src/lib/defaults.ts';
import { suggestEmoji } from '../src/lib/emoji.ts';
import { formatTicketDate, mapSearchUrl } from '../src/lib/id.ts';
import { applyTemplate, MAX_OPTIONS, STAGE_SETS, START_OPTIONS, TEMPLATES, THEMES } from '../src/lib/library.ts';

const STATE_PATH = path.join(import.meta.dirname, '.state.json');

try {
  process.loadEnvFile(path.join(import.meta.dirname, '..', '.env'));
} catch {
  // Без .env змінні можуть прийти з оточення; відсутній токен перевіряє main()
}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = (process.env.APP_URL || 'https://savok132.github.io/tg-date-invite').replace(/\/$/, '');
const NEW_INVITE_LABEL = '✨ Нове запрошення в боті';
const INVITE_TEXT = 'Маю для тебе особливе запрошення 💌';

// ---------- Дані запрошення (той самий компактний формат, що в src/lib/codec.ts) ----------

// Набори, шаблони й теми — спільні із сайтом, у src/lib/library.ts

/** Підпис, питання, колір і картинка — ті самі, що й на сайті. Решту людина називає сама */
function newDraft(user, template) {
  const invite = { ...createNewInvite(), senderName: user?.first_name ?? '', senderUsername: user?.username };
  const draft = toCompact(template ? applyTemplate(invite, template) : { ...invite, stages: [] });
  // Місце з шаблону лише підказуємо кнопкою: саме воно в запрошення не потрапить
  return { ...draft, dt: undefined, tm: undefined, ...(template ? {} : { lo: undefined, le: undefined }) };
}

/** Етап із готового набору: перші варіанти, як на сайті, смайлики зі словника */
const stageFrom = ({ title, options }) => [
  title,
  options.slice(0, START_OPTIONS).map((label) => [suggestEmoji(label), label]),
  OWN,
];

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

/** «🍕 Піца» або «Піца 🍕» → ['🍕', 'Піца']; без смайлика беремо запасний */
export function splitEmoji(raw, fallback) {
  const text = raw.trim();
  const first = text.match(/^(\p{RGI_Emoji}|\p{Extended_Pictographic}\uFE0F?)\s*(.+)$/sv);
  if (first) return [first[1], first[2]];
  const last = text.match(/^(.+?)\s*(\p{RGI_Emoji}|\p{Extended_Pictographic}\uFE0F?)$/sv);
  return last ? [last[2], last[1]] : [fallback, text];
}

/** Смайлик, набраний людиною, важливіший; без нього — зі словника */
export function parseCustomOptions(raw) {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_OPTIONS)
    .map((item) => splitEmoji(cut(item, 40), suggestEmoji(item)));
}

/** 2027-01-16 → 16.01 */
const dayMonth = (iso) => iso.slice(5).split('-').reverse().join('.');

// ---------- Telegram ----------

const log = (...args) => console.log(new Date().toLocaleTimeString(), ...args);

const btn = (text, callback_data) => ({ text, callback_data });

/** Головна кнопка повідомлення кольорова: її видно серед решти */
const primary = (button) => ({ ...button, style: 'primary' });

const rows = (buttons, size) => buttons.flatMap((_, i) => (i % size ? [] : [buttons.slice(i, i + size)]));

/** Кнопки з бібліотеки по дві в рядку: по три довгі підписи на телефоні обрізаються */
const pairs = (key, items) =>
  rows(items.map(({ id, label, emoji = suggestEmoji(label) }) => btn(`${emoji} ${label}`, `${key}:${id}`)), 2);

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

/** Після кнопки повідомлення змінюється на місці, після тексту приходить нове */
async function show(chatId, [text, inline_keyboard], message_id) {
  const reply_markup = { inline_keyboard };
  if (message_id) {
    const edited = await tgCall('editMessageText', {
      chat_id: chatId,
      message_id,
      parse_mode: 'HTML',
      text,
      reply_markup,
    });
    // «not modified»: кнопку натиснули двічі, і потрібне питання вже на екрані
    if (edited.ok || edited.description?.includes('not modified')) return edited;
  }
  return say(chatId, text, { reply_markup });
}

const mainMenu = () => [
  [
    'Зберу запрошення за чотири питання: <b>кого, коли, де</b> й <b>що в програмі</b>.',
    '',
    'Шаблон ще швидший: питання, картинка й програма в ньому вже є.',
    '',
    'Хочеш налаштувати все до дрібниць — відкрий конструктор.',
  ].join('\n'),
  [
    [primary(btn('✨ Створити запрошення', 'wiz:start'))],
    ...pairs('tpl', TEMPLATES),
    [{ text: '🎨 Відкрити конструктор', web_app: { url: APP_URL } }],
  ],
];

async function sendMainMenu(chatId, user) {
  // Лише з кнопки клавіатури працює sendData() назад у бота. Користувача Telegram туди
  // не передає (initData порожній), тому username для прямої відповіді додаємо в адресу.
  const url = user?.username ? `${APP_URL}/?u=${user.username}` : APP_URL;
  await say(
    chatId,
    [
      '💌 <b>Привіт!</b>',
      '',
      'Кнопка «🎨 Вебконструктор» унизу надсилає готове запрошення прямо в цей чат.',
      '',
      `<i>Твій Chat ID: <code>${chatId}</code></i>`,
    ].join('\n'),
    {
      reply_markup: {
        keyboard: [[{ text: '🎨 Вебконструктор', web_app: { url } }], [{ text: NEW_INVITE_LABEL }]],
        resize_keyboard: true,
        is_persistent: true,
      },
    },
  );
  await show(chatId, mainMenu());
}

// ---------- Питання ----------

/** Назви не збігаються з кроками попередньої версії бота: її чернетки сюди не підходять */
const STEPS = ['who', 'day', 'hour', 'place', 'plan'];

const HOURS = [
  '11:00', '12:00', '14:00', '15:00', '16:00', '17:00', '18:00', '18:30', '19:00', '19:30', '20:00', '21:00',
];

const PLACES = [
  { id: 'park', emoji: '🌳', label: 'Парк у центрі' },
  { id: 'secret', emoji: '🤫', label: 'Секретне місце' },
];

/** Свої варіанти людини. Третій список замінює другий: більше етапів — у конструкторі */
const OWN_SETS = [
  { id: 'own1', label: 'Своє', title: 'Що оберемо?' },
  { id: 'own2', label: 'Ще своє', title: 'Що зробимо після?' },
];

const inPlan = ({ st }, { title }) => st.some(([name]) => name === title);

/** Уже дана відповідь. Порожньо — питання ще чекає, зокрема коли обрана дата минула */
const ANSWERS = {
  who: ({ r }) => r,
  day: ({ dt }) => dt >= futureDateIso(0) && formatTicketDate(dt),
  hour: ({ tm }) => tm,
  place: ({ le, lo }) => lo && `${le} ${lo}`,
};

/** Крок → [номер, питання, підказка, кнопки] */
const PROMPTS = {
  who: () => [
    1,
    'Кого запрошуєш?',
    'Напиши імʼя, наприклад: <i>Оля</i>.',
    [[btn('Без імені ⏭️', 'skip:who')]],
  ],
  day: ({ dt }) => {
    const buttons = Array.from({ length: 8 }, (_, days) => {
      const iso = futureDateIso(days);
      const weekday = new Date(`${iso}T12:00`).toLocaleDateString('uk-UA', { weekday: 'short' });
      return btn(`${['Сьогодні', 'Завтра'][days] ?? weekday}, ${dayMonth(iso)}`, `dt:${iso}`);
    });
    const hint = `Обери день або напиши дату, можна одразу з часом: <code>${dayMonth(futureDateIso(10))} 18:30</code>.`;
    return [
      2,
      'Коли?',
      dt < futureDateIso(0) ? `Обрана дата вже минула. ${hint}` : hint,
      [buttons.slice(0, 2), ...rows(buttons.slice(2), 3)],
    ];
  },
  hour: ({ dt }) => {
    // Сьогодні пропонуємо лише час, який ще попереду
    const now = dt === futureDateIso(0) ? new Date().toTimeString().slice(0, 5) : '';
    return [
      2,
      'О котрій?',
      `📅 ${formatTicketDate(dt)}\nОбери час або напиши свій, наприклад: <code>19:15</code>.`,
      rows(HOURS.filter((tm) => tm > now).map((tm) => btn(tm, `tm:${tm}`)), 4),
    ];
  },
  place: () => [
    3,
    'Де зустрічаєтесь?',
    'Напиши назву, наприклад: <i>Кавʼярня на розі</i>. Або надішли точку на карті через скріпку 📎: тоді на квитку зʼявиться кнопка «Карта».',
    pairs('loc', PLACES),
  ],
  plan: (draft) => {
    const sets = [...STAGE_SETS, ...OWN_SETS.filter((set) => inPlan(draft, set))];
    const chosen = draft.st.map(
      ([title, options]) => `\n<b>${escapeHtml(title)}</b>\n${escapeHtml(options.map((o) => o.join(' ')).join(', '))}`,
    );
    return [
      4,
      'Що в програмі?',
      [
        'Познач готові набори або напиши свої варіанти через кому, наприклад: <code>Піца, Суші, Паста</code>. Смайлики підберуться самі.',
        ...chosen,
      ].join('\n'),
      [
        ...pairs('set', sets.map((set) => (inPlan(draft, set) ? { ...set, emoji: '✅' } : set))),
        [primary(btn(chosen.length ? 'Готово' : 'Без програми ⏭️', 'done:plan'))],
      ],
    ];
  },
};

function ask(chatId, { step, draft, quick }, message_id) {
  const [number, question, hint, buttons] = PROMPTS[step](draft);
  const answer = ANSWERS[step]?.(draft);
  const text = `<b>Крок ${number} з ${quick ? 3 : 4} · ${question}</b>\n${hint}`;
  const keyboard = [
    // Після «Назад» відповідь не треба набирати знову
    ...(answer ? [[btn(`✓ ${cut(answer, 40)}`, `keep:${step}`)]] : []),
    ...buttons,
    [btn('← Назад', `go:${STEPS[STEPS.indexOf(step) - 1] ?? 'menu'}`)],
  ];
  return show(chatId, [text, keyboard], message_id);
}

/** Незакінчене запрошення. Чернетку з кроком, якого вже немає, продовжити не можна */
function openSession(state, chatId) {
  const session = state.sessions[chatId];
  if (!session || STEPS.includes(session.step)) return session;
  log(`[чернетка] невідомий крок «${session.step}», починаємо заново`);
  delete state.sessions[chatId];
  return undefined;
}

function startWizard(state, chatId, user, template) {
  const session = { step: 'who', draft: newDraft(user, template), quick: Boolean(template) };
  state.sessions[chatId] = session;
  return ask(chatId, session);
}

/** Після відповіді на крок `answered` — наступне питання, а після останнього — готове запрошення */
function proceed(state, chatId, session, answered, message_id) {
  const next = STEPS[STEPS.indexOf(answered) + 1];
  // Програма шаблону вже готова
  if (!next || (session.quick && next === 'plan')) return finishWizard(state, chatId, session);
  session.step = next;
  return ask(chatId, session, message_id);
}

async function sendFinishedInvite(chatId, compact) {
  const code = encodeCompact(compact);
  // ?d=, а не #hash: Telegram web_app перезаписує хеш своїм #tgWebAppData=...
  const webUrl = `${APP_URL}/?d=${code}`;

  // Окремо й без пояснень, щоб це повідомлення можна було просто переслати
  let sent = await say(chatId, `${INVITE_TEXT}\n\n<a href="${webUrl}"><b>Відкрити запрошення</b></a>`);
  // Якщо Telegram не прийняв оформлене повідомлення, віддаємо хоча б саме посилання
  if (!sent.ok) sent = await tgCall('sendMessage', { chat_id: chatId, text: webUrl });
  if (!sent.ok) return sent;

  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(webUrl)}&text=${encodeURIComponent(INVITE_TEXT)}`;
  const when = [compact.dt && formatTicketDate(compact.dt), compact.tm].filter(Boolean).join(', ');
  const plan = (compact.st ?? []).map(([title]) => title).join(' · ');
  const color = THEMES.find(({ id }) => id === compact.th);
  await say(
    chatId,
    [
      '🎉 <b>Запрошення готове!</b>',
      'Перешли повідомлення вище або натисни «Надіслати». Для Instagram чи Viber затисни в ньому посилання й скопіюй.',
      '',
      compact.r ? `Для: <b>${escapeHtml(compact.r)}</b>` : null,
      `Питання: <i>${escapeHtml(compact.q)}</i>`,
      when ? `📅 Коли: <b>${escapeHtml(when)}</b>` : null,
      compact.lo ? `📍 Місце: ${escapeHtml(compact.le)} <b>${escapeHtml(compact.lo)}</b>` : null,
      plan ? `🗒️ Програма: ${escapeHtml(cut(plan, 600))}` : null,
      compact.no ? `📝 Записка: <i>${escapeHtml(cut(compact.no, 300))}</i>` : null,
      color ? `🎨 Колір: ${color.emoji} ${color.label}` : null,
      `🏃 Кнопка «${escapeHtml(compact.nl || 'Подумаю')}»: ${compact.dg ? 'тікає 😉' : 'звичайна'}`,
      '',
      '<i>Свій вибір людина надішле тобі сама — кнопкою на квитку в кінці запрошення.</i>',
    ]
      .filter((line) => line !== null)
      .join('\n'),
    {
      reply_markup: {
        inline_keyboard: [
          [primary({ text: '📤 Надіслати', url: shareUrl })],
          [{ text: '🎨 Змінити в конструкторі', web_app: { url: `${APP_URL}/?edit=${code}` } }],
          [{ text: '👀 Подивитись', web_app: { url: webUrl } }, btn('✨ Ще одне', 'wiz:start')],
        ],
      },
    },
  );
  return sent;
}

/** Чернетку видаляємо лише після вдалої відправки: збій мережі не має зʼїсти зібране запрошення */
async function finishWizard(state, chatId, session) {
  // Кнопка з давнього повідомлення могла перескочити питання, а дата відкладеного запрошення — минути
  const missing = ['day', 'hour', 'place'].find((step) => !ANSWERS[step](session.draft));
  if (missing) {
    session.step = missing;
    return ask(chatId, session);
  }
  const sent = await sendFinishedInvite(chatId, session.draft);
  if (sent.ok) delete state.sessions[chatId];
}

export async function handleCallback(state, cq) {
  const { chat, message_id } = cq.message ?? {};
  // Кнопки web_app Telegram дозволяє лише в особистому чаті
  if (chat?.type !== 'private') return;

  const [, key, value] = (cq.data || '').match(/^(\w+):(.+)$/) ?? [];
  const template = key === 'tpl' && TEMPLATES.find(({ id }) => id === value);
  const starts = key === 'wiz' || template;
  const session = openSession(state, chat.id);
  await tgCall('answerCallbackQuery', {
    callback_query_id: cq.id,
    // Так буває, коли «Готово» натиснули двічі або кнопка лишилася від давнього запрошення
    text: starts || session ? undefined : 'Ця кнопка вже не діє. Нове запрошення: /new',
  });
  if (starts) return startWizard(state, chat.id, cq.from, template);
  if (!session) return;

  const { draft } = session;
  const next = (answered) => proceed(state, chat.id, session, answered, message_id);

  // Кнопка зі старого повідомлення може вести туди, чого вже немає: тоді крок лише повториться
  switch (key) {
    case 'go':
      if (value === 'menu') {
        delete state.sessions[chat.id];
        return show(chat.id, mainMenu(), message_id);
      }
      if (STEPS.includes(value)) session.step = value;
      break;
    case 'keep':
      if (ANSWERS[value]?.(draft)) return next(value);
      break;
    case 'skip':
      draft.r = undefined;
      return next('who');
    case 'dt':
      draft.dt = value;
      if (ANSWERS.day(draft)) return next('day');
      // День із давнього повідомлення вже минув
      session.step = 'day';
      break;
    case 'tm':
      draft.tm = value;
      return next('hour');
    case 'loc': {
      const place = PLACES.find(({ id }) => id === value);
      if (!place) break;
      Object.assign(draft, { le: place.emoji, lo: place.label, lu: undefined });
      return next('place');
    }
    case 'set': {
      const set = [...STAGE_SETS, ...OWN_SETS].find(({ id }) => id === value);
      if (!set || session.quick) break;
      session.step = 'plan';
      if (inPlan(draft, set)) draft.st = draft.st.filter(([title]) => title !== set.title);
      // Свої варіанти кнопка лише прибирає: щоб повернути, їх треба написати знову
      else if (set.options) draft.st.push(stageFrom(set));
      break;
    }
    case 'done':
      return next('plan');
  }
  return ask(chat.id, session, message_id);
}

/** Записує відповідь у чернетку. Якщо вона не підходить, повертає підказку, що не так */
function applyAnswer(session, msg) {
  const { draft, step } = session;
  const text = (msg.text || '').trim();
  const point = step === 'place' && msg.location;
  if (!text && !point) return 'Фото, голосові й стікери сюди не додаються: напиши текстом або натисни кнопку.';

  switch (step) {
    case 'who':
      draft.r = cut(text, 40);
      return null;
    case 'day': {
      // «16.01», «16.01 18:30» або «16.01 о 18:30»
      const [day, hour] = text.split(/[\s,]+(?:об?\s+)?/);
      const dt = parseDate(day);
      const tm = hour && parseTime(hour);
      if (!dt || tm === null) {
        const example = dayMonth(futureDateIso(10));
        return `Потрібна сьогоднішня або майбутня дата, наприклад ${example} або ${example} 18:30.`;
      }
      draft.dt = dt;
      if (tm) {
        draft.tm = tm;
        session.step = 'hour';
      }
      return null;
    }
    case 'hour': {
      const tm = parseTime(text);
      if (!tm) return 'Потрібен час від 00:00 до 23:59, наприклад 18:30.';
      draft.tm = tm;
      return null;
    }
    case 'place': {
      // Карти діляться місцем як текстом: назва, адреса й посилання
      const link = /https:\/\/\S+/;
      const name = point ? (msg.venue?.title ?? '') : text.replace(link, ' ');
      const label = cut(name.replace(/\s+/g, ' ').trim() || 'Місце на карті', 80);
      [draft.le, draft.lo] = splitEmoji(label, suggestEmoji(label, '📍'));
      draft.lu = point ? mapSearchUrl(`${point.latitude},${point.longitude}`) : text.match(link)?.[0];
      return null;
    }
    case 'plan': {
      const options = parseCustomOptions(text);
      if (!options.length) return 'Напиши хоча б один варіант або натисни кнопку.';
      const { title } = OWN_SETS.find((set) => !inPlan(draft, set)) ?? OWN_SETS.at(-1);
      draft.st = [...draft.st.filter(([name]) => name !== title), [title, options, OWN]];
      return null;
    }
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

  const session = openSession(state, chatId);
  if (!session || /^\/(start|help)/.test(text)) {
    if (session && (session.step !== 'who' || session.draft.r)) {
      const name = session.draft.r ? ` для: <b>${escapeHtml(session.draft.r)}</b>` : '';
      return show(chatId, [
        `Є незакінчене запрошення${name}. Продовжити?`,
        [[primary(btn('▶️ Продовжити', `go:${session.step}`))], [btn('🔄 Почати заново', 'go:menu')]],
      ]);
    }
    delete state.sessions[chatId];
    return sendMainMenu(chatId, msg.from);
  }

  const problem = applyAnswer(session, msg);
  if (problem) await say(chatId, problem);
  // Програму можна доповнювати далі, тож закінчує її лише «Готово»
  if (problem || session.step === 'plan') return ask(chatId, session);
  return proceed(state, chatId, session, session.step);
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
      { command: 'start', description: 'Меню, шаблони й незакінчене запрошення' },
      { command: 'new', description: 'Нове запрошення за чотири питання' },
      { command: 'cancel', description: 'Скасувати незакінчене запрошення' },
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

import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import zlib from 'node:zlib';
import { OWN, toCompact } from '../src/lib/codec.ts';
import { createNewInvite, futureDateIso } from '../src/lib/defaults.ts';
import { suggestEmoji } from '../src/lib/emoji.ts';
import { formatTicketDate, mapSearchUrl } from '../src/lib/id.ts';
import { applyTemplate, MAX_OPTIONS, STAGE_SETS, START_OPTIONS, TEMPLATES, THEMES } from '../src/lib/library.ts';
import { findNote, loadNotes, noteId, saveNotes, sectionId } from './notes.mjs';
import { speech } from './voice.mjs';

const STATE_PATH = path.join(import.meta.dirname, '.state.json');

try {
  process.loadEnvFile(path.join(import.meta.dirname, '..', '.env'));
} catch {
  // Без .env змінні можуть прийти з оточення; відсутній токен перевіряє main()
}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = (process.env.APP_URL || 'https://savok132.github.io/tg-date-invite').replace(/\/$/, '');
// Блокнот особистий, тому бот відповідає лише цим людям
const OWNER_IDS = (process.env.OWNER_IDS ?? '').split(',').map(Number).filter(Boolean);
const NOTES_PATH = process.env.NOTES_PATH || path.join(import.meta.dirname, '.notes.md');
// Без моделі на цьому компʼютері бот голосових не бере й чужих чатів не просить
const HEARS_VOICE = Boolean(process.env.VOICE_PYTHON && process.env.VOICE_MODEL);
const NOTES_LABEL = '📒 Блокнот';
const NEW_INVITE_LABEL = '✨ Нове запрошення в боті';
const INVITE_TEXT = 'Маю для тебе особливе запрошення 💌';
const CARD_TEXT = 'Маю для тебе дещо новорічне 🎄';
/** Слова їдуть у самому посиланні, тож воно довшає разом із ними */
const MAX_WORDS = 600;

// ---------- Дані запрошення (той самий компактний формат, що в src/lib/codec.ts) ----------

// Набори, шаблони й теми — спільні із сайтом, у src/lib/library.ts

/** Підпис, питання, колір і картинка — ті самі, що й на сайті. Решту людина називає сама */
function newDraft(user, template) {
  const invite = { ...createNewInvite(), senderName: user?.first_name ?? '', senderUsername: user?.username };
  const draft = toCompact(template ? applyTemplate(invite, template) : { ...invite, stages: [] });
  // Місце з шаблону лише підказуємо кнопкою: саме воно в запрошення не потрапить
  return { ...draft, dt: undefined, tm: undefined, ...(template ? {} : { lo: undefined, le: undefined }) };
}

/** Новорічна листівка: людина додає імʼя і слова, решту малює сайт */
const newCard = () => ({ gr: '' });
const isCard = ({ gr }) => gr !== undefined;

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

function isOwner(chat) {
  if (OWNER_IDS.includes(chat?.id)) return true;
  // Звідси власник дізнається свій ID для OWNER_IDS
  log(`чужий чат ${chat?.id}: мовчимо`);
  return false;
}

/** За годину без відповіді питання вже не чекає: новий текст — це нова думка для блокнота */
const isFresh = (asked) => Date.now() - asked < 60 * 60 * 1000;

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
  const extra = { reply_markup: { inline_keyboard }, link_preview_options: { is_disabled: true } };
  if (message_id) {
    const edited = await tgCall('editMessageText', {
      chat_id: chatId,
      message_id,
      parse_mode: 'HTML',
      text,
      ...extra,
    });
    // «not modified»: кнопку натиснули двічі, і потрібне питання вже на екрані
    if (edited.ok || edited.description?.includes('not modified')) return edited;
  }
  return say(chatId, text, extra);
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
    [btn('🎄 Новорічна листівка', 'card:start')],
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
      `Напиши або перешли сюди будь-який текст, і я збережу його в «${NOTES_LABEL}».${HEARS_VOICE ? ' Голосове або кружок перетворю на текст.' : ''}`,
      '',
      'Кнопка «🎨 Вебконструктор» унизу надсилає готове запрошення прямо в цей чат.',
    ].join('\n'),
    {
      reply_markup: {
        keyboard: [
          [{ text: NOTES_LABEL }, { text: '🎨 Вебконструктор', web_app: { url } }],
          [{ text: NEW_INVITE_LABEL }],
        ],
        resize_keyboard: true,
        is_persistent: true,
      },
    },
  );
  await show(chatId, mainMenu());
}

// ---------- Блокнот ----------

/** Запис для показу в повідомленні. Telegram рахує довжину так само, як length */
const clip = (text, max) =>
  escapeHtml(text.length > max ? `${text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')}…` : text);

const nb = (text, ...data) => btn(text, `nb:${data.join(':')}`);

const openButton = (label, section, page = 0) => nb(label, 'open', sectionId(section), page);

/** Сторінки розділу: повідомлень, довших за 4096 символів, Telegram не приймає */
function pagesOf({ notes }) {
  const pages = [[]];
  let size = 0;
  notes.forEach((note, i) => {
    const length = Math.min(note.length, 1000) + 6; // разом із номером і новим рядком
    if (size + length > 3500 || pages.at(-1).length === 40) {
      pages.push([]);
      size = 0;
    }
    size += length;
    pages.at(-1).push([i + 1, note]);
  });
  return pages;
}

const allSections = (sections) => [
  [
    `<b>${NOTES_LABEL}</b>`,
    `Напиши або перешли сюди будь-який текст, і він одразу буде в «${escapeHtml(sections[0].title)}».`,
  ].join('\n'),
  [
    ...rows(sections.map((section) => openButton(`${section.title} · ${section.notes.length}`, section)), 2),
    [nb('➕ Новий розділ', 'add')],
  ],
];

function sectionView(section, asked = 0) {
  const pages = pagesOf(section);
  const page = Math.min(asked, pages.length - 1);
  const shown = pages[page];
  return [
    [
      `<b>${escapeHtml(section.title)}</b>`,
      shown.map(([number, note]) => `${number}. ${clip(note, 1000)}`).join('\n') || 'Тут ще порожньо.',
      `<i>Напиши, і я додам сюди.${shown.length ? ' Номер відкриває запис: там його можна змінити, перенести чи прибрати.' : ''}</i>`,
    ].join('\n\n'),
    [
      ...rows(shown.map(([number, note]) => nb(`${number}`, 'note', noteId(section, note))), 8),
      ...rows(
        [
          pages[page - 1] && openButton('‹ Попередні', section, page - 1),
          pages[page + 1] && openButton('Наступні ›', section, page + 1),
        ].filter(Boolean),
        2,
      ),
      [nb('← Усі розділи', 'all')],
    ],
  ];
}

function noteView(sections, section, note, done) {
  const id = noteId(section, note);
  const others = sections.filter((other) => other !== section);
  return [
    [
      `${done ? `${done} · ` : ''}<b>${escapeHtml(section.title)}</b>`,
      clip(note, 3500),
      ...(others.length ? ['<i>Перенести в інший розділ:</i>'] : []),
    ].join('\n\n'),
    [
      ...rows(others.map((other) => nb(other.title, 'move', id, sectionId(other))), 2),
      [nb('✏️ Змінити', 'edit', id), nb('🗑 Прибрати', 'del', id)],
      [openButton(`← ${section.title}`, section)],
    ],
  ];
}

/** Що відкрито в блокноті: розділ, куди піде новий запис, і запис, який змінюють */
const deskOf = (state, chatId) => ((state.desks ??= {})[chatId] ??= {});

/** Кнопки блокнота, а команда /notes — це кнопка «Усі розділи» */
async function handleNotebook(state, chatId, [action, id, extra], cq) {
  const book = loadNotes(NOTES_PATH);
  const { sections } = book;
  const desk = deskOf(state, chatId);
  desk.asked = Date.now();
  // Незакінчене запрошення чекає, поки його не продовжать із /start
  if (state.sessions[chatId]) state.sessions[chatId].asked = 0;

  const { section, index, note } = findNote(sections, id) ?? {};
  const sectionOf = (key) => sections.find((other) => sectionId(other) === key);
  let view;
  switch (action) {
    case 'open': {
      const opened = sectionOf(id);
      if (!opened) break;
      desk.section = opened.title;
      view = sectionView(opened, Number(extra));
      break;
    }
    case 'add':
      desk.edit = 'section';
      view = ['Як назвати новий розділ? Можна зі смайликом, наприклад: <i>🎬 Фільми</i>.', [[nb('← Усі розділи', 'all')]]];
      break;
    case 'note':
      if (note) view = noteView(sections, section, note);
      break;
    case 'edit':
      if (!note) break;
      desk.edit = id;
      view = [
        `Надішли новий текст. Щоб скопіювати теперішній, торкнись його:\n\n<code>${clip(note, 3500)}</code>`,
        [[nb('← Не змінювати', 'note', id)]],
      ];
      break;
    case 'move': {
      const target = sectionOf(extra);
      if (!note || !target) break;
      section.notes.splice(index, 1);
      target.notes.push(note);
      saveNotes(NOTES_PATH, book);
      view = noteView(sections, target, note, '✅ Перенесено');
      break;
    }
    case 'del':
      if (!note) break;
      section.notes.splice(index, 1);
      saveNotes(NOTES_PATH, book);
      desk.removed = { id, title: section.title, index, note };
      view = [
        `🗑 Прибрано · <b>${escapeHtml(section.title)}</b>\n\n${clip(note, 3500)}`,
        [[nb('↩️ Повернути', 'undo', id)], [openButton(`← ${section.title}`, section)]],
      ];
      break;
    case 'undo': {
      const { removed } = desk;
      if (removed?.id !== id) break;
      const home = sections.find(({ title }) => title === removed.title) ?? sections[0];
      home.notes.splice(removed.index, 0, removed.note);
      saveNotes(NOTES_PATH, book);
      desk.removed = undefined;
      view = noteView(sections, home, removed.note, '✅ Повернуто');
      break;
    }
    case 'voice': {
      // Розшифрований текст є лише в самому повідомленні
      const { text } = cq.message;
      if (!text) break;
      // Подвійне натискання не дублює запису
      if (!sections[0].notes.includes(text)) sections[0].notes.push(text);
      saveNotes(NOTES_PATH, book);
      view = noteView(sections, sections[0], text, '✅ Записано');
      break;
    }
  }
  if (cq) {
    await tgCall('answerCallbackQuery', {
      callback_query_id: cq.id,
      text: view || action === 'all' ? undefined : 'Цього в блокноті вже немає.',
    });
  }
  if (!view) desk.section = undefined;
  return show(chatId, view ?? allSections(sections), cq?.message.message_id);
}

/** Новий запис, назва розділу після «Новий розділ» або нова редакція після «Змінити» */
async function writeNote(state, msg, edit) {
  const chatId = msg.chat.id;
  const text = (msg.text || msg.caption || '').trim();
  if (!text) return say(chatId, 'Записую лише текст. Якщо підписати фото, збережу підпис.');

  const book = loadNotes(NOTES_PATH);
  const { sections } = book;
  const desk = deskOf(state, chatId);
  const fresh = isFresh(desk.asked);
  const named = (name) => sections.find(({ title }) => title === name);

  if (fresh && edit === 'section') {
    const title = cut(text.replace(/\s+/g, ' '), 40);
    if (!named(title)) sections.push({ title, notes: [] });
    saveNotes(NOTES_PATH, book);
    desk.section = title;
    return show(chatId, sectionView(named(title)));
  }

  const old = fresh && findNote(sections, edit);
  const section = old?.section || (fresh && named(desk.section)) || sections[0];
  if (old) section.notes[old.index] = text;
  else section.notes.push(text);
  saveNotes(NOTES_PATH, book);
  return show(chatId, noteView(sections, section, text, old ? '✅ Змінено' : '✅ Записано'));
}

// ---------- Голосові ----------

/**
 * Дві розшифровки водночас цей компʼютер не потягне, тому голосові стають у чергу.
 * shortcut: черга живе в памʼяті; якщо бота вимикатимуть посеред неї, зберігати її в .state.json
 */
let queue = Promise.resolve();
/** Тести чекають, поки черга спорожніє */
export const voicesDone = () => queue;

const voiceOf = ({ voice, video_note }) => voice ?? video_note;

const SAVE_VOICE = nb('📒 У блокнот', 'voice');
const SHARE_LABEL = '💬 Показувати обом у чаті';

async function download(file_id) {
  const { result } = await tgCall('getFile', { file_id });
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${result.file_path}`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`файл не завантажився: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Розшифровує у фоні, тож бот тим часом відповідає далі. `deliver` віддає текст, `tell` каже власнику, чому його немає */
function transcribe({ file_id }, tell, deliver) {
  queue = queue
    .then(async () => {
      const text = await speech.recognize(await download(file_id));
      if (!text) return tell('<i>Слів тут не чути.</i>');
      // Повідомлень, довших за 4096 символів, Telegram не приймає
      for (const part of text.match(/\S[\s\S]{0,3500}(?!\S)/g)) await deliver(escapeHtml(part));
    })
    .catch((err) => {
      log('[голосове]', err.message);
      return tell('Не вдалося розшифрувати. Перешли це голосове сюди, і я спробую ще раз.');
    });
}

/**
 * Де показувати текст голосових із чату `id`. Повідомлення туди йдуть від імені власника, а Telegram спершу пропонує
 * підключити бота до всіх чатів, тому без цієї кнопки бот у чат не пише.
 */
const sharingView = (state, id) =>
  state.shared?.[id]
    ? [
        '✅ Голосові й кружки в цьому чаті, і твої теж, тепер стають текстом прямо там. Бачите його обоє.',
        [[btn('🙈 Показувати лише мені', `mine:${id}`)]],
      ]
    : ['Текст голосових із цього чату приходить сюди. Бачиш його лише ти.', [[btn(SHARE_LABEL, `both:${id}`)]]];

/** Власне голосове текстом потрібне лише співрозмовнику, тож без дозволу показувати обом бот його пропускає */
const isWanted = (state, msg) => voiceOf(msg) && (msg.from.id === msg.chat.id || state.shared?.[msg.chat.id]);

/** Чат, до якого власник підключив бота. Звідти беремо лише голосові, решту не читаємо */
async function handleChatMessage(state, msg) {
  if (!isWanted(state, msg)) return;
  const voice = voiceOf(msg);
  const { business_connection_id, chat, from, message_id } = msg;
  const { result } = await tgCall('getBusinessConnection', { business_connection_id });
  // Підключити бота до свого акаунта може будь-хто
  if (!isOwner(result?.user)) return;
  const isShared = () => state.shared?.[chat.id];

  const sent = new Date(msg.date * 1000).toLocaleString('uk', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const length = `${Math.floor(voice.duration / 60)}:${String(voice.duration % 60).padStart(2, '0')}`;
  const header = `🎙 <b>${escapeHtml(from.first_name)}</b>, ${sent} · ${length}\n`;
  const tell = (text, ...buttons) =>
    say(result.user_chat_id, header + text, { reply_markup: { inline_keyboard: rows(buttons, 1) } });

  transcribe(voice, tell, async (text) => {
    if (!isShared()) return tell(text, SAVE_VOICE, btn(SHARE_LABEL, `both:${chat.id}`));
    // Співрозмовник бачить це як повідомлення власника, тому підписуємо, що це розшифровка
    const shown = await say(chat.id, `🤖 <i>Автоматична розшифровка:</i>\n<blockquote expandable>${text}</blockquote>`, {
      business_connection_id,
      reply_parameters: { message_id },
      // Про саме голосове людина сповіщення вже отримала
      disable_notification: true,
    });
    if (shown.ok) return;
    await tell(text, SAVE_VOICE);
    return tell(
      '⚠️ У сам чат цей текст не потрапив. Перевір, чи дозволено мені відповідати: Налаштування → Акаунт → Автоматизація чатів. А якщо співрозмовник мовчить понад добу, Telegram мене туди не пускає.',
    );
  });
}

const missed = new Map();

/**
 * Після вимкнення Telegram віддає все, що накопичилося, разом. Щоб не засипати діалог текстом, бот бере з кожного чату
 * лише два останні голосові, тому такі чекають на решту. `true`, якщо `update` відкладено.
 */
export function postpone(state, update) {
  const msg = update.business_message;
  // Коли бот увімкнений, голосове приходить за секунду
  if (!msg || !isWanted(state, msg) || Date.now() / 1000 - msg.date < 120) return false;
  const chat = `${msg.business_connection_id} ${msg.chat.id}`;
  missed.set(chat, [...(missed.get(chat) ?? []), update].slice(-2));
  return true;
}

export async function handleMissed(state) {
  const updates = [...missed.values()].flat();
  missed.clear();
  for (const update of updates) await handleUpdate(state, update);
}

/** Інакше не видно, чи вдалося підключити: перше голосове може прийти й завтра */
async function handleConnection({ user, user_chat_id, is_enabled, rights }) {
  if (!isOwner(user) || !is_enabled) return;
  const lines = [
    `✅ Підключено. Кнопка «${SHARE_LABEL}» прийде сюди разом із текстом першого голосового. Натисни її, і далі текст буде прямо в тому чаті.`,
    'Щоб не чекати, відкрий той чат, натисни вгорі на значок налаштувань поруч із моїм імʼям і вибери «Керувати ботом».',
  ];
  // Цей дозвіл Telegram сам не вмикає
  if (!rights?.can_reply) lines.push('⚠️ Щоб я міг там писати, увімкни мені в «Автоматизації чатів» дозвіл «Відповідати».');
  return say(user_chat_id, lines.join('\n\n'));
}

// ---------- Питання ----------

/** Назви не збігаються з кроками попередньої версії бота: її чернетки сюди не підходять */
const STEPS = ['who', 'day', 'hour', 'place', 'plan'];
/** Програма шаблону вже готова, а листівці потрібні лише імʼя і слова */
const stepsOf = ({ draft, quick }) => (isCard(draft) ? ['who', 'words'] : quick ? STEPS.slice(0, -1) : STEPS);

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
  words: ({ gr }) => gr?.replace(/\s+/g, ' '),
  day: ({ dt }) => dt >= futureDateIso(0) && formatTicketDate(dt),
  hour: ({ tm }) => tm,
  place: ({ le, lo }) => lo && `${le} ${lo}`,
};

/** Крок → [номер, питання, підказка, кнопки] */
const PROMPTS = {
  who: (draft) => [
    1,
    isCard(draft) ? 'Кому листівка?' : 'Кого запрошуєш?',
    'Напиши імʼя, наприклад: <i>Оля</i>.',
    [[btn('Без імені ⏭️', 'skip:who')]],
  ],
  words: () => [
    2,
    'Що написати?',
    `Напиши привітання одним повідомленням, до ${MAX_WORDS} символів. Заголовок «З Новим роком!» на листівці вже є. Почни з імені й коми, наприклад «Олю, …», і під заголовком воно буде великим.`,
    [],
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

function ask(chatId, session, message_id) {
  const { step, draft, quick } = session;
  session.asked = Date.now();
  const [number, question, hint, buttons] = PROMPTS[step](draft);
  const answer = ANSWERS[step]?.(draft);
  const text = `<b>Крок ${number} з ${isCard(draft) ? 2 : quick ? 3 : 4} · ${question}</b>\n${hint}`;
  const steps = stepsOf(session);
  const keyboard = [
    // Після «Назад» відповідь не треба набирати знову
    ...(answer ? [[btn(`✓ ${cut(answer, 40)}`, `keep:${step}`)]] : []),
    ...buttons,
    [btn('← Назад', `go:${steps[steps.indexOf(step) - 1] ?? 'menu'}`)],
  ];
  return show(chatId, [text, keyboard], message_id);
}

/** Незакінчене запрошення. Чернетку з кроком, якого вже немає, продовжити не можна */
function openSession(state, chatId) {
  const session = state.sessions[chatId];
  if (!session || stepsOf(session).includes(session.step)) return session;
  log(`[чернетка] невідомий крок «${session.step}», починаємо заново`);
  delete state.sessions[chatId];
  return undefined;
}

function startWizard(state, chatId, draft, quick = false) {
  const session = { step: 'who', draft, quick };
  state.sessions[chatId] = session;
  return ask(chatId, session);
}

/** Після відповіді на крок `answered` — наступне питання, а після останнього — готове запрошення */
function proceed(state, chatId, session, answered, message_id) {
  const steps = stepsOf(session);
  const next = steps[steps.indexOf(answered) + 1];
  if (!next) return finishWizard(state, chatId, session);
  session.step = next;
  return ask(chatId, session, message_id);
}

/** Окремо й без пояснень, щоб це повідомлення можна було просто переслати */
async function sendLink(chatId, url, text, label) {
  const sent = await say(chatId, `${text}\n\n<a href="${url}"><b>${label}</b></a>`);
  // Якщо Telegram не прийняв оформлене повідомлення, віддаємо хоча б саме посилання
  return sent.ok ? sent : tgCall('sendMessage', { chat_id: chatId, text: url });
}

async function sendFinishedCard(chatId, card) {
  const url = `${APP_URL}/card.html?d=${encodeCompact(card)}`;
  const sent = await sendLink(chatId, url, CARD_TEXT, 'Відкрити листівку');
  if (!sent.ok) return sent;
  await say(
    chatId,
    [
      '🎉 <b>Листівка готова!</b>',
      'Подивись, чи все гаразд, і перешли повідомлення вище. Щоб воно прийшло рівно опівночі, затисни кнопку надсилання й обери «Надіслати пізніше».',
    ].join('\n'),
    {
      reply_markup: {
        inline_keyboard: [
          [primary({ text: '👀 Подивитись', web_app: { url } })],
          [btn('✏️ Написати інакше', 'card:start')],
        ],
      },
    },
  );
  return sent;
}

async function sendFinishedInvite(chatId, compact) {
  const code = encodeCompact(compact);
  // ?d=, а не #hash: Telegram web_app перезаписує хеш своїм #tgWebAppData=...
  const webUrl = `${APP_URL}/?d=${code}`;
  const sent = await sendLink(chatId, webUrl, INVITE_TEXT, 'Відкрити запрошення');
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
  const { draft } = session;
  // Кнопка з давнього повідомлення могла перескочити питання, а дата відкладеного запрошення — минути
  const missing = !isCard(draft) && ['day', 'hour', 'place'].find((step) => !ANSWERS[step](draft));
  if (missing) {
    session.step = missing;
    return ask(chatId, session);
  }
  const sent = await (isCard(draft) ? sendFinishedCard : sendFinishedInvite)(chatId, draft);
  if (sent.ok) delete state.sessions[chatId];
}

export async function handleCallback(state, cq) {
  const { chat, message_id } = cq.message ?? {};
  if (!isOwner(chat)) return;
  // Будь-яка кнопка скасовує «Змінити»
  deskOf(state, chat.id).edit = undefined;

  const [, key, value] = (cq.data || '').match(/^(\w+):(.+)$/) ?? [];
  if (key === 'nb') return handleNotebook(state, chat.id, value.split(':'), cq);
  if (key === 'both' || key === 'mine') {
    (state.shared ??= {})[value] = key === 'both';
    await tgCall('answerCallbackQuery', { callback_query_id: cq.id });
    return show(chat.id, sharingView(state, value));
  }
  const template = key === 'tpl' && TEMPLATES.find(({ id }) => id === value);
  const starts = key === 'wiz' || key === 'card' || template;
  const session = openSession(state, chat.id);
  await tgCall('answerCallbackQuery', {
    callback_query_id: cq.id,
    // Так буває, коли «Готово» натиснули двічі або кнопка лишилася від давнього запрошення
    text: starts || session ? undefined : 'Ця кнопка вже не діє. Нове запрошення: /new',
  });
  if (starts) return startWizard(state, chat.id, key === 'card' ? newCard() : newDraft(cq.from, template), Boolean(template));
  if (!session) return;

  const { draft } = session;
  // Дата, місце й програма бувають лише в запрошення: такі кнопки лишились від давнього
  if (isCard(draft) && !['go', 'keep', 'skip'].includes(key)) return ask(chat.id, session, message_id);
  const next = (answered) => proceed(state, chat.id, session, answered, message_id);

  // Кнопка зі старого повідомлення може вести туди, чого вже немає: тоді крок лише повториться
  switch (key) {
    case 'go':
      if (value === 'menu') {
        delete state.sessions[chat.id];
        return show(chat.id, mainMenu(), message_id);
      }
      if (stepsOf(session).includes(value)) session.step = value;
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
    case 'words': {
      const { length } = [...text];
      if (length > MAX_WORDS) return `Задовго: має бути не більше ${MAX_WORDS} символів, а тут ${length}. Скороти й надішли ще раз.`;
      draft.gr = text;
      return null;
    }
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
  if (!isOwner(msg.chat)) return;
  const chatId = msg.chat.id;
  const desk = deskOf(state, chatId);
  const { edit } = desk;
  // «Змінити» чекає лише на наступне повідомлення
  desk.edit = undefined;

  // Вебконструктор, відкритий кнопкою клавіатури, повертає готове запрошення сюди
  if (msg.web_app_data) {
    const compact = parseWebAppData(msg.web_app_data.data);
    return compact
      ? sendFinishedInvite(chatId, compact)
      : say(chatId, 'Не вдалося прочитати запрошення з конструктора. Спробуй створити його ще раз.');
  }

  const voice = HEARS_VOICE && voiceOf(msg);
  if (voice) {
    const { message_id } = msg;
    // Розшифровка триває секунди, і без реакції здається, що бот не почув
    await tgCall('setMessageReaction', { chat_id: chatId, message_id, reaction: [{ type: 'emoji', emoji: '✍' }] });
    const tell = (text, ...buttons) =>
      say(chatId, text, {
        reply_parameters: { message_id, allow_sending_without_reply: true },
        reply_markup: { inline_keyboard: rows(buttons, 1) },
      });
    return transcribe(voice, tell, (text) => tell(text, SAVE_VOICE));
  }

  const text = (msg.text || '').trim();
  // Так Telegram відкриває бота кнопкою «Керувати ботом» угорі підключеного чату
  const [, managed] = text.match(/^\/start bizChat(\d+)$/) ?? [];
  if (managed) return show(chatId, sharingView(state, managed));
  if (text.startsWith('/notes') || text === NOTES_LABEL) return handleNotebook(state, chatId, ['all']);
  if (text.startsWith('/new') || text === NEW_INVITE_LABEL) return startWizard(state, chatId, newDraft(msg.from));

  if (text.startsWith('/cancel')) {
    delete state.sessions[chatId];
    return say(chatId, 'Скасовано. Щоб почати заново — натисни /new');
  }

  const session = openSession(state, chatId);
  if (!text.startsWith('/') && !isFresh(session?.asked)) return writeNote(state, msg, edit);
  if (!session || /^\/(start|help)/.test(text)) {
    if (session && (session.step !== 'who' || session.draft.r)) {
      const name = session.draft.r ? ` для: <b>${escapeHtml(session.draft.r)}</b>` : '';
      return show(chatId, [
        `Є ${isCard(session.draft) ? 'незакінчена листівка' : 'незакінчене запрошення'}${name}. Продовжити?`,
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

/** Збій не має ні зупиняти бота, ні виглядати як збережений запис */
export async function handleUpdate(state, { message, callback_query, business_message, business_connection }) {
  try {
    if (callback_query) await handleCallback(state, callback_query);
    else if (message) await handleMessage(state, message);
    else if (business_message) await handleChatMessage(state, business_message);
    else if (business_connection) await handleConnection(business_connection);
  } catch (err) {
    log('[помилка обробки]', err);
    // У підключеному чаті про збої не пишемо: там їх прочитав би співрозмовник
    const chat = (message ?? callback_query?.message)?.chat;
    if (chat) await say(chat.id, 'Щось зламалося, і цього я не зберіг. Спробуй ще раз.');
  }
}

async function main() {
  if (!TOKEN) {
    console.error('TELEGRAM_BOT_TOKEN не знайдено у .env');
    process.exit(1);
  }
  log(`Бот стартує (long polling). Сайт: ${APP_URL}`);
  if (!OWNER_IDS.length) log('OWNER_IDS порожній, тому бот нікому не відповідає. Напиши йому, і тут зʼявиться твій ID');

  await tgCall('deleteWebhook');
  // Команди й конструктор у меню бачить лише власник
  await tgCall('deleteMyCommands');
  // «default» повернув би кнопку, задану в @BotFather, а без команд «commands» не показує нічого
  await tgCall('setChatMenuButton', { menu_button: { type: 'commands' } });
  for (const chat_id of OWNER_IDS) {
    await tgCall('setMyCommands', {
      scope: { type: 'chat', chat_id },
      commands: [
        { command: 'notes', description: 'Блокнот' },
        { command: 'start', description: 'Меню, шаблони й незакінчене запрошення' },
        { command: 'new', description: 'Нове запрошення за чотири питання' },
        { command: 'cancel', description: 'Скасувати незакінчене запрошення' },
      ],
    });
    await tgCall('setChatMenuButton', {
      chat_id,
      menu_button: { type: 'web_app', text: 'Конструктор', web_app: { url: APP_URL } },
    });
  }

  const state = loadState();
  const allowed_updates = ['message', 'callback_query', ...(HEARS_VOICE ? ['business_message', 'business_connection'] : [])];
  while (true) {
    const { ok, result } = await tgCall('getUpdates', { offset: state.offset, timeout: 25, allowed_updates }, 35_000);
    if (!ok) {
      await sleep(3000);
      continue;
    }
    for (const update of result) {
      state.offset = update.update_id + 1;
      log(update.callback_query ? `кнопка ${update.callback_query.data}` : 'повідомлення');
      if (!postpone(state, update)) await handleUpdate(state, update);
      fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
    }
    // Повна сотня означає, що Telegram віддав ще не все
    if (result.length < 100) await handleMissed(state);
  }
}

// У Node до 24.2 import.meta.main ще немає: там файл запускають лише напряму
if (import.meta.main ?? true) main();

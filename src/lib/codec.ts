import type { AudioTheme, InviteConfig, InviteTheme, MediaType } from '../types/invite';
// Розширення .ts потрібне, щоб bot/index.test.mjs читав цей файл напряму, без збірки
import { createDefaultInvite, MAX_EXTRA_DATES } from './defaults.ts';
import { isIsoDate } from './id.ts';

/** Дозволи етапу: третім у ньому їде їхня сума */
export const SEVERAL = 1;
export const OWN = 2;

/**
 * Компактне представлення запрошення для коротких `?d=` / `#data=` / `startapp=` посилань.
 * Стискається через deflate-raw + base64url (префікс `z`), із безпечним fallback на `j`.
 * Той самий формат збирає bot/index.mjs, а вже надіслані посилання мають відкриватися завжди:
 * нові поля лише додаємо, старі не перейменовуємо.
 */
export interface CompactInvite {
  r?: string; // recipientName
  s?: string; // senderName
  u?: string; // senderUsername
  q?: string; // questionText
  yl?: string; // questionYesLabel, якщо змінений
  nl?: string; // questionNoLabel, якщо змінений
  cp?: string; // cardPrompt, якщо змінений
  ih?: string; // introHint, якщо змінений
  th?: InviteTheme;
  dg?: 0 | 1; // dodgingNo
  mt?: MediaType;
  mp?: string; // id наліпки або смайлик
  at?: AudioTheme;
  al?: string; // audioTitle
  mu?: string; // external https media url (optional)
  st?: Array<[string, Array<[string, string]>, number?]>; // [stageTitle, [[emoji, label], ...], дозволи]
  hd?: string; // ticket header, якщо змінений
  ti?: string; // ticket title
  dt?: string; // YYYY-MM-DD
  ds?: string[]; // extraDates, якщо є
  od?: 1; // otherDay, якщо дозволено
  tm?: string; // HH:MM
  lo?: string; // location
  le?: string; // locationEmoji
  lu?: string; // locationUrl
  no?: string; // ticket note
  gr?: string; // greeting. Листівку збирає лише бот, тому в toCompact його немає
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(str: string): Uint8Array {
  const cleaned = str.replace(/[^A-Za-z0-9_-]/g, '');
  const padded = cleaned.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((cleaned.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Чи поїде файл разом із посиланням: він має лежати на іншому сайті, а його адреса — бути короткою */
export const fitsLink = (url: string): boolean => url.startsWith('https://') && url.length < 300;

/** Поля зі значенням undefined у JSON не потрапляють, а порожній рядок означає «стерто навмисно» */
export function toCompact(invite: InviteConfig): CompactInvite {
  const base = createDefaultInvite();
  const { media, ticket } = invite;
  const changed = (value: string, standard: string) => (value === standard ? undefined : value);
  return {
    r: invite.recipientName || undefined,
    s: invite.senderName || undefined,
    u: invite.senderUsername?.replace(/^@/, '') || undefined,
    q: invite.questionText,
    yl: changed(invite.questionYesLabel, base.questionYesLabel),
    nl: changed(invite.questionNoLabel, base.questionNoLabel),
    cp: changed(invite.cardPrompt, base.cardPrompt),
    ih: changed(invite.introHint, base.introHint),
    th: invite.theme,
    dg: invite.dodgingNo ? 1 : 0,
    mt: media.type,
    mp: media.preset,
    at: media.audioTheme,
    al: media.audioTitle || undefined,
    mu: media.url && fitsLink(media.url) ? media.url : undefined,
    st: invite.stages.map(({ title, options, multiple, own }) => {
      const allowed = (multiple ? SEVERAL : 0) + (own ? OWN : 0);
      const items = options.map((opt): [string, string] => [opt.emoji, opt.label]);
      return allowed ? [title, items, allowed] : [title, items];
    }),
    hd: changed(ticket.header, base.ticket.header),
    ti: ticket.title,
    dt: ticket.date,
    ds: ticket.extraDates?.length ? ticket.extraDates : undefined,
    od: ticket.otherDay ? 1 : undefined,
    tm: ticket.time,
    lo: ticket.location,
    le: ticket.locationEmoji,
    lu: ticket.locationUrl || undefined,
    no: ticket.note ?? '',
  };
}

export function fromCompact(c: CompactInvite): InviteConfig {
  const base = createDefaultInvite();
  return {
    ...base,
    title: c.ti || base.title,
    recipientName: c.r ?? '',
    senderName: c.s ?? '',
    senderUsername: c.u || undefined,
    introHint: c.ih ?? base.introHint,
    cardPrompt: c.cp ?? base.cardPrompt,
    questionText: c.q ?? base.questionText,
    questionYesLabel: c.yl ?? base.questionYesLabel,
    questionNoLabel: c.nl ?? base.questionNoLabel,
    dodgingNo: c.dg === undefined ? base.dodgingNo : Boolean(c.dg),
    theme: c.th || base.theme,
    greeting: c.gr,
    media: {
      // Власний відеокружок у посилання не влазить: без нього показуємо картинку, а не порожнє місце
      type: c.mt === 'circle' && !c.mu ? 'image' : c.mt || base.media.type,
      preset: c.mp || base.media.preset,
      audioTheme: c.at || base.media.audioTheme,
      audioTitle: c.al || base.media.audioTitle,
      url: c.mu || undefined,
    },
    stages: Array.isArray(c.st)
      ? c.st.map(([title, options, allowed = 0], sIdx) => ({
          id: `st_${sIdx}`,
          title: title || `Етап ${sIdx + 1}`,
          options: Array.isArray(options)
            ? options.map(([emoji, label], oIdx) => ({
                id: `opt_${sIdx}_${oIdx}`,
                emoji: emoji || '✨',
                label: label || 'Варіант',
              }))
            : [],
          multiple: Boolean(allowed & SEVERAL),
          own: Boolean(allowed & OWN),
        }))
      : base.stages,
    ticket: {
      header: c.hd ?? base.ticket.header,
      title: c.ti ?? base.ticket.title,
      date: c.dt ?? base.ticket.date,
      extraDates: Array.isArray(c.ds) ? c.ds.map(String).filter(isIsoDate).slice(0, MAX_EXTRA_DATES) : [],
      otherDay: Boolean(c.od),
      time: c.tm ?? base.ticket.time,
      location: c.lo ?? base.ticket.location,
      locationEmoji: c.le ?? base.ticket.locationEmoji,
      locationUrl: c.lu ?? '',
      note: c.no ?? base.ticket.note,
    },
  };
}

/** Читаємо і пишемо ПАРАЛЕЛЬНО, щоб уникнути deadlock у WebView / Chrome! */
async function pipeBytes(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const output = new Response(stream.readable).arrayBuffer();
  const writer = stream.writable.getWriter();
  // Помилку пошкоджених даних отримаємо з output; тут гасимо лише її дублікат
  void writer.write(input as BufferSource).catch(() => {});
  void writer.close().catch(() => {});
  return new Uint8Array(await output);
}

export async function encodeInviteCompactAsync(invite: InviteConfig): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(toCompact(invite)));
  try {
    const compressed = await pipeBytes(raw, new CompressionStream('deflate-raw'));
    if (compressed.length < raw.length) return `z${bytesToBase64Url(compressed)}`;
  } catch {
    // Старий браузер без CompressionStream: посилання буде довшим, але робочим
  }
  return `j${bytesToBase64Url(raw)}`;
}

/** null — посилання пошкоджене або браузер застарий, щоб його розпакувати */
export async function decodeInvitePayloadAsync(encoded: string): Promise<InviteConfig | null> {
  try {
    const payload = decodeURIComponent(encoded).trim();
    const bytes = base64UrlToBytes(payload.slice(1));
    const raw = payload.startsWith('z')
      ? await pipeBytes(bytes, new DecompressionStream('deflate-raw'))
      : bytes;
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as CompactInvite | null;
    return parsed && typeof parsed === 'object' ? fromCompact(parsed) : null;
  } catch {
    return null;
  }
}

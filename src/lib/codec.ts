import type { AudioTheme, ImagePreset, InviteConfig, InviteTheme, MediaType } from '../types/invite';
import { createDefaultInvite } from './defaults';

/**
 * Компактне представлення запрошення для коротких `?d=` / `#data=` / `startapp=` посилань.
 * Стискається через deflate-raw + base64url (префікс `z`), із безпечним fallback на `j`.
 */
export interface CompactInvite {
  r?: string; // recipientName
  s?: string; // senderName
  u?: string; // senderUsername
  q?: string; // questionText
  cp?: string; // cardPrompt
  ih?: string; // introHint
  th?: InviteTheme;
  dg?: 0 | 1; // dodgingNo
  mt?: MediaType;
  mp?: ImagePreset;
  at?: AudioTheme;
  al?: string; // audioTitle
  mu?: string; // external https media url (optional)
  st?: Array<[string, Array<[string, string]>]>; // [stageTitle, [[emoji, label], ...]]
  ti?: string; // ticket title
  dt?: string; // YYYY-MM-DD
  tm?: string; // HH:MM
  lo?: string; // location
  le?: string; // locationEmoji
  lu?: string; // locationUrl
  no?: string; // ticket note
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const cleaned = str.replace(/[^A-Za-z0-9_-]/g, '');
  const padded = cleaned.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((cleaned.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function toCompact(invite: InviteConfig): CompactInvite {
  return {
    ...(invite.recipientName ? { r: invite.recipientName } : {}),
    ...(invite.senderName ? { s: invite.senderName } : {}),
    ...(invite.senderUsername ? { u: invite.senderUsername.replace(/^@/, '') } : {}),
    q: invite.questionText,
    ...(invite.cardPrompt ? { cp: invite.cardPrompt } : {}),
    ...(invite.introHint ? { ih: invite.introHint } : {}),
    th: invite.theme,
    dg: invite.dodgingNo ? 1 : 0,
    mt: invite.media.type,
    ...(invite.media.preset ? { mp: invite.media.preset } : {}),
    at: invite.media.audioTheme,
    ...(invite.media.audioTitle ? { al: invite.media.audioTitle } : {}),
    ...(invite.media.url && invite.media.url.startsWith('https://') && invite.media.url.length < 300
      ? { mu: invite.media.url }
      : {}),
    st: invite.stages.map((stage) => [
      stage.title,
      stage.options.map((opt) => [opt.emoji, opt.label]),
    ]),
    ti: invite.ticket.title,
    dt: invite.ticket.date,
    tm: invite.ticket.time,
    lo: invite.ticket.location,
    le: invite.ticket.locationEmoji,
    ...(invite.ticket.locationUrl ? { lu: invite.ticket.locationUrl } : {}),
    ...(invite.ticket.note ? { no: invite.ticket.note } : {}),
  };
}

export function fromCompact(c: CompactInvite): InviteConfig {
  const base = createDefaultInvite();
  return {
    ...base,
    title: c.ti || base.title,
    recipientName: c.r ?? '',
    senderName: c.s ?? '',
    senderUsername: c.u || base.senderUsername,
    introHint: c.ih || base.introHint,
    cardPrompt: c.cp || base.cardPrompt,
    questionText: c.q || base.questionText,
    dodgingNo: c.dg === undefined ? base.dodgingNo : Boolean(c.dg),
    theme: c.th || base.theme,
    media: {
      ...base.media,
      type: c.mt || base.media.type,
      preset: c.mp || base.media.preset,
      audioTheme: c.at || base.media.audioTheme,
      audioTitle: c.al || base.media.audioTitle,
      url: c.mu || undefined,
    },
    stages: Array.isArray(c.st)
      ? c.st.map(([title, options], sIdx) => ({
          id: `st_${sIdx}`,
          title: title || `Етап ${sIdx + 1}`,
          options: Array.isArray(options)
            ? options.map(([emoji, label], oIdx) => ({
                id: `opt_${sIdx}_${oIdx}`,
                emoji: emoji || '✨',
                label: label || 'Варіант',
              }))
            : [],
        }))
      : base.stages,
    ticket: {
      ...base.ticket,
      title: c.ti || base.ticket.title,
      date: c.dt || base.ticket.date,
      time: c.tm || base.ticket.time,
      location: c.lo || base.ticket.location,
      locationEmoji: c.le || base.ticket.locationEmoji,
      locationUrl: c.lu || '',
      note: c.no ?? base.ticket.note,
    },
  };
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    // Читаємо і пишемо ПАРАЛЕЛЬНО, щоб уникнути deadlock у WebView / Chrome!
    const readPromise = new Response(cs.readable).arrayBuffer();
    const writer = cs.writable.getWriter();
    await writer.write(input as unknown as BufferSource);
    await writer.close();
    const buf = await readPromise;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const readPromise = new Response(ds.readable).arrayBuffer();
  const writer = ds.writable.getWriter();
  await writer.write(input as unknown as BufferSource);
  await writer.close();
  const buf = await readPromise;
  return new Uint8Array(buf);
}

export async function encodeInviteCompactAsync(invite: InviteConfig): Promise<string> {
  const json = JSON.stringify(toCompact(invite));
  const raw = new TextEncoder().encode(json);
  const compressed = await deflateBytes(raw);
  if (compressed && compressed.length < raw.length) {
    return `z${bytesToBase64Url(compressed)}`;
  }
  return `j${bytesToBase64Url(raw)}`;
}

export function encodeInviteForHash(invite: InviteConfig): string {
  const json = JSON.stringify(toCompact(invite));
  const bytes = new TextEncoder().encode(json);
  return `j${bytesToBase64Url(bytes)}`;
}

export async function decodeInvitePayloadAsync(encoded: string): Promise<InviteConfig | null> {
  try {
    if (!encoded) return null;
    const trimmed = decodeURIComponent(encoded).trim();
    if (trimmed.startsWith('z')) {
      const compressed = base64UrlToBytes(trimmed.slice(1));
      const raw = await inflateBytes(compressed);
      const parsed = JSON.parse(new TextDecoder().decode(raw)) as CompactInvite;
      return fromCompact(parsed);
    }
    const rawStr = trimmed.startsWith('j') ? trimmed.slice(1) : trimmed;
    const bytes = base64UrlToBytes(rawStr);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if ('ticket' in parsed && 'stages' in parsed) {
      return parsed as unknown as InviteConfig;
    }
    return fromCompact(parsed as CompactInvite);
  } catch {
    return null;
  }
}

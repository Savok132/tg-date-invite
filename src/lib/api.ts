import type {
  InviteConfig,
  InviteResponse,
  SavedInviteMeta,
  ServerConfig,
} from '../types/invite';
import { decodeInvitePayloadAsync, encodeInviteCompactAsync } from './codec';
import { makeId } from './id';
import { getTgInitData, getTgUser } from './telegram';

const SAVED_KEY = 'tg_date_invite_saved_v1';
const LOCAL_INVITES_KEY = 'tg_date_invite_store_v1';
const LOCAL_RESPONSES_KEY = 'tg_date_invite_responses_v1';

const STATIC_CONFIG: ServerConfig = {
  mode: 'static',
  persistent: false,
  botUsername: '',
  miniAppShortName: '',
  notificationsEnabled: false,
};

export async function fetchServerConfig(): Promise<ServerConfig> {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (!res.ok) return STATIC_CONFIG;
    const data = (await res.json()) as ServerConfig;
    if (!data || typeof data.mode !== 'string') return STATIC_CONFIG;
    return data;
  } catch {
    return STATIC_CONFIG;
  }
}

export async function uploadMediaFile(
  blob: Blob,
  contentType: string,
  config: ServerConfig,
): Promise<{ url: string; remote: boolean }> {
  if (config.persistent) {
    try {
      const res = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': contentType || 'application/octet-stream' },
        body: blob,
      });
      if (res.ok) {
        const data = (await res.json()) as { url: string };
        return { url: data.url, remote: true };
      }
    } catch {
      // Fall back to Data URL for preview
    }
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  return { url: dataUrl, remote: false };
}

async function buildShareUrls(
  id: string,
  invite: InviteConfig,
  botUsername: string,
  shortName: string,
  isStatic: boolean,
): Promise<{ shareUrl: string; tgUrl?: string }> {
  const cleanPath = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');
  const originBase = `${window.location.origin}${cleanPath}`;
  if (isStatic) {
    const encoded = await encodeInviteCompactAsync(invite);
    // Використовуємо ?d= (query param), бо Telegram web_app перезаписує #hash своїм #tgWebAppData=...
    const shareUrl = `${originBase}/?d=${encoded}`;
    const tgUrl =
      botUsername && encoded.length <= 512
        ? shortName
          ? `https://t.me/${botUsername}/${shortName}?startapp=${encoded}`
          : `https://t.me/${botUsername}?startapp=${encoded}`
        : undefined;
    return { shareUrl, tgUrl };
  }
  const shareUrl = `${originBase}/i/${id}`;
  if (botUsername) {
    const tgUrl = shortName
      ? `https://t.me/${botUsername}/${shortName}?startapp=${id}`
      : `https://t.me/${botUsername}?startapp=${id}`;
    return { shareUrl, tgUrl };
  }
  return { shareUrl };
}

export async function publishInvite(
  invite: InviteConfig,
  config: ServerConfig,
  creatorChatId?: string,
): Promise<SavedInviteMeta> {
  if (config.persistent) {
    try {
      const res = await fetch('/api/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invite,
          initData: getTgInitData(),
          creatorChatId: creatorChatId?.trim() || undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          id: string;
          ownerToken: string;
          invite: InviteConfig;
          botUsername?: string;
          miniAppShortName?: string;
        };
        const urls = await buildShareUrls(
          data.id,
          data.invite,
          data.botUsername || config.botUsername,
          data.miniAppShortName || config.miniAppShortName,
          false,
        );
        const meta: SavedInviteMeta = {
          id: data.id,
          ownerToken: data.ownerToken,
          title: data.invite.title || data.invite.ticket.title,
          recipientName: data.invite.recipientName,
          createdAt: new Date().toISOString(),
          shareUrl: urls.shareUrl,
          tgUrl: urls.tgUrl,
          isStatic: false,
          invite: data.invite,
        };
        saveInviteMeta(meta);
        return meta;
      }
    } catch {
      // fallback to static hash below
    }
  }

  const id = makeId('inv', 8);
  const ownerToken = makeId('own', 12);
  const storedInvite = { ...invite, id };
  saveLocalInvite(id, storedInvite);
  const urls = await buildShareUrls(id, storedInvite, config.botUsername, config.miniAppShortName, true);
  const meta: SavedInviteMeta = {
    id,
    ownerToken,
    title: storedInvite.title || storedInvite.ticket.title,
    recipientName: storedInvite.recipientName,
    createdAt: new Date().toISOString(),
    shareUrl: urls.shareUrl,
    tgUrl: urls.tgUrl,
    isStatic: true,
    invite: storedInvite,
  };
  saveInviteMeta(meta);
  return meta;
}

export async function loadInviteById(id: string): Promise<InviteConfig | null> {
  try {
    const res = await fetch(`/api/invites/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { invite: InviteConfig };
      return data.invite;
    }
  } catch {
    // fallback to local store
  }
  const localMap = readJson<Record<string, InviteConfig>>(LOCAL_INVITES_KEY, {});
  return localMap[id] ?? null;
}

export async function loadInviteFromQuery(): Promise<InviteConfig | null> {
  const params = new URLSearchParams(window.location.search);
  const encoded = params.get('d') || params.get('data');
  if (!encoded) return null;
  return decodeInvitePayloadAsync(encoded);
}

export async function loadInviteFromHash(): Promise<InviteConfig | null> {
  const hash = window.location.hash || '';
  const match = hash.match(/data=([A-Za-z0-9_%-]+)/);
  if (!match) return null;
  return decodeInvitePayloadAsync(match[1]);
}

export async function loadInviteFromParam(param: string): Promise<InviteConfig | null> {
  if (param.startsWith('z') || param.startsWith('j')) {
    return decodeInvitePayloadAsync(param);
  }
  return null;
}

export async function submitInviteResponse(
  inviteId: string | undefined,
  payload: Omit<InviteResponse, 'id' | 'inviteId' | 'receivedAt'>,
): Promise<{ ok: boolean; notified: boolean }> {
  const tgUser = getTgUser();
  const fullPayload = {
    ...payload,
    responderName:
      payload.responderName ||
      [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ') ||
      undefined,
    responderUsername: payload.responderUsername || tgUser?.username || undefined,
    responderTelegramId: payload.responderTelegramId || tgUser?.id || undefined,
    initData: getTgInitData(),
  };

  if (inviteId) {
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(inviteId)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullPayload),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok: boolean; notified?: boolean };
        saveLocalResponse(inviteId, {
          ...fullPayload,
          id: makeId('r', 8),
          inviteId,
          receivedAt: new Date().toISOString(),
        });
        return { ok: true, notified: Boolean(data.notified) };
      }
    } catch {
      // fallback to local storage
    }
    saveLocalResponse(inviteId, {
      ...fullPayload,
      id: makeId('r', 8),
      inviteId,
      receivedAt: new Date().toISOString(),
    });
  }
  return { ok: true, notified: false };
}

export async function fetchInviteResponses(meta: SavedInviteMeta): Promise<InviteResponse[]> {
  if (!meta.isStatic) {
    try {
      const res = await fetch(
        `/api/invites/${encodeURIComponent(meta.id)}/responses?ownerToken=${encodeURIComponent(meta.ownerToken)}`,
        { cache: 'no-store' },
      );
      if (res.ok) {
        const data = (await res.json()) as { responses: InviteResponse[] };
        return data.responses || [];
      }
    } catch {
      // fallback to local
    }
  }
  const map = readJson<Record<string, InviteResponse[]>>(LOCAL_RESPONSES_KEY, {});
  return map[meta.id] ?? [];
}

export async function deleteSavedInvite(meta: SavedInviteMeta): Promise<void> {
  if (!meta.isStatic) {
    try {
      await fetch(
        `/api/invites/${encodeURIComponent(meta.id)}?ownerToken=${encodeURIComponent(meta.ownerToken)}`,
        { method: 'DELETE' },
      );
    } catch {
      // ignore remote error
    }
  }
  const next = getSavedInvites().filter((i) => i.id !== meta.id);
  localStorage.setItem(SAVED_KEY, JSON.stringify(next));
}

export function getSavedInvites(): SavedInviteMeta[] {
  return readJson<SavedInviteMeta[]>(SAVED_KEY, []);
}

function saveInviteMeta(meta: SavedInviteMeta): void {
  try {
    const list = getSavedInvites().filter((i) => i.id !== meta.id);
    list.unshift(meta);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Не блокуємо створення посилання, якщо localStorage заповнений (наприклад, велике фото)
  }
}

function saveLocalInvite(id: string, invite: InviteConfig): void {
  const map = readJson<Record<string, InviteConfig>>(LOCAL_INVITES_KEY, {});
  map[id] = invite;
  try {
    localStorage.setItem(LOCAL_INVITES_KEY, JSON.stringify(map));
  } catch {
    // ignore quota exceeded
  }
}

function saveLocalResponse(inviteId: string, resp: InviteResponse): void {
  const map = readJson<Record<string, InviteResponse[]>>(LOCAL_RESPONSES_KEY, {});
  const list = map[inviteId] ?? [];
  list.unshift(resp);
  map[inviteId] = list.slice(0, 20);
  try {
    localStorage.setItem(LOCAL_RESPONSES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

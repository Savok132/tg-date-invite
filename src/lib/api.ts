import type {
  InviteConfig,
  InviteResponse,
  SavedInviteMeta,
  ServerConfig,
} from '../types/invite';
import {
  decodeInvitePayloadAsync,
  encodeInviteCompactAsync,
  fromCompact,
  toCompact,
} from './codec';
import { makeId } from './id';
import { getStartParam, getTgInitData, getTgUser } from './telegram';

const SAVED_KEY = 'tg_date_invite_saved_v1';

/** Збірка для GitHub Pages (`--base=./`) живе без сервера, тож до /api там не звертаємось */
const HAS_API = import.meta.env.BASE_URL === '/';

export const STATIC_CONFIG: ServerConfig = {
  mode: 'static',
  persistent: false,
  botUsername: '',
  miniAppShortName: '',
  notificationsEnabled: false,
};

export async function fetchServerConfig(): Promise<ServerConfig> {
  if (!HAS_API) return STATIC_CONFIG;
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    const data = res.ok ? ((await res.json()) as ServerConfig | null) : null;
    return typeof data?.mode === 'string' ? data : STATIC_CONFIG;
  } catch {
    return STATIC_CONFIG;
  }
}

/** Повертає адресу файлу на сервері або кидає помилку. Content-Type браузер бере з blob.type */
export async function uploadMediaFile(blob: Blob): Promise<string> {
  const res = await fetch('/api/media', { method: 'POST', body: blob });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return ((await res.json()) as { url: string }).url;
}

function buildTgUrl(botUsername: string, shortName: string, startParam: string): string | undefined {
  // Telegram обмежує startapp 512 символами
  if (!botUsername || startParam.length > 512) return undefined;
  return `https://t.me/${botUsername}${shortName ? `/${shortName}` : ''}?startapp=${startParam}`;
}

export async function publishInvite(
  invite: InviteConfig,
  config: ServerConfig,
  creatorChatId?: string,
): Promise<SavedInviteMeta> {
  const common = {
    title: invite.ticket.title || invite.title,
    recipientName: invite.recipientName,
    createdAt: new Date().toISOString(),
  };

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
        const data = (await res.json()) as { id: string; ownerToken: string; invite: InviteConfig };
        return saveInviteMeta({
          ...common,
          id: data.id,
          ownerToken: data.ownerToken,
          shareUrl: `${window.location.origin}/i/${data.id}`,
          tgUrl: buildTgUrl(config.botUsername, config.miniAppShortName, data.id),
          isStatic: false,
          invite: data.invite,
        });
      }
    } catch {
      // Сервер недоступний: нижче збираємо посилання, якому він не потрібен
    }
  }

  const encoded = await encodeInviteCompactAsync(invite);
  const base = `${window.location.origin}${window.location.pathname.replace(/\/(index\.html)?$/, '')}`;
  return saveInviteMeta({
    ...common,
    id: makeId('inv', 8),
    ownerToken: '',
    // ?d= (query param), бо Telegram web_app перезаписує #hash своїм #tgWebAppData=...
    shareUrl: `${base}/?d=${encoded}`,
    tgUrl: buildTgUrl(config.botUsername, config.miniAppShortName, encoded),
    isStatic: true,
    // Рівно те, що побачить отримувач
    invite: fromCompact(toCompact(invite)),
  });
}

/** Яке запрошення просить адреса: ?d=…, старе #data=…, /i/<id> або startapp=… */
export function getInviteRef(): string | null {
  const params = new URLSearchParams(window.location.search);
  return (
    params.get('d') ||
    params.get('data') ||
    window.location.hash.match(/[#&]data=([A-Za-z0-9_%-]+)/)?.[1] ||
    window.location.pathname.match(/\/i\/([A-Za-z0-9_-]+)/)?.[1] ||
    getStartParam()
  );
}

export async function loadInvite(ref: string): Promise<InviteConfig | null> {
  const inline = await decodeInvitePayloadAsync(ref);
  if (inline || !HAS_API) return inline;
  try {
    const res = await fetch(`/api/invites/${encodeURIComponent(ref)}`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as { invite: InviteConfig }).invite : null;
  } catch {
    return null;
  }
}

/** 'manual' — до сервера відповідь не дійшла, її треба надіслати повідомленням */
export async function submitInviteResponse(
  inviteId: string,
  payload: Pick<InviteResponse, 'accepted' | 'choices' | 'dodgeCount' | 'note'>,
): Promise<'notified' | 'sent' | 'manual'> {
  const tgUser = getTgUser();
  try {
    const res = await fetch(`/api/invites/${encodeURIComponent(inviteId)}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        responderName: [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ') || undefined,
        responderUsername: tgUser?.username,
        initData: getTgInitData(),
      }),
    });
    if (!res.ok) return 'manual';
    return ((await res.json()) as { notified?: boolean }).notified ? 'notified' : 'sent';
  } catch {
    return 'manual';
  }
}

export async function fetchInviteResponses(meta: SavedInviteMeta): Promise<InviteResponse[]> {
  if (meta.isStatic) return [];
  try {
    const res = await fetch(
      `/api/invites/${encodeURIComponent(meta.id)}/responses?ownerToken=${encodeURIComponent(meta.ownerToken)}`,
      { cache: 'no-store' },
    );
    return res.ok ? (((await res.json()) as { responses?: InviteResponse[] }).responses ?? []) : [];
  } catch {
    return [];
  }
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
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') as SavedInviteMeta[];
  } catch {
    return [];
  }
}

function saveInviteMeta(meta: SavedInviteMeta): SavedInviteMeta {
  try {
    const list = [meta, ...getSavedInvites()].slice(0, 30);
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    // Не блокуємо створення посилання, якщо localStorage заповнений або вимкнений
  }
  return meta;
}

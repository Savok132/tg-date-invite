import type { Env, StoredInviteRecord, StoredResponse } from './types';
import {
  escapeHtml,
  handleTelegramWebhook,
  sendTelegramMessage,
  verifyTelegramInitData,
} from './telegram';

const MAX_MEDIA_BYTES = 18 * 1024 * 1024;
const MAX_JSON_BYTES = 512 * 1024;
/** Етапів буває з десяток, і на кожному можна обрати кілька варіантів */
const MAX_CHOICES = 60;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function randomSlug(len = 8): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function randomToken(len = 24): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

/** Текст ззовні: інший тип стає порожнім рядком, а задовгий обрізається */
function safeText(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

function isValidChatId(val: unknown): val is string {
  return typeof val === 'string' && /^-?\d{5,20}$/.test(val.trim());
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    try {
      // Telegram Bot webhook
      if (pathname === '/api/telegram/webhook' && method === 'POST') {
        return handleTelegramWebhook(request, env);
      }

      // Public runtime config
      if (pathname === '/api/config' && method === 'GET') {
        return jsonResponse({
          mode: 'worker',
          persistent: true,
          botUsername: env.TELEGRAM_BOT_USERNAME || '',
          miniAppShortName: env.MINI_APP_SHORT_NAME || '',
          notificationsEnabled: Boolean(env.TELEGRAM_BOT_TOKEN),
        });
      }

      // Upload media (photo / voice / video circle)
      if (pathname === '/api/media' && method === 'POST') {
        const contentLength = Number(request.headers.get('content-length') || 0);
        if (contentLength > MAX_MEDIA_BYTES) {
          return jsonResponse({ error: 'Файл завеликий (максимум 18 МБ)' }, 413);
        }
        // Лише медіа: HTML чи SVG з цього ж домену міг би виконати чужий скрипт
        const contentType = request.headers.get('content-type') || '';
        if (!/^(image\/(jpeg|png|webp|gif)|audio\/|video\/)/.test(contentType)) {
          return jsonResponse({ error: 'Потрібне фото, аудіо або відео' }, 415);
        }
        const data = await request.arrayBuffer();
        if (!data.byteLength) return jsonResponse({ error: 'Порожній файл' }, 400);
        if (data.byteLength > MAX_MEDIA_BYTES) {
          return jsonResponse({ error: 'Файл завеликий (максимум 18 МБ)' }, 413);
        }

        const id = `m_${randomSlug(14)}`;
        await env.INVITES_KV.put(`media:${id}`, data, {
          metadata: { contentType, size: data.byteLength, createdAt: Date.now() },
        });
        return jsonResponse({ id, url: `/media/${id}`, contentType, size: data.byteLength }, 201);
      }

      // Serve stored media
      const mediaMatch = pathname.match(/^\/media\/([a-zA-Z0-9_-]+)$/);
      if (mediaMatch && method === 'GET') {
        const id = safeId(mediaMatch[1]);
        const result = await env.INVITES_KV.getWithMetadata<{ contentType?: string }>(
          `media:${id}`,
          'arrayBuffer',
        );
        if (!result.value) return new Response('Not found', { status: 404 });
        const headers = {
          'Content-Type': result.metadata?.contentType || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Accept-Ranges': 'bytes',
        };
        // iPhone програє аудіо й відео лише тоді, коли сервер уміє віддавати їх частинами
        const range = request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
        const size = result.value.byteLength;
        const start = Number(range?.[1]);
        const end = Math.min(Number(range?.[2] || size), size - 1);
        if (range && start <= end) {
          return new Response(result.value.slice(start, end + 1), {
            status: 206,
            headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}` },
          });
        }
        return new Response(result.value, { headers });
      }

      // Create invite
      if (pathname === '/api/invites' && method === 'POST') {
        const raw = await request.text();
        if (raw.length > MAX_JSON_BYTES) {
          return jsonResponse({ error: 'Занадто великий обʼєм даних' }, 413);
        }
        const body = JSON.parse(raw) as {
          invite?: Record<string, unknown>;
          initData?: string;
          creatorChatId?: string;
        };
        if (!body || typeof body.invite !== 'object' || !body.invite) {
          return jsonResponse({ error: 'Некоректні дані запрошення' }, 400);
        }

        const verifiedUser = await verifyTelegramInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
        const creatorChatId = verifiedUser
          ? String(verifiedUser.id)
          : isValidChatId(body.creatorChatId)
            ? body.creatorChatId.trim()
            : '';

        const id = randomSlug(8);
        const ownerToken = randomToken(18);
        const record: StoredInviteRecord = {
          id,
          ownerToken,
          creatorChatId,
          createdAt: new Date().toISOString(),
          invite: { ...body.invite, id },
        };

        await env.INVITES_KV.put(`invite:${id}`, JSON.stringify(record));
        return jsonResponse(
          {
            id,
            ownerToken,
            invite: record.invite,
            botUsername: env.TELEGRAM_BOT_USERNAME || '',
            miniAppShortName: env.MINI_APP_SHORT_NAME || '',
          },
          201,
        );
      }

      // Get / Delete single invite
      const inviteMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)$/);
      if (inviteMatch && method === 'GET') {
        const id = safeId(inviteMatch[1]);
        const record = await env.INVITES_KV.get<StoredInviteRecord>(`invite:${id}`, 'json');
        if (!record) return jsonResponse({ error: 'Запрошення не знайдено' }, 404);
        return jsonResponse({ id: record.id, invite: record.invite });
      }

      if (inviteMatch && method === 'DELETE') {
        const id = safeId(inviteMatch[1]);
        const ownerToken = url.searchParams.get('ownerToken') || '';
        const record = await env.INVITES_KV.get<StoredInviteRecord>(`invite:${id}`, 'json');
        if (!record) return jsonResponse({ error: 'Не знайдено' }, 404);
        if (!ownerToken || record.ownerToken !== ownerToken) {
          return jsonResponse({ error: 'Немає доступу' }, 403);
        }
        await env.INVITES_KV.delete(`invite:${id}`);
        await env.INVITES_KV.delete(`responses:${id}`);
        return jsonResponse({ ok: true });
      }

      // Submit response + notify creator in Telegram
      const respMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)\/respond$/);
      if (respMatch && method === 'POST') {
        const id = safeId(respMatch[1]);
        const record = await env.INVITES_KV.get<StoredInviteRecord>(`invite:${id}`, 'json');
        if (!record) return jsonResponse({ error: 'Запрошення не знайдено' }, 404);

        const raw = await request.text();
        if (raw.length > 64 * 1024) return jsonResponse({ error: 'Занадто велика відповідь' }, 413);
        const body = JSON.parse(raw) as Partial<StoredResponse> & { initData?: string };

        const verifiedUser = await verifyTelegramInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
        const choices = (Array.isArray(body.choices) ? body.choices : [])
          .slice(0, MAX_CHOICES)
          .map((c) => ({
            stageId: safeText(c?.stageId, 40),
            stageTitle: safeText(c?.stageTitle, 100),
            optionId: safeText(c?.optionId, 40),
            emoji: safeText(c?.emoji, 20),
            label: safeText(c?.label, 100),
          }))
          .filter((c) => c.label);

        const entry: StoredResponse = {
          id: randomSlug(10),
          inviteId: id,
          accepted: Boolean(body.accepted ?? true),
          responderName: verifiedUser
            ? [verifiedUser.first_name, verifiedUser.last_name].filter(Boolean).join(' ')
            : typeof body.responderName === 'string'
              ? body.responderName.slice(0, 80)
              : undefined,
          responderUsername: verifiedUser?.username || (typeof body.responderUsername === 'string' ? body.responderUsername.slice(0, 64) : undefined),
          responderTelegramId: verifiedUser?.id,
          choices,
          dodgeCount: typeof body.dodgeCount === 'number' ? Math.max(0, Math.min(999, Math.round(body.dodgeCount))) : 0,
          note: safeText(body.note, 400) || undefined,
          receivedAt: new Date().toISOString(),
        };

        const existing = (await env.INVITES_KV.get<StoredResponse[]>(`responses:${id}`, 'json')) || [];
        existing.unshift(entry);
        await env.INVITES_KV.put(`responses:${id}`, JSON.stringify(existing.slice(0, 40)));

        let notified = false;
        if (env.TELEGRAM_BOT_TOKEN && record.creatorChatId) {
          const whoBase = entry.responderName || record.invite.recipientName || 'Хтось особливий';
          const who = entry.responderUsername
            ? `${escapeHtml(whoBase)} (@${escapeHtml(entry.responderUsername)})`
            : escapeHtml(whoBase);
          const { date, time, location } = record.invite.ticket ?? {};
          // Дату з кількох людина обирає окремим етапом: «date» і «own» — id з src/lib/answer.ts
          const day = choices.find((c) => c.stageId === 'date');
          const when =
            day?.optionId === 'own'
              ? day.label
              : [String(day?.optionId || date || '').split('-').reverse().join('.'), time].filter(Boolean).join(', ');
          const plan = new Map<string, string[]>();
          for (const c of choices) {
            if (c === day) continue;
            const line = `${escapeHtml(c.emoji)} <b>${escapeHtml(c.label)}</b>`.trim();
            plan.set(c.stageTitle, [...(plan.get(c.stageTitle) ?? []), line]);
          }
          const lines = [...plan].map(([title, items]) => `• ${escapeHtml(title)}: ${items.join(', ')}`);
          // У повідомлення Telegram влазить 4096 символів, а повна відповідь лишається на сервері
          while (lines.join('\n').length > 3000) lines.splice(-2, 2, '…');
          const choicesHtml = lines.join('\n');

          const msg = [
            `💌 <b>Нова відповідь на запрошення!</b>`,
            `Від: <b>${who}</b>`,
            `Подія: ${escapeHtml(record.invite.ticket?.title || record.invite.title || 'Побачення')}`,
            entry.accepted ? when && `Коли: ${escapeHtml(when)}` : '🕒 <b>Хоче, але краще в інший день або час</b>',
            entry.accepted && location && `Місце: ${escapeHtml(location)}`,
            entry.dodgeCount > 0
              ? `Спроб натиснути «${escapeHtml(record.invite.questionNoLabel || 'Подумаю')}»: <b>${entry.dodgeCount}</b> 😉`
              : '',
            choicesHtml ? `\n<b>Обраний план:</b>\n${choicesHtml}` : '',
            entry.note ? `\n💬 <i>«${escapeHtml(entry.note)}»</i>` : '',
          ]
            .filter(Boolean)
            .join('\n');

          notified = await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, record.creatorChatId, msg);
        }

        return jsonResponse({ ok: true, response: entry, notified }, 201);
      }

      // List responses (protected by ownerToken)
      const listRespMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)\/responses$/);
      if (listRespMatch && method === 'GET') {
        const id = safeId(listRespMatch[1]);
        const ownerToken = url.searchParams.get('ownerToken') || '';
        const record = await env.INVITES_KV.get<StoredInviteRecord>(`invite:${id}`, 'json');
        if (!record) return jsonResponse({ error: 'Не знайдено' }, 404);
        if (!ownerToken || record.ownerToken !== ownerToken) {
          return jsonResponse({ error: 'Немає доступу' }, 403);
        }
        const responses = (await env.INVITES_KV.get<StoredResponse[]>(`responses:${id}`, 'json')) || [];
        return jsonResponse({ responses });
      }

      // SPA static assets fallback (handles /, /i/:id, JS/CSS)
      return env.ASSETS.fetch(request);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Internal server error' },
        500,
      );
    }
  },
};

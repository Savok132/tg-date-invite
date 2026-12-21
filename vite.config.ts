import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const DATA_DIR = path.resolve(process.cwd(), '.local-data');
const INVITES_DIR = path.join(DATA_DIR, 'invites');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const RESPONSES_DIR = path.join(DATA_DIR, 'responses');

function ensureDirs() {
  for (const dir of [INVITES_DIR, MEDIA_DIR, RESPONSES_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function readBodyBuffer(req: IncomingMessage, maxBytes = 25 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function randomSlug(len = 8): string {
  return crypto.randomBytes(len).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, len);
}

function localApiPlugin(): Plugin {
  return {
    name: 'local-invite-api',
    configureServer(server) {
      ensureDirs();
      const env = loadEnv(server.config.mode, process.cwd(), '');

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const url = new URL(rawUrl, 'http://localhost');
        const pathname = url.pathname;
        const method = req.method || 'GET';

        if (!pathname.startsWith('/api/') && !pathname.startsWith('/media/')) {
          return next();
        }

        try {
          if (pathname === '/api/config' && method === 'GET') {
            return sendJson(res, 200, {
              mode: 'local',
              persistent: true,
              botUsername: env.TELEGRAM_BOT_USERNAME || '',
              miniAppShortName: env.MINI_APP_SHORT_NAME || '',
              notificationsEnabled: Boolean(env.TELEGRAM_BOT_TOKEN),
            });
          }

          if (pathname === '/api/media' && method === 'POST') {
            const contentType = String(req.headers['content-type'] || 'application/octet-stream');
            const buf = await readBodyBuffer(req, 20 * 1024 * 1024);
            if (!buf.length) return sendJson(res, 400, { error: 'Empty media file' });
            const id = `m_${randomSlug(12)}`;
            fs.writeFileSync(path.join(MEDIA_DIR, id), buf);
            fs.writeFileSync(
              path.join(MEDIA_DIR, `${id}.meta.json`),
              JSON.stringify({ contentType, size: buf.length, createdAt: Date.now() }),
            );
            return sendJson(res, 201, { id, url: `/media/${id}`, contentType, size: buf.length });
          }

          const mediaMatch = pathname.match(/^\/media\/([a-zA-Z0-9_-]+)$/);
          if (mediaMatch && method === 'GET') {
            const id = safeId(mediaMatch[1]);
            const filePath = path.join(MEDIA_DIR, id);
            const metaPath = path.join(MEDIA_DIR, `${id}.meta.json`);
            if (!fs.existsSync(filePath)) {
              res.statusCode = 404;
              return res.end('Not found');
            }
            const meta = fs.existsSync(metaPath)
              ? JSON.parse(fs.readFileSync(metaPath, 'utf-8'))
              : { contentType: 'application/octet-stream' };
            res.statusCode = 200;
            res.setHeader('Content-Type', meta.contentType);
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            const stream = fs.createReadStream(filePath);
            return stream.pipe(res);
          }

          if (pathname === '/api/invites' && method === 'POST') {
            const buf = await readBodyBuffer(req, 2 * 1024 * 1024);
            const body = JSON.parse(buf.toString('utf-8')) as {
              invite: Record<string, unknown>;
              creatorChatId?: string;
            };
            if (!body || typeof body.invite !== 'object' || !body.invite) {
              return sendJson(res, 400, { error: 'Invalid invite payload' });
            }
            const id = randomSlug(8).toLowerCase();
            const ownerToken = crypto.randomBytes(18).toString('base64url');
            const creatorChatId =
              (typeof body.creatorChatId === 'string' && body.creatorChatId.trim()) ||
              env.DEFAULT_NOTIFY_CHAT_ID ||
              '';
            const record = {
              id,
              ownerToken,
              creatorChatId,
              createdAt: new Date().toISOString(),
              invite: { ...body.invite, id },
            };
            fs.writeFileSync(path.join(INVITES_DIR, `${id}.json`), JSON.stringify(record, null, 2));
            return sendJson(res, 201, {
              id,
              ownerToken,
              invite: record.invite,
              botUsername: env.TELEGRAM_BOT_USERNAME || '',
              miniAppShortName: env.MINI_APP_SHORT_NAME || '',
            });
          }

          const inviteMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)$/);
          if (inviteMatch && method === 'GET') {
            const id = safeId(inviteMatch[1]);
            const filePath = path.join(INVITES_DIR, `${id}.json`);
            if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: 'Invite not found' });
            const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            return sendJson(res, 200, { id: record.id, invite: record.invite });
          }

          if (inviteMatch && method === 'DELETE') {
            const id = safeId(inviteMatch[1]);
            const ownerToken = url.searchParams.get('ownerToken') || '';
            const filePath = path.join(INVITES_DIR, `${id}.json`);
            if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: 'Invite not found' });
            const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            if (!ownerToken || record.ownerToken !== ownerToken) {
              return sendJson(res, 403, { error: 'Forbidden' });
            }
            fs.unlinkSync(filePath);
            const respPath = path.join(RESPONSES_DIR, `${id}.json`);
            if (fs.existsSync(respPath)) fs.unlinkSync(respPath);
            return sendJson(res, 200, { ok: true });
          }

          const respMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)\/respond$/);
          if (respMatch && method === 'POST') {
            const id = safeId(respMatch[1]);
            const filePath = path.join(INVITES_DIR, `${id}.json`);
            if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: 'Invite not found' });
            const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            const buf = await readBodyBuffer(req, 512 * 1024);
            const body = JSON.parse(buf.toString('utf-8')) as Record<string, unknown>;
            const respPath = path.join(RESPONSES_DIR, `${id}.json`);
            const list = fs.existsSync(respPath)
              ? (JSON.parse(fs.readFileSync(respPath, 'utf-8')) as Array<Record<string, unknown>>)
              : [];
            const entry = {
              ...body,
              id: randomSlug(10),
              inviteId: id,
              receivedAt: new Date().toISOString(),
            };
            list.unshift(entry);
            fs.writeFileSync(respPath, JSON.stringify(list.slice(0, 50), null, 2));

            let notified = false;
            if (env.TELEGRAM_BOT_TOKEN && record.creatorChatId) {
              const esc = (s: unknown) =>
                String(s ?? '')
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;');
              const answers = Array.isArray(body.choices)
                ? (body.choices as Array<{ stageTitle: string; emoji: string; label: string }>)
                    .map((c) => `• ${esc(c.stageTitle)}: ${esc(c.emoji)} <b>${esc(c.label)}</b>`)
                    .join('\n')
                : '';
              const who = esc(
                (body.responderName as string) ||
                  (record.invite?.recipientName as string) ||
                  'Хтось особливий',
              );
              const text = [
                `💌 <b>Нова відповідь на запрошення!</b>`,
                `Від: <b>${who}</b>`,
                `Подія: ${esc(record.invite?.ticket?.title || record.invite?.title || 'Побачення')}`,
                body.dodgeCount ? `Спроб натиснути «Ні»: <b>${esc(body.dodgeCount)}</b> 😉` : '',
                answers ? `\n<b>Обраний план:</b>\n${answers}` : '',
                body.note ? `\n💬 <i>«${esc(body.note)}»</i>` : '',
              ]
                .filter(Boolean)
                .join('\n');
              try {
                const tgRes = await fetch(
                  `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      chat_id: record.creatorChatId,
                      text,
                      parse_mode: 'HTML',
                    }),
                  },
                );
                notified = tgRes.ok;
              } catch {
                notified = false;
              }
            }

            return sendJson(res, 201, { ok: true, response: entry, notified });
          }

          const listRespMatch = pathname.match(/^\/api\/invites\/([a-zA-Z0-9_-]+)\/responses$/);
          if (listRespMatch && method === 'GET') {
            const id = safeId(listRespMatch[1]);
            const ownerToken = url.searchParams.get('ownerToken') || '';
            const filePath = path.join(INVITES_DIR, `${id}.json`);
            if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: 'Invite not found' });
            const record = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            if (!ownerToken || record.ownerToken !== ownerToken) {
              return sendJson(res, 403, { error: 'Forbidden' });
            }
            const respPath = path.join(RESPONSES_DIR, `${id}.json`);
            const responses = fs.existsSync(respPath)
              ? JSON.parse(fs.readFileSync(respPath, 'utf-8'))
              : [];
            return sendJson(res, 200, { responses });
          }

          return sendJson(res, 404, { error: 'Unknown API route' });
        } catch (err) {
          return sendJson(res, 500, {
            error: err instanceof Error ? err.message : 'Internal server error',
          });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});

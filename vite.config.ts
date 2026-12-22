import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * У `npm run dev` на /api і /media відповідає той самий код, що й на Cloudflare: worker/index.ts.
 * shortcut: KV тут живе в памʼяті, тож перезапуск стирає локальні запрошення; для довшого
 * тестування перейти на `wrangler dev`
 */
function localWorker(): Plugin {
  const store = new Map<string, { value: string | ArrayBuffer; metadata?: unknown }>();
  const INVITES_KV = {
    put: async (key: string, value: string | ArrayBuffer, options?: { metadata?: unknown }) => {
      store.set(key, { value, metadata: options?.metadata });
    },
    get: async (key: string) => JSON.parse((store.get(key)?.value as string) ?? 'null'),
    getWithMetadata: async (key: string) => store.get(key) ?? { value: null },
    delete: async (key: string) => store.delete(key),
  };

  return {
    name: 'local-worker',
    configureServer(server) {
      const env = {
        ...loadEnv(server.config.mode, process.cwd(), ['TELEGRAM_', 'MINI_APP_']),
        INVITES_KV,
        ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) },
      };

      const handle = async (req: IncomingMessage, res: ServerResponse) => {
        const { default: worker } = await server.ssrLoadModule('/worker/index.ts');
        const response: Response = await worker.fetch(
          new Request(new URL(req.url!, 'http://localhost'), {
            method: req.method,
            headers: req.headers as HeadersInit,
            body: req.method === 'POST' ? (Readable.toWeb(req) as BodyInit) : undefined,
            duplex: 'half',
          } as RequestInit),
          env,
        );
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
      };

      server.middlewares.use((req, res, next) => {
        if (/^\/(api|media)\//.test(req.url ?? '')) handle(req, res).catch(next);
        else next();
      });
    },
  };
}

export default defineConfig({ plugins: [react(), localWorker()] });

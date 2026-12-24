// Маленький драйвер Chrome через DevTools Protocol, без залежностей. Ним користується check-site.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export { sleep };

const CHROME =
  process.env.CHROME_PATH ??
  [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((file) => fs.existsSync(file));

/** Анімації, після яких картка чи панель стане на місце */
const MOVING = `document.getAnimations().filter(({ playState, effect }) => playState === 'running'
  && !effect.pseudoElement && effect.getTiming().iterations !== Infinity)`;

/** Віддає dist під /tg-date-invite/, як GitHub Pages */
export function servePages(dist, port = 0) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const requests = [];
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    requests.push(pathname);
    const rel = pathname.replace(/^\/tg-date-invite\//, '') || 'index.html';
    const file = path.join(dist, rel);
    if (!pathname.startsWith('/tg-date-invite/') || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () =>
      resolve({ server, requests, base: `http://127.0.0.1:${server.address().port}/tg-date-invite/` }),
    ),
  );
}

export async function launch() {
  if (!CHROME) throw new Error('Chrome не знайдено: вкажи шлях до нього у змінній CHROME_PATH');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-invite-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-background-networking',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let info;
  for (let i = 0; i < 100 && !info; i++) {
    await sleep(100);
    try { info = fs.readFileSync(portFile, 'utf8').split('\n'); if (!info[1]) info = null; } catch {}
  }
  if (!info) {
    proc.kill();
    throw new Error('Chrome запустився, але не відкрив порт для керування');
  }
  const ws = new WebSocket(`ws://127.0.0.1:${info[0].trim()}${info[1].trim()}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0;
  const waiting = new Map();
  const listeners = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const { resolve, reject } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result);
    } else listeners.forEach((l) => l(m));
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  async function newPage(url, { mobile = false, init = '', width, height, blocked = [] } = {}) {
    // Окреме сховище для кожної сторінки: конструктор памʼятає чернетку, і сценарії змішалися б
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    const logs = [];
    const requests = [];
    listeners.push((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') logs.push(`EXC ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
      if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(`${m.params.type} ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      if (m.method === 'Network.requestWillBeSent') requests.push(`${m.params.request.method} ${m.params.request.url}`);
    });
    await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
    if (blocked.length) await s('Network.setBlockedURLs', { urls: blocked });
    await s('Emulation.setDeviceMetricsOverride', { width: width ?? (mobile ? 390 : 1280), height: height ?? (mobile ? 844 : 900), deviceScaleFactor: 1, mobile });
    if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await s('Page.addScriptToEvaluateOnNewDocument', {
      // Своє «копіювання», щоб перевірка не чіпала буфер обміну того, хто її запустив
      source: `window.__opened = []; window.open = (...a) => { window.__opened.push(a[0]); return null; };
        // Перехід у справжній Telegram забрав би сторінку посеред сценарію
        addEventListener('click', (e) => {
          const link = e.target.closest('a[href^="https://t.me/"]');
          if (!link || e.defaultPrevented) return;
          e.preventDefault();
          window.__opened.push(link.href);
        });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; } } });
        window.__seen = new Set();
        new MutationObserver(() => { for (const c of ['studio-layout', 'viewer-fullscreen']) if (document.querySelector('.' + c)) window.__seen.add(c); })
          .observe(document, { childList: true, subtree: true });
        ${init}`,
    });
    await s('Page.navigate', { url });

    const evaluate = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const waitFor = async (expression, what = expression, timeout = 8000) => {
      const until = Date.now() + timeout;
      while (Date.now() < until) {
        try { const v = await evaluate(expression); if (v) return v; } catch {}
        await sleep(50);
      }
      throw new Error(`не дочекався: ${what}\n${logs.join('\n')}\nТЕКСТ: ${await evaluate('document.body.innerText').catch(() => '?')}`);
    };
    const waitText = (t) => waitFor(`document.body.innerText.toLowerCase().includes(${JSON.stringify(t.toLowerCase())})`, `текст «${t}»`);
    /** Центр видимої кнопки за текстом або за CSS-селектором (той починається з «.», «#» чи «[») */
    const locate = (target) => waitFor(`(() => {
      const t = ${JSON.stringify(target)};
      const el = /^[.#\\[]/.test(t) ? document.querySelector(t)
        : [...document.querySelectorAll('button, label, a')].filter((b) => b.offsetParent && b.innerText.trim().includes(t)).at(-1);
      // Поки елемент виїжджає, дотик влучив би повз
      if (!el || ${MOVING}.some(({ effect }) => effect.target.contains(el))) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, option: !!el.closest('.plan-options') };
    })()`, `кнопка «${target}»`);
    const tapAt = async ({ x, y }) => {
      if (mobile) {
        await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      }
    };
    const tap = async (target) => {
      // Щойно показаний етап навмисно не приймає дотиків (захист від подвійного тапу)
      if ((await locate(target)).option) await sleep(450);
      await tapAt(await locate(target));
    };
    const fill = async (selector, value) => {
      await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, selector);
      await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select?.(); })()`);
      await s('Input.insertText', { text: value });
    };
    const shot = async (file) => {
      await waitFor(`!${MOVING}.length`, 'кінець анімацій');
      const { data } = await s('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    };
    const text = () => evaluate('document.body.innerText');
    const close = () => send('Target.disposeBrowserContext', { browserContextId });
    return { s, evaluate, waitFor, waitText, locate, tap, tapAt, fill, shot, text, close, logs, requests };
  }

  const close = async () => {
    try { await Promise.race([send('Browser.close'), sleep(2000)]); } catch {}
    ws.close();
    proc.kill();
    try {
      // Chrome ще мить тримає файли профілю
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10 });
    } catch {}
  };
  return { newPage, close, pid: proc.pid };
}

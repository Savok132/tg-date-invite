import type { Env, VerifiedTgUser } from './types';

/** Приймає будь-що: поля запрошення й відповіді приходять ззовні без перевірки типів */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bufferToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Офіційна перевірка Telegram WebApp initData через HMAC-SHA256.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function verifyTelegramInitData(
  initData: string | undefined,
  botToken: string | undefined,
): Promise<VerifiedTgUser | null> {
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const encoder = new TextEncoder();
    const secretKeyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode('WebAppData'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const secretKey = await crypto.subtle.sign('HMAC', secretKeyMaterial, encoder.encode(botToken));

    const hmacKey = await crypto.subtle.importKey(
      'raw',
      secretKey,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(dataCheckString));
    const computedHex = bufferToHex(signature);

    if (computedHex.length !== hash.length) return null;
    let diff = 0;
    for (let i = 0; i < computedHex.length; i++) {
      diff |= computedHex.charCodeAt(i) ^ hash.charCodeAt(i);
    }
    if (diff !== 0) return null;

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const user = JSON.parse(userRaw) as VerifiedTgUser;
    return typeof user?.id === 'number' ? user : null;
  } catch {
    return null;
  }
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  htmlText: string,
  replyMarkup?: unknown,
): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
        disable_web_page_preview: true,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface TelegramUpdate {
  message?: {
    chat?: { id: number };
    from?: { id: number; first_name?: string };
    text?: string;
  };
}

export async function handleTelegramWebhook(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.TELEGRAM_BOT_TOKEN) {
    return new Response('Bot token not configured', { status: 200 });
  }

  if (env.TELEGRAM_WEBHOOK_SECRET) {
    const headerSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
    if (headerSecret !== env.TELEGRAM_WEBHOOK_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  const msg = update.message;
  if (!msg?.chat?.id) {
    return new Response('ok', { status: 200 });
  }

  const origin = new URL(request.url).origin;
  const text = (msg.text || '').trim();
  const chatId = msg.chat.id;
  const name = msg.from?.first_name ? `, ${escapeHtml(msg.from.first_name)}` : '';

  if (text.startsWith('/start') || text.startsWith('/new') || text.startsWith('/help')) {
    const reply = [
      `💌 <b>Привіт${name}!</b>`,
      '',
      `Це конструктор інтерактивних запрошень на побачення прямо в Telegram Web і на телефоні.`,
      '',
      `Твій <b>Telegram Chat ID</b> для сповіщень про відповіді: <code>${chatId}</code>`,
      '',
      `Натисни кнопку нижче, щоб створити запрошення (із серцем, голосовим на вінілі/CD/касеті або кружком, кнопкою «Ні», яка тікає, планом побачення і принтером квитків)!`,
    ].join('\n');

    await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, reply, {
      inline_keyboard: [
        [
          {
            text: '✨ Відкрити конструктор',
            web_app: { url: origin },
          },
        ],
      ],
    });
  }

  return new Response('ok', { status: 200 });
}

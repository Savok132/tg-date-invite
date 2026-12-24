interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

interface TgWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: TgUser;
    start_param?: string;
  };
  platform?: string;
  colorScheme?: 'light' | 'dark';
  ready: () => void;
  expand: () => void;
  close: () => void;
  sendData?: (data: string) => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (fn: () => void) => void;
    offClick: (fn: () => void) => void;
  };
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
}

declare global {
  interface Window {
    /** Лише в Mini App: скрипт Telegram завантажився, див. index.html */
    telegramReady?: Promise<unknown>;
    Telegram?: {
      WebApp?: TgWebApp;
    };
  }
}

export function getTgWebApp(): TgWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

/**
 * Скрипт Telegram завантажений і у звичайному браузері, але платформа там 'unknown'.
 * За initData не визначити: з кнопки клавіатури бота він порожній.
 */
export function isInsideTelegram(): boolean {
  return (getTgWebApp()?.platform ?? 'unknown') !== 'unknown';
}

export function initTelegramApp(): void {
  const tg = getTgWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (isInsideTelegram()) {
      tg.setHeaderColor?.('#fff8fb');
      tg.setBackgroundColor?.('#fff8fb');
      // Інакше, гортаючи довгу форму вгору, легко випадково згорнути сайт
      tg.disableVerticalSwipes?.();
    }
  } catch {
    // Ігноруємо помилки у старих клієнтах Telegram
  }
}

export function getTgUser(): TgUser | null {
  return getTgWebApp()?.initDataUnsafe?.user ?? null;
}

/** Username, на який прийде відповідь. Кнопка клавіатури користувача не передає, тому бот додає ?u= */
export function getSenderUsername(): string {
  return getTgUser()?.username ?? new URLSearchParams(window.location.search).get('u') ?? '';
}

export function getTgInitData(): string {
  return getTgWebApp()?.initData ?? '';
}

export function getStartParam(): string | null {
  const tgParam = getTgWebApp()?.initDataUnsafe?.start_param;
  if (tgParam) return tgParam;
  const search = new URLSearchParams(window.location.search);
  return search.get('tgWebAppStartParam') || search.get('startapp') || search.get('i');
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' | 'soft' = 'light'): void {
  if (!isInsideTelegram()) return;
  try {
    getTgWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // ignore
  }
}

export function hapticSuccess(): void {
  if (!isInsideTelegram()) return;
  try {
    getTgWebApp()?.HapticFeedback?.notificationOccurred('success');
  } catch {
    // ignore
  }
}

export function hapticSelection(): void {
  if (!isInsideTelegram()) return;
  try {
    getTgWebApp()?.HapticFeedback?.selectionChanged();
  } catch {
    // ignore
  }
}

export function openExternalUrl(url: string): void {
  // Адреса карти приходить із чужого посилання, тож відкриваємо лише http(s)
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  // У звичайному браузері openTelegramLink веде геть зі сторінки, і квиток зникає
  const tg = isInsideTelegram() ? getTgWebApp() : null;
  if (tg?.openTelegramLink && href.startsWith('https://t.me/')) {
    tg.openTelegramLink(href);
  } else if (tg?.openLink) {
    tg.openLink(href);
  } else {
    window.open(href, '_blank', 'noopener,noreferrer');
  }
}

/** Не через URLSearchParams: він пише пробіли як «+», і Telegram на iPhone так їх і показує */
export function buildTelegramShareUrl(targetUrl: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(targetUrl)}&text=${encodeURIComponent(text)}`;
}

/** Повертає true, якщо текст справді скопійовано */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Вбудовані браузери часто закривають Clipboard API, а старий спосіб у них працює
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true; // інакше на телефоні вискочить клавіатура
    field.style.cssText = 'position:fixed;opacity:0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}

/**
 * Надсилає дані в чат із ботом. Telegram приймає їх лише від Mini App, відкритого кнопкою
 * клавіатури, і саме тоді initData порожній. Повертає true, якщо дані справді пішли.
 */
export function sendDataToBot(payload: Record<string, unknown>): boolean {
  const tg = getTgWebApp();
  if (!tg?.sendData || !isInsideTelegram() || tg.initData) return false;
  try {
    tg.sendData(JSON.stringify(payload));
    return true;
  } catch {
    return false; // більше за дозволені 4096 байтів
  }
}

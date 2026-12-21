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
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TgWebApp;
    };
  }
}

export function getTgWebApp(): TgWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function isInsideTelegram(): boolean {
  const tg = getTgWebApp();
  return Boolean(tg && (tg.initData || tg.initDataUnsafe?.user || tg.initDataUnsafe?.start_param));
}

export function initTelegramApp(): void {
  const tg = getTgWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (isInsideTelegram()) {
      tg.setHeaderColor?.('#fff5f9');
      tg.setBackgroundColor?.('#fff5f9');
    }
  } catch {
    // Ігноруємо помилки у старих клієнтах Telegram
  }
}

export function getTgUser(): TgUser | null {
  return getTgWebApp()?.initDataUnsafe?.user ?? null;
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
  const tg = getTgWebApp();
  if (tg?.openTelegramLink && url.startsWith('https://t.me/')) {
    tg.openTelegramLink(url);
    return;
  }
  if (tg?.openLink && isInsideTelegram()) {
    tg.openLink(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function buildTelegramShareUrl(targetUrl: string, text: string): string {
  const params = new URLSearchParams({ url: targetUrl, text });
  return `https://t.me/share/url?${params.toString()}`;
}

/**
 * Надсилає дані напряму в Telegram-бот (працює, якщо Mini App відкрито через Reply Keyboard button).
 * Повертає true, якщо sendData було викликано успішно.
 */
export function sendDataToBot(payload: Record<string, unknown>): boolean {
  const tg = getTgWebApp();
  if (!tg?.sendData || !isInsideTelegram()) return false;
  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length > 4000) return false;
    tg.sendData(serialized);
    return true;
  } catch {
    return false;
  }
}

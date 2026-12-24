export function makeId(prefix = '', len = 8): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return prefix ? `${prefix}_${out}` : out;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Пошук на карті за назвою місця або координатами «50.45,30.52» */
export function mapSearchUrl(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.trim())}`;
}

export const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** 2027-01-16 → «субота, 16 січня» */
export function formatTicketDate(isoDate: string): string {
  if (!isoDate) return 'Скоро';
  const date = new Date(`${isoDate}T00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
}

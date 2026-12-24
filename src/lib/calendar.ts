import type { InviteConfig, StageChoice, TicketInfo } from '../types/invite';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toIcsDate(date: Date): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T` +
    `${pad(date.getHours())}${pad(date.getMinutes())}00`
  );
}

/** Початок і кінець для календаря: дві години або весь день, якщо час не вказаний */
export function eventDates({ date, time }: TicketInfo): [start: string, end: string] {
  const [y, m, d] = date.split('-').map(Number);
  if (!time) {
    return [new Date(y, m - 1, d), new Date(y, m - 1, d + 1)].map((day) =>
      toIcsDate(day).slice(0, 8),
    ) as [string, string];
  }
  const [hh, mm] = time.split(':').map(Number);
  return [toIcsDate(new Date(y, m - 1, d, hh, mm)), toIcsDate(new Date(y, m - 1, d, hh + 2, mm))];
}

function escapeIcs(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function buildDescription(invite: InviteConfig, choices: StageChoice[]): string {
  const lines: string[] = [];
  if (invite.ticket.note) lines.push(invite.ticket.note);
  if (choices.length) {
    lines.push('Обраний план:');
    for (const c of choices) {
      lines.push(`• ${c.stageTitle}: ${c.emoji} ${c.label}`);
    }
  }
  if (invite.senderName) lines.push(`Від: ${invite.senderName}`);
  return lines.join('\n');
}

export function getGoogleCalendarUrl(invite: InviteConfig, choices: StageChoice[]): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${invite.ticket.title || 'Побачення'} ${invite.ticket.locationEmoji || '💖'}`.trim(),
    dates: eventDates(invite.ticket).join('/'),
    details: buildDescription(invite, choices),
    location: invite.ticket.location || '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcs(invite: InviteConfig, choices: StageChoice[]): string {
  const [start, end] = eventDates(invite.ticket);
  const dateKind = invite.ticket.time ? '' : ';VALUE=DATE';
  const uid = `${invite.id || 'date'}-${Date.now()}@tg-date-invite`;
  const title = escapeIcs(invite.ticket.title || 'Побачення');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TG Date Invite//UK',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    // Стандарт вимагає тут саме UTC
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART${dateKind}:${start}`,
    `DTEND${dateKind}:${end}`,
    `SUMMARY:${title}`,
    `LOCATION:${escapeIcs(invite.ticket.location || '')}`,
    `DESCRIPTION:${escapeIcs(buildDescription(invite, choices))}`,
    // За дві години, а для події на весь день — о 22:00 напередодні
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title}`,
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadIcsFile(invite: InviteConfig, choices: StageChoice[]): void {
  const blob = new Blob([buildIcs(invite, choices)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `date-${invite.ticket.date || 'invite'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

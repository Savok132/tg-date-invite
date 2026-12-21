import type { InviteConfig, StageChoice } from '../types/invite';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toIcsDate(date: Date): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T` +
    `${pad(date.getHours())}${pad(date.getMinutes())}00`
  );
}

function parseStartEnd(invite: InviteConfig): { start: Date; end: Date } {
  const [y, m, d] = (invite.ticket.date || '').split('-').map(Number);
  const [hh, mm] = (invite.ticket.time || '19:00').split(':').map(Number);
  const start =
    y && m && d ? new Date(y, m - 1, d, hh || 19, mm || 0, 0) : new Date(Date.now() + 86400000);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { start, end };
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
  const { start, end } = parseStartEnd(invite);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${invite.ticket.title || 'Побачення'} ${invite.ticket.locationEmoji || '💖'}`.trim(),
    dates: `${toIcsDate(start)}/${toIcsDate(end)}`,
    details: buildDescription(invite, choices),
    location: invite.ticket.location || '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsFile(invite: InviteConfig, choices: StageChoice[]): void {
  const { start, end } = parseStartEnd(invite);
  const uid = `${invite.id || 'date'}-${Date.now()}@tg-date-invite`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TG Date Invite//UK',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcs(invite.ticket.title || 'Побачення')}`,
    `LOCATION:${escapeIcs(invite.ticket.location || '')}`,
    `DESCRIPTION:${escapeIcs(buildDescription(invite, choices))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `date-${invite.ticket.date || 'invite'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

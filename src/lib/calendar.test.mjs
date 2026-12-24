import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIcs } from './calendar.ts';
import { fromCompact } from './codec.ts';

const plan = [{ stageId: 'st_0', stageTitle: 'Їжа', optionId: 'opt_0_0', emoji: '🍕', label: 'Піца' }];
const lines = (extra = {}) =>
  buildIcs(
    fromCompact({ s: 'Іван', ti: 'Прогулянка; удвох', dt: '2099-01-05', tm: '16:00', lo: 'Парк, біля озера', no: '', ...extra }),
    plan,
  ).split('\r\n');

test('.ics: дві години, екрановані знаки й нагадування всередині події', () => {
  const ics = lines();
  for (const line of [
    'DTSTART:20990105T160000',
    'DTEND:20990105T180000',
    'SUMMARY:Прогулянка\\; удвох',
    'LOCATION:Парк\\, біля озера',
    'DESCRIPTION:Обраний план:\\n• Їжа: 🍕 Піца\\nВід: Іван',
  ]) {
    assert.ok(ics.includes(line), line);
  }
  assert.deepEqual(ics.slice(ics.indexOf('BEGIN:VALARM')), [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Прогулянка\\; удвох',
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]);
});

test('.ics без часу: подія на весь день', () => {
  const ics = lines({ tm: '' });
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20990105'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20990106'));
});

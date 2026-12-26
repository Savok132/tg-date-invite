import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { findNote, formatNotes, loadNotes, noteId, parseNotes, saveNotes } from './notes.mjs';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
after(() => fs.rmSync(folder, { recursive: true }));

test('записане читається без втрат, навіть якщо схоже на розмітку', () => {
  const book = {
    head: '# Мій блокнот',
    sections: [
      { title: '📥 Нове', notes: [] },
      { title: '🎁 Подарунки', notes: ['Купити:\n- чай\n\n## какао\n  з відступом', '- з дефісом', '## решітка', 'ціна < 100 & > 5'] },
    ],
  };
  assert.deepEqual(parseNotes(formatNotes(book)), book);
  assert.equal(formatNotes(parseNotes(formatNotes(book))), formatNotes(book));
});

test('файл, набраний руками, читається теж', () => {
  const typed = '\uFEFF## Перший\r\n\r\nбез дефіса\r\n- один\r\nпродовження\r\n- \r\n- два\r\n##\r\n\r\n## Порожній\r\n';
  assert.deepEqual(parseNotes(typed), {
    head: '',
    sections: [
      { title: 'Перший', notes: ['без дефіса', 'один\nпродовження', 'два\n##'] },
      { title: 'Порожній', notes: [] },
    ],
  });
  assert.deepEqual(parseNotes('лише рядок'), { head: 'лише рядок', sections: [{ title: '📥 Нове', notes: [] }] });
});

test('без файлу блокнот порожній, а нечитаний файл — помилка, щоб його не затерти', () => {
  const file = path.join(folder, 'Блокнот.md');
  const book = loadNotes(file);
  assert.deepEqual(book.sections, [{ title: '📥 Нове', notes: [] }]);
  book.sections[0].notes.push('Какао');
  saveNotes(file, book);
  assert.equal(fs.readFileSync(file, 'utf8'), '## 📥 Нове\n- Какао\n');
  assert.deepEqual(loadNotes(file), book);
  assert.deepEqual(fs.readdirSync(folder), ['Блокнот.md']);

  assert.throws(() => loadNotes(folder), { code: 'EISDIR' });
});

test('запис шукається за вмістом і розділом', () => {
  const sections = [{ title: 'А', notes: ['чай'] }, { title: 'Б', notes: ['кава', 'чай'] }];
  assert.deepEqual(findNote(sections, noteId(sections[1], 'чай')), { section: sections[1], index: 1, note: 'чай' });
  assert.equal(findNote(sections, noteId(sections[0], 'кава')), undefined);
  assert.equal(findNote(sections, undefined), undefined);
});

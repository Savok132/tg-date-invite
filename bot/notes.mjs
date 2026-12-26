import { hash } from 'node:crypto';
import fs from 'node:fs';

/**
 * Блокнот — звичайний Markdown: «## Розділ», а під ним «- запис». Його правлять і руками,
 * тому рядки без «- » теж стають записом, а текст над першим розділом лишається як є.
 */
export function parseNotes(text) {
  const [head, ...parts] = text.replace(/^\uFEFF|\r/g, '').split(/^## /m);
  const sections = parts.map((part) => {
    const [title, ...lines] = part.split('\n');
    const notes = lines.join('\n').split(/^- /m).map((note) => note.replace(/\n {2}/g, '\n').trim());
    return { title: title.trim() || 'Без назви', notes: notes.filter(Boolean) };
  });
  return { head: head.trim(), sections: sections.length ? sections : [{ title: '📥 Нове', notes: [] }] };
}

/** Продовження запису йде з відступом: так «- » чи «## » усередині нього не стане новим записом */
export const formatNotes = ({ head, sections }) =>
  [
    head,
    ...sections.map(({ title, notes }) =>
      [`## ${title}`, ...notes.map((note) => `- ${note.replaceAll('\n', '\n  ')}`)].join('\n'),
    ),
  ]
    .filter(Boolean)
    .join('\n\n') + '\n';

/** Читаємо щоразу: файл могли змінити й не через бота */
export function loadNotes(file) {
  try {
    return parseNotes(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    // Будь-яка інша помилка не означає, що блокнот порожній: наступний запис затер би його
    if (err.code !== 'ENOENT') throw err;
    return parseNotes('');
  }
}

export function saveNotes(file, book) {
  // Через тимчасовий файл: обірваний запис не зіпсує блокнот
  fs.writeFileSync(`${file}.tmp`, formatNotes(book));
  fs.renameSync(`${file}.tmp`, file);
}

// Кнопки памʼятають вміст, а не номер: у давньому повідомленні номери вже не ті
const key = (text) => hash('sha1', text).slice(0, 10);
export const sectionId = ({ title }) => key(title);
export const noteId = ({ title }, note) => key(`${title}\n${note}`);

export function findNote(sections, id) {
  for (const section of sections) {
    const index = section.notes.findIndex((note) => noteId(section, note) === id);
    if (index >= 0) return { section, index, note: section.notes[index] };
  }
}

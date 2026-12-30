/** Кого вітає заголовок листівки: імʼя отримувача або звертання, з якого починаються слова («Олю, …»), щоб воно не повторилося */
export function splitAddress(greeting: string, name: string): { to: string; words: string } {
  const [, to = '', rest = ''] = greeting.match(/^\s*([\p{L}'’ʼ-]+)\s*(?:[,!]+|\n)\s*(\S.*)$/su) ?? [];
  // У звертанні міняється лише кінцівка імені: Оля — Олю, Олег — Олеже
  const stem = name.trim().toLowerCase().slice(0, -1);
  if (stem.length < 2 || !to.toLowerCase().startsWith(stem)) return { to: name.trim(), words: greeting };
  return { to, words: rest[0].toUpperCase() + rest.slice(1) };
}

// Лише короткий рядок і до двох смайликів: у довгого збоку немає для них місця
const TAIL = /^(.{0,19}[\p{L}\p{N}\p{P}])((?:\s*[\p{Extended_Pictographic}\p{Regional_Indicator}][\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]*){1,2}\s*)$/u;

/** [слова, смайлики в кінці]: показуємо їх окремо, щоб смайлики не зсували слова з середини */
export function splitTail(line: string): [string, string] {
  const [, text = line, tail = ''] = line.match(TAIL) ?? [];
  return [text, tail];
}

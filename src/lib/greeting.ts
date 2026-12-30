/** Кого вітає заголовок листівки: імʼя отримувача або звертання, з якого починаються слова («Олю, …»), щоб воно не повторилося */
export function splitAddress(greeting: string, name: string): { to: string; words: string } {
  const [, to = '', rest = ''] = greeting.match(/^\s*([\p{L}'’ʼ-]+)\s*(?:[,!]+|\n)\s*(\S.*)$/su) ?? [];
  // У звертанні міняється лише кінцівка імені: Оля — Олю, Олег — Олеже
  const stem = name.trim().toLowerCase().slice(0, -1);
  if (stem.length < 2 || !to.toLowerCase().startsWith(stem)) return { to: name.trim(), words: greeting };
  return { to, words: rest[0].toUpperCase() + rest.slice(1) };
}

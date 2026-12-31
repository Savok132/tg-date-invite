import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitAddress, splitTail } from './greeting.ts';

test('смайлики в кінці короткого рядка відділяються від слів', () => {
  for (const [text, tail] of [
    ['До зустрічі!', ' 🎄'],
    ['Обіймаю', ' ❤️‍🔥'],
    ['Усе буде', ' 🇺🇦'],
    ['Хай рік буде теплим і спокійним 💛', ''],
    ['🎄🎄', ''],
    ['Іван', ''],
    ['', ''],
  ]) {
    assert.deepEqual(splitTail(text + tail), [text, tail]);
  }
});

test('звертання на початку привітання йде в заголовок', () => {
  for (const [greeting, name, to, words] of [
    ['Олю, дякую за рік!\n\nДо зустрічі', 'Оля', 'Олю', 'Дякую за рік!\n\nДо зустрічі'],
    ['Олеже!!\nЩастя', 'Олег ', 'Олеже', 'Щастя'],
    ['Вікусю\n🎄 тепла', 'Віка', 'Вікусю', '🎄 тепла'],
  ]) {
    assert.deepEqual(splitAddress(greeting, name), { to, words });
  }
});

test('без звертання в заголовку стоїть імʼя, а слова лишаються як є', () => {
  for (const [greeting, name] of [
    ['Хай рік буде теплим', 'Оля'],
    ['Вітаю, Віко! Щастя', 'Віка'],
    ['Олю дуже люблять, правда', 'Оля'],
    ['Олю, щастя', ''],
    ['Олю!', 'Оля'],
    ['Ох, оце був рік', 'О'],
  ]) {
    assert.deepEqual(splitAddress(greeting, name), { to: name, words: greeting });
  }
});

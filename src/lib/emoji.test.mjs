import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMOJI_SECTIONS, followText, isEmoji, matchEmoji, searchEmoji, suggestEmoji } from './emoji.ts';

test('смайлик підбирається за словом, схожі слова не плутаються', () => {
  for (const [text, emoji] of [
    ['Кава', '☕'], ['КАВУ!', '☕'], ['Кавун', '🍉'], ['Кавʼярня на розі', '☕'], ["кав'ярня", '☕'], ['кав’ярня', '☕'],
    ['На море', '🌊'], ['Морозиво', '🍦'], ['Морква', '🥕'], ['Мороз', '❄️'],
    ['Вареники з сиром', '🥟'], ['Сирники', '🥞'], ['Сир', '🧀'],
    ['Роли', '🍣'], ['Ролики', '🛼'], ['Картопля', '🥔'], ['Картинг', '🏎️'], ['Карти', '🃏'],
    ['Котокафе', '🐱'], ['Парк атракціонів', '🎡'], ['Парковка', '🚗'], ['Місто', '🏙️'], ['Міст', '🌉'],
    ['Настільний теніс', '🏓'], ['Настільні ігри', '🎲'], ['Іграшки', '🧸'], ['Лісова прогулянка', '🚶'],
    ['Вечірня прогулянка', '🌙'], ['Вечір удома', '🛋️'], ['Новий рік', '🎄'], ['Сонце', '☀️'], ['Йогурт', '✨'],
    ['пицца', '🍕'], ['кофе', '☕'], ['мороженое', '🍦'], ['каток', '⛸️'],
    ['Щось смачненьке', '😋'], ['2 піци', '🍕'],
  ]) {
    assert.equal(suggestEmoji(text), emoji, text);
  }
});

test('невідоме слово отримує запасний смайлик', () => {
  for (const text of ['', '   ', 'Абракадабра', '123']) assert.equal(suggestEmoji(text), '✨', text);
  assert.equal(suggestEmoji('Біля Ґонти', '📍'), '📍');
});

test('автоматичний смайлик іде за назвою, обраний вручну лишається', () => {
  assert.equal(followText('🍕', 'Піца', 'Суші'), '🍣');
  assert.equal(followText('', '', 'Суші'), '🍣');
  assert.equal(followText('✨', 'Щ', 'Щи'), '✨');
  assert.equal(followText('🎁', 'Піца', 'Суші'), '🎁');
  assert.equal(followText('📍', 'Біля Ґонти', 'Парк', '📍'), '🌳');
  assert.equal(followText('🌳', 'Парк', 'Біля Ґонти', '📍'), '📍');
});

test('панель: пошук за початком слова, «Підходить» від найточнішого', () => {
  const emojis = (items) => items.map((item) => item.emoji);
  const found = (query) => emojis(searchEmoji(query));
  assert.deepEqual(found('кав'), ['🍉', '☕']);
  assert.ok(found('Піца з грибами').includes('🍄'));
  assert.deepEqual(found(' '), []);
  assert.deepEqual(emojis(matchEmoji('Вареники з сиром')), ['🥟', '🧀']);
});

test('кожен смайлик справжній, підписаний і стоїть у панелі один раз', () => {
  const items = EMOJI_SECTIONS.flatMap((section) => section.items);
  for (const { emoji, name } of items) {
    assert.match(emoji, /^\p{RGI_Emoji}$/v, name);
    assert.match(name, /^[А-ЯІЇЄҐ]/, emoji);
    assert.ok(isEmoji(emoji), emoji);
  }
  assert.ok(isEmoji('🇺🇦'));
  for (const text of ['cats', 'couple-hearts', 'кава ☕', '?', '']) assert.ok(!isEmoji(text), text);
  assert.equal(new Set(items.map((item) => item.emoji)).size, items.length);
});

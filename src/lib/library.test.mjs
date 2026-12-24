import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultInvite, futureDateIso } from './defaults.ts';
import { suggestEmoji } from './emoji.ts';
import {
  applyTemplate, findSet, MAX_OPTIONS, newStage, STAGE_SETS, START_OPTIONS, STICKERS, TEMPLATES, THEMES,
} from './library.ts';

test('кожне готове слово має свій смайлик, а не запасний', () => {
  const words = [
    ...STICKERS.map((sticker) => sticker.label),
    ...STAGE_SETS.flatMap((set) => [set.label, ...set.options]),
    ...TEMPLATES.flatMap((t) => [t.label, t.place, ...t.stages.flatMap(([, options]) => options)]),
  ];
  assert.deepEqual(words.filter((word) => suggestEmoji(word) === '✨'), []);
  // Інакше конструктор вважав би ці смайлики обраними вручну й не міняв їх за назвою
  const { stages, ticket } = createDefaultInvite();
  for (const { emoji, label } of stages.flatMap((stage) => stage.options)) assert.equal(suggestEmoji(label), emoji);
  assert.equal(suggestEmoji(ticket.location, '📍'), ticket.locationEmoji);
});

test('набори без повторів, шаблони не перевищують межу й посилаються на наявне', () => {
  for (const { title, options } of STAGE_SETS) {
    assert.equal(new Set(options).size, options.length, title);
    assert.ok(options.length >= START_OPTIONS, title);
  }
  for (const t of TEMPLATES) {
    assert.ok(STICKERS.some(({ id }) => id === t.sticker), t.id);
    assert.ok(THEMES.some(({ id }) => id === t.theme), t.id);
    for (const [title, options] of t.stages) assert.ok(options.length <= MAX_OPTIONS, title);
  }
});

test('набір упізнається і після зміни заголовка, а для свого етапу його немає', () => {
  assert.equal(findSet(newStage('Що будемо їсти?', ['Щось своє'])).id, 'food');
  assert.equal(findSet(newStage('Чим смакуємо?', ['Піца', 'Суші', 'Кіно'])).id, 'food');
  assert.equal(findSet(newStage('Моє питання', ['Так', 'Ні'])), undefined);
});

test('шаблон рахує дату від сьогодні й лишає імена та власне фото', () => {
  const coffee = TEMPLATES.find((t) => t.id === 'coffee');
  const mine = { ...createDefaultInvite(), recipientName: 'Оля', questionYesLabel: 'Авжеж' };
  const invite = applyTemplate(mine, coffee);
  assert.equal(invite.ticket.date, futureDateIso(1));
  assert.deepEqual([invite.recipientName, invite.questionYesLabel], ['Оля', 'Авжеж']);
  assert.deepEqual([invite.media.type, invite.media.preset], ['image', 'coffee']);
  assert.deepEqual([invite.stages[0].options[0].emoji, invite.ticket.locationEmoji], ['☕', '☕']);

  const photo = { ...mine.media, type: 'image', url: 'https://example.com/a.jpg' };
  assert.deepEqual(applyTemplate({ ...mine, media: photo }, coffee).media, photo);
});

test('шаблон лишає дату, час, місце й записку, які людина змінила', () => {
  const [dinner, coffee] = ['dinner', 'coffee'].map((id) => TEMPLATES.find((t) => t.id === id));
  const fields = ({ ticket }) => [ticket.date, ticket.time, ticket.location, ticket.note];
  const first = applyTemplate(createDefaultInvite(), dinner);
  assert.deepEqual(fields(applyTemplate(first, coffee)), [futureDateIso(1), coffee.time, coffee.place, coffee.note]);

  const place = { location: 'Котокафе', locationEmoji: '🐱', locationUrl: 'https://maps.example/x' };
  const mine = { ...first, ticket: { ...first.ticket, date: futureDateIso(10), note: '', ...place } };
  const next = applyTemplate(applyTemplate(mine, coffee), dinner);
  assert.deepEqual(fields(next), [futureDateIso(10), dinner.time, 'Котокафе', '']);
  assert.deepEqual([next.ticket.locationEmoji, next.ticket.locationUrl], ['🐱', 'https://maps.example/x']);

  const old = { ...first, ticket: { ...first.ticket, date: futureDateIso(-1) } };
  assert.equal(applyTemplate(old, coffee).ticket.date, futureDateIso(1));
  const noDate = { ...first, ticket: { ...first.ticket, date: '' } };
  assert.equal(applyTemplate(noDate, coffee).ticket.date, '');
});

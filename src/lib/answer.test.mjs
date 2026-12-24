import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chosenTicket,
  DATE_STAGE,
  guestStages,
  pickedIn,
  pickOption,
  readAnswer,
  replyText,
  writeOwn,
} from './answer.ts';
import { fromCompact } from './codec.ts';
import { futureDateIso } from './defaults.ts';

const food = [['🍕', 'Піца'], ['🍣', 'Суші']];
const invite = (extra = {}, allowed = 0) =>
  fromCompact({ ti: 'Прогулянку', dt: '2099-01-05', tm: '16:00', lo: 'Парк', le: '🌳', st: [['Їжа', food, allowed]], ...extra });
const labels = (picked) => picked.map(({ emoji, label }) => `${emoji} ${label}`);
const reply = (to, choices, extra = {}) =>
  replyText(to, { step: 'ticket', choices, dodgeCount: 0, note: '', otherDay: '', status: 'idle', ...extra });

test('старе запрошення: ті самі етапи, а у відповіді — коли, де й що обрано', () => {
  const old = invite();
  assert.equal(guestStages(old), old.stages);
  const [stage] = old.stages;
  const choices = { [stage.id]: pickOption(stage, [], stage.options[0]) };
  assert.equal(
    reply(old, choices, { dodgeCount: 2, note: ' Чекаю ' }),
    'Я кажу ТАК на «Прогулянку» (понеділок, 5 січня, 16:00)! 💖\nМісце: 🌳 Парк\nЇжа: 🍕 Піца\nКнопка «Подумаю» тікала 2×\nКоментар: Чекаю',
  );
  assert.equal(reply(invite({ dt: '', tm: '', lo: ' ', st: [] }), {}), 'Я кажу ТАК на «Прогулянку» (Скоро)! 💖');
});

test('у відповіді є все, що людина обрала й вписала, разом із питаннями', () => {
  const full = invite({ st: [['Їжа', food, 3], ['Куди підемо? ', [['🎬', 'Кіно']], 2], ['Десерт', food]] });
  const [eat, go] = full.stages;
  const choices = {
    [eat.id]: writeOwn(eat, pickOption(eat, [], eat.options[0]), ' вареники '),
    [go.id]: writeOwn(go, [], '🎡 на колесо'),
  };
  const said = { dodgeCount: 3, note: 'Візьму плед', otherDay: ' у неділю ' };
  const rest = [
    'Місце: 🌳 Парк',
    'Їжа: 🍕 Піца, 🥟 вареники',
    'Куди підемо? 🎡 на колесо',
    'Кнопка «Подумаю» тікала 3×',
    'Коментар: Візьму плед',
  ];
  assert.deepEqual(reply(full, choices, said).split('\n'), [
    'Я кажу ТАК на «Прогулянку» (понеділок, 5 січня, 16:00)! 💖',
    'Інший день або час: у неділю',
    ...rest,
  ]);
  assert.deepEqual(reply(full, choices, { ...said, step: 'other' }).split('\n'), [
    'Хочу на «Прогулянку», але краще в інший день або час: у неділю 💌',
    ...rest,
  ]);
});

test('збережена відповідь вертається вся, а зіпсована не ламає запрошення', () => {
  const [stage] = invite().stages;
  const choices = { [stage.id]: pickOption(stage, [], stage.options[0]) };
  const answer = { step: 'ticket', stageId: stage.id, choices, dodgeCount: 2, note: 'Чекаю', otherDay: '', status: 'sent' };
  const read = (changes) => readAnswer(JSON.stringify({ ...answer, ...changes }));
  assert.deepEqual(read(), answer);
  assert.equal(read({ status: 'sending' }).status, 'manual', 'чи дійшла, невідомо');
  for (const bad of [null, '', '{', 'null', '5', '{}']) assert.equal(readAnswer(bad), null, bad);
  for (const list of ['Піца', null, [null], [{}], [{ ...choices[stage.id][0], label: 5 }]]) {
    assert.equal(read({ choices: { [stage.id]: list } }), null, JSON.stringify(list));
  }
  assert.equal(read({ note: null }), null);
});

test('чотири сполучення: одна чи кілька відповідей, зі своєю і без', () => {
  const run = (allowed) => {
    const [stage] = invite({}, allowed).stages;
    const [pizza, sushi] = stage.options;
    const tapped = pickOption(stage, pickOption(stage, [], pizza), sushi);
    return { stage, pizza, tapped, written: writeOwn(stage, tapped, 'вареники ') };
  };
  for (const allowed of [0, 2]) {
    const { tapped, written, stage, pizza } = run(allowed);
    assert.deepEqual(labels(tapped), ['🍣 Суші'], 'другий дотик замінює перший');
    assert.deepEqual(labels(written), ['🥟 вареники '], 'своє замінює обране');
    assert.deepEqual(labels(pickOption(stage, written, pizza)), ['🍕 Піца'], 'і навпаки');
  }
  for (const allowed of [1, 3]) {
    const { tapped, written, stage, pizza } = run(allowed);
    assert.deepEqual(labels(tapped), ['🍕 Піца', '🍣 Суші']);
    assert.deepEqual(labels(pickOption(stage, tapped, pizza)), ['🍣 Суші'], 'повторний дотик знімає вибір');
    assert.deepEqual(labels(written), ['🍕 Піца', '🍣 Суші', '🥟 вареники ']);
    assert.deepEqual(labels(writeOwn(stage, written, '  ')), ['🍕 Піца', '🍣 Суші'], 'стерте своє зникає');
    assert.deepEqual(pickedIn([stage], { [stage.id]: written }).at(-1).label, 'вареники');
  }
});

test('дати: етап є, лише коли є з чого вибирати, а минулі не пропонуємо', () => {
  const [past, soon, later] = [futureDateIso(-1), futureDateIso(2), futureDateIso(5)];
  const days = (extra) => {
    const [first] = guestStages(invite(extra));
    return first.id === DATE_STAGE ? first.options.map(({ id }) => id) : null;
  };
  assert.deepEqual(days({ dt: later, ds: [soon, later, past] }), [soon, later]);
  assert.equal(days({ dt: soon, ds: [soon] }), null);
  assert.equal(days({ dt: past, ds: [soon] }), null);
  assert.equal(chosenTicket(invite({ dt: past, ds: [soon] }).ticket, {}).date, soon, 'лишилася одна дата');
  assert.equal(chosenTicket(invite({ dt: past }).ticket, {}).date, past, 'дата минула, але квиток її показує');

  const two = invite({ dt: '2099-01-05', ds: ['2099-01-10'], od: 1 });
  const [stage] = guestStages(two);
  assert.equal(stage.own, true);
  const chosen = { [DATE_STAGE]: pickOption(stage, [], stage.options[1]) };
  assert.equal(reply(two, chosen), 'Я кажу ТАК на «Прогулянку» (субота, 10 січня, 16:00)! 💖\nМісце: 🌳 Парк');
  assert.equal(chosenTicket(two.ticket, chosen).date, '2099-01-10');
  assert.equal(chosenTicket(invite({ dt: '2099-01-05' }).ticket, chosen).date, '2099-01-05', 'дату вже прибрали');

  const own = { [DATE_STAGE]: writeOwn(stage, [], ' у неділю о 15:00 ') };
  assert.deepEqual(
    (({ date, time, day }) => [date, time, day])(chosenTicket(two.ticket, own)),
    ['', '', 'у неділю о 15:00'],
  );
  assert.match(reply(two, own), /\(у неділю о 15:00\)! 💖\n/);
});

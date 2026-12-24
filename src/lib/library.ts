import type { InviteConfig, InviteStage, InviteTheme } from '../types/invite';
// Розширення .ts потрібне, щоб бот і тести читали цей файл напряму, без збірки
import { createDefaultInvite, futureDateIso } from './defaults.ts';
import { suggestEmoji } from './emoji.ts';
import { makeId } from './id.ts';

/**
 * Готові питання, набори, шаблони, теми й наліпки — одні для сайту й бота.
 * Тут лише слова: смайлик до кожного добирає emoji.ts.
 */

/** Більше на телефоні вже довго гортати */
export const MAX_OPTIONS = 8;

/** Стільки варіантів одразу отримує новий етап, решту набору пропонуємо кнопками */
export const START_OPTIONS = 4;

export const QUESTIONS = [
  'Ти підеш зі мною на побачення?',
  'Підемо на романтичну вечерю?',
  'Вирвемося на каву й прогулянку?',
  'Сходимо разом у кіно?',
  'Підемо разом на ковзанку?',
  'Влаштуємо вечір настолок удвох?',
  'Можна запросити тебе на прогулянку?',
  'Проведеш цей вечір зі мною?',
];

/** Кольори кожної теми — у tokens.css */
export const THEMES: Array<{ id: InviteTheme; label: string; emoji: string }> = [
  { id: 'rose', label: 'Рожевий', emoji: '🌸' },
  { id: 'peach', label: 'Персиковий', emoji: '🍑' },
  { id: 'vanilla', label: 'Ванільний', emoji: '🍦' },
  { id: 'mint', label: 'Мʼятний', emoji: '🌿' },
  { id: 'winter', label: 'Зимовий', emoji: '❄️' },
  { id: 'lavender', label: 'Лавандовий', emoji: '💜' },
  { id: 'cream', label: 'Кремовий', emoji: '🤍' },
  { id: 'night', label: 'Нічний', emoji: '🌙' },
];

/** Картинки на картці, малює їх CatSticker.tsx. id є в надісланих посиланнях: не перейменовувати */
export const STICKERS = [
  { id: 'cats', label: 'Котики' },
  { id: 'heart', label: 'Серце' },
  { id: 'couple-hearts', label: 'Листівка' },
  { id: 'flowers', label: 'Букет' },
  { id: 'dinner', label: 'Вечеря' },
  { id: 'coffee', label: 'Кава' },
  { id: 'cinema', label: 'Кіно' },
  { id: 'games', label: 'Настолки' },
  { id: 'walk', label: 'Прогулянка' },
  { id: 'skates', label: 'Ковзанка' },
  { id: 'home', label: 'Затишок' },
  { id: 'stars', label: 'Зорі' },
  { id: 'xmas', label: 'Різдво' },
  { id: 'birthday', label: 'Свято' },
];

/** Найуніверсальніші варіанти стоять першими: саме їх отримує новий етап */
export const STAGE_SETS = [
  {
    id: 'food',
    label: 'Їжа',
    title: 'Що будемо їсти?',
    options: ['Піца', 'Суші', 'Бургери', 'Паста', 'Стейк', 'Тако', 'Рамен', 'Салат', 'Вареники', 'Шаурма', 'Курка', 'Сніданок'],
  },
  {
    id: 'drinks',
    label: 'Напої',
    title: 'Що будемо пити?',
    options: ['Кава', 'Чай', 'Какао', 'Лимонад', 'Бабл-ті', 'Сік', 'Смузі', 'Молочний коктейль'],
  },
  {
    id: 'dessert',
    label: 'Десерт',
    title: 'Що візьмемо на десерт?',
    options: ['Чизкейк', 'Морозиво', 'Вафлі', 'Пончики', 'Млинці', 'Круасан', 'Капкейк', 'Полуниця', 'Шоколад', 'Печиво'],
  },
  {
    id: 'fun',
    label: 'Дозвілля',
    title: 'Чим займемося?',
    options: [
      'Прогулянка', 'Кіно', 'Настолки', 'Боулінг', 'Ковзанка', 'Караоке', 'Виставка', 'Театр', 'Квест', 'Відеоігри',
      'Малювання', 'Готуємо разом', 'Фотопрогулянка',
    ],
  },
  {
    id: 'place',
    label: 'Місце',
    title: 'Куди підемо?',
    options: [
      'Кавʼярня', 'Ресторан', 'Парк', 'Кінотеатр', 'Музей', 'Набережна', 'Торговий центр', 'Котокафе', 'Ліс', 'Озеро',
      'Парк атракціонів', 'Удома',
    ],
  },
  {
    id: 'film',
    label: 'Фільм',
    title: 'Що будемо дивитись?',
    options: [
      'Комедія', 'Романтика', 'Фентезі', 'Мультфільм', 'Детектив', 'Фантастика', 'Різдвяний фільм', 'Аніме', 'Серіал',
      'Бойовик', 'Жахи',
    ],
  },
  {
    id: 'games',
    label: 'Настолки',
    title: 'У що зіграємо?',
    options: ['Уно', 'Дженга', 'Монополія', 'Доміно', 'Шахи', 'Еліас', 'Крокодил', 'Колонізатори', 'Кодові імена', 'Щось нове'],
  },
  {
    id: 'mood',
    label: 'Настрій',
    title: 'Який настрій обираємо?',
    options: ['Спокійний', 'Веселий', 'Романтичний', 'Активний', 'Затишний', 'Як вийде'],
  },
  {
    id: 'dress',
    label: 'Дрескод',
    title: 'Який буде дрескод?',
    options: ['Як зручно', 'Святковий', 'Светри', 'Спортивний', 'В одному кольорі'],
  },
  {
    id: 'way',
    label: 'Дорога додому',
    title: 'Як тебе провести додому?',
    options: ['Пішки разом', 'На таксі', 'На машині', 'До зупинки'],
  },
];

interface Template {
  id: string;
  label: string;
  sticker: string;
  theme: InviteTheme;
  /** Через скільки днів побачення: дату рахуємо в момент вибору */
  days: number;
  time: string;
  /** Стоїть і після «твій квиток на», і окремо в календарі, тож має годитися для обох місць */
  title: string;
  question: string;
  place: string;
  note: string;
  stages: Array<[title: string, options: string[]]>;
}

export const TEMPLATES: Template[] = [
  {
    id: 'dinner',
    label: 'Вечеря',
    sticker: 'dinner',
    theme: 'rose',
    days: 2,
    time: '19:30',
    title: 'Романтичний вечір',
    question: 'Підеш зі мною на романтичну вечерю?',
    place: 'Затишний ресторанчик',
    note: 'Столик уже чекає на нас!',
    stages: [
      ['Що будемо їсти?', ['Паста', 'Піца', 'Стейк', 'Салат']],
      ['Як закінчимо вечір?', ['Прогулянка містом', 'Тирамісу й кава', 'Кіно']],
    ],
  },
  {
    id: 'coffee',
    label: 'Кава й парк',
    sticker: 'coffee',
    theme: 'cream',
    days: 1,
    time: '16:00',
    title: 'Побачення за кавою',
    question: 'Вирвемося на каву й прогулянку вдвох?',
    place: 'Улюблена кавʼярня',
    note: 'Теплі розмови гарантовані!',
    stages: [
      ['Що беремо із собою?', ['Лате', 'Матча', 'Какао з маршмелоу', 'Круасан']],
      ['Куди підемо?', ['У парк', 'На набережну', 'На виставку']],
    ],
  },
  {
    id: 'cinema',
    label: 'Кіновечір',
    sticker: 'cinema',
    theme: 'night',
    days: 3,
    time: '20:00',
    title: 'Кіновечір',
    question: 'Влаштуємо затишний кіновечір удвох?',
    place: 'Кінотеатр, найкращі місця',
    note: 'Попкорн — з мене!',
    stages: [
      ['Що будемо дивитись?', ['Комедія', 'Романтика', 'Фентезі', 'Мультфільм']],
      ['Які снеки взяти?', ['Карамельний попкорн', 'Начос', 'Полуниця', 'Морозиво']],
    ],
  },
  {
    id: 'games',
    label: 'Настолки',
    sticker: 'games',
    theme: 'vanilla',
    days: 2,
    time: '18:00',
    title: 'Вечір настолок',
    question: 'Влаштуємо вечір настолок удвох?',
    place: 'Антикафе',
    note: 'Переможець обирає десерт!',
    stages: [
      ['У що зіграємо?', ['Уно', 'Дженга', 'Монополія', 'Доміно']],
      ['Що візьмемо на десерт?', ['Чизкейк', 'Морозиво', 'Пончики', 'Печиво']],
    ],
  },
  {
    id: 'walk',
    label: 'Прогулянка',
    sticker: 'walk',
    theme: 'mint',
    days: 1,
    time: '15:00',
    title: 'Побачення просто неба',
    question: 'Підеш зі мною гуляти?',
    place: 'Парк у центрі',
    note: 'Термос із чаєм — з мене!',
    stages: [
      ['Куди підемо?', ['У парк', 'На набережну', 'До лісу', 'До озера']],
      ['Що візьмемо із собою?', ['Какао', 'Круасани', 'Сендвічі', 'Фрукти']],
    ],
  },
  {
    id: 'skates',
    label: 'Ковзанка',
    sticker: 'skates',
    theme: 'winter',
    days: 2,
    time: '17:00',
    title: 'Побачення на ковзанці',
    question: 'Підемо разом на ковзанку?',
    place: 'Ковзанка',
    note: 'Якщо що — тримайся за мене!',
    stages: [
      ['Чим зігріємося потім?', ['Какао', 'Чай', 'Кава', 'Суп']],
      ['Що зробимо після?', ['Вечеря', 'Кіно', 'Прогулянка']],
    ],
  },
  {
    id: 'home',
    label: 'Вечір удома',
    sticker: 'home',
    theme: 'peach',
    days: 2,
    time: '18:30',
    title: 'Затишний вечір удома',
    question: 'Влаштуємо затишний вечір удома?',
    place: 'Удома',
    note: 'Плед і смаколики — з мене!',
    stages: [
      ['Чим займемося?', ['Кіно', 'Настолки', 'Готуємо разом', 'Малювання']],
      ['Що будемо їсти?', ['Піца', 'Суші', 'Вареники', 'Паста']],
    ],
  },
  {
    id: 'xmas',
    label: 'Різдво',
    sticker: 'xmas',
    theme: 'winter',
    days: 2,
    time: '18:00',
    title: 'Різдвяний вечір',
    question: 'Проведеш зі мною різдвяний вечір?',
    place: 'Різдвяний ярмарок',
    note: 'Какао й гірлянди вже чекають!',
    stages: [
      ['З чого почнемо?', ['Ялинка', 'Ковзанка', 'Ярмарок', 'Коляда']],
      ['Чим зігріємося?', ['Какао', 'Чай', 'Кава', 'Узвар']],
    ],
  },
  {
    id: 'birthday',
    label: 'День народження',
    sticker: 'birthday',
    theme: 'lavender',
    days: 7,
    time: '17:00',
    title: 'День народження',
    question: 'Прийдеш на мій день народження?',
    place: 'Удома',
    note: 'Найкращий подарунок — це ти!',
    stages: [
      ['Який торт обираєш?', ['Шоколадний торт', 'Чизкейк', 'Наполеон', 'Медовик']],
      ['Чим займемося?', ['Настолки', 'Караоке', 'Кіно', 'Танці']],
    ],
  },
];

export const newOption = (label: string) => ({ id: makeId('opt', 5), emoji: suggestEmoji(label), label });

export const newStage = (title: string, options: string[]): InviteStage => ({
  id: makeId('st', 6),
  title,
  options: options.map(newOption),
  own: true,
});

/** Набір, до якого належить етап: за заголовком, а якщо його змінили — за спільними варіантами */
export function findSet({ title, options }: InviteStage) {
  const common = (set: (typeof STAGE_SETS)[number]) =>
    options.filter(({ label }) => set.options.includes(label)).length;
  const best = STAGE_SETS.reduce((a, b) => (common(b) > common(a) ? b : a));
  return STAGE_SETS.find((set) => set.title === title) ?? (common(best) ? best : undefined);
}

const templateTicket = (t: Template) => ({
  date: futureDateIso(t.days),
  time: t.time,
  location: t.place,
  note: t.note,
});

/**
 * Імена, підписи кнопок і власні фото, голос чи відео шаблон не зачіпає. Дату, час, місце й записку
 * міняє, лише якщо там досі те, що поставив попередній шаблон або нове запрошення
 */
export function applyTemplate(invite: InviteConfig, t: Template): InviteConfig {
  const { ticket } = invite;
  // Заголовок запрошення людина не редагує, тож він показує, який шаблон був останнім
  const last = TEMPLATES.find(({ title }) => title === invite.title);
  const auto = last ? templateTicket(last) : createDefaultInvite().ticket;
  const next = templateTicket(t);
  const own = (key: keyof typeof next) => ticket[key] !== auto[key];
  // Минула дата зі старої чернетки — не вибір людини
  const past = Boolean(ticket.date) && ticket.date < futureDateIso(0);
  return {
    ...invite,
    title: t.title,
    theme: t.theme,
    questionText: t.question,
    media: invite.media.url ? invite.media : { ...invite.media, type: 'image', preset: t.sticker },
    stages: t.stages.map(([title, options]) => newStage(title, options)),
    ticket: {
      ...ticket,
      title: t.title,
      date: own('date') && !past ? ticket.date : next.date,
      time: own('time') ? ticket.time : next.time,
      note: own('note') ? ticket.note : next.note,
      ...(own('location')
        ? undefined
        : { location: next.location, locationEmoji: suggestEmoji(next.location, '📍'), locationUrl: '' }),
    },
  };
}

import type { InviteConfig, InviteStage } from '../types/invite';

export function futureDateIso(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultInvite(): InviteConfig {
  return {
    title: 'Побачення',
    recipientName: '',
    senderName: '',
    introHint: 'Натисни на серце — на тебе чекає сюрприз',
    cardPrompt: 'Маю для тебе дещо особливе. Хочеш дізнатися?',
    cardYesLabel: 'Так',
    cardNoLabel: 'Не знаю',
    exitTitle: 'Почекай, ти справді хочеш піти?',
    exitSubtitle: 'Це займе лише хвилинку, а котики вже засумували',
    exitStayLabel: 'Ні, залишаюся',
    questionText: 'Ти підеш зі мною на побачення?',
    questionYesLabel: 'Звісно',
    questionNoLabel: 'Подумаю',
    dodgingNo: true,
    media: {
      type: 'voice',
      preset: 'cats',
      audioTheme: 'vinyl',
      audioTitle: 'Для тебе',
    },
    stages: [
      {
        id: 'food',
        title: 'Що будемо їсти?',
        options: [
          { id: 'pizza', emoji: '🍕', label: 'Піца' },
          { id: 'burgers', emoji: '🍔', label: 'Бургери' },
          { id: 'pasta', emoji: '🍝', label: 'Паста' },
          { id: 'sushi', emoji: '🍣', label: 'Суші' },
        ],
      },
      {
        id: 'vibe',
        title: 'Що зробимо після?',
        options: [
          { id: 'walk', emoji: '🌙', label: 'Вечірня прогулянка' },
          { id: 'cinema', emoji: '🎬', label: 'Кіно' },
          { id: 'coffee', emoji: '🍰', label: 'Десерт і кава' },
        ],
      },
    ],
    ticket: {
      header: 'твій квиток на',
      title: 'Побачення',
      date: futureDateIso(3),
      time: '18:30',
      location: 'Парк у центрі',
      locationEmoji: '🌳',
      locationUrl: '',
      note: 'Візьми із собою гарний настрій — решту я беру на себе!',
    },
    theme: 'rose',
  };
}

export interface InvitePreset {
  id: string;
  label: string;
  emoji: string;
  patch: Partial<InviteConfig> & { stages?: InviteStage[] };
}

/**
 * Функція, а не константа: дати рахуються в момент вибору шаблону.
 * Назва квитка стоїть і після «твій квиток на», і окремо в календарі, тож має годитися для обох місць.
 */
export const createInvitePresets = (): InvitePreset[] => [
  {
    id: 'dinner',
    label: 'Вечеря',
    emoji: '🍝',
    patch: {
      title: 'Італійська вечеря',
      theme: 'rose',
      questionText: 'Підеш зі мною на романтичну вечерю?',
      stages: [
        {
          id: 'food',
          title: 'Що будемо їсти?',
          options: [
            { id: 'pasta', emoji: '🍝', label: 'Паста' },
            { id: 'pizza', emoji: '🍕', label: 'Піца' },
            { id: 'wine', emoji: '🍷', label: 'Вино й закуски' },
          ],
        },
        {
          id: 'after',
          title: 'Як закінчимо вечір?',
          options: [
            { id: 'walk', emoji: '✨', label: 'Прогулянка містом' },
            { id: 'dessert', emoji: '🍰', label: 'Тирамісу й кава' },
          ],
        },
      ],
      ticket: {
        header: 'твій квиток на',
        title: 'Романтичний вечір',
        date: futureDateIso(2),
        time: '19:30',
        location: 'Затишний ресторанчик',
        locationEmoji: '🕯️',
        note: 'Столик уже чекає на нас!',
      },
    },
  },
  {
    id: 'coffee',
    label: 'Кава й парк',
    emoji: '☕',
    patch: {
      title: 'Кава та прогулянка',
      theme: 'peach',
      questionText: 'Вирвемося на каву й прогулянку вдвох?',
      stages: [
        {
          id: 'drink',
          title: 'Що беремо із собою?',
          options: [
            { id: 'latte', emoji: '☕', label: 'Лате' },
            { id: 'matcha', emoji: '🍵', label: 'Матча' },
            { id: 'cocoa', emoji: '🍫', label: 'Какао з маршмелоу' },
          ],
        },
        {
          id: 'route',
          title: 'Куди підемо?',
          options: [
            { id: 'park', emoji: '🌳', label: 'У парк' },
            { id: 'river', emoji: '🌅', label: 'На набережну' },
            { id: 'art', emoji: '🎨', label: 'На виставку' },
          ],
        },
      ],
      ticket: {
        header: 'твій квиток на',
        title: 'Побачення за кавою',
        date: futureDateIso(1),
        time: '16:00',
        location: 'Улюблена кавʼярня',
        locationEmoji: '🌳',
        note: 'Теплі розмови гарантовані!',
      },
    },
  },
  {
    id: 'cinema',
    label: 'Кіновечір',
    emoji: '🎬',
    patch: {
      title: 'Кіновечір',
      theme: 'lavender',
      questionText: 'Влаштуємо затишний кіновечір удвох?',
      stages: [
        {
          id: 'genre',
          title: 'Що будемо дивитись?',
          options: [
            { id: 'romcom', emoji: '💘', label: 'Ромком' },
            { id: 'thriller', emoji: '🍿', label: 'Трилер' },
            { id: 'anime', emoji: '🌙', label: 'Аніме / мультик' },
          ],
        },
        {
          id: 'snack',
          title: 'Які снеки взяти?',
          options: [
            { id: 'popcorn', emoji: '🍿', label: 'Карамельний попкорн' },
            { id: 'pizza', emoji: '🍕', label: 'Піца' },
            { id: 'sweets', emoji: '🍓', label: 'Полуниця й солодощі' },
          ],
        },
      ],
      ticket: {
        header: 'твій квиток на',
        title: 'Кіновечір',
        date: futureDateIso(3),
        time: '20:00',
        location: 'Найкращі місця в залі',
        locationEmoji: '🎬',
        note: 'Попкорн і плед — з мене!',
      },
    },
  },
];

export const DODGE_PHRASES = [
  'Точно? 🥺',
  'Спробуй ще 😄',
  'Не туди! 😉',
  'Кнопка соромиться 🙈',
  'Тисни іншу! 💖',
];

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
    introHint: 'Натисни на серце — я дещо підготував для тебе',
    cardPrompt: 'Я для тебе щось підготував. Хочеш дізнатись?',
    cardYesLabel: 'Так',
    cardNoLabel: 'Не знаю',
    exitTitle: 'Почекай, ти дійсно хочеш піти?',
    exitSubtitle: 'Я думав, у тебе як завжди багато справ… але це займе всього хвилинку',
    exitStayLabel: 'Так, хочу',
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
          { id: 'coffee', emoji: '☕', label: 'Десерт і кава' },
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
      note: 'Візьми з собою гарний настрій — решту я беру на себе!',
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

/** Функція, а не константа: дати рахуються в момент вибору шаблону */
export const createInvitePresets = (): InvitePreset[] => [
  {
    id: 'dinner',
    label: 'Вечеря',
    emoji: '🍝',
    patch: {
      title: 'Італійська вечеря',
      theme: 'rose',
      questionText: 'Підемо зі мною на романтичну вечерю?',
      stages: [
        {
          id: 'food',
          title: 'Що будемо їсти?',
          options: [
            { id: 'pasta', emoji: '🍝', label: 'Паста' },
            { id: 'pizza', emoji: '🍕', label: 'Піца' },
            { id: 'wine', emoji: '🍷', label: 'Вино і закуски' },
          ],
        },
        {
          id: 'after',
          title: 'Як закінчимо вечір?',
          options: [
            { id: 'walk', emoji: '✨', label: 'Прогулянка містом' },
            { id: 'dessert', emoji: '🍰', label: 'Тірамісу і кава' },
          ],
        },
      ],
      ticket: {
        header: 'твій квиток на',
        title: 'Вечерю',
        date: futureDateIso(2),
        time: '19:30',
        location: 'Затишна траторія',
        locationEmoji: '🕯️',
        note: 'Столик уже чекає на нас!',
      },
    },
  },
  {
    id: 'coffee',
    label: 'Кава і парк',
    emoji: '☕',
    patch: {
      title: 'Кава та прогулянка',
      theme: 'peach',
      questionText: 'Вирвемося на каву й прогулянку вдвох?',
      stages: [
        {
          id: 'drink',
          title: 'Що беремо з собою?',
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
        title: 'Прогулянку',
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
            { id: 'pizza', emoji: '🍕', label: 'Піцу' },
            { id: 'sweets', emoji: '🍓', label: 'Полуницю і солодощі' },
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

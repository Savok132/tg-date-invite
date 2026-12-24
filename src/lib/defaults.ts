import type { InviteConfig } from '../types/invite';

export function futureDateIso(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Скільки дат на вибір можна додати до основної */
export const MAX_EXTRA_DATES = 3;

/** Те, чого немає в посиланні. Змінювати не можна: зміняться й уже надіслані запрошення */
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

/** Нове запрошення: одразу дозволяє свою відповідь і свій час */
export function createNewInvite(): InviteConfig {
  const invite = createDefaultInvite();
  return {
    ...invite,
    stages: invite.stages.map((stage) => ({ ...stage, own: true })),
    ticket: { ...invite.ticket, otherDay: true },
  };
}

export const DODGE_PHRASES = [
  'Точно? 🥺',
  'Спробуй ще 😄',
  'Не туди! 😉',
  'Кнопка соромиться 🙈',
  'Тисни іншу! 💖',
];

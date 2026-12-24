import type { InviteConfig, InviteStage, StageChoice, StageOption, TicketInfo } from '../types/invite';
// Розширення .ts потрібні, щоб answer.test.mjs читав цей файл напряму, без збірки
import { futureDateIso } from './defaults.ts';
import { suggestEmoji } from './emoji.ts';
import { formatTicketDate, isIsoDate } from './id.ts';

/** Вибір дати — перший етап, якого немає серед етапів запрошення. Цей id знає і worker/index.ts */
export const DATE_STAGE = 'date';
/** Варіант, який людина вписала сама. Цей id знає і worker/index.ts */
export const OWN_OPTION = 'own';

/** Обране на кожному етапі */
export type Choices = Record<string, StageChoice[]>;

/** Те, що людина вже відповіла: лишається на її пристрої, а в інший браузер їде в адресі */
export interface SavedAnswer {
  step: string;
  /** Етап, на якому зупинились */
  stageId?: string;
  choices: Choices;
  dodgeCount: number;
  note: string;
  otherDay: string;
  status: 'idle' | 'sending' | 'sent' | 'notified' | 'manual';
  /** Людина перейшла в цей браузер по файл календаря */
  calendar?: boolean;
}

const allDates = ({ date, extraDates = [] }: TicketInfo) => [...new Set([date, ...extraDates])].filter(isIsoDate);

/** Дати, які ще не минули. Якщо минули всі, лишається основна */
function openDates(ticket: TicketInfo): string[] {
  const today = futureDateIso(0);
  const open = allDates(ticket).filter((date) => date >= today).sort();
  return open.length ? open : [ticket.date];
}

/** Етапи, які проходить людина: коли дат кілька, спершу вона обирає дату */
export function guestStages({ stages, ticket }: InviteConfig): InviteStage[] {
  const dates = openDates(ticket);
  if (dates.length < 2) return stages;
  const options = dates.map((date) => ({ id: date, emoji: '📅', label: formatTicketDate(date) }));
  return [{ id: DATE_STAGE, title: 'Коли тобі зручно?', options, own: ticket.otherDay }, ...stages];
}

/** Дотик до варіанта: на звичайному етапі він один, а де можна кілька, другий дотик знімає вибір */
export function pickOption(stage: InviteStage, picked: StageChoice[], { id, emoji, label }: StageOption): StageChoice[] {
  // Так само порожню назву показує вже надіслане посилання
  const choice = { stageId: stage.id, stageTitle: stage.title, optionId: id, emoji, label: label || 'Варіант' };
  if (!stage.multiple) return [choice];
  const rest = picked.filter((c) => c.optionId !== id);
  return rest.length < picked.length ? rest : [...picked, choice];
}

/** Вписане замінює обране, а де можна кілька — додається до нього. Порожнє поле — немає відповіді */
export function writeOwn(stage: InviteStage, picked: StageChoice[], text: string): StageChoice[] {
  const rest = stage.multiple ? picked.filter((c) => c.optionId !== OWN_OPTION) : [];
  if (!text.trim()) return rest;
  // Смайлик, який людина набрала сама, вдруге не потрібен
  const emoji = /\p{Extended_Pictographic}/u.test(text)
    ? ''
    : suggestEmoji(text, stage.id === DATE_STAGE ? '📅' : undefined);
  return [...rest, { stageId: stage.id, stageTitle: stage.title, optionId: OWN_OPTION, emoji, label: text }];
}

/** Обране за порядком етапів */
export const pickedIn = (stages: InviteStage[], choices: Choices): StageChoice[] =>
  stages.flatMap(({ id }) => choices[id] ?? []).map((c) => ({ ...c, label: c.label.trim() }));

export const choiceText = ({ emoji, label }: StageChoice): string => `${emoji} ${label}`.trim();

/** Квиток із датою, яку обрала людина. Вписане нею стоїть замість дати й часу: там буває і година */
export function chosenTicket(ticket: TicketInfo, choices: Choices): TicketInfo & { day: string } {
  const [picked] = choices[DATE_STAGE] ?? [];
  if (picked?.optionId === OWN_OPTION && ticket.otherDay) {
    return { ...ticket, date: '', time: '', day: picked.label.trim() };
  }
  // У конструкторі обрану в превʼю дату могли вже прибрати
  const date = allDates(ticket).find((d) => d === picked?.optionId) ?? openDates(ticket)[0];
  return { ...ticket, date, day: formatTicketDate(date) };
}

/** null — відповіді ще немає або це щось інше: адресу міг зібрати хто завгодно, а сторінка не має впасти */
export function readAnswer(json: string | null): SavedAnswer | null {
  try {
    const answer = JSON.parse(json ?? 'null') as SavedAnswer;
    const picked = Object.values(answer.choices).flatMap((list) =>
      list.flatMap((c) => [c.stageTitle, c.optionId, c.emoji, c.label]),
    );
    if (![answer.note, answer.otherDay, ...picked].every((text) => typeof text === 'string')) return null;
    // Закрили посеред надсилання: чи дійшло, невідомо, тож просимо надіслати ще раз
    return answer.status === 'sending' ? { ...answer, status: 'manual' } : answer;
  } catch {
    return null;
  }
}

/** Повідомлення, яке людина надсилає сама: усе, що вона обрала й вписала, разом із питаннями */
export function replyText(invite: InviteConfig, answer: SavedAnswer): string {
  const { step, choices, dodgeCount, note } = answer;
  const { title, day, time, location, locationEmoji } = chosenTicket(invite.ticket, choices);
  const what = `«${title || 'Побачення'}»`;
  const otherDay = answer.otherDay.trim();
  return [
    ...(step === 'other'
      ? [`Хочу на ${what}, але краще в інший день або час: ${otherDay} 💌`]
      : [
          `Я кажу ТАК на ${what} (${[day, time].filter(Boolean).join(', ')})! 💖`,
          // Людина вписала інший день, а тоді повернулась і погодилась
          otherDay && `Інший день або час: ${otherDay}`,
        ]),
    location.trim() && `Місце: ${locationEmoji || '📍'} ${location.trim()}`,
    ...invite.stages.map((stage) => {
      const picked = pickedIn([stage], choices).map(choiceText).join(', ');
      // «Їжа: Піца», але «Куди підемо? Кіно»
      return picked && `${stage.title.trim().replace(/[^?!:.…]$/, '$&:')} ${picked}`;
    }),
    dodgeCount > 0 && `Кнопка «${invite.questionNoLabel || 'Подумаю'}» тікала ${dodgeCount}×`,
    note.trim() && `Коментар: ${note.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}

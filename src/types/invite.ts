export type MediaType = 'image' | 'voice' | 'circle';
export type AudioTheme = 'vinyl' | 'cd' | 'cassette';
export type InviteTheme = 'rose' | 'peach' | 'vanilla' | 'mint' | 'winter' | 'lavender' | 'cream' | 'night';

export interface StageOption {
  id: string;
  emoji: string;
  label: string;
}

export interface InviteStage {
  id: string;
  title: string;
  options: StageOption[];
  /** Можна обрати кілька варіантів */
  multiple?: boolean;
  /** Можна вписати свій варіант */
  own?: boolean;
}

export interface InviteMedia {
  type: MediaType;
  /** URL завантаженого файлу (фото / голосове / відео-кружок) */
  url?: string;
  /** id наліпки з lib/library.ts або смайлик, якщо власного фото немає */
  preset?: string;
  /** Обраний скін програвача для голосового */
  audioTheme: AudioTheme;
  /** Підпис на етикетці платівки / CD / касети */
  audioTitle?: string;
  /** Тривалість аудіо або відео в секундах (необов'язково) */
  durationSec?: number;
}

export interface TicketInfo {
  header: string;
  title: string;
  date: string; // YYYY-MM-DD
  /** Ще дати на вибір */
  extraDates?: string[];
  /** Можна запропонувати інший день або час */
  otherDay?: boolean;
  time: string; // HH:MM
  location: string;
  locationEmoji: string;
  locationUrl?: string;
  note?: string;
}

export interface InviteConfig {
  id?: string;
  title: string;
  recipientName: string;
  senderName: string;
  senderUsername?: string;
  /** Екран 1: котики тримають серце, а під ним підказка */
  introHint: string;
  /** Екран 2: персональна картка з медіа */
  cardPrompt: string;
  cardYesLabel: string;
  cardNoLabel: string;
  /** Екран 3: грайливе вікно виходу */
  exitTitle: string;
  exitSubtitle: string;
  exitStayLabel: string;
  /** Екран 4: головне питання */
  questionText: string;
  questionYesLabel: string;
  questionNoLabel: string;
  dodgingNo: boolean;
  /** Медіа-екран */
  media: InviteMedia;
  /** Етапи плану побачення */
  stages: InviteStage[];
  /** Фінальний квиток */
  ticket: TicketInfo;
  /** Кольорова тема */
  theme: InviteTheme;
  /** Слова новорічної листівки: з ними замість запрошення відкривається CardViewer */
  greeting?: string;
}

export interface StageChoice {
  stageId: string;
  stageTitle: string;
  optionId: string;
  emoji: string;
  label: string;
}

export interface InviteResponse {
  id?: string;
  inviteId?: string;
  accepted: boolean;
  responderName?: string;
  responderUsername?: string;
  responderTelegramId?: number;
  choices: StageChoice[];
  dodgeCount: number;
  note?: string;
  receivedAt?: string;
}

export interface ServerConfig {
  mode: 'worker' | 'static';
  persistent: boolean;
  botUsername: string;
  miniAppShortName: string;
  notificationsEnabled: boolean;
}

export interface SavedInviteMeta {
  id: string;
  ownerToken: string;
  title: string;
  recipientName: string;
  createdAt: string;
  shareUrl: string;
  tgUrl?: string;
  isStatic?: boolean;
  invite: InviteConfig;
}

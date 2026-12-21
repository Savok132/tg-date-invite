export interface Env {
  INVITES_KV: KVNamespace;
  ASSETS: Fetcher;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  MINI_APP_SHORT_NAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

export interface StoredInviteRecord {
  id: string;
  ownerToken: string;
  creatorChatId?: string;
  createdAt: string;
  invite: {
    id: string;
    title?: string;
    recipientName?: string;
    ticket?: {
      title?: string;
      date?: string;
      time?: string;
      location?: string;
    };
    [key: string]: unknown;
  };
}

export interface StoredResponse {
  id: string;
  inviteId: string;
  accepted: boolean;
  responderName?: string;
  responderUsername?: string;
  responderTelegramId?: number;
  choices: Array<{
    stageId: string;
    stageTitle: string;
    optionId: string;
    emoji: string;
    label: string;
  }>;
  dodgeCount: number;
  note?: string;
  receivedAt: string;
}

export interface VerifiedTgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

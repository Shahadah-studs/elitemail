export type FolderType = 'inbox' | 'sent' | 'starred' | 'trash' | 'outbox' | 'drafts' | 'snoozed';
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read';
export type ThemeType = 'end' | 'nether' | 'overworld';
export type LayoutType = 'gmail' | 'outlook';

export interface Attachment {
  name: string;
  size: number;
  type: string;
  dataUrl: string;
}

export interface EmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  htmlBody?: string;
  timestamp: number;
  read: boolean;
  starred: boolean;
  folder: FolderType;
  status?: DeliveryStatus;
  labels?: string[];
  snoozeUntil?: number;
  attachments?: Attachment[];
  encrypted?: boolean;
  salt?: string;
  iv?: string;
}

export interface Contact {
  email: string;
  lastSeen: number;
  online?: boolean;
}

export interface CustomLabel {
  id: string;
  name: string;
  color: string;
}

export interface PeerPacket {
  kind: 'EMAIL' | 'ACK_DELIVERED' | 'ACK_READ' | 'PING' | 'PONG';
  message?: EmailMessage;
  messageId?: string;
  sender?: string;
}

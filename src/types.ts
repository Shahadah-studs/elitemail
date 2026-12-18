export type FolderType = 'inbox' | 'sent' | 'outbox' | 'drafts' | 'snoozed' | 'starred' | 'trash';
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read';
export type ThemeType = 'end' | 'nether' | 'overworld';

export interface Attachment {
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

export interface EmailMessage {
  id: string;
  threadId: string;
  owner: string; // Supports multi-account isolation in IndexedDB
  from: string;
  to: string;
  cc?: string;
  subject: string;
  body: string; // HTML or plain text
  timestamp: number;
  read: boolean;
  starred: boolean;
  folder: FolderType;
  deliveryStatus?: DeliveryStatus;
  snoozeUntil?: number;
  labels: string[];
  attachments: Attachment[];
  encrypted?: boolean;
}

export interface Contact {
  email: string;
  owner: string;
  lastSeen: number;
  online?: boolean;
}

export interface CustomLabel {
  id: string;
  owner: string;
  name: string;
  color: string;
}

export type PeerPacket =
  | { kind: 'EMAIL'; message: EmailMessage }

  | { kind: 'ACK'; messageId: string; status: 'delivered' | 'read' }
  | { kind: 'PING' };

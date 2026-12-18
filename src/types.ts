export type FolderType = 'inbox' | 'sent' | 'starred' | 'trash';

export interface EmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  timestamp: number;
  read: boolean;
  starred: boolean;
  folder: FolderType;
}

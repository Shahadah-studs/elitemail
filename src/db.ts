import Dexie, { Table } from 'dexie';
import { EmailMessage } from './types';

export class EliteMailDB extends Dexie {
  emails!: Table<EmailMessage, string>;

  constructor() {
    super('EliteMailDatabase');
    this.version(1).stores({
      emails: 'id, threadId, from, to, timestamp, folder, starred'
    });
  }
}

export const db = new EliteMailDB();

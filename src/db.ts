import Dexie, { Table } from 'dexie';
import { Contact, CustomLabel, EmailMessage } from './types';

export class EliteMailDB extends Dexie {
  emails!: Table<EmailMessage, string>;
  contacts!: Table<Contact, string>;
  labels!: Table<CustomLabel, string>;

  constructor() {
    super('EliteMailProDB');
    this.version(1).stores({
      emails: 'id, threadId, from, to, timestamp, folder, starred, status, snoozeUntil',
      contacts: 'email, lastSeen',
      labels: 'id, name'
    });
  }
}

export const db = new EliteMailDB();

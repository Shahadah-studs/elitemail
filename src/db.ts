import Dexie, { Table } from 'dexie';
import { EmailMessage, Contact, CustomLabel } from './types';

export class EliteMailDB extends Dexie {
  emails!: Table<EmailMessage, string>;
  contacts!: Table<Contact, [string, string]>;
  labels!: Table<CustomLabel, string>;

  constructor() {
    super('EliteMailV2Database');
    this.version(1).stores({
      emails: 'id, owner, threadId, from, to, timestamp, folder, starred, snoozeUntil',
      contacts: '[owner+email], owner, email',
      labels: 'id, owner'
    });
  }
}

export const db = new EliteMailDB();

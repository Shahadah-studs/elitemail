import { EmailMessage } from './types';
import { db } from './db';

// Feature 17: Web Audio End-Portal Chime (Zero external MP3 files needed)
export function playEndChime() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.09);
      gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.09 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.09);
      osc.stop(ctx.currentTime + i * 0.09 + 0.45);
    });
  } catch {
    // Audio blocked before user interaction
  }
}

// Feature 19: Web Crypto API AES-GCM Encryption
async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(plainText: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plainText));
  const combined = new Uint8Array(salt.length + iv.length + cipher.byteLength);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(new Uint8Array(cipher), salt.length + iv.length);
  return btoa(String.fromCharCode(...combined));
}

export async function decryptText(cipherB64: string, password: string): Promise<string> {
  const raw = Uint8Array.from(atob(cipherB64), (c) => c.charCodeAt(0));
  const salt = raw.slice(0, 16);
  const iv = raw.slice(16, 28);
  const data = raw.slice(28);
  const key = await deriveKey(password, salt);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new TextDecoder().decode(decrypted);
}

// Feature 14: Advanced Gmail Search Operators (from:, to:, is:unread, is:starred, has:attachment, label:)
export function matchesSearchQuery(msg: EmailMessage, rawQuery: string): boolean {
  if (!rawQuery.trim()) return true;
  const tokens = rawQuery.toLowerCase().trim().split(/\s+/);

  return tokens.every((token) => {
    if (token.startsWith('from:')) return msg.from.toLowerCase().includes(token.slice(5));
    if (token.startsWith('to:')) return msg.to.toLowerCase().includes(token.slice(3));
    if (token === 'is:unread') return !msg.read;
    if (token === 'is:read') return msg.read;
    if (token === 'is:starred') return msg.starred;
    if (token === 'has:attachment') return msg.attachments && msg.attachments.length > 0;
    if (token.startsWith('label:')) {
      const target = token.slice(6);
      return msg.labels?.some((l) => l.toLowerCase() === target);
    }
    const text = `${msg.subject} ${msg.from} ${msg.to} ${msg.body.replace(/<[^>]+>/g, '')}`.toLowerCase();
    return text.includes(token);
  });
}

// Feature 18: Export & Import JSON Mailbox Backup
export async function exportMailboxJSON(owner: string) {
  const emails = await db.emails.where('owner').equals(owner).toArray();
  const contacts = await db.contacts.where('owner').equals(owner).toArray();
  const labels = await db.labels.where('owner').equals(owner).toArray();
  const blob = new Blob([JSON.stringify({ version: 2, owner, emails, contacts, labels }, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `elitemail-backup-${owner.split('@')[0]}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importMailboxJSON(file: File, currentOwner: string): Promise<number> {
  const text = await file.text();
  const data = JSON.parse(text);
  if (!Array.isArray(data.emails)) throw new Error('Invalid EliteMail backup file');
  const remapped = data.emails.map((e: EmailMessage) => ({ ...e, owner: currentOwner }));
  await db.emails.bulkPut(remapped);
  if (Array.isArray(data.labels)) {
    await db.labels.bulkPut(data.labels.map((l: { id: string; name: string; color: string }) => ({ ...l, owner: currentOwner })));
  }
  return remapped.length;
}

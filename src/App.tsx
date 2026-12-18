import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  Inbox, Send, Star, Trash2, Plus, Search, Mail, AlertCircle, RefreshCw,
  Reply, ReplyAll, Forward, Paperclip, Tag, Clock, Lock, Unlock,
  Download, Upload, Volume2, VolumeX, Bell, Settings, Check, CheckCheck,
  Eye, FileText, Archive, Bold, Italic, List, Code, Link as LinkIcon,
  Users, Palette, Layout, X, Sparkles, Shield, ChevronDown, ChevronRight
} from 'lucide-react';
import Dexie, { Table } from 'dexie';
import Peer, { DataConnection } from 'peerjs';
import './App.css';

// ==========================================
// 1. TYPES & DATA MODELS (ALL 20 FEATURES)
// ==========================================
export type FolderType = 'inbox' | 'sent' | 'outbox' | 'drafts' | 'snoozed' | 'starred' | 'archive' | 'trash';
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read';
export type ThemeType = 'end' | 'nether' | 'overworld';
export type LayoutType = 'gmail' | 'outlook';

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

export interface EmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  cc?: string;
  subject: string;
  body: string; // HTML or encrypted cipher text
  isEncrypted?: boolean;
  iv?: string;
  salt?: string;
  timestamp: number;
  read: boolean;
  starred: boolean;
  folder: FolderType;
  labels: string[];
  attachments: Attachment[];
  deliveryStatus: DeliveryStatus;
  snoozeUntil?: number;
  signature?: string;
}

export interface CustomLabel {
  id: string;
  name: string;
  color: string;
}

export interface ContactPresence {
  email: string;
  online: boolean;
  lastSeen: number;
}

// ==========================================
// 2. INDEXEDDB DATABASE (DEXIE)
// ==========================================
class EliteMailProDB extends Dexie {
  emails!: Table<EmailMessage, string>;
  labels!: Table<CustomLabel, string>;
  contacts!: Table<ContactPresence, string>;

  constructor() {
    super('EliteMailProDatabase');
    this.version(1).stores({
      emails: 'id, threadId, from, to, timestamp, folder, starred, snoozeUntil, *labels',
      labels: 'id, name',
      contacts: 'email, online, lastSeen'
    });
  }
}

const db = new EliteMailProDB();

// ==========================================
// 3. WEB CRYPTO API (AES-GCM E2E ENCRYPTION)
// ==========================================
async function encryptText(plainText: string, password: string): Promise<{ cipher: string; iv: string; salt: string }> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plainText));
  const toB64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return { cipher: toB64(encrypted), iv: toB64(iv), salt: toB64(salt) };
}

async function decryptText(cipherB64: string, ivB64: string, saltB64: string, password: string): Promise<string> {
  const fromB64 = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, key, fromB64(cipherB64));
  return dec.decode(decrypted);
}

// ==========================================
// 4. WEB AUDIO CHIME (END PORTAL SYNTH)
// ==========================================
function playEndChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.08, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.5);
    });
  } catch {
    // Audio blocked until user gesture
  }
}

// ==========================================
// 5. PEERJS P2P TRANSPORT + RECEIPTS + PING
// ==========================================
type PeerPacket =
  | { kind: 'EMAIL'; payload: EmailMessage }
  | { kind: 'ACK'; messageId: string; status: 'delivered' | 'read'; from: string }
  | { kind: 'PING'; from: string }
  | { kind: 'PONG'; from: string };

const formatPeerId = (email: string) => {
  const user = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `elitemail-${user}`;
};

class MailPeerManager {
  private peer: Peer | null = null;
  private onPacket: ((pkt: PeerPacket) => void) | null = null;

  init(
    email: string,
    onOpen: () => void,
    onPacket: (pkt: PeerPacket) => void,
    onError: (err: string) => void
  ) {
    this.destroy();
    this.onPacket = onPacket;
    const peerId = formatPeerId(email);
    this.peer = new Peer(peerId);

    this.peer.on('open', () => onOpen());

    this.peer.on('connection', (conn: DataConnection) => {
      conn.on('data', (raw: unknown) => {
        const pkt = raw as PeerPacket;
        if (pkt && pkt.kind && this.onPacket) {
          this.onPacket(pkt);
        }
      });
    });

    this.peer.on('error', (err) => {
      if (err.type !== 'peer-unavailable') {
        onError(err.message || 'PeerJS error');
      }
    });
  }

  sendPacket(targetEmail: string, packet: PeerPacket, timeoutMs = 4500): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.peer || this.peer.disconnected) return reject(new Error('Peer node offline'));
      const targetId = formatPeerId(targetEmail);
      const conn = this.peer.connect(targetId, { reliable: true });

      const timer = setTimeout(() => {
        try { conn.close(); } catch { /* ignore */ }
        reject(new Error('Recipient offline'));
      }, timeoutMs);

      conn.on('open', () => {
        clearTimeout(timer);
        conn.send(packet);
        setTimeout(() => {
          try { conn.close(); } catch { /* ignore */ }
        }, 500);
        resolve();
      });

      conn.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  destroy() {
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
  }
}

const mailPeer = new MailPeerManager();

// ==========================================
// 6. MAIN APPLICATION COMPONENT
// ==========================================
export default function App() {
  // Multi-Account Switcher State (#15)
  const [accounts, setAccounts] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('elitemail_accounts') || '[]');
    } catch {
      return [];
    }
  });
  const [account, setAccount] = useState<string>(() => localStorage.getItem('elitemail_active_user') || '');
  const [loginInput, setLoginInput] = useState('');
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);

  // Network & Presence State (#3)
  const [status, setStatus] = useState<'connecting' | 'online' | 'error'>('connecting');
  const [statusMsg, setStatusMsg] = useState('');
  const [contacts, setContacts] = useState<ContactPresence[]>([]);

  // Mailbox Data & Navigation
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [labels, setLabels] = useState<CustomLabel[]>([]);
  const [activeFolder, setActiveFolder] = useState<FolderType>('inbox');
  const [activeLabelFilter, setActiveLabelFilter] = useState<string | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set()); // Bulk Actions (#12)
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Compose & Rich Text & Drafts (#4, #6, #7, #8, #19)
  const [isComposing, setIsComposing] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [replyThreadId, setReplyThreadId] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [encryptPassword, setEncryptPassword] = useState('');
  const [showEncryptInput, setShowEncryptInput] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);

  // Undo Send Toast (#11)
  const [undoToast, setUndoToast] = useState<{ msg: EmailMessage; timerId: number } | null>(null);

  // Settings, Themes, Layout, Signature, Sound (#16, #17, #18, #20)
  const [showSettings, setShowSettings] = useState(false);
  const [theme, setTheme] = useState<ThemeType>(() => (localStorage.getItem('elitemail_theme') as ThemeType) || 'end');
  const [layout, setLayout] = useState<LayoutType>(() => (localStorage.getItem('elitemail_layout') as LayoutType) || 'gmail');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => localStorage.getItem('elitemail_sound') !== 'false');
  const [signature, setSignature] = useState<string>(() => localStorage.getItem('elitemail_sig') || 'Sent via EliteMail P2P');
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState('#a855f7');

  // Decrypted message cache (#19)
  const [decryptedBodies, setDecryptedBodies] = useState<Record<string, string>>({});
  const [collapsedMsgs, setCollapsedMsgs] = useState<Record<string, boolean>>({});

  // Apply Theme & Layout attributes to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('elitemail_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-layout', layout);
    localStorage.setItem('elitemail_layout', layout);
  }, [layout]);

  // Load Mailbox from IndexedDB
  const refreshData = async () => {
    const [allEmails, allLabels, allContacts] = await Promise.all([
      db.emails.orderBy('timestamp').reverse().toArray(),
      db.labels.toArray(),
      db.contacts.toArray()
    ]);
    setEmails(allEmails);
    setLabels(allLabels);
    setContacts(allContacts);
  };

  // Seed initial welcome thread & default labels
  const seedInitialData = async (userEmail: string) => {
    const labelCount = await db.labels.count();
    if (labelCount === 0) {
      await db.labels.bulkAdd([
        { id: 'lbl-important', name: 'Important', color: '#f43f5e' },
        { id: 'lbl-school', name: 'School / Work', color: '#2dd4bf' },
        { id: 'lbl-gaming', name: 'Gaming', color: '#a855f7' }
      ]);
    }
    const emailCount = await db.emails.where('to').equals(userEmail).count();
    if (emailCount === 0) {
      await db.emails.add({
        id: crypto.randomUUID(),
        threadId: crypto.randomUUID(),
        from: 'welcome@elitemail.com',
        to: userEmail,
        subject: 'Welcome to EliteMail Pro (All 20 P2P Features Active)',
        body: `<p>Welcome <strong>${userEmail}</strong>!</p>
        <p>Your browser is running a full serverless webmail client backed by <strong>IndexedDB</strong> and <strong>PeerJS</strong>.</p>
        <ul>
          <li><strong>Smart Outbox Queue (#1):</strong> Messages to offline peers auto-retry every 15s until delivered.</li>
          <li><strong>Delivery & Read Receipts (#2):</strong> Watch checkmarks turn into double-teal ticks when opened.</li>
          <li><strong>Keyboard Shortcuts (#13):</strong> Press <code>C</code> to compose, <code>/</code> to search, <code>J/K</code> to navigate threads.</li>
          <li><strong>E2E Encryption (#19):</strong> Click the Lock icon when composing to encrypt with AES-GCM.</li>
        </ul>`,
        timestamp: Date.now(),
        read: false,
        starred: true,
        folder: 'inbox',
        labels: ['Important'],
        attachments: [],
        deliveryStatus: 'read'
      });
    }
    await refreshData();
  };

  // Initialize PeerJS & Packet Handlers
  useEffect(() => {
    if (!account) return;
    seedInitialData(account);

    mailPeer.init(
      account,
      () => {
        setStatus('online');
        setStatusMsg('P2P Node Active');
        processOutboxQueue();
      },
      async (pkt) => {
        if (pkt.kind === 'EMAIL') {
          const incoming: EmailMessage = {
            ...pkt.payload,
            folder: 'inbox',
            read: false,
            deliveryStatus: 'delivered'
          };
          await db.emails.put(incoming);
          await db.contacts.put({ email: incoming.from, online: true, lastSeen: Date.now() });
          await refreshData();

          // Send Delivery ACK (#2)
          mailPeer.sendPacket(incoming.from, { kind: 'ACK', messageId: incoming.id, status: 'delivered', from: account }).catch(() => {});

          // Sound & Desktop Notification (#17)
          if (soundEnabled) playEndChime();
          if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
            new Notification(`New mail from ${incoming.from}`, { body: incoming.subject });
          }
        } else if (pkt.kind === 'ACK') {
          await db.emails.update(pkt.messageId, { deliveryStatus: pkt.status });
          await db.contacts.put({ email: pkt.from, online: true, lastSeen: Date.now() });
          await refreshData();
        } else if (pkt.kind === 'PING') {
          await db.contacts.put({ email: pkt.from, online: true, lastSeen: Date.now() });
          mailPeer.sendPacket(pkt.from, { kind: 'PONG', from: account }).catch(() => {});
          await refreshData();
        } else if (pkt.kind === 'PONG') {
          await db.contacts.put({ email: pkt.from, online: true, lastSeen: Date.now() });
          await refreshData();
        }
      },
      (err) => {
        setStatus('error');
        setStatusMsg(err);
      }
    );

    return () => mailPeer.destroy();
  }, [account]);

  // ==========================================
  // BACKGROUND WORKERS: OUTBOX RETRY (#1), SNOOZE (#10), PRESENCE (#3)
  // ==========================================
  const processOutboxQueue = async () => {
    if (!account) return;
    const queued = await db.emails.where('folder').equals('outbox').toArray();
    for (const msg of queued) {
      if (msg.from !== account) continue;
      try {
        await mailPeer.sendPacket(msg.to, { kind: 'EMAIL', payload: msg });
        await db.emails.update(msg.id, { folder: 'sent', deliveryStatus: 'delivered', timestamp: Date.now() });
        await db.contacts.put({ email: msg.to, online: true, lastSeen: Date.now() });
      } catch {
        // Still offline; remains in outbox for next cycle
      }
    }
    if (queued.length > 0) await refreshData();
  };

  useEffect(() => {
    if (!account) return;
    const interval = setInterval(async () => {
      // 1. Retry Outbox (#1)
      await processOutboxQueue();

      // 2. Wake up Snoozed Emails (#10)
      const now = Date.now();
      const snoozed = await db.emails.where('folder').equals('snoozed').toArray();
      for (const item of snoozed) {
        if (item.snoozeUntil && item.snoozeUntil <= now) {
          await db.emails.update(item.id, { folder: 'inbox', snoozeUntil: undefined, read: false });
          if (soundEnabled) playEndChime();
        }
      }

      // 3. Ping known contacts for live Online presence (#3)
      const known = await db.contacts.toArray();
      for (const c of known) {
        if (c.email === account || c.email === 'welcome@elitemail.com') continue;
        mailPeer.sendPacket(c.email, { kind: 'PING', from: account }, 2500).catch(async () => {
          await db.contacts.update(c.email, { online: false });
        });
      }
      await refreshData();
    }, 15000);

    return () => clearInterval(interval);
  }, [account, soundEnabled]);

  // ==========================================
  // DRAFT AUTO-SAVE WORKER (#4)
  // ==========================================
  useEffect(() => {
    if (!isComposing || !account) return;
    const timer = setTimeout(async () => {
      const htmlBody = editorRef.current?.innerHTML || '';
      if (!to.trim() && !subject.trim() && !htmlBody.trim()) return;
      const id = draftId || crypto.randomUUID();
      if (!draftId) setDraftId(id);
      await db.emails.put({
        id,
        threadId: replyThreadId || crypto.randomUUID(),
        from: account,
        to: to.trim(),
        subject: subject.trim() || '(No Subject)',
        body: htmlBody,
        timestamp: Date.now(),
        read: true,
        starred: false,
        folder: 'drafts',
        labels: [],
        attachments,
        deliveryStatus: 'queued'
      });
      await refreshData();
    }, 1800);
    return () => clearTimeout(timer);
  }, [to, subject, attachments, isComposing]);

  // ==========================================
  // KEYBOARD SHORTCUTS (#13)
  // ==========================================
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditable = (e.target as HTMLElement)?.isContentEditable;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || isEditable) return;

      if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        openNewCompose();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setIsComposing(false);
        setShowSettings(false);
      } else if (e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'k') {
        if (threadList.length === 0) return;
        const idx = threadList.findIndex(t => t.threadId === selectedThreadId);
        const nextIdx = e.key.toLowerCase() === 'j'
          ? Math.min(threadList.length - 1, idx + 1)
          : Math.max(0, idx - 1);
        openThread(threadList[nextIdx].threadId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // ==========================================
  // ACCOUNT MANAGEMENT (#15)
  // ==========================================
  const handleAddOrSwitchAccount = (rawUser: string) => {
    const clean = rawUser.trim().toLowerCase().replace(/@elitemail\.com$/, '');
    if (!clean) return;
    const fullEmail = `${clean}@elitemail.com`;
    const updatedList = Array.from(new Set([...accounts, fullEmail]));
    setAccounts(updatedList);
    localStorage.setItem('elitemail_accounts', JSON.stringify(updatedList));
    localStorage.setItem('elitemail_active_user', fullEmail);
    setAccount(fullEmail);
    setLoginInput('');
    setShowAddAccountModal(false);
    setSelectedThreadId(null);

    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  };

  // ==========================================
  // COMPOSE, RICH TEXT, ATTACHMENTS, UNDO SEND
  // ==========================================
  const openNewCompose = (prefill?: { to?: string; subject?: string; body?: string; threadId?: string; draft?: EmailMessage }) => {
    setDraftId(prefill?.draft?.id || null);
    setReplyThreadId(prefill?.threadId || prefill?.draft?.threadId || null);
    setTo(prefill?.to || prefill?.draft?.to || '');
    setSubject(prefill?.subject || prefill?.draft?.subject || '');
    setAttachments(prefill?.draft?.attachments || []);
    setEncryptPassword('');
    setShowEncryptInput(false);
    setIsComposing(true);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = prefill?.body || prefill?.draft?.body || (signature ? `<br><br><div style="opacity:0.7">--<br>${signature}</div>` : '');
      }
    }, 20);
  };

  const applyFormat = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    editorRef.current?.focus();
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      if (file.size > 2 * 1024 * 1024) {
        alert(`"${file.name}" exceeds 2MB WebRTC limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setAttachments(prev => [...prev, {
          id: crypto.randomUUID(),
          name: file.name,
          type: file.type,
          size: file.size,
          dataUrl: reader.result as string
        }]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleSendWithUndo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim()) return;
    const recipient = to.includes('@') ? to.trim().toLowerCase() : `${to.trim().toLowerCase()}@elitemail.com`;
    let finalBody = editorRef.current?.innerHTML || '';
    let isEncrypted = false;
    let iv: string | undefined;
    let salt: string | undefined;

    if (showEncryptInput && encryptPassword.trim()) {
      const enc = await encryptText(finalBody, encryptPassword.trim());
      finalBody = enc.cipher;
      iv = enc.iv;
      salt = enc.salt;
      isEncrypted = true;
    }

    const msgId = draftId || crypto.randomUUID();
    const newMsg: EmailMessage = {
      id: msgId,
      threadId: replyThreadId || crypto.randomUUID(),
      from: account,
      to: recipient,
      subject: subject.trim() || '(No Subject)',
      body: finalBody,
      isEncrypted,
      iv,
      salt,
      timestamp: Date.now(),
      read: true,
      starred: false,
      folder: 'outbox',
      labels: [],
      attachments,
      deliveryStatus: 'queued'
    };

    await db.emails.put(newMsg);
    await db.contacts.put({ email: recipient, online: false, lastSeen: Date.now() });
    setIsComposing(false);
    setDraftId(null);
    await refreshData();

    // 5-Second Undo Send Window (#11)
    const timerId = window.setTimeout(async () => {
      setUndoToast(null);
      try {
        await mailPeer.sendPacket(recipient, { kind: 'EMAIL', payload: newMsg });
        await db.emails.update(msgId, { folder: 'sent', deliveryStatus: 'delivered' });
        await db.contacts.put({ email: recipient, online: true, lastSeen: Date.now() });
      } catch {
        // Stays in Outbox for automatic retry (#1)
      }
      await refreshData();
    }, 5000);

    setUndoToast({ msg: newMsg, timerId });
  };

  const cancelUndoSend = async () => {
    if (!undoToast) return;
    clearTimeout(undoToast.timerId);
    const { msg } = undoToast;
    setUndoToast(null);
    await db.emails.update(msg.id, { folder: 'drafts' });
    await refreshData();
    openNewCompose({ draft: msg });
  };

  // ==========================================
  // THREADING (#5), READ RECEIPTS (#2), ACTIONS
  // ==========================================
  const openThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    const msgs = emails.filter(m => m.threadId === threadId);
    for (const m of msgs) {
      if (!m.read) {
        await db.emails.update(m.id, { read: true });
        if (m.from !== account && m.from !== 'welcome@elitemail.com') {
          mailPeer.sendPacket(m.from, { kind: 'ACK', messageId: m.id, status: 'read', from: account }).catch(() => {});
        }
      }
    }
    await refreshData();
  };

  const handleSnooze = async (threadId: string, hours: number) => {
    const snoozeUntil = Date.now() + hours * 3600 * 1000;
    const msgs = emails.filter(m => m.threadId === threadId);
    for (const m of msgs) {
      await db.emails.update(m.id, { folder: 'snoozed', snoozeUntil });
    }
    setSelectedThreadId(null);
    await refreshData();
  };

  const handleBulkAction = async (action: 'read' | 'archive' | 'trash') => {
    for (const tid of selectedIds) {
      const msgs = emails.filter(m => m.threadId === tid);
      for (const m of msgs) {
        if (action === 'read') await db.emails.update(m.id, { read: true });
        if (action === 'archive') await db.emails.update(m.id, { folder: 'archive' });
        if (action === 'trash') {
          if (m.folder === 'trash') await db.emails.delete(m.id);
          else await db.emails.update(m.id, { folder: 'trash' });
        }
      }
    }
    setSelectedIds(new Set());
    setSelectedThreadId(null);
    await refreshData();
  };

  const toggleLabelOnThread = async (threadId: string, labelName: string) => {
    const msgs = emails.filter(m => m.threadId === threadId);
    for (const m of msgs) {
      const has = m.labels.includes(labelName);
      const nextLabels = has ? m.labels.filter(l => l !== labelName) : [...m.labels, labelName];
      await db.emails.update(m.id, { labels: nextLabels });
    }
    await refreshData();
  };

  // Export / Import JSON Backup (#18)
  const exportBackup = async () => {
    const data = {
      exportedAt: new Date().toISOString(),
      emails: await db.emails.toArray(),
      labels: await db.labels.toArray(),
      contacts: await db.contacts.toArray()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elitemail-backup-${account.split('@')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        if (parsed.emails) await db.emails.bulkPut(parsed.emails);
        if (parsed.labels) await db.labels.bulkPut(parsed.labels);
        if (parsed.contacts) await db.contacts.bulkPut(parsed.contacts);
        await refreshData();
        alert('Mailbox backup restored successfully!');
      } catch {
        alert('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  // ==========================================
  // ADVANCED SEARCH OPERATORS (#14) & THREAD GROUPING (#5)
  // ==========================================
  const threadList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = emails.filter(m => {
      // Account isolation when switching accounts
      const belongsToAccount = m.to === account || m.from === account;
      if (!belongsToAccount) return false;

      // Search operators: from:, is:unread, has:attachment, in:
      if (q) {
        if (q.startsWith('from:')) return m.from.toLowerCase().includes(q.replace('from:', '').trim());
        if (q === 'is:unread') return !m.read;
        if (q === 'has:attachment') return m.attachments && m.attachments.length > 0;
        const textMatch =
          m.subject.toLowerCase().includes(q) ||
          m.from.toLowerCase().includes(q) ||
          m.to.toLowerCase().includes(q) ||
          (!m.isEncrypted && m.body.toLowerCase().includes(q));
        if (!textMatch) return false;
      }

      if (activeLabelFilter) {
        return m.labels.includes(activeLabelFilter) && m.folder !== 'trash';
      }
      if (activeFolder === 'starred') return m.starred && m.folder !== 'trash';
      return m.folder === activeFolder;
    });

    const map = new Map<string, { threadId: string; latest: EmailMessage; count: number; hasUnread: boolean; anyStarred: boolean }>();
    for (const m of filtered) {
      const existing = map.get(m.threadId);
      if (!existing) {
        map.set(m.threadId, {
          threadId: m.threadId,
          latest: m,
          count: 1,
          hasUnread: !m.read,
          anyStarred: m.starred
        });
      } else {
        existing.count += 1;
        if (!m.read) existing.hasUnread = true;
        if (m.starred) existing.anyStarred = true;
        if (m.timestamp > existing.latest.timestamp) existing.latest = m;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.latest.timestamp - a.latest.timestamp);
  }, [emails, account, activeFolder, activeLabelFilter, searchQuery]);

  const activeThreadMessages = useMemo(() => {
    if (!selectedThreadId) return [];
    return emails
      .filter(m => m.threadId === selectedThreadId && (m.to === account || m.from === account))
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [emails, selectedThreadId, account]);

  // ==========================================
  // RENDER: LOGIN PORTAL
  // ==========================================
  if (!account) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <div className="brand-header">
            <Sparkles size={30} color="var(--ender-teal)" />
            <h1>EliteMail Pro</h1>
          </div>
          <p className="subtitle">Serverless End-to-End P2P Webmail</p>
          <form onSubmit={(e) => { e.preventDefault(); handleAddOrSwitchAccount(loginInput); }}>
            <div className="email-input-group">
              <input
                type="text"
                placeholder="enderwalker"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                required
              />
              <span>@elitemail.com</span>
            </div>
            <button type="submit" className="primary-btn">Enter Portal</button>
          </form>

          {accounts.length > 0 && (
            <div className="saved-accounts-box">
              <p>Saved Local Identities:</p>
              <div className="saved-chips">
                {accounts.map(acc => (
                  <button key={acc} onClick={() => handleAddOrSwitchAccount(acc)} className="chip-btn">
                    {acc}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="disclaimer-box">
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>
              <strong>P2P Architecture:</strong> IndexedDB stores all threads locally while PeerJS delivers messages directly between browsers. Offline messages queue in your Outbox and auto-send when peers reconnect.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // RENDER: MAIN WORKSPACE
  // ==========================================
  return (
    <div className={`app-shell layout-${layout}`}>
      {/* TOP BAR */}
      <header className="topbar">
        <div className="topbar-left">
          <Sparkles size={22} color="var(--ender-teal)" />
          <span className="logo-text">EliteMail</span>
        </div>

        <div className="search-bar">
          <Search size={17} color="var(--endstone-muted)" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search (try from:alice, is:unread, has:attachment) — press /"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="icon-btn" onClick={() => setSearchQuery('')}><X size={14} /></button>
          )}
        </div>

        <div className="topbar-right">
          <button
            className="icon-btn"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Mute Chimes' : 'Enable Chimes'}
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>

          <button className="icon-btn" onClick={() => setShowSettings(true)} title="Settings & Themes">
            <Settings size={18} />
          </button>

          {/* Multi-Account Switcher (#15) */}
          <div className="account-switcher">
            <span className={`status-dot ${status}`} />
            <select
              value={account}
              onChange={(e) => {
                if (e.target.value === '__ADD__') setShowAddAccountModal(true);
                else handleAddOrSwitchAccount(e.target.value);
              }}
            >
              {accounts.map(acc => (
                <option key={acc} value={acc}>{acc}</option>
              ))}
              <option value="__ADD__">+ Add another @elitemail.com</option>
            </select>
          </div>
        </div>
      </header>

      {/* OUTLOOK RIBBON BAR (Visible when layout === 'outlook') (#20) */}
      {layout === 'outlook' && (
        <div className="outlook-ribbon">
          <button className="ribbon-primary" onClick={() => openNewCompose()}><Plus size={16} /> New Mail</button>
          <button onClick={() => selectedThreadId && handleBulkAction('archive')} disabled={!selectedThreadId}><Archive size={15} /> Archive</button>
          <button onClick={() => selectedThreadId && handleBulkAction('trash')} disabled={!selectedThreadId}><Trash2 size={15} /> Delete</button>
          <button onClick={() => processOutboxQueue()}><RefreshCw size={15} /> Sync Outbox</button>
          <span className="ribbon-status">{status === 'online' ? '● Connected to P2P Mesh' : statusMsg}</span>
        </div>
      )}

      <div className="workspace">
        {/* LEFT SIDEBAR */}
        <aside className="sidebar">
          {layout === 'gmail' && (
            <button className="compose-btn" onClick={() => openNewCompose()}>
              <Plus size={20} /> <span>Compose</span>
            </button>
          )}

          <nav className="folder-list">
            {(
              [
                { id: 'inbox', label: 'Inbox', icon: Inbox },
                { id: 'starred', label: 'Starred', icon: Star },
                { id: 'snoozed', label: 'Snoozed', icon: Clock },
                { id: 'sent', label: 'Sent', icon: Send },
                { id: 'outbox', label: 'Outbox Queue', icon: RefreshCw },
                { id: 'drafts', label: 'Drafts', icon: FileText },
                { id: 'archive', label: 'Archive', icon: Archive },
                { id: 'trash', label: 'Trash', icon: Trash2 }
              ] as const
            ).map(item => {
              const Icon = item.icon;
              const badgeCount = emails.filter(e =>
                (e.to === account || e.from === account) &&
                e.folder === item.id &&
                (item.id === 'inbox' ? !e.read : item.id === 'outbox' || item.id === 'drafts')
              ).length;
              return (
                <button
                  key={item.id}
                  className={activeFolder === item.id && !activeLabelFilter ? 'active' : ''}
                  onClick={() => {
                    setActiveFolder(item.id);
                    setActiveLabelFilter(null);
                    setSelectedThreadId(null);
                    setSelectedIds(new Set());
                  }}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                  {badgeCount > 0 && <span className="badge">{badgeCount}</span>}
                </button>
              );
            })}
          </nav>

          {/* Custom Labels (#9) */}
          <div className="sidebar-section">
            <div className="section-title"><Tag size={13} /> LABELS</div>
            {labels.map(lbl => (
              <button
                key={lbl.id}
                className={`label-item ${activeLabelFilter === lbl.name ? 'active' : ''}`}
                onClick={() => {
                  setActiveLabelFilter(lbl.name);
                  setSelectedThreadId(null);
                }}
              >
                <span className="label-dot" style={{ background: lbl.color }} />
                <span>{lbl.name}</span>
              </button>
            ))}
          </div>

          {/* Live Online Contacts (#3) */}
          <div className="sidebar-section">
            <div className="section-title"><Users size={13} /> PEERS</div>
            <div className="contacts-mini">
              {contacts.filter(c => c.email !== account).slice(0, 5).map(c => (
                <div
                  key={c.email}
                  className="contact-row"
                  onClick={() => openNewCompose({ to: c.email })}
                  title="Click to message"
                >
                  <span className={`presence-dot ${c.online ? 'on' : 'off'}`} />
                  <span className="contact-name">{c.email.split('@')[0]}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* MIDDLE THREAD LIST */}
        <section className="message-list">
          <div className="list-header">
            {selectedIds.size > 0 ? (
              <div className="bulk-bar">
                <span>{selectedIds.size} selected</span>
                <button onClick={() => handleBulkAction('read')} title="Mark Read"><Check size={15} /></button>
                <button onClick={() => handleBulkAction('archive')} title="Archive"><Archive size={15} /></button>
                <button onClick={() => handleBulkAction('trash')} title="Delete"><Trash2 size={15} /></button>
              </div>
            ) : (
              <>
                <span className="folder-title">{(activeLabelFilter || activeFolder).toUpperCase()}</span>
                <button onClick={() => processOutboxQueue()} className="icon-btn" title="Retry Outbox & Refresh">
                  <RefreshCw size={15} />
                </button>
              </>
            )}
          </div>

          {threadList.length === 0 ? (
            <div className="empty-state">No threads in {activeLabelFilter || activeFolder}</div>
          ) : (
            threadList.map(({ threadId, latest, count, hasUnread, anyStarred }) => (
              <div
                key={threadId}
                className={`email-row ${hasUnread ? 'unread' : ''} ${selectedThreadId === threadId ? 'selected' : ''}`}
                onClick={() => {
                  if (latest.folder === 'drafts') openNewCompose({ draft: latest });
                  else openThread(threadId);
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(threadId)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const next = new Set(selectedIds);
                    if (e.target.checked) next.add(threadId);
                    else next.delete(threadId);
                    setSelectedIds(next);
                  }}
                />
                <button
                  className="star-btn"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await db.emails.update(latest.id, { starred: !anyStarred });
                    await refreshData();
                  }}
                >
                  <Star size={15} fill={anyStarred ? '#facc15' : 'none'} color={anyStarred ? '#facc15' : 'var(--endstone-muted)'} />
                </button>

                <div className="row-content">
                  <div className="row-top">
                    <span className="sender">
                      {latest.from === account ? `To: ${latest.to.split('@')[0]}` : latest.from.split('@')[0]}
                      {count > 1 && <span className="thread-count">{count}</span>}
                    </span>
                    <span className="time">
                      {/* Delivery & Read Checkmarks (#2) */}
                      {latest.from === account && (
                        <span className={`tick ${latest.deliveryStatus}`} title={`Status: ${latest.deliveryStatus}`}>
                          {latest.deliveryStatus === 'queued' && <Clock size={12} />}
                          {latest.deliveryStatus === 'sent' && <Check size={12} />}
                          {latest.deliveryStatus === 'delivered' && <CheckCheck size={12} />}
                          {latest.deliveryStatus === 'read' && <Eye size={12} />}
                        </span>
                      )}
                      {new Date(latest.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <div className="subject">
                    {latest.isEncrypted && <Lock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />}
                    {latest.subject}
                  </div>

                  <div className="snippet-row">
                    <span className="snippet">
                      {latest.isEncrypted ? '🔒 Encrypted message' : latest.body.replace(/<[^>]+>/g, ' ')}
                    </span>
                    {latest.attachments?.length > 0 && <Paperclip size={12} />}
                  </div>

                  {latest.labels?.length > 0 && (
                    <div className="row-labels">
                      {latest.labels.map(l => (
                        <span key={l} className="mini-tag">{l}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        {/* RIGHT CONVERSATION READING PANE (#5) */}
        <main className="reading-pane">
          {activeThreadMessages.length > 0 ? (
            <div className="thread-view">
              <div className="detail-header">
                <div>
                  <h2>{activeThreadMessages[0].subject}</h2>
                  <div className="thread-tags-bar">
                    {labels.map(lbl => {
                      const applied = activeThreadMessages[0].labels.includes(lbl.name);
                      return (
                        <button
                          key={lbl.id}
                          className={`tag-toggle ${applied ? 'applied' : ''}`}
                          style={{ borderColor: lbl.color }}
                          onClick={() => toggleLabelOnThread(selectedThreadId!, lbl.name)}
                        >
                          {applied ? '✓ ' : '+ '}{lbl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="detail-actions">
                  <button className="icon-btn" onClick={() => handleSnooze(selectedThreadId!, 3)} title="Snooze 3 hours">
                    <Clock size={17} />
                  </button>
                  <button className="icon-btn" onClick={() => { setSelectedIds(new Set([selectedThreadId!])); handleBulkAction('archive'); }} title="Archive">
                    <Archive size={17} />
                  </button>
                  <button className="icon-btn" onClick={() => { setSelectedIds(new Set([selectedThreadId!])); handleBulkAction('trash'); }} title="Delete">
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              {/* Stacked Conversation Cards (#5) */}
              <div className="thread-messages">
                {activeThreadMessages.map((msg, index) => {
                  const isLast = index === activeThreadMessages.length - 1;
                  const isCollapsed = collapsedMsgs[msg.id] ?? !isLast;
                  const unlockedHtml = decryptedBodies[msg.id];

                  return (
                    <div key={msg.id} className="thread-card">
                      <div
                        className="thread-card-header"
                        onClick={() => setCollapsedMsgs(prev => ({ ...prev, [msg.id]: !isCollapsed }))}
                      >
                        <div className="card-sender">
                          {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                          <strong>{msg.from}</strong>
                          <span className="to-line">to {msg.to}</span>
                        </div>
                        <span className="detail-time">{new Date(msg.timestamp).toLocaleString()}</span>
                      </div>

                      {!isCollapsed && (
                        <div className="thread-card-body">
                          {msg.isEncrypted && !unlockedHtml ? (
                            <div className="decrypt-box">
                              <Lock size={20} color="var(--purpur-main)" />
                              <p>This message is end-to-end encrypted (AES-GCM).</p>
                              <button
                                className="primary-btn"
                                style={{ width: 'auto' }}
                                onClick={async () => {
                                  const pwd = prompt('Enter decryption password:');
                                  if (!pwd || !msg.iv || !msg.salt) return;
                                  try {
                                    const plain = await decryptText(msg.body, msg.iv, msg.salt, pwd);
                                    setDecryptedBodies(prev => ({ ...prev, [msg.id]: plain }));
                                  } catch {
                                    alert('Wrong decryption password!');
                                  }
                                }}
                              >
                                <Unlock size={14} style={{ marginRight: 6 }} /> Decrypt Message
                              </button>
                            </div>
                          ) : (
                            <div
                              className="html-content"
                              dangerouslySetInnerHTML={{ __html: unlockedHtml || msg.body }}
                            />
                          )}

                          {/* Attachments (#8) */}
                          {msg.attachments?.length > 0 && (
                            <div className="attachments-grid">
                              {msg.attachments.map(att => (
                                <a key={att.id} href={att.dataUrl} download={att.name} className="attachment-chip">
                                  <Paperclip size={13} />
                                  <span>{att.name}</span>
                                  <small>({Math.round(att.size / 1024)} KB)</small>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Reply / Reply All / Forward Bar (#6) */}
              <div className="reply-bar">
                <button
                  className="reply-btn"
                  onClick={() => {
                    const last = activeThreadMessages[activeThreadMessages.length - 1];
                    const target = last.from === account ? last.to : last.from;
                    openNewCompose({
                      to: target,
                      subject: last.subject.startsWith('Re:') ? last.subject : `Re: ${last.subject}`,
                      threadId: last.threadId,
                      body: `<br><br><blockquote>On ${new Date(last.timestamp).toLocaleString()}, ${last.from} wrote:<br>${last.body}</blockquote>`
                    });
                  }}
                >
                  <Reply size={16} /> Reply
                </button>
                <button
                  className="reply-btn"
                  onClick={() => {
                    const last = activeThreadMessages[activeThreadMessages.length - 1];
                    const target = last.from === account ? last.to : last.from;
                    openNewCompose({
                      to: target,
                      subject: last.subject.startsWith('Re:') ? last.subject : `Re: ${last.subject}`,
                      threadId: last.threadId
                    });
                  }}
                >
                  <ReplyAll size={16} /> Reply All
                </button>
                <button
                  className="reply-btn"
                  onClick={() => {
                    const last = activeThreadMessages[activeThreadMessages.length - 1];
                    openNewCompose({
                      to: '',
                      subject: `Fwd: ${last.subject}`,
                      body: `<br><br>---------- Forwarded message ----------<br>From: ${last.from}<br>${last.body}`
                    });
                  }}
                >
                  <Forward size={16} /> Forward
                </button>
              </div>
            </div>
          ) : (
            <div className="empty-reading">
              <Mail size={48} color="var(--border-void)" />
              <p>Select a conversation thread or press <strong>C</strong> to compose</p>
            </div>
          )}
        </main>
      </div>

      {/* FLOATING RICH-TEXT COMPOSE MODAL (#6, #7, #8, #19) */}
      {isComposing && (
        <div className="compose-modal">
          <div className="compose-header">
            <span>New Message {draftId && <small>(Draft saved)</small>}</span>
            <button onClick={() => setIsComposing(false)}><X size={16} /></button>
          </div>
          <form onSubmit={handleSendWithUndo}>
            <input
              type="text"
              placeholder="To (e.g. friend@elitemail.com)"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />

            {/* Rich Text Toolbar (#7) */}
            <div className="rich-toolbar">
              <button type="button" onClick={() => applyFormat('bold')} title="Bold"><Bold size={14} /></button>
              <button type="button" onClick={() => applyFormat('italic')} title="Italic"><Italic size={14} /></button>
              <button type="button" onClick={() => applyFormat('insertUnorderedList')} title="Bullet List"><List size={14} /></button>
              <button type="button" onClick={() => applyFormat('formatBlock', 'PRE')} title="Code Block"><Code size={14} /></button>
              <button
                type="button"
                onClick={() => {
                  const url = prompt('Enter link URL:');
                  if (url) applyFormat('createLink', url);
                }}
                title="Insert Link"
              >
                <LinkIcon size={14} />
              </button>
              <button
                type="button"
                className={showEncryptInput ? 'active-tool' : ''}
                onClick={() => setShowEncryptInput(!showEncryptInput)}
                title="E2E Password Encryption"
              >
                <Shield size={14} />
              </button>
            </div>

            {showEncryptInput && (
              <div className="encrypt-bar">
                <Lock size={14} color="var(--ender-teal)" />
                <input
                  type="password"
                  placeholder="Set secret password to encrypt body..."
                  value={encryptPassword}
                  onChange={(e) => setEncryptPassword(e.target.value)}
                />
              </div>
            )}

            <div
              ref={editorRef}
              className="rich-editor"
              contentEditable
              suppressContentEditableWarning
            />

            {attachments.length > 0 && (
              <div className="compose-attachments">
                {attachments.map(a => (
                  <span key={a.id} className="attachment-chip">
                    {a.name}
                    <button type="button" onClick={() => setAttachments(prev => prev.filter(x => x.id !== a.id))}>×</button>
                  </span>
                ))}
              </div>
            )}

            <div className="compose-footer">
              <button type="submit" className="primary-btn">Send</button>
              <label className="icon-btn" title="Attach File (Max 2MB)">
                <Paperclip size={18} />
                <input type="file" hidden multiple onChange={handleFileAttach} />
              </label>
            </div>
          </form>
        </div>
      )}

      {/* UNDO SEND TOAST (#11) */}
      {undoToast && (
        <div className="undo-toast">
          <span>Sending to {undoToast.msg.to}...</span>
          <button onClick={cancelUndoSend}>UNDO</button>
        </div>
      )}

      {/* SETTINGS MODAL (#16, #18, #20) */}
      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3>EliteMail Settings</h3>
              <button className="icon-btn" onClick={() => setShowSettings(false)}><X size={18} /></button>
            </div>

            <div className="settings-body">
              <div className="setting-group">
                <label><Palette size={15} /> Dimension Theme</label>
                <div className="btn-row">
                  <button className={theme === 'end' ? 'active' : ''} onClick={() => setTheme('end')}>End Void</button>
                  <button className={theme === 'nether' ? 'active' : ''} onClick={() => setTheme('nether')}>Nether Crimson</button>
                  <button className={theme === 'overworld' ? 'active' : ''} onClick={() => setTheme('overworld')}>Overworld Light</button>
                </div>
              </div>

              <div className="setting-group">
                <label><Layout size={15} /> Interface Layout</label>
                <div className="btn-row">
                  <button className={layout === 'gmail' ? 'active' : ''} onClick={() => setLayout('gmail')}>Gmail Cozy</button>
                  <button className={layout === 'outlook' ? 'active' : ''} onClick={() => setLayout('outlook')}>Outlook Ribbon</button>
                </div>
              </div>

              <div className="setting-group">
                <label><Bell size={15} /> Email Signature</label>
                <input
                  type="text"
                  value={signature}
                  onChange={(e) => {
                    setSignature(e.target.value);
                    localStorage.setItem('elitemail_sig', e.target.value);
                  }}
                />
              </div>

              <div className="setting-group">
                <label><Tag size={15} /> Create Custom Label</label>
                <div className="btn-row">
                  <input
                    type="text"
                    placeholder="Label name..."
                    value={newLabelName}
                    onChange={(e) => setNewLabelName(e.target.value)}
                  />
                  <input type="color" value={newLabelColor} onChange={(e) => setNewLabelColor(e.target.value)} style={{ width: 44, padding: 2 }} />
                  <button
                    className="primary-btn"
                    style={{ width: 'auto' }}
                    onClick={async () => {
                      if (!newLabelName.trim()) return;
                      await db.labels.add({ id: crypto.randomUUID(), name: newLabelName.trim(), color: newLabelColor });
                      setNewLabelName('');
                      await refreshData();
                    }}
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="setting-group">
                <label>Mailbox Backup & Restore (.json)</label>
                <div className="btn-row">
                  <button onClick={exportBackup}><Download size={15} /> Export JSON</button>
                  <label className="file-btn">
                    <Upload size={15} /> Import JSON
                    <input type="file" accept=".json" hidden onChange={importBackup} />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD NEW ACCOUNT MODAL (#15) */}
      {showAddAccountModal && (
        <div className="modal-backdrop" onClick={() => setShowAddAccountModal(false)}>
          <div className="settings-modal" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3>Add @elitemail.com Identity</h3>
              <button className="icon-btn" onClick={() => setShowAddAccountModal(false)}><X size={18} /></button>
            </div>
            <form
              style={{ padding: 20 }}
              onSubmit={(e) => {
                e.preventDefault();
                handleAddOrSwitchAccount(loginInput);
              }}
            >
              <div className="email-input-group">
                <input
                  type="text"
                  placeholder="secondaccount"
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  required
                />
                <span>@elitemail.com</span>
              </div>
              <button type="submit" className="primary-btn">Switch to Account</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

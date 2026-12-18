import React, { useEffect, useState, useRef } from 'react';
import Dexie, { Table } from 'dexie';
import Peer, { DataConnection } from 'peerjs';
import Gun from 'gun';
import {
  Inbox, Send, Star, Trash2, Plus, Search, Mail, AlertCircle,
  RefreshCw, LogOut, Reply, ReplyAll, Forward, Paperclip, Lock,
  Unlock, Clock, Check, CheckCheck, Bell, Download, Upload,
  Settings, Tag, Sparkles, Volume2, Users, Bold, Italic, List,
  Code, ChevronDown, ChevronRight, Smile, Eye, ShieldAlert, ExternalLink
} from 'lucide-react';
import './App.css';

export type FolderType = 'inbox' | 'sent' | 'outbox' | 'drafts' | 'snoozed' | 'starred' | 'trash';
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read';
export type ThemeType = 'end' | 'nether' | 'overworld';
export type LayoutType = 'gmail' | 'outlook';

export interface Attachment {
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
  body: string;
  isHtml?: boolean;
  timestamp: number;
  read: boolean;
  starred: boolean;
  folder: FolderType;
  labels: string[];
  status?: DeliveryStatus;
  snoozeUntil?: number;
  encrypted?: boolean;
  attachments?: Attachment[];
}

export interface CustomLabel {
  id: string;
  name: string;
  color: string;
}

export interface ContactPeer {
  email: string;
  online: boolean;
  lastSeen: number;
}

class EliteMailProDB extends Dexie {
  emails!: Table<EmailMessage, string>;
  labels!: Table<CustomLabel, string>;
  contacts!: Table<ContactPeer, string>;

  constructor() {
    super('EliteMailProDB');
    this.version(1).stores({
      emails: 'id, threadId, from, to, timestamp, folder, starred, status, snoozeUntil',
      labels: 'id, name',
      contacts: 'email, online, lastSeen'
    });
  }
}

const db = new EliteMailProDB();
const gun = Gun(['https://herokuapp.com']);
const REACTION_EMOJIS = ['👍', '🔥', '❤️', '😂', '🎉'];
const QUICK_PICKER_ITEMS = [
  '😀', '😂', '😍', '🥳', '😎', '🤔', '👍', '🔥', '❤️', '🎉',
  '✨', '🚀', '💯', '👀', '🙏', '💜', '👾', '⚔️',
  '(づ｡◕‿‿◕｡)づ', '¯\\_(ツ)_/¯', '(╯°□°)╯︵ ┻━┻', '(☞ﾟヮﾟ)☞'
];
const CANNED_REPLIES = [
  'Sounds good!',
  'Got it, thanks!',
  'On my way!',
  'Let me check and get back to you.'
];

const formatPeerId = (email: string) =>
  `elitemail-${email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;

const playChime = () => {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {}
};

const renderSimpleMarkdown = (text: string) => {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/```([\s\(\S\)]*?)```/g, '<pre><code>$1</code></pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n/g, '<br/>');
};

const toB64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)));

const fromB64 = (str: string) =>
  Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

async function encryptText(plain: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(plain));
  return JSON.stringify({ salt: toB64(salt), iv: toB64(iv), cipher: toB64(cipher) });
}

async function decryptText(payload: string, password: string): Promise<string> {
  const { salt, iv, cipher } = JSON.parse(payload);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(salt) as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv) as BufferSource },
    key,
    fromB64(cipher) as BufferSource
  );
  return new TextDecoder().decode(decrypted);
}
export default function App() {
  const [account, setAccount] = useState<string>(() => localStorage.getItem('elitemail_active') || '');
  const [savedAccounts, setSavedAccounts] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('elitemail_accounts') || '[]'); } catch { return []; }
  });
  const [loginInput, setLoginInput] = useState('');

  const [theme, setTheme] = useState<ThemeType>(() => (localStorage.getItem('elitemail_theme') as ThemeType) || 'end');
   const [isUwu, setIsUwu] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('uwu') === 'true'
  );

  useEffect(() => {
    const link = document.getElementById('app-favicon') as HTMLLinkElement | null;
    if (link) {
      link.href = isUwu ? '/favicon-uwu.svg' : '/favicon.svg';
    }
    document.title = isUwu ? 'EliteMail UwU — Serverless P2P Webmail' : 'EliteMail — Serverless P2P Webmail';
  }, [isUwu]);

  const [layout, setLayout] = useState<LayoutType>(() => (localStorage.getItem('elitemail_layout') as LayoutType) || 'gmail');
  const [signature, setSignature] = useState<string>(() => localStorage.getItem('elitemail_sig') || '\n\n— Sent via EliteMail P2P');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => localStorage.getItem('elitemail_sound') !== 'false');

  const [peerStatus, setPeerStatus] = useState<'connecting' | 'online' | 'error'>('connecting');
  const peerRef = useRef<Peer | null>(null);

  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [labels, setLabels] = useState<CustomLabel[]>([]);
  const [contacts, setContacts] = useState<ContactPeer[]>([]);
  const [activeFolder, setActiveFolder] = useState<FolderType>('inbox');
  const [activeLabelFilter, setActiveLabelFilter] = useState<string | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Gun.js Live Reactions State: { [messageId]: { [emoji]: { [userEmail]: boolean } } }
  const [reactions, setReactions] = useState<Record<string, Record<string, Record<string, boolean>>>>({});
  const subscribedMsgIds = useRef<Set<string>>(new Set());

  // Compose & Features 15, 16, 17 State
  const [isComposing, setIsComposing] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [composeThreadId, setComposeThreadId] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [encryptPass, setEncryptPass] = useState('');
  const [showEncryptInput, setShowEncryptInput] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const [undoToast, setUndoToast] = useState<{ msg: EmailMessage; timer: number } | null>(null);
  const [decryptedBodies, setDecryptedBodies] = useState<Record<string, string>>({});
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [showSettings, setShowSettings] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState('#a855f7');
  const [pendingExternalUrl, setPendingExternalUrl] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('elitemail_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('elitemail_layout', layout);
    localStorage.setItem('elitemail_sig', signature);
    localStorage.setItem('elitemail_sound', String(soundEnabled));
  }, [layout, signature, soundEnabled]);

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

  // Subscribe to Gun.js reactions for loaded emails
  useEffect(() => {
    emails.forEach((msg) => {
      if (subscribedMsgIds.current.has(msg.id)) return;
      subscribedMsgIds.current.add(msg.id);

      REACTION_EMOJIS.forEach((emoji) => {
        gun
          .get('elitemail-reactions')
          .get(msg.id)
          .get(emoji)
          .map()
          .on((val: unknown, userKey: string) => {
            if (!userKey || userKey === '_') return;
            setReactions((prev) => ({
              ...prev,
              [msg.id]: {
                ...(prev[msg.id] || {}),
                [emoji]: {
                  ...(prev[msg.id]?.[emoji] || {}),
                  [userKey]: Boolean(val)
                }
              }
            }));
          });
      });
    });
  }, [emails]);

  const toggleReaction = (messageId: string, emoji: string) => {
    if (!account) return;
    const current = Boolean(reactions[messageId]?.[emoji]?.[account]);
    gun
      .get('elitemail-reactions')
      .get(messageId)
      .get(emoji)
      .get(account)
      .put(!current);
  };
  const sendPacket = (targetEmail: string, payload: unknown): Promise<void> => {
    return new Promise((resolve, reject) => {
      const peer = peerRef.current;
      if (!peer || peer.disconnected) return reject('Offline');
      const conn: DataConnection = peer.connect(formatPeerId(targetEmail));
      const timeout = setTimeout(() => {
        conn.close();
        reject('Peer offline');
      }, 4500);

      conn.on('open', () => {
        clearTimeout(timeout);
        conn.send(payload);
        setTimeout(() => conn.close(), 500);
        resolve();
      });
      conn.on('error', () => {
        clearTimeout(timeout);
        reject('Connection failed');
      });
    });
  };

  const deliverEmailNow = async (msg: EmailMessage) => {
    try {
      await sendPacket(msg.to, { kind: 'EMAIL', message: msg });
      await db.emails.update(msg.id, { folder: 'sent', status: 'sent' });
      await db.contacts.put({ email: msg.to, online: true, lastSeen: Date.now() });
    } catch {
      await db.emails.update(msg.id, { folder: 'outbox', status: 'queued' });
      await db.contacts.put({ email: msg.to, online: false, lastSeen: Date.now() });
    }
    refreshData();
  };

  useEffect(() => {
    if (!account) return;

    const initAccount = async () => {
      const count = await db.emails.count();
      if (count === 0) {
        await db.labels.bulkPut([
          { id: 'lbl-1', name: 'Important', color: '#ef4444' },
          { id: 'lbl-2', name: 'Projects', color: '#2dd4bf' }
        ]);
        await db.emails.add({
          id: crypto.randomUUID(),
          threadId: 'welcome-thread',
          from: 'welcome@elitemail.com',
          to: account,
          subject: 'Welcome to EliteMail Pro (Gun.js + P2P)',
          body: `<p>Welcome <strong>${account}</strong>!</p><p>Try clicking the <strong>emoji reactions</strong> below—they sync across peers via <strong>Gun.js</strong> even if a peer goes offline!</p>`,
          isHtml: true,
          timestamp: Date.now(),
          read: false,
          starred: true,
          folder: 'inbox',
          labels: ['Important']
        });
      }
      refreshData();
    };
    initAccount();

    setPeerStatus('connecting');
    const peer = new Peer(formatPeerId(account));
    peerRef.current = peer;

    peer.on('open', () => setPeerStatus('online'));
    peer.on('error', () => setPeerStatus('error'));

    peer.on('connection', (conn) => {
      conn.on('data', async (raw: unknown) => {
        const packet = raw as { kind?: string; message?: EmailMessage; msgId?: string; status?: DeliveryStatus; from?: string };
        if (packet.kind === 'EMAIL' && packet.message) {
          const incoming: EmailMessage = { ...packet.message, folder: 'inbox', read: false, labels: [] };
          await db.emails.put(incoming);
          await db.contacts.put({ email: incoming.from, online: true, lastSeen: Date.now() });
          sendPacket(incoming.from, { kind: 'ACK', msgId: incoming.id, status: 'delivered' }).catch(() => {});
          if (soundEnabled) playChime();
          if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
            new Notification(`New mail from ${incoming.from}`, { body: incoming.subject });
          }
          refreshData();
        } else if (packet.kind === 'ACK' && packet.msgId && packet.status) {
          await db.emails.update(packet.msgId, { status: packet.status });
          refreshData();
        } else if (packet.kind === 'PING' && packet.from) {
          sendPacket(packet.from, { kind: 'PONG', from: account }).catch(() => {});
        } else if (packet.kind === 'PONG' && packet.from) {
          await db.contacts.put({ email: packet.from, online: true, lastSeen: Date.now() });
          refreshData();
        }
      });
    });

    const interval = setInterval(async () => {
      const queued = await db.emails.where('folder').equals('outbox').toArray();
      for (const q of queued) {
        await deliverEmailNow(q);
      }
      const snoozed = await db.emails.where('folder').equals('snoozed').toArray();
      for (const s of snoozed) {
        if (s.snoozeUntil && s.snoozeUntil <= Date.now()) {
          await db.emails.update(s.id, { folder: 'inbox', snoozeUntil: undefined, read: false });
          refreshData();
        }
      }
      const allContacts = await db.contacts.toArray();
      for (const c of allContacts) {
        if (c.email !== account) {
          sendPacket(c.email, { kind: 'PING', from: account }).catch(async () => {
            await db.contacts.update(c.email, { online: false });
            refreshData();
          });
        }
      }
    }, 15000);

    return () => {
      clearInterval(interval);
      peer.destroy();
      peerRef.current = null;
    };
  }, [account, soundEnabled]);

  useEffect(() => {
    if (!isComposing || !account) return;
    const timer = setTimeout(async () => {
      const htmlBody = editorRef.current?.innerHTML || '';
      if (!to && !subject && !htmlBody) return;
      const id = draftId || crypto.randomUUID();
      if (!draftId) setDraftId(id);
      await db.emails.put({
        id,
        threadId: composeThreadId || id,
        from: account,
        to,
        cc,
        subject: subject || '(No Subject)',
        body: htmlBody,
        isHtml: true,
        timestamp: Date.now(),
        read: true,
        starred: false,
        folder: 'drafts',
        labels: [],
        attachments
      });
      refreshData();
    }, 2000);
    return () => clearTimeout(timer);
  }, [isComposing, to, cc, subject, attachments]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const editable = (e.target as HTMLElement)?.isContentEditable;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || editable) return;

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        openNewCompose();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setIsComposing(false);
        setShowSettings(false);
        setPendingExternalUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = loginInput.trim().toLowerCase().replace(/@elitemail\.com$/, '');
    if (!clean) return;
    const full = `${clean}@elitemail.com`;
    const updated = Array.from(new Set([full, ...savedAccounts]));
    localStorage.setItem('elitemail_accounts', JSON.stringify(updated));
    localStorage.setItem('elitemail_active', full);
    setSavedAccounts(updated);
    setAccount(full);
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  };

  const switchAccount = (email: string) => {
    localStorage.setItem('elitemail_active', email);
    setSelectedThreadId(null);
    setAccount(email);
  };

  const openNewCompose = (opts?: { to?: string; cc?: string; subject?: string; body?: string; threadId?: string; draft?: EmailMessage }) => {
    setDraftId(opts?.draft?.id || null);
    setComposeThreadId(opts?.threadId || opts?.draft?.threadId || null);
    setTo(opts?.to || opts?.draft?.to || '');
    setCc(opts?.cc || opts?.draft?.cc || '');
    setSubject(opts?.subject || opts?.draft?.subject || '');
    setAttachments(opts?.draft?.attachments || []);
    setEncryptPass('');
    setShowEncryptInput(false);
    setShowEmojiPicker(false);
    setShowMarkdownPreview(false);
    setIsComposing(true);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = opts?.draft?.body || opts?.body || renderSimpleMarkdown(signature);
      }
    }, 20);
  };

  const handleQueueSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim()) return;
    const recipient = to.includes('@') ? to.trim().toLowerCase() : `${to.trim().toLowerCase()}@elitemail.com`;
    let bodyContent = editorRef.current?.innerHTML || '';
    let isEncrypted = false;

    if (showEncryptInput && encryptPass.trim()) {
      bodyContent = await encryptText(bodyContent, encryptPass.trim());
      isEncrypted = true;
    }

    const msgId = draftId || crypto.randomUUID();
    const newMsg: EmailMessage = {
      id: msgId,
      threadId: composeThreadId || msgId,
      from: account,
      to: recipient,
      cc: cc.trim() || undefined,
      subject: subject.trim() || '(No Subject)',
      body: bodyContent,
      isHtml: !isEncrypted,
      timestamp: Date.now(),
      read: true,
      starred: false,
      folder: 'outbox',
      labels: [],
      status: 'queued',
      encrypted: isEncrypted,
      attachments
    };

    await db.emails.put(newMsg);
    setIsComposing(false);
    setDraftId(null);
    refreshData();

    const timer = window.setTimeout(() => {
      setUndoToast(null);
      deliverEmailNow(newMsg);
    }, 5000);
    setUndoToast({ msg: newMsg, timer });
  };

  const handleUndoSend = async () => {
    if (!undoToast) return;
    clearTimeout(undoToast.timer);
    const { msg } = undoToast;
    setUndoToast(null);
    await db.emails.update(msg.id, { folder: 'drafts' });
    refreshData();
    openNewCompose({ draft: msg });
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (file.size > 2 * 1024 * 1024) {
        alert(`${file.name} exceeds 2MB P2P limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setAttachments((prev) => [...prev, { name: file.name, type: file.type, size: file.size, dataUrl: reader.result as string }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const insertAtCursor = (textToInsert: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand('insertText', false, textToInsert);
  };

  // Feature #17: Phishing & External Link Warning Interceptor
  const handleBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (anchor && anchor.href) {
      e.preventDefault();
      setPendingExternalUrl(anchor.href);
    }
  };

  const handleExportBackup = async () => {
    const data = {
      emails: await db.emails.toArray(),
      labels: await db.labels.toArray(),
      contacts: await db.contacts.toArray()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elitemail-backup-${Date.now()}.json`;
    a.click();
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        if (parsed.emails) await db.emails.bulkPut(parsed.emails);
        if (parsed.labels) await db.labels.bulkPut(parsed.labels);
        if (parsed.contacts) await db.contacts.bulkPut(parsed.contacts);
        refreshData();
        alert('Mailbox restored!');
      } catch {
        alert('Invalid backup file.');
      }
    };
    reader.readAsText(file);
  };

  const filteredEmails = emails.filter((m) => {
    let q = searchQuery.toLowerCase().trim();
    if (q.includes('is:unread')) { if (m.read) return false; q = q.replace('is:unread', '').trim(); }
    if (q.includes('has:attachment')) { if (!m.attachments?.length) return false; q = q.replace('has:attachment', '').trim(); }
    if (q.startsWith('from:')) {
      const sender = q.replace('from:', '').trim();
      return m.from.toLowerCase().includes(sender);
    }
    if (q && !m.subject.toLowerCase().includes(q) && !m.from.toLowerCase().includes(q) && !m.body.toLowerCase().includes(q)) {
      return false;
    }
    if (activeLabelFilter) return m.labels?.includes(activeLabelFilter) && m.folder !== 'trash';
    if (activeFolder === 'starred') return m.starred && m.folder !== 'trash';
    return m.folder === activeFolder;
  });

  const threadsMap = new Map<string, EmailMessage[]>();
  filteredEmails.forEach((m) => {
    const list = threadsMap.get(m.threadId) || [];
    list.push(m);
    threadsMap.set(m.threadId, list);
  });
  const threadGroups = Array.from(threadsMap.values()).map((msgs) => msgs.sort((a, b) => a.timestamp - b.timestamp));
  const activeThreadMessages = selectedThreadId ? emails.filter((m) => m.threadId === selectedThreadId).sort((a, b) => a.timestamp - b.timestamp) : [];

  const openThread = async (msgs: EmailMessage[]) => {
    const latest = msgs[msgs.length - 1];
    if (latest.folder === 'drafts') {
      openNewCompose({ draft: latest });
      return;
    }
    setSelectedThreadId(latest.threadId);
    setExpandedCards({ [latest.id]: true });
    for (const m of msgs) {
      if (!m.read) {
        await db.emails.update(m.id, { read: true });
        if (m.from !== account) {
          sendPacket(m.from, { kind: 'ACK', msgId: m.id, status: 'read' }).catch(() => {});
        }
      }
    }
    refreshData();
  };

  if (!account) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <div className="brand-header">
            <Sparkles size={30} color="var(--purpur-main)" />
            <h1>EliteMail Pro</h1>
          </div>
          <p className="subtitle">End-Dimension P2P Webmail + Gun.js Sync</p>
          <form onSubmit={handleLogin}>
            <div className="email-input-group">
              <input type="text" placeholder="username" value={loginInput} onChange={(e) => setLoginInput(e.target.value)} required />
              <span>@elitemail.com</span>
            </div>
            <button type="submit" className="primary-btn">Enter Portal</button>
          </form>
          {savedAccounts.length > 0 && (
            <div className="saved-accounts-box">
              <span>Quick Switch Saved Identity:</span>
              <div className="saved-chips">
                {savedAccounts.map((acc) => (
                  <button key={acc} className="chip-btn" onClick={() => switchAccount(acc)}>{acc}</button>
                ))}
              </div>
            </div>
          )}
          <div className="disclaimer-box">
            <AlertCircle size={16} />
            <span><strong>Serverless P2P:</strong> Emails persist in IndexedDB, offline sends auto-retry via Outbox, and emoji reactions sync via Gun.js.</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={`app-shell layout-${layout}`}>
      <header className="topbar">
        <div className="topbar-left">
          <Sparkles size={22} color="var(--purpur-main)" />
          <span className="logo-text">{isUwu ? 'EliteMail UwU' : 'EliteMail'}</span>
        </div>

        <div className="search-bar">
          <Search size={16} color="var(--endstone-muted)" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search (try: is:unread, has:attachment, from:alice)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="topbar-right">
          <div className="account-switcher">
            <span className={`status-dot ${peerStatus}`} />
            <select value={account} onChange={(e) => switchAccount(e.target.value)}>
              {savedAccounts.map((acc) => (
                <option key={acc} value={acc}>{acc}</option>
              ))}
            </select>
          </div>
          <button className="icon-btn" onClick={() => setShowSettings(true)} title="Settings & Backups">
            <Settings size={18} />
          </button>
          <button className="icon-btn" onClick={() => { localStorage.removeItem('elitemail_active'); setAccount(''); }} title="Add Account">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {layout === 'outlook' && (
        <div className="outlook-ribbon">
          <button className="ribbon-primary" onClick={() => openNewCompose()}><Plus size={15} /> New Mail</button>
          <button disabled={!activeThreadMessages.length} onClick={() => {
            const last = activeThreadMessages[activeThreadMessages.length - 1];
            openNewCompose({ to: last.from, subject: `Re: ${last.subject}`, threadId: last.threadId });
          }}><Reply size={15} /> Reply</button>
          <button disabled={!activeThreadMessages.length} onClick={async () => {
            for (const m of activeThreadMessages) await db.emails.update(m.id, { folder: 'trash' });
            setSelectedThreadId(null);
            refreshData();
          }}><Trash2 size={15} /> Delete</button>
          <span className="ribbon-status">Node: {peerStatus.toUpperCase()} • Gun.js Synced</span>
        </div>
      )}

      <div className="workspace">
        <aside className="sidebar">
          <button className="compose-btn" onClick={() => openNewCompose()}>
            <Plus size={19} /> <span>Compose</span>
          </button>

          <nav className="folder-list">
            {(
              [
                ['inbox', 'Inbox', Inbox, emails.filter(e => e.folder === 'inbox' && !e.read).length],
                ['starred', 'Starred', Star, 0],
                ['sent', 'Sent', Send, 0],
                ['outbox', 'Outbox', RefreshCw, emails.filter(e => e.folder === 'outbox').length],
                ['drafts', 'Drafts', Mail, emails.filter(e => e.folder === 'drafts').length],
                ['snoozed', 'Snoozed', Clock, emails.filter(e => e.folder === 'snoozed').length],
                ['trash', 'Trash', Trash2, 0]
              ] as const
            ).map(([key, label, Icon, count]) => (
              <button
                key={key}
                className={!activeLabelFilter && activeFolder === key ? 'active' : ''}
                onClick={() => { setActiveFolder(key); setActiveLabelFilter(null); setSelectedThreadId(null); }}
              >
                <Icon size={17} /> <span>{label}</span>
                {count > 0 && <span className="badge">{count}</span>}
              </button>
            ))}
          </nav>

          <div className="sidebar-section">
            <div className="section-title"><Tag size={13} /> LABELS</div>
            {labels.map((lbl) => (
              <button
                key={lbl.id}
                className={`label-item ${activeLabelFilter === lbl.name ? 'active' : ''}`}
                onClick={() => { setActiveLabelFilter(lbl.name); setSelectedThreadId(null); }}
              >
                <span className="label-dot" style={{ background: lbl.color }} />
                <span>{lbl.name}</span>
              </button>
            ))}
          </div>

          <div className="sidebar-section">
            <div className="section-title"><Users size={13} /> PEERS</div>
            <div className="contacts-mini">
              {contacts.filter(c => c.email !== account).length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--endstone-muted)', padding: '4px 8px' }}>
                  No peers yet. Send an email to add one!
                </div>
              ) : (
                contacts.filter(c => c.email !== account).map(c => (
                  <div key={c.email} className="contact-row" onClick={() => openNewCompose({ to: c.email })} title="Click to message">
                    <span className={`presence-dot ${c.online ? 'on' : 'off'}`} />
                    <span className="contact-name">{c.email.split('@')[0]}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        <section className="message-list">
          <div className="list-header">
            {selectedIds.size > 0 ? (
              <div className="bulk-bar">
                <span>{selectedIds.size} selected</span>
                <button onClick={async () => {
                  for (const id of selectedIds) await db.emails.update(id, { folder: 'trash' });
                  setSelectedIds(new Set());
                  refreshData();
                }}><Trash2 size={14} /></button>
                <button onClick={async () => {
                  for (const id of selectedIds) await db.emails.update(id, { read: true });
                  setSelectedIds(new Set());
                  refreshData();
                }}><CheckCheck size={14} /></button>
              </div>
            ) : (
              <>
                <span>{(activeLabelFilter || activeFolder).toUpperCase()}</span>
                <button onClick={refreshData} className="icon-btn"><RefreshCw size={15} /></button>
              </>
            )}
          </div>

          {threadGroups.length === 0 ? (
            <div className="empty-state">No threads in {activeLabelFilter || activeFolder}</div>
          ) : (
            threadGroups.map((msgs) => {
              const latest = msgs[msgs.length - 1];
              const unread = msgs.some((m) => !m.read);
              return (
                <div
                  key={latest.threadId}
                  className={`email-row ${unread ? 'unread' : ''} ${selectedThreadId === latest.threadId ? 'selected' : ''}`}
                  onClick={() => openThread(msgs)}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(latest.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const next = new Set(selectedIds);
                      e.target.checked ? next.add(latest.id) : next.delete(latest.id);
                      setSelectedIds(next);
                    }}
                  />
                  <button className="star-btn" onClick={async (e) => {
                    e.stopPropagation();
                    await db.emails.update(latest.id, { starred: !latest.starred });
                    refreshData();
                  }}>
                    <Star size={15} fill={latest.starred ? '#facc15' : 'none'} color={latest.starred ? '#facc15' : 'var(--endstone-muted)'} />
                  </button>
                  <div className="row-content">
                    <div className="row-top">
                      <span className="sender">
                        {latest.folder === 'sent' || latest.folder === 'outbox' ? `To: ${latest.to}` : latest.from}
                        {msgs.length > 1 && <span className="thread-count">{msgs.length}</span>}
                      </span>
                      <span className="time">
                        {latest.status === 'queued' && <Clock size={12} />}
                        {latest.status === 'sent' && <Check size={12} />}
                        {(latest.status === 'delivered' || latest.status === 'read') && <CheckCheck size={12} className={`tick ${latest.status}`} />}
                        {new Date(latest.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="subject">{latest.subject}</div>
                    <div className="snippet-row">
                      <span className="snippet">{latest.encrypted ? '🔒 Encrypted Message' : latest.body.replace(/<[^>]+>/g, '')}</span>
                      {latest.attachments && latest.attachments.length > 0 && <Paperclip size={12} />}
                    </div>
                    {latest.labels?.length > 0 && (
                      <div className="row-labels">
                        {latest.labels.map((l) => <span key={l} className="mini-tag">{l}</span>)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>
        <main className="reading-pane">
          {activeThreadMessages.length > 0 ? (
            <div className="email-detail">
              <div className="detail-header">
                <div>
                  <h2>{activeThreadMessages[0].subject}</h2>
                  <div className="thread-tags-bar">
                    {labels.map((lbl) => {
                      const hasLabel = activeThreadMessages[0].labels?.includes(lbl.name);
                      return (
                        <button
                          key={lbl.id}
                          className={`tag-toggle ${hasLabel ? 'applied' : ''}`}
                          style={{ borderColor: lbl.color }}
                          onClick={async () => {
                            const curr = activeThreadMessages[0].labels || [];
                            const next = hasLabel ? curr.filter((x) => x !== lbl.name) : [...curr, lbl.name];
                            await db.emails.update(activeThreadMessages[0].id, { labels: next });
                            refreshData();
                          }}
                        >
                          {hasLabel ? '✓ ' : '+ '}{lbl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="detail-actions">
                  <button
                    className="icon-btn"
                    title="Snooze 3 Hours"
                    onClick={async () => {
                      for (const m of activeThreadMessages) {
                        await db.emails.update(m.id, { folder: 'snoozed', snoozeUntil: Date.now() + 3 * 3600 * 1000 });
                      }
                      setSelectedThreadId(null);
                      refreshData();
                    }}
                  >
                    <Clock size={18} />
                  </button>
                  <button
                    className="icon-btn"
                    title="Move to Trash"
                    onClick={async () => {
                      for (const m of activeThreadMessages) {
                        if (m.folder === 'trash') await db.emails.delete(m.id);
                        else await db.emails.update(m.id, { folder: 'trash' });
                      }
                      setSelectedThreadId(null);
                      refreshData();
                    }}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>

              <div className="thread-messages">
                {activeThreadMessages.map((msg, idx) => {
                  const isOpen = expandedCards[msg.id] ?? idx === activeThreadMessages.length - 1;
                  const unlockedHtml = decryptedBodies[msg.id];
                  const msgReactions = reactions[msg.id] || {};

                  return (
                    <div key={msg.id} className="thread-card">
                      <div
                        className="thread-card-header"
                        onClick={() => setExpandedCards({ ...expandedCards, [msg.id]: !isOpen })}
                      >
                        <div className="card-sender">
                          {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <strong>{msg.from}</strong>
                          <span className="to-line">to {msg.to}</span>
                        </div>
                        <span className="detail-time">{new Date(msg.timestamp).toLocaleString()}</span>
                      </div>

                      {isOpen && (
                        <div className="thread-card-body">
                          {msg.encrypted && !unlockedHtml ? (
                            <div className="decrypt-box">
                              <Lock size={20} color="var(--ender-teal)" />
                              <p>This message is AES-GCM encrypted.</p>
                              <button
                                className="primary-btn"
                                style={{ width: 'auto' }}
                                onClick={async () => {
                                  const pass = prompt('Enter decryption password:');
                                  if (!pass) return;
                                  try {
                                    const plain = await decryptText(msg.body, pass);
                                    setDecryptedBodies({ ...decryptedBodies, [msg.id]: plain });
                                  } catch {
                                    alert('Wrong password.');
                                  }
                                }}
                              >
                                <Unlock size={14} style={{ marginRight: 6 }} /> Unlock Message
                              </button>
                            </div>
                          ) : (
                            <div
                              className="html-content"
                              onClick={handleBodyClick}
                              dangerouslySetInnerHTML={{
                                __html: unlockedHtml || (msg.isHtml ? msg.body : renderSimpleMarkdown(msg.body))
                              }}
                            />
                          )}

                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="attachments-grid">
                              {msg.attachments.map((att, i) => (
                                <a key={i} href={att.dataUrl} download={att.name} className="attachment-chip">
                                  <Paperclip size={13} /> {att.name} ({Math.round(att.size / 1024)}KB)
                                </a>
                              ))}
                            </div>
                          )}

                          {/* Gun.js Live Email Reactions */}
                          <div className="reactions-bar">
                            {REACTION_EMOJIS.map((emoji) => {
                              const usersMap = msgReactions[emoji] || {};
                              const count = Object.values(usersMap).filter(Boolean).length;
                              const iReacted = Boolean(usersMap[account]);
                              return (
                                <button
                                  key={emoji}
                                  className={`reaction-pill ${iReacted ? 'reacted' : ''}`}
                                  onClick={() => toggleReaction(msg.id, emoji)}
                                  title="Synced via Gun.js"
                                >
                                  <span>{emoji}</span>
                                  {count > 0 && <span>{count}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Feature #20: Canned Quick-Reply Chips */}
              <div className="quick-replies">
                {CANNED_REPLIES.map((phrase) => {
                  const last = activeThreadMessages[activeThreadMessages.length - 1];
                  const replyTo = last.from === account ? last.to : last.from;
                  return (
                    <button
                      key={phrase}
                      className="quick-chip"
                      onClick={() =>
                        openNewCompose({
                          to: replyTo,
                          subject: last.subject.startsWith('Re:') ? last.subject : `Re: ${last.subject}`,
                          threadId: last.threadId,
                          body: `<p>${phrase}</p>${renderSimpleMarkdown(signature)}`
                        })
                      }
                    >
                      {phrase}
                    </button>
                  );
                })}
              </div>

              <div className="reply-bar">
                {(() => {
                  const last = activeThreadMessages[activeThreadMessages.length - 1];
                  const replyTo = last.from === account ? last.to : last.from;
                  return (
                    <>
                      <button
                        className="reply-btn"
                        onClick={() =>
                          openNewCompose({
                            to: replyTo,
                            subject: last.subject.startsWith('Re:') ? last.subject : `Re: ${last.subject}`,
                            threadId: last.threadId,
                            body: `<br/><br/><blockquote>On ${new Date(last.timestamp).toLocaleString()}, ${last.from} wrote:<br/>${last.body}</blockquote>`
                          })
                        }
                      >
                        <Reply size={15} /> Reply
                      </button>
                      <button
                        className="reply-btn"
                        onClick={() =>
                          openNewCompose({
                            to: replyTo,
                            cc: last.cc,
                            subject: last.subject.startsWith('Re:') ? last.subject : `Re: ${last.subject}`,
                            threadId: last.threadId
                          })
                        }
                      >
                        <ReplyAll size={15} /> Reply All
                      </button>
                      <button
                        className="reply-btn"
                        onClick={() =>
                          openNewCompose({
                            subject: `Fwd: ${last.subject}`,
                            body: `<br/><br/>---------- Forwarded message ----------<br/>From: ${last.from}<br/>${last.body}`
                          })
                        }
                      >
                        <Forward size={15} /> Forward
                      </button>
                    </>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="empty-reading">
              <Sparkles size={44} color="var(--border-void)" />
              <p>Select a conversation thread or press <strong>C</strong> to compose</p>
            </div>
          )}
        </main>
      </div>
      {isComposing && (
        <div className="compose-modal">
          <div className="compose-header">
            <span>New P2P Message {draftId && '• Draft Saved'}</span>
            <button onClick={() => setIsComposing(false)}>✕</button>
          </div>
          <form onSubmit={handleQueueSend}>
            <input
              type="text"
              placeholder="To (e.g. friend@elitemail.com)"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Cc (optional)"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
            />
            <input
              type="text"
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />

            <div className="rich-toolbar">
              <button type="button" onClick={() => document.execCommand('bold')} title="Bold">
                <Bold size={14} />
              </button>
              <button type="button" onClick={() => document.execCommand('italic')} title="Italic">
                <Italic size={14} />
              </button>
              <button type="button" onClick={() => document.execCommand('insertUnorderedList')} title="List">
                <List size={14} />
              </button>
              <button type="button" onClick={() => document.execCommand('formatBlock', false, 'pre')} title="Code">
                <Code size={14} />
              </button>
              <button
                type="button"
                className={showEmojiPicker ? 'active-tool' : ''}
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                title="Emoji & Kaomoji Picker"
              >
                <Smile size={14} />
              </button>
              <button
                type="button"
                className={showMarkdownPreview ? 'active-tool' : ''}
                onClick={() => setShowMarkdownPreview(!showMarkdownPreview)}
                title="Toggle Markdown Preview"
              >
                <Eye size={14} />
              </button>
              <button
                type="button"
                className={showEncryptInput ? 'active-tool' : ''}
                onClick={() => setShowEncryptInput(!showEncryptInput)}
                title="Encrypt with Password"
              >
                <Lock size={14} />
              </button>
            </div>

            {showEmojiPicker && (
              <div className="emoji-popover">
                {QUICK_PICKER_ITEMS.map((item) => (
                  <button key={item} type="button" onClick={() => insertAtCursor(item)}>
                    {item}
                  </button>
                ))}
              </div>
            )}

            {showEncryptInput && (
              <div className="encrypt-bar">
                <Lock size={14} color="var(--ender-teal)" />
                <input
                  type="password"
                  placeholder="Set secret password for AES-GCM encryption..."
                  value={encryptPass}
                  onChange={(e) => setEncryptPass(e.target.value)}
                  required
                />
              </div>
            )}

            {showMarkdownPreview ? (
              <div
                className="markdown-preview-pane"
                dangerouslySetInnerHTML={{
                  __html: renderSimpleMarkdown(editorRef.current?.innerText || '')
                }}
              />
            ) : (
              <div ref={editorRef} className="rich-editor" contentEditable />
            )}

            {attachments.length > 0 && (
              <div className="compose-attachments">
                {attachments.map((att, i) => (
                  <span key={i} className="attachment-chip">
                    {att.name}{' '}
                    <button type="button" onClick={() => setAttachments(attachments.filter((_, idx) => idx !== i))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="compose-footer">
              <button type="submit" className="primary-btn">Send</button>
              <label className="icon-btn" title="Attach File (Max 2MB)">
                <Paperclip size={18} />
                <input type="file" multiple hidden onChange={handleFileAttach} />
              </label>
            </div>
          </form>
        </div>
      )}
      {/* Feature #17: Phishing & External Link Warning Modal */}
      {pendingExternalUrl && (
        <div className="modal-backdrop" onClick={() => setPendingExternalUrl(null)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={18} color="var(--danger-red)" /> External Link Warning
              </h3>
              <button className="icon-btn" onClick={() => setPendingExternalUrl(null)}>✕</button>
            </div>
            <div className="settings-body">
              <p style={{ fontSize: '0.88rem', color: 'var(--endstone-muted)' }}>
                You are leaving EliteMail to visit an external website. Verify the URL below before continuing:
              </p>
              <div className="phishing-url-box">{pendingExternalUrl}</div>
              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button onClick={() => setPendingExternalUrl(null)}>Cancel</button>
                <a
                  href={pendingExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="primary-btn"
                  style={{ width: 'auto', textDecoration: 'none' }}
                  onClick={() => setPendingExternalUrl(null)}
                >
                  Open Link <ExternalLink size={14} style={{ marginLeft: 6 }} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {undoToast && (
        <div className="undo-toast">
          <span>Sending to {undoToast.msg.to}...</span>
          <button onClick={handleUndoSend}>UNDO</button>
        </div>
      )}

      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3>EliteMail Pro Settings</h3>
              <button className="icon-btn" onClick={() => setShowSettings(false)}>✕</button>
            </div>
            <div className="settings-body">
              <div className="setting-group">
                <label>Dimension Theme</label>
                <div className="btn-row">
                  {(['end', 'nether', 'overworld'] as ThemeType).map((t) => (
                    <button key={t} className={theme === t ? 'active' : ''} onClick={() => setTheme(t)}>
                      {t.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-group">
                <label>Interface Layout</label>
                <div className="btn-row">
                  <button className={layout === 'gmail' ? 'active' : ''} onClick={() => setLayout('gmail')}>
                    Gmail Cozy
                  </button>
                  <button className={layout === 'outlook' ? 'active' : ''} onClick={() => setLayout('outlook')}>
                    Outlook Ribbon
                  </button>
                </div>
              </div>

              <div className="setting-group">
                <label>Create Custom Label</label>
                <div className="btn-row">
                  <input
                    type="text"
                    placeholder="Label name..."
                    value={newLabelName}
                    onChange={(e) => setNewLabelName(e.target.value)}
                  />
                  <input type="color" value={newLabelColor} onChange={(e) => setNewLabelColor(e.target.value)} />
                  <button
                    onClick={async () => {
                      if (!newLabelName.trim()) return;
                      await db.labels.add({ id: crypto.randomUUID(), name: newLabelName.trim(), color: newLabelColor });
                      setNewLabelName('');
                      refreshData();
                    }}
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="setting-group">
                <label>Email Signature</label>
                <input type="text" value={signature} onChange={(e) => setSignature(e.target.value)} />
              </div>

              <div className="setting-group">
                <label><Volume2 size={15} /> Sound Chimes</label>
                <button onClick={() => setSoundEnabled(!soundEnabled)}>
                  {soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>
<div className="setting-group">
  <label>Secret Dev Mode</label>
  <button
    className={isUwu ? 'active' : ''}
    onClick={() => setIsUwu((prev) => !prev)}
  >
    {isUwu ? 'UwU Mode: ON' : 'UwU Mode: OFF'}
  </button>
</div>

              <div className="setting-group">
                <label>IndexedDB Backup & Restore</label>
                <div className="btn-row">
                  <button onClick={handleExportBackup}><Download size={14} /> Export JSON</button>
                  <label className="file-btn">
                    <Upload size={14} /> Import JSON
                    <input type="file" accept=".json" hidden onChange={handleImportBackup} />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

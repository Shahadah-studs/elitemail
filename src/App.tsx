import React, { useEffect, useState } from 'react';
import { Inbox, Send, Star, Trash2, Plus, Search, Mail, AlertCircle, RefreshCw, LogOut } from 'lucide-react';
import { db } from './db';
import { mailPeer } from './peerService';
import { EmailMessage, FolderType } from './types';
import './App.css';

export default function App() {
  const [account, setAccount] = useState<string>(() => localStorage.getItem('elitemail_user') || '');
  const [loginInput, setLoginInput] = useState('');
  const [status, setStatus] = useState<'connecting' | 'online' | 'error'>('connecting');
  const [statusMsg, setStatusMsg] = useState('');

  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [activeFolder, setActiveFolder] = useState<FolderType>('inbox');
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Compose Modal State
  const [isComposing, setIsComposing] = useState(false);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const loadEmails = async () => {
    const all = await db.emails.orderBy('timestamp').reverse().toArray();
    setEmails(all);
  };

  const seedWelcomeEmail = async (userEmail: string) => {
    const count = await db.emails.count();
    if (count === 0) {
      await db.emails.add({
        id: crypto.randomUUID(),
        threadId: crypto.randomUUID(),
        from: 'welcome@elitemail.com',
        to: userEmail,
        subject: 'Welcome to EliteMail P2P!',
        body: `Hi ${userEmail},\n\nYour browser is now acting as a live peer-to-peer mail node!\n\n• Storage: All threads are saved locally in IndexedDB.\n• Delivery: Open an Incognito window with a different @elitemail.com address and send yourself a live message.\n\nDisclaimer: This is a serverless WebRTC demo. Messages only deliver when both peers are online.`,
        timestamp: Date.now(),
        read: false,
        starred: true,
        folder: 'inbox'
      });
    }
    loadEmails();
  };

  useEffect(() => {
    if (!account) return;

    seedWelcomeEmail(account);

    mailPeer.init(
      account,
      () => {
        setStatus('online');
        setStatusMsg('P2P Node Active');
      },
      async (incomingMsg) => {
        await db.emails.put(incomingMsg);
        loadEmails();
      },
      (err) => {
        setStatus('error');
        setStatusMsg(err);
      }
    );

    return () => mailPeer.destroy();
  }, [account]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = loginInput.trim().toLowerCase().replace(/@elitemail\.com$/, '');
    if (!clean) return;
    const fullEmail = `${clean}@elitemail.com`;
    localStorage.setItem('elitemail_user', fullEmail);
    setAccount(fullEmail);
  };

  const handleLogout = () => {
    mailPeer.destroy();
    localStorage.removeItem('elitemail_user');
    setAccount('');
    setSelectedEmail(null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim() || !subject.trim()) return;

    const recipient = to.includes('@') ? to.trim().toLowerCase() : `${to.trim().toLowerCase()}@elitemail.com`;
    const newMsg: EmailMessage = {
      id: crypto.randomUUID(),
      threadId: selectedEmail?.threadId || crypto.randomUUID(),
      from: account,
      to: recipient,
      subject,
      body,
      timestamp: Date.now(),
      read: true,
      starred: false,
      folder: 'sent'
    };

    setSending(true);
    try {
      await mailPeer.sendEmail(newMsg);
      await db.emails.add(newMsg);
      setIsComposing(false);
      setTo('');
      setSubject('');
      setBody('');
      loadEmails();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const toggleStar = async (e: React.MouseEvent, msg: EmailMessage) => {
    e.stopPropagation();
    await db.emails.update(msg.id, { starred: !msg.starred });
    loadEmails();
  };

  const openEmail = async (msg: EmailMessage) => {
    setSelectedEmail(msg);
    if (!msg.read) {
      await db.emails.update(msg.id, { read: true });
      loadEmails();
    }
  };

  const moveToTrash = async (msg: EmailMessage) => {
    if (msg.folder === 'trash') {
      await db.emails.delete(msg.id);
    } else {
      await db.emails.update(msg.id, { folder: 'trash' });
    }
    setSelectedEmail(null);
    loadEmails();
  };

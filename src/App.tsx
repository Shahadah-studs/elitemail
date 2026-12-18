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
  if (!account) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <div className="brand-header">
            <Mail size={32} color="#1a73e8" />
            <h1>EliteMail</h1>
          </div>
          <p className="subtitle">Claim your serverless P2P address</p>
          <form onSubmit={handleLogin}>
            <div className="email-input-group">
              <input
                type="text"
                placeholder="username"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                required
              />
              <span>@elitemail.com</span>
            </div>
            <button type="submit" className="primary-btn">Launch Inbox</button>
          </form>
          <div className="disclaimer-box">
            <AlertCircle size={16} />
            <span>
              <strong>Demo Disclaimer:</strong> EliteMail uses browser IndexedDB for storage and WebRTC (PeerJS) for live P2P delivery. Both sender and recipient must be online simultaneously.
            </span>
          </div>
        </div>
      </div>
    );
  }

  const filteredEmails = emails.filter((m) => {
    const matchesSearch =
      m.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.from.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.body.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (activeFolder === 'starred') return m.starred && m.folder !== 'trash';
    return m.folder === activeFolder;
  });

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <Mail size={24} color="#1a73e8" />
          <span className="logo-text">EliteMail</span>
        </div>

        <div className="search-bar">
          <Search size={18} color="#5f6368" />
          <input
            type="text"
            placeholder="Search mail in IndexedDB..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="topbar-right">
          <span className={`status-pill ${status}`}>
            ● {status === 'online' ? account : statusMsg || 'Connecting...'}
          </span>
          <button onClick={handleLogout} className="icon-btn" title="Switch Account">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <button className="compose-btn" onClick={() => setIsComposing(true)}>
            <Plus size={20} /> Compose
          </button>

          <nav className="folder-list">
            <button className={activeFolder === 'inbox' ? 'active' : ''} onClick={() => { setActiveFolder('inbox'); setSelectedEmail(null); }}>
              <Inbox size={18} /> Inbox
              <span className="badge">{emails.filter(e => e.folder === 'inbox' && !e.read).length || ''}</span>
            </button>
            <button className={activeFolder === 'starred' ? 'active' : ''} onClick={() => { setActiveFolder('starred'); setSelectedEmail(null); }}>
              <Star size={18} /> Starred
            </button>
            <button className={activeFolder === 'sent' ? 'active' : ''} onClick={() => { setActiveFolder('sent'); setSelectedEmail(null); }}>
              <Send size={18} /> Sent
            </button>
            <button className={activeFolder === 'trash' ? 'active' : ''} onClick={() => { setActiveFolder('trash'); setSelectedEmail(null); }}>
              <Trash2 size={18} /> Trash
            </button>
          </nav>

          <div className="sidebar-disclaimer">
            <strong>P2P Demo Mode</strong>
            <p>Stored in local IndexedDB. Live delivery requires both tabs open.</p>
          </div>
        </aside>

        <section className="message-list">
          <div className="list-header">
            <span className="folder-title">{activeFolder.toUpperCase()}</span>
            <button onClick={loadEmails} className="icon-btn" title="Refresh"><RefreshCw size={16} /></button>
          </div>

          {filteredEmails.length === 0 ? (
            <div className="empty-state">No messages in {activeFolder}</div>
          ) : (
            filteredEmails.map((msg) => (
              <div
                key={msg.id}
                className={`email-row ${!msg.read ? 'unread' : ''} ${selectedEmail?.id === msg.id ? 'selected' : ''}`}
                onClick={() => openEmail(msg)}
              >
                <button className="star-btn" onClick={(e) => toggleStar(e, msg)}>
                  <Star size={16} fill={msg.starred ? '#f4b400' : 'none'} color={msg.starred ? '#f4b400' : '#9aa0a6'} />
                </button>
                <div className="row-content">
                  <div className="row-top">
                    <span className="sender">{msg.folder === 'sent' ? `To: ${msg.to}` : msg.from}</span>
                    <span className="time">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="subject">{msg.subject}</div>
                  <div className="snippet">{msg.body}</div>
                </div>
              </div>
            ))
          )}
        </section>

        <main className="reading-pane">
          {selectedEmail ? (
            <div className="email-detail">
              <div className="detail-header">
                <h2>{selectedEmail.subject}</h2>
                <button onClick={() => moveToTrash(selectedEmail)} className="icon-btn" title="Delete">
                  <Trash2 size={18} />
                </button>
              </div>
              <div className="detail-meta">
                <div>
                  <strong>{selectedEmail.from}</strong>
                  <span className="to-line">to {selectedEmail.to}</span>
                </div>
                <span className="detail-time">{new Date(selectedEmail.timestamp).toLocaleString()}</span>
              </div>
              <div className="detail-body">{selectedEmail.body}</div>
            </div>
          ) : (
            <div className="empty-reading">
              <Mail size={48} color="#dadce0" />
              <p>Select an email to read</p>
            </div>
          )}
        </main>
      </div>

      {isComposing && (
        <div className="compose-modal">
          <div className="compose-header">
            <span>New Message</span>
            <button onClick={() => setIsComposing(false)}>✕</button>
          </div>
          <form onSubmit={handleSend}>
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
            <textarea
              placeholder="Write your P2P email..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
            />
            <div className="compose-footer">
              <button type="submit" className="primary-btn" disabled={sending}>
                {sending ? 'Pinging Peer...' : 'Send'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

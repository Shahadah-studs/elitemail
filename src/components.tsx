import React, { useRef, useState } from 'react';
import {
  Reply, Forward, Paperclip, Lock, Unlock, Bold, Italic, List, Code,
  Clock, Tag, Check, CheckCheck, Eye, Download, Upload, Trash2, X, Shield
} from 'lucide-react';
import { Attachment, CustomLabel, EmailMessage, ThemeType } from './types';
import { decryptText, encryptText, exportMailboxJSON, importMailboxJSON } from './utils';

export function ComposeModal({
  initialTo,
  initialSubject,
  initialBody,
  threadId,
  signature,
  onClose,
  onSend,
  onSaveDraft
}: {
  initialTo: string;
  initialSubject: string;
  initialBody: string;
  threadId?: string;
  signature: string;
  onClose: () => void;
  onSend: (payload: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
    attachments: Attachment[];
    encrypted: boolean;
  }) => void;
  onSaveDraft: (to: string, subject: string, body: string) => void;
}) {
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [useEncryption, setUseEncryption] = useState(false);
  const [password, setPassword] = useState('');
  const editorRef = useRef<HTMLDivElement>(null);

  const execFormat = (cmd: string) => {
    document.execCommand(cmd, false);
    editorRef.current?.focus();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      if (file.size > 2 * 1024 * 1024) {
        alert(`${file.name} exceeds 2MB WebRTC limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setAttachments((prev) => [
          ...prev,
          { name: file.name, type: file.type, size: file.size, dataUrl: reader.result as string }
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let html = editorRef.current?.innerHTML || '';
    if (signature.trim()) {
      html += `<br/><br/><div style="opacity:0.7;border-top:1px solid #444;padding-top:6px;">${signature.replace(/\n/g, '<br/>')}</div>`;
    }
    let encrypted = false;
    if (useEncryption && password.trim()) {
      html = await encryptText(html, password.trim());
      encrypted = true;
    }
    onSend({ to, subject, body: html, threadId, attachments, encrypted });
  };

  const handleCloseAndDraft = () => {
    const html = editorRef.current?.innerHTML || '';
    if (to.trim() || subject.trim() || html.trim()) {
      onSaveDraft(to, subject, html);
    }
    onClose();
  };

  return (
    <div className="compose-modal">
      <div className="compose-header">
        <span>New End-Mail</span>
        <button type="button" onClick={handleCloseAndDraft} title="Save Draft & Close"><X size={16} /></button>
      </div>
      <form onSubmit={handleSubmit}>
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

        <div className="rich-toolbar">
          <button type="button" onClick={() => execFormat('bold')} title="Bold"><Bold size={15} /></button>
          <button type="button" onClick={() => execFormat('italic')} title="Italic"><Italic size={15} /></button>
          <button type="button" onClick={() => execFormat('insertUnorderedList')} title="Bullet List"><List size={15} /></button>
          <button type="button" onClick={() => execFormat('formatBlock')} title="Code"><Code size={15} /></button>
          <label className="toolbar-file-btn" title="Attach File (<2MB)">
            <Paperclip size={15} />
            <input type="file" hidden multiple onChange={handleFileChange} />
          </label>
          <button
            type="button"
            className={useEncryption ? 'active-tool' : ''}
            onClick={() => setUseEncryption(!useEncryption)}
            title="Encrypt with Password"
          >
            <Shield size={15} /> {useEncryption ? 'Encrypted' : 'Encrypt'}
          </button>
        </div>

        {useEncryption && (
          <input
            type="password"
            className="encrypt-input"
            placeholder="Set secret password for recipient..."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        )}

        <div
          ref={editorRef}
          className="rich-editor"
          contentEditable
          dangerouslySetInnerHTML={{ __html: initialBody }}
        />

        {attachments.length > 0 && (
          <div className="compose-attachments">
            {attachments.map((a, i) => (
              <span key={i} className="attachment-chip">
                {a.name}
                <button type="button" onClick={() => setAttachments(attachments.filter((_, idx) => idx !== i))}>×</button>
              </span>
            ))}
          </div>
        )}

        <div className="compose-footer">
          <button type="submit" className="primary-btn">Send</button>
          <span className="draft-hint">Auto-drafts on close</span>
        </div>
      </form>
    </div>
  );
}

// Feature 9, 16, 18, 20: Settings Modal (Themes, Signature, Labels, Backup)
export function SettingsModal({
  account,
  theme,
  setTheme,
  outlookMode,
  setOutlookMode,
  signature,
  setSignature,
  labels,
  onCreateLabel,
  onImported,
  onClose
}: {
  account: string;
  theme: ThemeType;
  setTheme: (t: ThemeType) => void;
  outlookMode: boolean;
  setOutlookMode: (v: boolean) => void;
  signature: string;
  setSignature: (s: string) => void;
  labels: CustomLabel[];
  onCreateLabel: (name: string) => void;
  onImported: () => void;
  onClose: () => void;
}) {
  const [newLabel, setNewLabel] = useState('');

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await importMailboxJSON(file, account);
      alert(`Imported ${count} emails into ${account}!`);
      onImported();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Import failed');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="settings-card" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h3>EliteMail Settings</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="settings-section">
          <label>Dimension Theme</label>
          <div className="theme-row">
            <button className={theme === 'end' ? 'active' : ''} onClick={() => setTheme('end')}>🌌 The End (Void)</button>
            <button className={theme === 'nether' ? 'active' : ''} onClick={() => setTheme('nether')}>🔥 Nether Crimson</button>
            <button className={theme === 'overworld' ? 'active' : ''} onClick={() => setTheme('overworld')}>☀️ Overworld Light</button>
          </div>
        </div>

        <div className="settings-section">
          <label className="checkbox-line">
            <input type="checkbox" checked={outlookMode} onChange={(e) => setOutlookMode(e.target.checked)} />
            Compact Outlook Density Mode
          </label>
        </div>

        <div className="settings-section">
          <label>Email Signature</label>
          <textarea
            rows={2}
            placeholder="Sent from EliteMail P2P..."
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
          />
        </div>

        <div className="settings-section">
          <label>Custom Labels</label>
          <div className="inline-form">
            <input
              type="text"
              placeholder="e.g. Gaming, School..."
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
            <button
              type="button"
              className="primary-btn small"
              onClick={() => {
                if (newLabel.trim()) {
                  onCreateLabel(newLabel.trim());
                  setNewLabel('');
                }
              }}
            >
              <Tag size={14} /> Add
            </button>
          </div>
          <div className="label-pills-row">
            {labels.map((l) => <span key={l.id} className="tag-chip">{l.name}</span>)}
          </div>
        </div>

        <div className="settings-section">
          <label>IndexedDB Mailbox Backup (.json)</label>
          <div className="inline-form">
            <button type="button" className="secondary-btn" onClick={() => exportMailboxJSON(account)}>
              <Download size={15} /> Export Backup
            </button>
            <label className="secondary-btn" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> Import Backup
              <input type="file" accept=".json" hidden onChange={handleImport} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThreadViewer({
  threadMessages,
  currentUser,
  labels,
  onReply,
  onForward,
  onDelete,
  onSnooze,
  onToggleLabel
}: {
  threadMessages: EmailMessage[];
  currentUser: string;
  labels: CustomLabel[];
  onReply: (msg: EmailMessage) => void;
  onForward: (msg: EmailMessage) => void;
  onDelete: (msg: EmailMessage) => void;
  onSnooze: (msg: EmailMessage, hours: number) => void;
  onToggleLabel: (msg: EmailMessage, labelName: string) => void;
}) {
  const [decryptedBodies, setDecryptedBodies] = useState<Record<string, string>>({});
  const [passInputs, setPassInputs] = useState<Record<string, string>>({});

  const sorted = [...threadMessages].sort((a, b) => a.timestamp - b.timestamp);
  const latest = sorted[sorted.length - 1];

  const handleDecrypt = async (msg: EmailMessage) => {
    try {
      const plain = await decryptText(msg.body, passInputs[msg.id] || '');
      setDecryptedBodies((prev) => ({ ...prev, [msg.id]: plain }));
    } catch {
      alert('Incorrect decryption password!');
    }
  };

  return (
    <div className="email-detail">
      <div className="detail-header">
        <div>
          <h2>{latest.subject}</h2>
          <div className="label-pills-row">
            {latest.labels?.map((lbl) => (
              <span key={lbl} className="tag-chip">{lbl}</span>
            ))}
          </div>
        </div>
        <div className="detail-actions">
          <div className="dropdown-wrap">
            <button className="icon-btn" title="Snooze 3 Hours" onClick={() => onSnooze(latest, 3)}>
              <Clock size={18} />
            </button>
          </div>
          {labels.length > 0 && (
            <select
              className="mini-select"
              value=""
              onChange={(e) => e.target.value && onToggleLabel(latest, e.target.value)}
            >
              <option value="">+ Label</option>
              {labels.map((l) => (
                <option key={l.id} value={l.name}>{l.name}</option>
              ))}
            </select>
          )}
          <button onClick={() => onDelete(latest)} className="icon-btn" title="Delete Thread">
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      <div className="thread-stack">
        {sorted.map((msg) => {
          const isEncrypted = msg.encrypted && !decryptedBodies[msg.id];
          const displayHtml = msg.encrypted ? decryptedBodies[msg.id] || '' : msg.body;

          return (
            <div key={msg.id} className="thread-card">
              <div className="detail-meta">
                <div>
                  <strong>{msg.from}</strong>
                  <span className="to-line">to {msg.to}</span>
                </div>
                <div className="meta-right">
                  {msg.from === currentUser && msg.deliveryStatus && (
                    <span className={`receipt-badge ${msg.deliveryStatus}`} title={`Status: ${msg.deliveryStatus}`}>
                      {msg.deliveryStatus === 'queued' && '⏳ Queued (Offline)'}
                      {msg.deliveryStatus === 'sent' && <><Check size={13} /> Sent</>}
                      {msg.deliveryStatus === 'delivered' && <><CheckCheck size={13} /> Delivered</>}
                      {msg.deliveryStatus === 'read' && <><Eye size={13} /> Read</>}
                    </span>
                  )}
                  <span className="detail-time">{new Date(msg.timestamp).toLocaleString()}</span>
                </div>
              </div>

              {isEncrypted ? (
                <div className="decrypt-box">
                  <Lock size={18} />
                  <span>This message is AES-256 encrypted.</span>
                  <input
                    type="password"
                    placeholder="Enter secret password..."
                    value={passInputs[msg.id] || ''}
                    onChange={(e) => setPassInputs({ ...passInputs, [msg.id]: e.target.value })}
                  />
                  <button className="primary-btn small" onClick={() => handleDecrypt(msg)}>
                    <Unlock size={14} /> Decrypt
                  </button>
                </div>
              ) : (
                <div
                  className="detail-body"
                  dangerouslySetInnerHTML={{ __html: displayHtml }}
                />
              )}

              {msg.attachments?.length > 0 && (
                <div className="attachments-bar">
                  {msg.attachments.map((att, idx) => (
                    <a key={idx} href={att.dataUrl} download={att.name} className="attachment-chip">
                      <Paperclip size={13} /> {att.name} ({Math.round(att.size / 1024)} KB)
                    </a>
                  ))}
                </div>
              )}

              <div className="card-footer-actions">
                <button className="secondary-btn" onClick={() => onReply(msg)}>
                  <Reply size={15} /> Reply
                </button>
                <button className="secondary-btn" onClick={() => onForward(msg)}>
                  <Forward size={15} /> Forward
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Mail, Trash2, Reply, Forward, Clock, Lock, Paperclip, AlertTriangle } from 'lucide-react';
import { CustomLabel, EmailMessage } from './types';
import { decryptText, QUICK_REPLIES } from './utils';
import { subscribeGunReactions, toggleGunReaction } from './services';

interface ReadingPaneProps {
  threadMessages: EmailMessage[];
  account: string;
  labels: CustomLabel[];
  onToggleLabel: (msg: EmailMessage, labelName: string) => void;
  onReply: (msg: EmailMessage, quickText?: string) => void;
  onForward: (msg: EmailMessage) => void;
  onSnooze: (msg: EmailMessage) => void;
  onDelete: (msg: EmailMessage) => void;
}

export const ReadingPane: React.FC<ReadingPaneProps> = ({
  threadMessages, account, labels, onToggleLabel, onReply, onForward, onSnooze, onDelete
}) => {
  const [unlockedBodies, setUnlockedBodies] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<Record<string, Record<string, Record<string, boolean>>>>({});
  const [phishingUrl, setPhishingUrl] = useState<string | null>(null);

  const latest = threadMessages[threadMessages.length - 1];

  useEffect(() => {
    threadMessages.forEach((msg) => {
      subscribeGunReactions(msg.id, (emoji, userKey, active) => {
        setReactions((prev) => ({
          ...prev,
          [msg.id]: {
            ...(prev[msg.id] || {}),
            [emoji]: {
              ...(prev[msg.id]?.[emoji] || {}),
              [userKey]: active
            }
          }
        }));
      });
    });
  }, [threadMessages]);

  if (!latest) {
    return (
      <main className="reading-pane">
        <div className="empty-reading">
          <Mail size={48} opacity={0.35} />
          <p>Select a conversation to read</p>
        </div>
      </main>
    );
  }

  const handleUnlock = async (msg: EmailMessage) => {
    const pass = prompt('Enter secret password to decrypt this email:');
    if (!pass || !msg.salt || !msg.iv) return;
    try {
      const plain = await decryptText(msg.body, pass, msg.salt, msg.iv);
      setUnlockedBodies((prev) => ({ ...prev, [msg.id]: plain }));
    } catch {
      alert('Wrong password or corrupted cipher.');
    }
  };

  const handleBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    if (anchor && anchor.href) {
      e.preventDefault();
      setPhishingUrl(anchor.href);
    }
  };

  const safeUser = account.replace(/\./g, '_');

  return (
    <main className="reading-pane">
      <div className="detail-header">
        <div>
          <h2>{latest.subject}</h2>
          <div className="thread-tags-bar">
            {labels.map((lbl) => {
              const applied = latest.labels?.includes(lbl.name);
              return (
                <button
                  key={lbl.id}
                  className={`tag-toggle ${applied ? 'applied' : ''}`}
                  style={{ borderColor: lbl.color }}
                  onClick={() => onToggleLabel(latest, lbl.name)}
                >
                  {applied ? '✓ ' : '+ '}{lbl.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="detail-actions">
          <button className="icon-btn" onClick={() => onSnooze(latest)} title="Snooze 3 hours">
            <Clock size={18} />
          </button>
          <button className="icon-btn" onClick={() => onDelete(latest)} title="Delete">
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      <div className="thread-messages">
        {threadMessages.map((msg) => {
          const isLocked = msg.encrypted && !unlockedBodies[msg.id];
          const msgReacts = reactions[msg.id] || {};

          return (
            <div key={msg.id} className="thread-card">
              <div className="thread-card-header">
                <div className="card-sender">
                  <strong>{msg.from}</strong>
                  <span className="to-line">to {msg.to}</span>
                </div>
                <span className="detail-time">{new Date(msg.timestamp).toLocaleString()}</span>
              </div>

              <div className="thread-card-body" onClick={handleBodyClick}>
                {isLocked ? (
                  <div className="decrypt-box">
                    <Lock size={20} />
                    <p>This message is end-to-end encrypted.</p>
                    <button className="primary-btn" style={{ width: 'auto' }} onClick={() => handleUnlock(msg)}>
                      Decrypt Message
                    </button>
                  </div>
                ) : unlockedBodies[msg.id] ? (
                  <div style={{ whiteSpace: 'pre-wrap' }}>{unlockedBodies[msg.id]}</div>
                ) : msg.htmlBody ? (
                  <div className="html-content" dangerouslySetInnerHTML={{ __html: msg.htmlBody }} />
                ) : (
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.body}</div>
                )}

                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="attachments-grid">
                    {msg.attachments.map((att, i) => (
                      <a key={i} href={att.dataUrl} download={att.name} className="attachment-chip">
                        <Paperclip size={14} /> {att.name} ({Math.round(att.size / 1024)}KB)
                      </a>
                    ))}
                  </div>
                )}

                {/* Gun.js Live Synced Reactions */}
                <div className="reactions-bar">
                  {['👍', '🔥', '❤️', '😂', '🎉'].map((emoji) => {
                    const usersMap = msgReacts[emoji] || {};
                    const count = Object.values(usersMap).filter(Boolean).length;
                    const mine = Boolean(usersMap[safeUser]);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        className={`reaction-pill ${mine ? 'reacted' : ''}`}
                        onClick={() => toggleGunReaction(msg.id, emoji, account, mine)}
                      >
                        {emoji} {count > 0 ? count : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Canned Quick-Reply Chips (#20) */}
      <div className="quick-replies">
        {QUICK_REPLIES.map((qr) => (
          <button key={qr} type="button" className="quick-chip" onClick={() => onReply(latest, qr)}>
            ⚡ {qr}
          </button>
        ))}
      </div>

      <div className="reply-bar">
        <button className="reply-btn" onClick={() => onReply(latest)}>
          <Reply size={16} /> Reply
        </button>
        <button className="reply-btn" onClick={() => onForward(latest)}>
          <Forward size={16} /> Forward
        </button>
      </div>

      {/* Phishing Link Warning Modal (#17) */}
      {phishingUrl && (
        <div className="modal-backdrop" onClick={() => setPhishingUrl(null)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <AlertTriangle size={18} color="var(--danger-red)" /> External Link Warning
              </span>
              <button className="icon-btn" onClick={() => setPhishingUrl(null)}>✕</button>
            </div>
            <div className="settings-body">
              <p style={{ fontSize: '0.88rem' }}>
                You are leaving EliteMail. Verify this URL carefully before opening:
              </p>
              <div className="phishing-url-box">{phishingUrl}</div>
              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button onClick={() => setPhishingUrl(null)}>Cancel</button>
                <a
                  href={phishingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="primary-btn"
                  style={{ width: 'auto', textDecoration: 'none' }}
                  onClick={() => setPhishingUrl(null)}
                >
                  Open Link Anyway
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

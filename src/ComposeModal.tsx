import React, { useRef, useState } from 'react';
import { Bold, Italic, List, Code, Paperclip, Lock, Smile, Eye, Edit3 } from 'lucide-react';
import { Attachment } from './types';
import { EMOJI_LIST, renderMarkdown } from './utils';

interface ComposeModalProps {
  to: string;
  setTo: (v: string) => void;
  subject: string;
  setSubject: (v: string) => void;
  bodyText: string;
  setBodyText: (v: string) => void;
  attachments: Attachment[];
  setAttachments: React.Dispatch<React.SetStateAction<Attachment[]>>;
  encryptPass: string;
  setEncryptPass: (v: string) => void;
  onSend: (htmlContent: string) => void;
  onClose: () => void;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  to, setTo, subject, setSubject, bodyText, setBodyText,
  attachments, setAttachments, encryptPass, setEncryptPass, onSend, onClose
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [markdownMode, setMarkdownMode] = useState(false);
  const [previewMd, setPreviewMd] = useState(false);
  const [showEncrypt, setShowEncrypt] = useState(Boolean(encryptPass));

  const execCmd = (cmd: string) => {
    document.execCommand(cmd, false);
    editorRef.current?.focus();
  };

  const insertEmoji = (emo: string) => {
    if (markdownMode) {
      setBodyText(bodyText + emo);
    } else if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('insertText', false, emo);
      setBodyText(editorRef.current.innerText);
    }
    setShowEmoji(false);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('Max attachment size is 2MB for P2P transfer.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachments((prev) => [
        ...prev,
        { name: file.name, size: file.size, type: file.type, dataUrl: String(reader.result) }
      ]);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const html = markdownMode
      ? renderMarkdown(bodyText)
      : editorRef.current?.innerHTML || bodyText;
    onSend(html);
  };

  return (
    <div className="compose-modal">
      <div className="compose-header">
        <span>New Message</span>
        <button type="button" onClick={onClose}>✕</button>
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
          {!markdownMode && (
            <>
              <button type="button" onClick={() => execCmd('bold')} title="Bold"><Bold size={14} /></button>
              <button type="button" onClick={() => execCmd('italic')} title="Italic"><Italic size={14} /></button>
              <button type="button" onClick={() => execCmd('insertUnorderedList')} title="Bullet List"><List size={14} /></button>
            </>
          )}
          <button
            type="button"
            className={markdownMode ? 'active-tool' : ''}
            onClick={() => { setMarkdownMode(!markdownMode); setPreviewMd(false); }}
            title="Toggle Markdown Mode"
          >
            <Code size={14} />
          </button>
          {markdownMode && (
            <button
              type="button"
              className={previewMd ? 'active-tool' : ''}
              onClick={() => setPreviewMd(!previewMd)}
              title="Preview Markdown"
            >
              {previewMd ? <Edit3 size={14} /> : <Eye size={14} />}
            </button>
          )}
          <button type="button" onClick={() => setShowEmoji(!showEmoji)} title="Emoji & Kaomoji"><Smile size={14} /></button>
          <button
            type="button"
            className={showEncrypt ? 'active-tool' : ''}
            onClick={() => setShowEncrypt(!showEncrypt)}
            title="Password Encrypt (AES-GCM)"
          >
            <Lock size={14} />
          </button>
        </div>

        {showEmoji && (
          <div className="emoji-popover">
            {EMOJI_LIST.map((em) => (
              <button key={em} type="button" onClick={() => insertEmoji(em)}>{em}</button>
            ))}
          </div>
        )}

        {showEncrypt && (
          <div className="encrypt-bar">
            <Lock size={14} />
            <input
              type="text"
              placeholder="Secret password (recipient needs this to unlock)..."
              value={encryptPass}
              onChange={(e) => setEncryptPass(e.target.value)}
            />
          </div>
        )}

        {markdownMode ? (
          previewMd ? (
            <div className="markdown-preview-pane" dangerouslySetInnerHTML={{ __html: renderMarkdown(bodyText) }} />
          ) : (
            <textarea
              className="rich-editor"
              style={{ width: '100%', background: 'transparent', border: 'none', resize: 'none' }}
              placeholder="Write in **Markdown** (`code`, *italic*, [link](https://...))..."
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
            />
          )
        ) : (
          <div
            ref={editorRef}
            className="rich-editor"
            contentEditable
            suppressContentEditableWarning
            onInput={(e) => setBodyText((e.target as HTMLDivElement).innerText)}
            dangerouslySetInnerHTML={{ __html: bodyText }}
          />
        )}

        {attachments.length > 0 && (
          <div className="compose-attachments">
            {attachments.map((att, idx) => (
              <span key={idx} className="mini-tag">
                {att.name}
                <button type="button" onClick={() => setAttachments((p) => p.filter((_, i) => i !== idx))}>×</button>
              </span>
            ))}
          </div>
        )}

        <div className="compose-footer">
          <button type="submit" className="primary-btn">Send</button>
          <label className="icon-btn" title="Attach file (<2MB)">
            <Paperclip size={18} />
            <input type="file" hidden onChange={handleFile} />
          </label>
        </div>
      </form>
    </div>
  );
};

import Peer, { DataConnection } from 'peerjs';
import Gun from 'gun';
import { PeerPacket } from './types';

export const formatPeerId = (email: string) => {
  const user = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `elitemail-${user}`;
};

class MailPeerService {
  private peer: Peer | null = null;

  init(
    email: string,
    onOpen: (id: string) => void,
    onPacket: (pkt: PeerPacket) => void,
    onError: (err: string) => void
  ) {
    this.destroy();
    this.peer = new Peer(formatPeerId(email));
    this.peer.on('open', (id) => onOpen(id));
    this.peer.on('connection', (conn: DataConnection) => {
      conn.on('data', (data: unknown) => {
        const pkt = data as PeerPacket;
        if (pkt?.kind) onPacket(pkt);
      });
    });
    this.peer.on('error', (err) => onError(err.message || 'PeerJS error'));
  }

  sendPacket(toEmail: string, packet: PeerPacket): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.peer || this.peer.destroyed) return reject('Peer offline');
      const conn = this.peer.connect(formatPeerId(toEmail));
      const timer = setTimeout(() => reject('Recipient offline'), 4500);
      conn.on('open', () => {
        clearTimeout(timer);
        conn.send(packet);
        setTimeout(() => conn.close(), 300);
        resolve();
      });
      conn.on('error', (err) => {
        clearTimeout(timer);
        reject(err.message);
      });
    });
  }

  checkOnline(toEmail: string): Promise<boolean> {
    return this.sendPacket(toEmail, { kind: 'PING' })
      .then(() => true)
      .catch(() => false);
  }

  destroy() {
    if (this.peer && !this.peer.destroyed) this.peer.destroy();
    this.peer = null;
  }
}

export const mailPeer = new MailPeerService();

// Gun.js Decentralized Graph for Live Email Reactions
const gun = Gun(['https://herokuapp.com']);

export function toggleGunReaction(messageId: string, emoji: string, userEmail: string, currentActive: boolean) {
  const safeUser = userEmail.replace(/\./g, '_');
  gun.get('elitemail-reactions-v1').get(messageId).get(emoji).get(safeUser).put(!currentActive);
}

export function subscribeGunReactions(
  messageId: string,
  onUpdate: (emoji: string, userKey: string, active: boolean) => void
) {
  const emojis = ['👍', '🔥', '❤️', '😂', '🎉'];
  emojis.forEach((emoji) => {
    gun.get('elitemail-reactions-v1').get(messageId).get(emoji).map().on((val, userKey) => {
      if (userKey && userKey !== '_') {
        onUpdate(emoji, userKey, Boolean(val));
      }
    });
  });
}

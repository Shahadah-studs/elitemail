import Peer, { DataConnection } from 'peerjs';
import { EmailMessage, PeerPacket } from './types';

export const formatPeerId = (email: string) => {
  const user = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `elitemail-${user}`;
};

export class MailPeerService {
  private peer: Peer | null = null;

  init(
    email: string,
    onOpen: (id: string) => void,
    onPacket: (packet: PeerPacket) => void,
    onError: (err: string) => void
  ) {
    this.destroy();
    const peerId = formatPeerId(email);
    this.peer = new Peer(peerId);

    this.peer.on('open', (id) => onOpen(id));

    this.peer.on('connection', (conn: DataConnection) => {
      conn.on('data', (data: unknown) => {
        const packet = data as PeerPacket;
        if (packet && packet.kind) {
          onPacket(packet);
        }
      });
    });

    this.peer.on('error', (err) => {
      // Ignore peer-unavailable errors during background presence/outbox probes
      if (err.type !== 'peer-unavailable') {
        onError(err.message || 'PeerJS network warning');
      }
    });
  }

  sendPacket(recipientEmail: string, packet: PeerPacket, timeoutMs = 4500): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.peer || this.peer.disconnected) return resolve(false);
      const targetId = formatPeerId(recipientEmail);
      const conn = this.peer.connect(targetId, { reliable: true });
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          conn.close();
          resolve(false);
        }
      }, timeoutMs);

      conn.on('open', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          conn.send(packet);
          setTimeout(() => conn.close(), 500);
          resolve(true);
        }
      });

      conn.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      });
    });
  }

  sendEmail(message: EmailMessage): Promise<boolean> {
    return this.sendPacket(message.to, { kind: 'EMAIL', message });
  }

  sendAck(senderEmail: string, messageId: string, status: 'delivered' | 'read') {
    this.sendPacket(senderEmail, { kind: 'ACK', messageId, status }, 3000);
  }

  checkOnline(contactEmail: string): Promise<boolean> {
    return this.sendPacket(contactEmail, { kind: 'PING' }, 2500);
  }

  destroy() {
    this.peer?.destroy();
    this.peer = null;
  }
}

export const mailPeer = new MailPeerService();

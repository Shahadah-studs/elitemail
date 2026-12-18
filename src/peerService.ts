import Peer, { DataConnection } from 'peerjs';
import { EmailMessage } from './types';

export const formatPeerId = (email: string) => {
  const user = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `elitemail-${user}`;
};

export class MailPeerService {
  private peer: Peer | null = null;
  private onReceiveCallback: ((msg: EmailMessage) => void) | null = null;

  init(
    email: string,
    onOpen: (id: string) => void,
    onReceive: (msg: EmailMessage) => void,
    onError: (err: string) => void
  ) {
    this.onReceiveCallback = onReceive;
    const peerId = formatPeerId(email);

    this.peer = new Peer(peerId);

    this.peer.on('open', (id) => onOpen(id));

    this.peer.on('connection', (conn: DataConnection) => {
      conn.on('data', (data: unknown) => {
        const incoming = data as EmailMessage;
        if (this.onReceiveCallback && incoming?.id) {
          this.onReceiveCallback({
            ...incoming,
            folder: 'inbox',
            read: false
          });
        }
      });
    });

    this.peer.on('error', (err) => {
      onError(err.message || 'PeerJS connection error');
    });
  }

  sendEmail(message: EmailMessage): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.peer) return reject('Not connected to PeerJS network.');
      const targetPeerId = formatPeerId(message.to);
      const conn = this.peer.connect(targetPeerId);

      const timeout = setTimeout(() => {
        reject(`Recipient (${message.to}) appears offline. Both users must have EliteMail open to deliver P2P.`);
      }, 6000);

      conn.on('open', () => {
        clearTimeout(timeout);
        conn.send(message);
        resolve();
      });

      conn.on('error', (err) => {
        clearTimeout(timeout);
        reject(err.message);
      });
    });
  }

  destroy() {
    this.peer?.destroy();
    this.peer = null;
  }
}

export const mailPeer = new MailPeerService();

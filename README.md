<div align="center">
  <img src="public/favicon.svg" alt="EliteMail Logo" width="88" height="88" />
  <h1>EliteMail Pro</h1>
  <p><strong>Serverless, Peer-to-Peer Webmail Powered by WebRTC, Gun.js & IndexedDB</strong></p>

  <p>
    <a href="https://elitemail.is-cool.dev"><strong>Live Demo (elitemail.is-cool.dev)</strong></a> •
    <a href="#-experimental-disclaimer">Experimental Status</a> •
    <a href="#-features">Features</a> •
    <a href="#-architecture">How It Works</a>
  </p>

  React
  TypeScript
  WebRTC
  GunDB
  IndexedDB
</div>

---
## 💡 Why I Built This

I wanted to build a real, working `@elitemail.com` webmail experience—but I didn't own the domain, and setting up traditional **SMTP/IMAP servers, MX records, SPF, and DKIM** is notoriously complicated and expensive. 

So I asked: *What if the browser itself was the mail server?*
* **PeerJS (WebRTC)** handles direct browser-to-browser delivery and file transfers without SMTP.
* **IndexedDB** acts as the local mail database—persisting threads, folders, drafts, and Outbox retry queues.
* **Gun.js** syncs live emoji reactions across peers over a decentralized graph.
* **React + TypeScript** brings the whole Gmail/Outlook hybrid interface together on static GitHub Pages.
---

## ⚠️ Experimental Disclaimer

> **EliteMail is an experimental proof-of-concept** built to test the real-world limits of **PeerJS (WebRTC)**, **Gun.js**, and **IndexedDB** running purely inside a static client-side web app on GitHub Pages—with **zero backend servers, zero databases, and zero SMTP/IMAP relays**.

Because there is no central mail server:
* **Local-First Persistence:** All accounts, threads, labels, and attachments live strictly inside your browser's local **IndexedDB** (`Dexie`). Clearing browser site data deletes your local mailbox unless you export a `.json` backup.
* **P2P Delivery Constraints:** Direct WebRTC data channels require both peers to be online. EliteMail works around this using a **Smart Outbox Queue** that automatically retries offline recipients every 15 seconds until their PeerJS node comes online.
* **Decentralized Reactions:** Live emoji reactions sync via public **Gun.js** community relay peers and merge offline updates automatically, though public relays can occasionally experience latency.
* **Not for Sensitive Production Mail:** While EliteMail includes optional **Web Crypto AES-GCM** password encryption, `@elitemail.com` addresses are simulated P2P handles (`elitemail-<username>`) rather than traditional internet email routing.

---

## ✨ Features

### 🌐 Serverless P2P & Offline Resilience
* **Direct Browser-to-Browser Mail:** Send emails and binary file attachments (up to 2 MB) directly over WebRTC data channels via **PeerJS**.
* **Smart Outbox & Auto-Retry Queue:** Messages sent to offline peers queue in IndexedDB and automatically dispatch the moment the recipient connects.
* **Delivery & Read Receipts:** Real-time `ACK` packets update message status from `Queued` → `Sent` → `Delivered` → `Read`.
* **Gun.js Live Reactions:** React to messages (`👍`, `🔥`, `❤️`, `😂`, `🎉`) with decentralized graph synchronization across peers.
* **Live Peer Presence:** Automatic background pings display glowing online/offline status dots for known contacts.

### 📬 Full Gmail & Outlook Experience
* **Conversation Threading:** Groups replies under collapsible, stacked thread cards.
* **Rich-Text & Markdown Compose:** Formatting toolbar (Bold, Italic, Lists, Code), **Live Markdown Preview**, **Emoji & Kaomoji Picker**, and 2-second **Auto-Saved Drafts**.
* **Canned Quick-Replies & Undo Send:** One-click reply chips plus a 5-second **Undo Send** safety window.
* **End-to-End AES-GCM Encryption:** Lock individual messages with a shared secret password using the native **Web Crypto API**.
* **Phishing & External Link Guard:** Intercepts external `<a>` clicks inside emails to preview and verify URLs before opening.
* **Multi-Dimension Themes & Layouts:** Switch between **End Void**, **Nether Crimson**, and **Overworld Light** themes, plus **Gmail Cozy** and **Outlook Ribbon** layouts.
* **JSON Mailbox Backup & Restore:** Export and import your entire IndexedDB database anytime.

---

## 🧠 Architecture

| Layer | Technology | Role in EliteMail |
| :--- | :--- | :--- |
| **UI & State** | React 18 + TypeScript + Vite | Responsive 3-pane workspace, keyboard shortcuts (`C`, `/`, `Esc`), and modals. |
| **Local Storage** | IndexedDB (`Dexie.js`) | Stores emails, threads, custom labels, contacts, drafts, and file blobs offline. |
| **P2P Transport** | WebRTC (`PeerJS`) | Establishes direct peer connections (`elitemail-<user>`) for messages, attachments, pings, and read receipts. |
| **Graph Sync** | `Gun.js` | Synchronizes decentralized emoji reactions across peers without a central database. |
| **Hosting** | GitHub Pages + Actions | Automated CI/CD builds and deploys static assets to `elitemail.is-cool.dev`. |

---

## 🧪 How to Test P2P Delivery Yourself

1. Visit **[https://elitemail.is-cool.dev](https://elitemail.is-cool.dev)** and claim an identity (e.g., `alice@elitemail.com`).
2. Open a second browser window (or use the **top-right Account Switcher**) and log in as `bob@elitemail.com`.
3. Compose a message from `alice` to `bob`—watch it arrive in real time with sound chimes, read receipts, and live Gun.js reactions!


---

**<a href="https://elitemail.is-cool.dev/trailer.html">Watch the trailer</a>**

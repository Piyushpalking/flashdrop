# FlashDrop — Universal Instant File Sharing (Web App + Android App)

> Developed by **Piyush Pal** • [github.com/piyushpalking](https://github.com/piyushpalking)

FlashDrop is a simple, fast, privacy-first file-sharing **Web App (PWA)** and **Flutter Android App** built to share **any type of file** — PDFs, images, text, Excel spreadsheets, APKs, videos, full movies, ZIP archives, and folders — across:

- **Web ↔ Web** (direct WebRTC P2P or 6-digit Room Code)
- **App ↔ Web** / **Web ↔ App** (Room Code / Web Server link, or offline via Android's built-in QR Hotspot server)
- **App ↔ App** (local Wi-Fi / Hotspot offline server, zero internet required)

---

## Key Features

- **Any File Type, Zero Restrictions:** PDF, JPG/PNG/WebP/HEIC, TXT/Code, XLS/XLSX/CSV, APK/XAPK, MP4/MKV/AVI/MOV movies, audio, ZIP/RAR/7z, and entire folders (`webkitdirectory`).
- **Up to 1 TB Direct Streaming:**
  - **WebRTC P2P Engine:** Adaptive 64 KB – 512 KB chunks with SCTP backpressure control and **File System Access API** direct-to-disk streaming (no full-file RAM buffer on Chrome/Edge).
  - **HTTP Streaming Drop Box & Android Offline Server:** Pipes uploads and downloads straight to/from disk with **HTTP Range (`206 Partial Content`)** for pause/resume and smooth video playback.
- **Works Locally Without Internet:**
  - **Android App:** One-tap embedded `dart:io` HTTP server (`http://<hotspot-ip>:8080`) with QR code serving a built-in responsive web portal. Any phone, laptop, or tablet on the same Wi-Fi/hotspot can send & receive files with zero internet.
  - **Web Server:** Binds to `0.0.0.0:3000` and displays your LAN URL + QR code automatically.
- **Full Feature Set:**
  - Nearby Devices Radar (auto-discovery on same network)
  - 6-digit Room Code & shareable QR invite links
  - Global Drag & Drop + `Ctrl+V` clipboard paste
  - Real-time transfer speed (MB/s & GB/s), ETA, progress, Pause / Resume / Cancel
  - Instant Text & Link sharing
  - Drop Box with Auto-Expiry (10 min / 1 hr / 24 hr / Never), Download Limit (1-time self-destruct, 5, 25, Unlimited), and Optional PIN Lock
  - Inline File Preview Modal (Images, Video/Movie player, Audio, PDF, Text/Code, APK warning card, SHA-256 display)
  - Transfer History Vault with category filters, search, sort, JSON/CSV export, Incognito mode
  - Security & Privacy: DTLS encryption, optional **AES-GCM-256 passphrase layer**, SHA-256 verification, Receive-only mode, XSS/path-traversal hardening
  - Light / Dark / System theme support
  - **Info & Legal Pages:** About Developer (**Piyush Pal**), Terms of Service, Privacy Policy, Security & Encryption, Help & Offline Guide
  - Installable PWA with offline shell Service Worker

---

## Project Structure

```
flashdrop/
├── web/                  # React 19 + TypeScript + Tailwind v4 + Express + ws signaling & streaming server
│   ├── server/index.js   # Signaling WebSocket (/ws) + 1 TB streaming Drop Box API (/api/drop)
│   ├── src/              # UI, WebRTC P2P engine, E2EE helpers, previews, settings, legal/about pages
│   ├── public/           # PWA manifest, Service Worker, icon
│   └── Dockerfile        # Ready for Docker / Cloud Run deployment
└── android_app/          # Flutter Material 3 Android App
    ├── lib/main.dart     # Share, Web Link, History, More/Settings tabs
    ├── lib/local_server.dart # Embedded offline Wi-Fi/Hotspot HTTP server + built-in web portal
    ├── lib/info_screens.dart # About Piyush Pal, Terms, Privacy, Security, Help & Offline Guide
    └── lib/models.dart   # Models, file classification, formatting utilities
```

---

## Run the Web App

```bash
cd web
npm install
npm run build
npm start
```

Open `http://localhost:3000` (or the printed `http://<YOUR_LAN_IP>:3000` URL on any phone/laptop on the same Wi-Fi).

---

## Build the Android App (APK)

```bash
cd android_app
flutter pub get
flutter test
flutter build apk --debug     # or --release
```

The compiled APK is saved to `android_app/build/app/outputs/flutter-apk/app-debug.apk`.

---

## Honest Technical Notes

- **1 TB Storage vs. Direct Transfer:** No free cloud tier provides 1 TB of hosted cloud storage. FlashDrop supports **up to 1 TB direct device-to-device and local-disk streaming** limited only by your devices' free disk space and network speed.
- **Offline Web Sharing:** A public hosted website cannot discover peers with zero internet, so FlashDrop solves offline sharing by having the **Android app** (or local **Node.js server**) host the portal directly over your Wi-Fi or hotspot with a scannable QR code.
- **APK Security:** Only install APK files sent by people you trust.

---

## License & Developer

Developed by **Piyush Pal** — [https://github.com/piyushpalking](https://github.com/piyushpalking)

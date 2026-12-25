import {
  CheckCircle2,
  Code2,
  ExternalLink,
  Github,
  HardDrive,
  HelpCircle,
  Lock,
  ShieldCheck,
  Smartphone,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { TabId } from '../types';

const DEVELOPER_GITHUB = 'https://github.com/piyushpalking';

export function InfoPage({
  page,
  onNavigate,
}: {
  page: Extract<TabId, 'about' | 'terms' | 'privacy' | 'security' | 'help'>;
  onNavigate: (tab: TabId) => void;
}) {
  if (page === 'about') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-3xl font-bold text-white shadow-lg shadow-indigo-500/20">
              PP
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Code2 className="h-3.5 w-3.5" /> Developed by
              </div>
              <h2 className="text-2xl font-bold tracking-tight">Piyush Pal</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Creator &amp; Lead Developer of FlashDrop — universal, fast, simple, and private file sharing for everyone across Web and Android.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <a
                  href={DEVELOPER_GITHUB}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  <Github className="h-4 w-4" />
                  github.com/piyushpalking
                  <ExternalLink className="h-3.5 w-3.5 opacity-75" />
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('help')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <HelpCircle className="h-4 w-4" /> Help &amp; Guides
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: Zap,
              title: 'WebRTC Direct Speed',
              desc: 'Adaptive 64 KB–512 KB chunked streaming with SCTP backpressure control moves files at maximum hardware and Wi-Fi speed.',
            },
            {
              icon: HardDrive,
              title: 'Up to 1 TB Direct Streaming',
              desc: 'Zero full-file RAM buffering using File System Access API disk streaming and HTTP Range streaming on LAN/offline servers.',
            },
            {
              icon: WifiOff,
              title: 'True Offline Local Sharing',
              desc: 'Both the Node.js LAN server and the FlashDrop Android app host a local Wi-Fi portal with QR code — zero internet required.',
            },
            {
              icon: ShieldCheck,
              title: 'Privacy & E2EE First',
              desc: 'No forced accounts. Direct transfers are DTLS encrypted with optional AES-GCM-256 passphrase locking and SHA-256 integrity checks.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <item.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{item.desc}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <h3 className="mb-2 text-base font-semibold text-slate-900 dark:text-slate-100">Application Info</h3>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div><dt className="font-medium text-slate-900 dark:text-slate-200">Version</dt><dd>1.0.0</dd></div>
            <div><dt className="font-medium text-slate-900 dark:text-slate-200">Developer</dt><dd>Piyush Pal</dd></div>
            <div><dt className="font-medium text-slate-900 dark:text-slate-200">Supported Files</dt><dd>All formats (PDF, Image, Video, Movie, Excel, APK, ZIP, Text, Folders)</dd></div>
            <div><dt className="font-medium text-slate-900 dark:text-slate-200">Cross-Platform</dt><dd>Web ↔ Web, App ↔ Web, Web ↔ App, App ↔ App</dd></div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button type="button" onClick={() => onNavigate('terms')} className="text-indigo-600 hover:underline dark:text-indigo-400">Terms of Service</button>
            <button type="button" onClick={() => onNavigate('privacy')} className="text-indigo-600 hover:underline dark:text-indigo-400">Privacy Policy</button>
            <button type="button" onClick={() => onNavigate('security')} className="text-indigo-600 hover:underline dark:text-indigo-400">Security Overview</button>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'terms') {
    return (
      <article className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Terms of Service</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Effective Date: December 23, 2026 • FlashDrop by Piyush Pal</p>
        </div>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">1. Acceptance of Terms</h3>
          <p>By accessing or using the FlashDrop web application, local server, or Android application, you agree to be bound by these Terms of Service. If you do not agree, please discontinue use.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">2. Permitted &amp; Prohibited Use</h3>
          <p>FlashDrop lets you transfer any lawful file type including PDFs, images, spreadsheets, APKs, videos, movies, archives, and text. You are solely responsible for all content you send or receive. You may not use FlashDrop to distribute malware, phishing files, pirated copyrighted works, unlawful material, or content that violates another person&apos;s rights.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">3. APK &amp; Executable File Caution</h3>
          <p>Because FlashDrop supports arbitrary file types including Android APKs and desktop executables, only open or install files received from senders you personally know and trust. FlashDrop does not scan or vouch for third-party executables.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">4. 1 TB Transfer Ceiling &amp; Storage Limits</h3>
          <p>Direct peer-to-peer and local streaming transfers support files up to 1 TB (1,024 GB) subject to your device&apos;s available disk space, filesystem limits, browser capabilities, and network stability. FlashDrop does not guarantee 1 TB of hosted cloud storage on public deployments.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">5. Ephemeral Local Drop Box</h3>
          <p>Files placed in the Local Drop Box are temporary and automatically deleted when their expiry timer or download limit is reached, or when removed by the server host. Do not rely on FlashDrop as a permanent backup service.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">6. Disclaimer &amp; Limitation of Liability</h3>
          <p>FlashDrop is provided &ldquo;as is&rdquo; without warranties of any kind. Developer Piyush Pal shall not be liable for any data loss, interrupted transfers, network charges, device issues, or damages resulting from your use of the software or files received through it.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">7. Contact</h3>
          <p>Questions or legal inquiries may be directed via GitHub: <a href={DEVELOPER_GITHUB} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">{DEVELOPER_GITHUB}</a>.</p>
        </section>
      </article>
    );
  }

  if (page === 'privacy') {
    return (
      <article className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Privacy Policy</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Effective Date: December 23, 2026 • Zero-Account, Privacy-First Design</p>
        </div>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">1. No Account or Personal Profiling</h3>
          <p>FlashDrop does not require sign-up, email, phone number, or tracking cookies. We do not sell, rent, or share user data with advertisers or data brokers.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">2. Direct P2P Transfers (Zero File Storage)</h3>
          <p>When using Direct P2P (WebRTC) mode, files travel directly between sender and receiver devices. The signaling server only relays temporary connection metadata (device nickname, device type, room code, and WebRTC handshake messages) in memory and never saves your file contents.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">3. Local Stream / Drop Box Files</h3>
          <p>If you choose Local Stream / Drop Box mode, files are written temporarily to the host machine running the FlashDrop server (such as your own PC or Android device) until their expiry timer, download limit, or manual deletion occurs. Optional PIN codes are stored only as salted SHA-256 hashes.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">4. On-Device Local Storage</h3>
          <p>Preferences (theme, nickname, chunk size) and optional transfer history are stored locally in your browser&apos;s <code>localStorage</code> or the Android app&apos;s private directory. Enable <strong>Incognito Mode</strong> in Settings to skip saving history, or clear history at any time.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">5. Network Discovery</h3>
          <p>To show nearby devices on the same Wi-Fi network, the server temporarily compares a hashed network identifier (never exposing your raw IP address to other users). Room codes allow explicit pairing across different networks.</p>
        </section>
        <section className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">6. Contact Developer</h3>
          <p>Developed by Piyush Pal — <a href={DEVELOPER_GITHUB} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">{DEVELOPER_GITHUB}</a>.</p>
        </section>
      </article>
    );
  }

  if (page === 'security') {
    return (
      <div className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Lock className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Security &amp; Encryption</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">How FlashDrop protects every transfer</p>
          </div>
        </div>
        <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          {[
            ['Mandatory DTLS Transport Encryption', 'Every WebRTC P2P DataChannel transfer is encrypted end-to-end with DTLS 1.2+ / SCTP by the browser engine.'],
            ['Optional AES-GCM-256 Passphrase Lock', 'Set a shared passphrase in Settings to add a second PBKDF2 + AES-GCM-256 encryption layer on every file chunk before it leaves your device.'],
            ['SHA-256 Integrity Verification', 'Verify file integrity automatically after upload/download to detect corrupted bytes on large transfers.'],
            ['PIN-Protected Local Drops & Auto-Expiry', 'Protect offline/LAN links with a PIN (stored as SHA-256 hash), download count caps, and automatic expiry cleanup.'],
            ['XSS & Path-Traversal Hardening', 'Uploaded filenames are sanitized, drop IDs are strictly validated hex tokens, and active HTML/SVG/APK payloads are always forced to download instead of executing inline.'],
            ['Receive-Only & Incognito Controls', 'Block outgoing sends or prevent local history logging with one switch inside Settings.'],
          ].map(([title, desc]) => (
            <li key={title} className="flex gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-400">{desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-2xl font-bold tracking-tight">Help, FAQ &amp; Offline Guide</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Everything you need to share files at maximum speed across Android and Web.</p>

        <div className="mt-6 space-y-4">
          {[
            {
              icon: WifiOff,
              q: 'How do I share files locally WITHOUT internet?',
              a: 'Two easy ways: (1) Open the FlashDrop Android app, turn on your Phone Hotspot or connect both devices to the same Wi-Fi, tap "Start Offline Server", and scan the QR code from any phone or laptop browser. (2) Or run the FlashDrop Node.js server on your laptop and open the shown http://192.168.x.x:3000 URL from any device on the same Wi-Fi.',
            },
            {
              icon: Smartphone,
              q: 'How do App ↔ Web, Web ↔ Web, and App ↔ App sharing work?',
              a: 'Web ↔ Web uses direct WebRTC P2P (automatic on the same Wi-Fi or via a 6-digit Room Code across networks). App ↔ Web works both offline (via the Android built-in HTTP QR server) and online (by entering the Web App server URL and Room Code inside the Android app). App ↔ App works by starting the Offline Server on one phone and opening/connecting from the second phone.',
            },
            {
              icon: HardDrive,
              q: 'How do I transfer giant movies or files up to 1 TB without running out of RAM?',
              a: 'On desktop Chrome/Edge, FlashDrop uses the File System Access API to stream received WebRTC chunks directly onto your hard drive — no full-file memory limit! On Local Stream / Android Offline Server mode, both upload and download stream directly to/from disk with HTTP Range support for pause/resume.',
            },
            {
              icon: Zap,
              q: 'How do I get the fastest possible sharing speed?',
              a: 'Use 5 GHz Wi-Fi or a direct Wi-Fi hotspot, choose Direct P2P mode, set Chunk Size to 256 KB or 512 KB in Settings, and turn off SHA-256 hashing for massive multi-GB movies if you want zero CPU overhead.',
            },
            {
              icon: ShieldCheck,
              q: 'Can I send APK files safely?',
              a: 'Yes! FlashDrop sends APKs without modifying or compressing them. On Android, you may need to allow "Install unknown apps" for your browser or file manager to install a received APK. Only install APKs from people you trust.',
            },
          ].map((item) => (
            <details
              key={item.q}
              className="group rounded-2xl border border-slate-200 p-4 open:bg-slate-50 dark:border-slate-800 dark:open:bg-slate-800/40"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-slate-900 dark:text-white">
                <item.icon className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>{item.q}</span>
              </summary>
              <p className="mt-2.5 pl-8 text-sm leading-6 text-slate-600 dark:text-slate-300">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}

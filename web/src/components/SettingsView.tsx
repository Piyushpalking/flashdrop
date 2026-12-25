import {
  Check,
  KeyRound,
  Monitor,
  Moon,
  RotateCcw,
  Server,
  Shield,
  Sun,
  Volume2,
  Zap,
} from 'lucide-react';
import type { AppSettings, DeviceType, ThemePreference, TransferMode } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  themePref: ThemePreference;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onThemeChange: (pref: ThemePreference) => void;
  onReset: () => void;
}

export function SettingsView({
  settings,
  themePref,
  onUpdate,
  onThemeChange,
  onReset,
}: SettingsViewProps) {
  const systemDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tune transfer speed, privacy, encryption, appearance, and server connection.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
        </button>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Appearance</h3>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'system', label: `System (${systemDark ? 'Dark' : 'Light'})`, icon: Monitor },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
            ] as const
          ).map((opt) => {
            const active = themePref === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onThemeChange(opt.id)}
                aria-pressed={active}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <opt.icon className="h-4 w-4" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Device Identity */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Device Identity</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Display Name</span>
            <input
              type="text"
              value={settings.deviceName}
              maxLength={40}
              onChange={(e) => onUpdate({ deviceName: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              placeholder="My Phone / Laptop"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Device Icon</span>
            <select
              value={settings.deviceType}
              onChange={(e) => onUpdate({ deviceType: e.target.value as DeviceType })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="desktop">Desktop PC</option>
              <option value="laptop">Laptop</option>
              <option value="android">Android Phone</option>
              <option value="mobile">Phone</option>
              <option value="tablet">Tablet</option>
              <option value="web">Web Browser</option>
            </select>
          </label>
        </div>
      </section>

      {/* Speed & Engine */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Speed &amp; Transfer Engine</h3>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default Mode</span>
            <select
              value={settings.transferMode}
              onChange={(e) => onUpdate({ transferMode: e.target.value as TransferMode })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="auto">Auto (Direct P2P when peer selected, else Drop Stream)</option>
              <option value="p2p">Direct WebRTC P2P (Fastest / Up to 1 TB)</option>
              <option value="stream">Local Stream / Drop Box (Resume &amp; QR Link)</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">P2P Chunk Size</span>
            <select
              value={settings.chunkSizeKb}
              onChange={(e) =>
                onUpdate({ chunkSizeKb: Number(e.target.value) as 64 | 128 | 256 | 512 })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={64}>64 KB (Safe for older mobile devices)</option>
              <option value={128}>128 KB (Balanced)</option>
              <option value={256}>256 KB (Fastest — Recommended)</option>
              <option value={512}>512 KB (Turbo LAN / Wi-Fi 6)</option>
            </select>
          </label>
        </div>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {(
            [
              {
                key: 'autoAccept',
                title: 'Auto-accept incoming files',
                desc: 'Immediately start receiving files sent to you in the current room/network.',
              },
              {
                key: 'verifyChecksum',
                title: 'Verify SHA-256 checksum',
                desc: 'Confirm byte-perfect integrity on files up to 256 MB (adds minor CPU time).',
              },
              {
                key: 'receiveOnly',
                title: 'Receive-only mode',
                desc: 'Disable outgoing sends while allowing others to send files to this device.',
              },
              {
                key: 'incognito',
                title: 'Incognito mode',
                desc: 'Do not save transfer history on this device.',
              },
              {
                key: 'soundEnabled',
                title: 'Sound notifications',
                desc: 'Play a soft chime when transfers start or finish.',
              },
            ] as const
          ).map((row) => (
            <label
              key={row.key}
              className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
            >
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {row.key === 'soundEnabled' && <Volume2 className="h-3.5 w-3.5 text-slate-400" />}
                  {row.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{row.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings[row.key]}
                onClick={() => onUpdate({ [row.key]: !settings[row.key] })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  settings[row.key] ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                    settings[row.key] ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </label>
          ))}
        </div>
      </section>

      {/* Security & E2EE */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">End-to-End Encryption (Optional Layer)</h3>
        </div>
        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <KeyRound className="h-3.5 w-3.5" /> Extra AES-GCM-256 Passphrase (both devices must match)
          </span>
          <input
            type="password"
            value={settings.e2eePassphrase}
            onChange={(e) => onUpdate({ e2eePassphrase: e.target.value })}
            placeholder="Leave blank to use standard WebRTC DTLS encryption"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
        {settings.e2eePassphrase && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" /> AES-GCM-256 extra encryption active for outgoing and incoming P2P chunks.
          </p>
        )}
      </section>

      {/* Custom Server */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Custom LAN / Signaling Server</h3>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Optional server URL (e.g., http://192.168.43.1:8080 for your Android Offline Server or self-hosted server)
          </span>
          <input
            type="url"
            value={settings.customServerUrl}
            onChange={(e) => onUpdate({ customServerUrl: e.target.value })}
            placeholder="Leave empty to use this site's built-in server"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </section>
    </div>
  );
}

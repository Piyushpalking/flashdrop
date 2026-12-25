import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Github,
  HardDrive,
  History as HistoryIcon,
  Info,
  KeyRound,
  Link2,
  Lock,
  MessageSquareText,
  Pause,
  Play,
  Plus,
  QrCode as QrIcon,
  RefreshCw,
  Search,
  Send,
  Settings as SettingsIcon,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  DropItem,
  FileCategory,
  HistoryEntry,
  PeerInfo,
  ServerInfo,
  SharedTextItem,
  TabId,
  ThemePreference,
  TransferItem,
} from './types';
import {
  ONE_TB_BYTES,
  classifyFile,
  copyToClipboard,
  downloadBlob,
  formatBytes,
  formatEta,
  formatExpiry,
  formatSpeed,
  formatTimeAgo,
  generateRoomCode,
  getApiBase,
  getWsUrl,
  isUrl,
  playChime,
} from './utils';
import {
  applyThemePreference,
  getDefaultSettings,
  loadHistory,
  loadSettings,
  loadThemePreference,
  saveHistory,
  saveSettings,
} from './lib/storage';
import { IncomingOfferMeta, PeerConnectionManager } from './lib/p2p';
import { CATEGORY_LABELS, DeviceIcon, FileCategoryIcon } from './components/FileIcon';
import { QrCode } from './components/QrCode';
import { Modal } from './components/Modal';
import { PreviewModal, PreviewTarget } from './components/PreviewModal';
import { InfoPage } from './components/InfoPages';
import { SettingsView } from './components/SettingsView';

const DEVELOPER_GITHUB = 'https://github.com/piyushpalking';

interface ToastMsg {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'error';
}

interface PendingIncoming {
  meta: IncomingOfferMeta;
  resolve: (decision: { accept: boolean; writable?: FileSystemWritableFileStream }) => void;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference());
  const [tab, setTab] = useState<TabId>('share');
  const [wsConnected, setWsConnected] = useState(false);
  const [myPeerId, setMyPeerId] = useState('');
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('room');
    return fromUrl ? fromUrl.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
  });
  const [roomInput, setRoomInput] = useState('');
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [drops, setDrops] = useState<DropItem[]>([]);
  const [texts, setTexts] = useState<SharedTextItem[]>([]);
  const [textDraft, setTextDraft] = useState('');
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [dragActive, setDragActive] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  // Filters & search
  const [dropCategory, setDropCategory] = useState<FileCategory>('all');
  const [dropSearch, setDropSearch] = useState('');
  const [historyCategory, setHistoryCategory] = useState<FileCategory>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState<'newest' | 'largest' | 'name'>('newest');

  // Modals
  const [qrModal, setQrModal] = useState<{ title: string; subtitle?: string; url: string } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [pinPrompt, setPinPrompt] = useState<{ drop: DropItem; inline: boolean } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pendingIncoming, setPendingIncoming] = useState<PendingIncoming | null>(null);
  const [sendTargetPeer, setSendTargetPeer] = useState<PeerInfo | null>(null);

  // Drop Box upload options
  const [dropTtl, setDropTtl] = useState(settings.dropTtlSec);
  const [dropMaxDl, setDropMaxDl] = useState(settings.dropMaxDownloads);
  const [dropPin, setDropPin] = useState(settings.dropPin);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const p2pRef = useRef<PeerConnectionManager | null>(null);
  const settingsRef = useRef(settings);
  const roomRef = useRef(roomCode);
  const peersRef = useRef(peers);
  const activeUploadXhrs = useRef<Map<string, XMLHttpRequest>>(new Map());
  const dragDepthRef = useRef(0);

  settingsRef.current = settings;
  roomRef.current = roomCode;
  peersRef.current = peers;

  const apiBase = useMemo(() => getApiBase(settings.customServerUrl), [settings.customServerUrl]);

  const toast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleThemeChange = useCallback((pref: ThemePreference) => {
    setThemePref(pref);
    applyThemePreference(pref);
  }, []);

  // Keep theme synced across tabs & OS changes
  useEffect(() => {
    applyThemePreference(themePref);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => {
      if (themePref === 'system') applyThemePreference('system');
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const next = loadThemePreference();
        setThemePref(next);
        applyThemePreference(next);
      }
    };
    mq.addEventListener('change', onMq);
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('storage', onStorage);
    };
  }, [themePref]);

  const addHistory = useCallback((entry: HistoryEntry) => {
    if (settingsRef.current.incognito) return;
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 200);
      saveHistory(next);
      return next;
    });
  }, []);

  const upsertTransfer = useCallback((item: TransferItem) => {
    setTransfers((prev) => {
      const idx = prev.findIndex((t) => t.id === item.id);
      if (idx === -1) return [item, ...prev];
      const copy = [...prev];
      copy[idx] = item;
      return copy;
    });
  }, []);

  // Fetch server info & drops
  const fetchInfo = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/info`);
      if (res.ok) setServerInfo(await res.json());
    } catch {
      // Offline or remote unreachable
    }
  }, [apiBase]);

  const fetchDrops = useCallback(async () => {
    try {
      const q = roomRef.current ? `?room=${encodeURIComponent(roomRef.current)}` : '';
      const res = await fetch(`${apiBase}/api/drops${q}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.drops)) setDrops(data.drops);
      }
    } catch {
      // Ignore network errors while offline
    }
  }, [apiBase]);

  const fetchTexts = useCallback(async () => {
    try {
      const q = roomRef.current ? `?room=${encodeURIComponent(roomRef.current)}` : '';
      const res = await fetch(`${apiBase}/api/texts${q}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.texts)) setTexts(data.texts);
      }
    } catch {
      // Ignore
    }
  }, [apiBase]);

  useEffect(() => {
    fetchInfo();
    fetchDrops();
    fetchTexts();
    const timer = window.setInterval(() => {
      fetchInfo();
      fetchDrops();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [fetchInfo, fetchDrops, fetchTexts]);

  // Setup P2P manager & WebSocket signaling
  useEffect(() => {
    const manager = new PeerConnectionManager(
      (toPeerId, signal) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'signal', to: toPeerId, signal }));
        }
      },
      {
        onUpdate: (item) => {
          upsertTransfer(item);
          if (item.status === 'failed' || item.status === 'cancelled') {
            addHistory({
              id: item.id,
              fileName: item.fileName,
              fileSize: item.fileSize,
              mimeType: item.mimeType,
              category: item.category,
              direction: item.direction,
              method: item.method,
              peerName: item.peerName,
              status: item.status,
              avgSpeedBps: item.speedBps,
              encrypted: item.encrypted,
              sha256: item.sha256,
              timestamp: Date.now(),
            });
            if (item.error) toast(item.error, 'error');
          }
        },
        onComplete: (item, blob) => {
          upsertTransfer(item);
          addHistory({
            id: item.id,
            fileName: item.fileName,
            fileSize: item.fileSize,
            mimeType: item.mimeType,
            category: item.category,
            direction: item.direction,
            method: item.method,
            peerName: item.peerName,
            status: 'completed',
            avgSpeedBps: item.speedBps,
            encrypted: item.encrypted,
            sha256: item.sha256,
            timestamp: Date.now(),
          });
          if (settingsRef.current.soundEnabled) playChime(item.direction === 'receive' ? 'receive' : 'done');
          if (item.direction === 'receive' && blob && !item.savedToDisk) {
            downloadBlob(blob, item.fileName);
            toast(`Received ${item.fileName} (${formatSpeed(item.speedBps)})`, 'success');
          } else if (item.direction === 'receive' && item.savedToDisk) {
            toast(`Saved ${item.fileName} straight to disk!`, 'success');
          } else {
            toast(`Sent ${item.fileName} (${formatSpeed(item.speedBps)})`, 'success');
          }
        },
        onIncomingRequest: async (meta) => {
          if (settingsRef.current.autoAccept && meta.fileSize <= 250 * 1024 * 1024) {
            return { accept: true };
          }
          return new Promise((resolve) => {
            setPendingIncoming({ meta, resolve });
          });
        },
        onDirectText: (peerId, text) => {
          const peer = peersRef.current.find((p) => p.id === peerId);
          setTexts((prev) => [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              text,
              senderName: peer?.name || 'Nearby Peer',
              roomCode: roomRef.current || null,
              createdAt: Date.now(),
              direction: 'received',
            },
            ...prev,
          ]);
          if (settingsRef.current.soundEnabled) playChime('receive');
          toast('New text message received via P2P', 'info');
        },
        getPassphrase: () => settingsRef.current.e2eePassphrase.trim(),
        getChunkSizeKb: () => settingsRef.current.chunkSizeKb,
        shouldVerifyChecksum: () => settingsRef.current.verifyChecksum,
      }
    );
    p2pRef.current = manager;

    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(getWsUrl(settingsRef.current.customServerUrl));
      } catch {
        setWsConnected(false);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'hello',
            name: settingsRef.current.deviceName,
            deviceType: settingsRef.current.deviceType,
            platform: 'Web',
            receiveOnly: settingsRef.current.receiveOnly,
            roomCode: roomRef.current || null,
          })
        );
      };

      ws.onmessage = (e) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          setMyPeerId(String(msg.id || ''));
        } else if (msg.type === 'peers' && Array.isArray(msg.peers)) {
          setPeers(msg.peers as PeerInfo[]);
        } else if (msg.type === 'signal' && msg.from && msg.signal) {
          manager
            .handleSignal(
              String(msg.from),
              String(msg.fromName || 'Peer'),
              msg.signal as Record<string, unknown>
            )
            .catch(() => undefined);
        } else if (msg.type === 'drops-updated') {
          fetchDrops();
        } else if (msg.type === 'clipboard-text' && msg.item) {
          const item = msg.item as SharedTextItem;
          setTexts((prev) => (prev.some((t) => t.id === item.id) ? prev : [item, ...prev]));
        } else if (msg.type === 'direct-text' && typeof msg.text === 'string') {
          setTexts((prev) => [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              text: String(msg.text),
              senderName: String(msg.fromName || 'Peer'),
              roomCode: roomRef.current || null,
              createdAt: Date.now(),
              direction: 'received',
            },
            ...prev,
          ]);
          toast(`Message from ${String(msg.fromName || 'Peer')}`, 'info');
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      manager.dispose();
    };
  }, [settings.customServerUrl, addHistory, fetchDrops, toast, upsertTransfer]);

  // Push identity/settings updates to signaling server
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'peer-update',
          name: settings.deviceName,
          deviceType: settings.deviceType,
          receiveOnly: settings.receiveOnly,
          roomCode: roomCode || null,
        })
      );
    }
  }, [settings.deviceName, settings.deviceType, settings.receiveOnly, roomCode]);

  // Upload file to Local Stream / Drop Box (zero-RAM streaming via XHR with live speed + cancel)
  const uploadToDropBox = useCallback(
    async (file: File) => {
      if (settingsRef.current.receiveOnly) {
        toast('Receive-only mode is enabled. Disable it in Settings to send files.', 'error');
        return;
      }
      if (file.size > ONE_TB_BYTES) {
        toast('File exceeds 1 TB transfer limit.', 'error');
        return;
      }
      const id = `drop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const item: TransferItem = {
        id,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        category: classifyFile(file.name, file.type),
        direction: 'send',
        method: 'Local Stream',
        peerName: roomCode ? `Room ${roomCode}` : 'Local Drop Box',
        progress: 0,
        bytesTransferred: 0,
        speedBps: 0,
        etaSec: null,
        status: 'active',
        startedAt: Date.now(),
      };
      upsertTransfer(item);

      const xhr = new XMLHttpRequest();
      activeUploadXhrs.current.set(id, xhr);
      xhr.open('POST', `${apiBase}/api/drop`, true);
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-File-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-File-Size', String(file.size));
      xhr.setRequestHeader('X-Sender-Name', settingsRef.current.deviceName);
      xhr.setRequestHeader('X-Drop-TTL', String(dropTtl));
      xhr.setRequestHeader('X-Drop-Max-Downloads', String(dropMaxDl));
      if (dropPin.trim()) xhr.setRequestHeader('X-Drop-Pin', dropPin.trim());
      if (roomCode) xhr.setRequestHeader('X-Room-Code', roomCode);

      let lastBytes = 0;
      let lastTime = Date.now();

      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const now = Date.now();
        const dt = (now - lastTime) / 1000;
        const speed = dt >= 0.15 ? (e.loaded - lastBytes) / dt : item.speedBps;
        if (dt >= 0.15) {
          lastBytes = e.loaded;
          lastTime = now;
        }
        const remaining = Math.max(0, e.total - e.loaded);
        upsertTransfer({
          ...item,
          bytesTransferred: e.loaded,
          progress: e.total > 0 ? Math.min(99, (e.loaded / e.total) * 100) : 0,
          speedBps: speed || 0,
          etaSec: speed > 0 ? remaining / speed : null,
          status: 'active',
        });
      };

      xhr.onload = () => {
        activeUploadXhrs.current.delete(id);
        if (xhr.status >= 200 && xhr.status < 300) {
          let parsed: { drop?: DropItem; downloadUrl?: string } = {};
          try {
            parsed = JSON.parse(xhr.responseText);
          } catch {
            // Ignore
          }
          const elapsed = Math.max(0.05, (Date.now() - item.startedAt) / 1000);
          const avgSpeed = file.size / elapsed;
          const completed: TransferItem = {
            ...item,
            progress: 100,
            bytesTransferred: file.size,
            speedBps: avgSpeed,
            etaSec: 0,
            status: 'completed',
            completedAt: Date.now(),
            dropId: parsed.drop?.id,
            sha256: parsed.drop?.sha256,
            downloadUrl: parsed.downloadUrl ? `${apiBase}${parsed.downloadUrl}` : undefined,
          };
          upsertTransfer(completed);
          addHistory({
            id: completed.id,
            fileName: completed.fileName,
            fileSize: completed.fileSize,
            mimeType: completed.mimeType,
            category: completed.category,
            direction: 'send',
            method: 'Local Stream',
            peerName: completed.peerName,
            status: 'completed',
            avgSpeedBps: avgSpeed,
            sha256: completed.sha256,
            timestamp: Date.now(),
            dropId: completed.dropId,
          });
          fetchDrops();
          fetchInfo();
          if (settingsRef.current.soundEnabled) playChime('done');
          toast(`Uploaded ${file.name} — ready to share!`, 'success');
        } else {
          let errMsg = `Upload failed (${xhr.status})`;
          try {
            const j = JSON.parse(xhr.responseText);
            if (j.error) errMsg = j.error;
          } catch {
            // Ignore
          }
          upsertTransfer({ ...item, status: 'failed', error: errMsg, completedAt: Date.now() });
          toast(errMsg, 'error');
        }
      };

      xhr.onerror = () => {
        activeUploadXhrs.current.delete(id);
        upsertTransfer({
          ...item,
          status: 'failed',
          error: 'Network error while streaming file.',
          completedAt: Date.now(),
        });
        toast(`Failed to upload ${file.name}`, 'error');
      };

      xhr.onabort = () => {
        activeUploadXhrs.current.delete(id);
        upsertTransfer({ ...item, status: 'cancelled', completedAt: Date.now() });
      };

      xhr.send(file);
    },
    [apiBase, dropMaxDl, dropPin, dropTtl, roomCode, addHistory, fetchDrops, fetchInfo, toast, upsertTransfer]
  );

  // Send one or more files intelligently (P2P to selected peer or Local Stream Drop Box)
  const handleFilesSelected = useCallback(
    async (files: FileList | File[], explicitPeer?: PeerInfo | null) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      if (settingsRef.current.receiveOnly) {
        toast('Receive-only mode is ON. Turn it off in Settings to send files.', 'error');
        return;
      }

      const target =
        explicitPeer !== undefined
          ? explicitPeer
          : selectedPeerId
          ? peers.find((p) => p.id === selectedPeerId) || null
          : null;

      const useP2p =
        Boolean(target) &&
        settingsRef.current.transferMode !== 'stream' &&
        Boolean(p2pRef.current);

      if (settingsRef.current.transferMode === 'p2p' && !target) {
        toast('Select a nearby device or join a room first — or switch mode to Local Stream.', 'error');
        return;
      }

      if (settingsRef.current.soundEnabled) playChime('send');

      for (const file of list) {
        if (useP2p && target && p2pRef.current) {
          p2pRef.current.sendFile(target.id, target.name, file);
        } else {
          uploadToDropBox(file);
        }
      }
    },
    [peers, selectedPeerId, toast, uploadToDropBox]
  );

  // Global drag-and-drop & paste support
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragActive(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      handleFilesSelected(e.dataTransfer.files);
    };
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        handleFilesSelected(files);
        toast(`Sending ${files.length} pasted file(s)`, 'info');
      }
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [handleFilesSelected, toast]);

  // Room controls
  const joinRoom = (code: string) => {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    setRoomCode(clean);
    setRoomInput('');
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'join-room', roomCode: clean || null }));
    }
    const url = new URL(window.location.href);
    if (clean) url.searchParams.set('room', clean);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    if (clean) toast(`Joined room ${clean}`, 'success');
    fetchDrops();
    fetchTexts();
  };

  const shareUrl = useMemo(() => {
    const base = apiBase || window.location.origin;
    return roomCode ? `${base}/?room=${encodeURIComponent(roomCode)}` : base;
  }, [apiBase, roomCode]);

  const offlineLanUrl = useMemo(() => {
    if (serverInfo?.localAddresses?.length) return serverInfo.localAddresses[0].url;
    return window.location.origin;
  }, [serverInfo]);

  const handleSendText = async () => {
    const trimmed = textDraft.trim();
    if (!trimmed) return;
    setTextDraft('');

    const target = selectedPeerId ? peers.find((p) => p.id === selectedPeerId) : null;
    if (target && p2pRef.current) {
      const sentP2p = await p2pRef.current.sendDirectText(target.id, trimmed);
      if (sentP2p) {
        setTexts((prev) => [
          {
            id: `${Date.now()}`,
            text: trimmed,
            senderName: settings.deviceName,
            roomCode: roomCode || null,
            createdAt: Date.now(),
            direction: 'sent',
          },
          ...prev,
        ]);
        toast(`Sent text directly to ${target.name}`, 'success');
        return;
      }
    }

    try {
      const res = await fetch(`${apiBase}/api/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          senderName: settings.deviceName,
          roomCode: roomCode || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.item) {
          setTexts((prev) => (prev.some((t) => t.id === data.item.id) ? prev : [data.item, ...prev]));
        }
        toast('Text shared!', 'success');
      } else {
        toast('Failed to share text', 'error');
      }
    } catch {
      toast('Server unreachable — select a P2P peer or check connection.', 'error');
    }
  };

  const handleDropAction = (drop: DropItem, inline: boolean, pin = '') => {
    if (drop.hasPin && !pin) {
      setPinInput('');
      setPinPrompt({ drop, inline });
      return;
    }
    const qs = new URLSearchParams();
    if (inline) {
      qs.set('inline', '1');
      qs.set('preview', '1');
    }
    if (pin) qs.set('pin', pin);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    const url = `${apiBase}/api/drop/${drop.id}${query}`;

    if (inline) {
      const dlQs = new URLSearchParams();
      if (pin) dlQs.set('pin', pin);
      setPreviewTarget({
        name: drop.name,
        mimeType: drop.mimeType,
        size: drop.size,
        category: drop.category,
        url,
        downloadUrl: `${apiBase}/api/drop/${drop.id}${dlQs.toString() ? `?${dlQs.toString()}` : ''}`,
        sha256: drop.sha256,
      });
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = drop.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      addHistory({
        id: `dl-${drop.id}-${Date.now()}`,
        fileName: drop.name,
        fileSize: drop.size,
        mimeType: drop.mimeType,
        category: drop.category,
        direction: 'receive',
        method: 'Local Stream',
        peerName: drop.senderName,
        status: 'completed',
        avgSpeedBps: 0,
        sha256: drop.sha256,
        timestamp: Date.now(),
        dropId: drop.id,
      });
      setTimeout(fetchDrops, 1500);
    }
  };

  const handleDeleteDrop = async (id: string) => {
    try {
      const res = await fetch(`${apiBase}/api/drop/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setDrops((prev) => prev.filter((d) => d.id !== id));
        toast('File deleted from drop box', 'info');
        fetchInfo();
      }
    } catch {
      toast('Could not delete file', 'error');
    }
  };

  const exportHistory = (format: 'json' | 'csv') => {
    if (history.length === 0) {
      toast('No transfer history to export.', 'info');
      return;
    }
    if (format === 'json') {
      downloadBlob(
        new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' }),
        'flashdrop-history.json'
      );
    } else {
      const header = 'Name,SizeBytes,Category,Direction,Method,Peer,Status,Timestamp\n';
      const rows = history
        .map((h) =>
          [
            `"${h.fileName.replace(/"/g, '""')}"`,
            h.fileSize,
            h.category,
            h.direction,
            `"${h.method}"`,
            `"${h.peerName.replace(/"/g, '""')}"`,
            h.status,
            new Date(h.timestamp).toISOString(),
          ].join(',')
        )
        .join('\n');
      downloadBlob(new Blob([header + rows], { type: 'text/csv' }), 'flashdrop-history.csv');
    }
    toast(`Exported history as ${format.toUpperCase()}`, 'success');
  };

  const filteredDrops = useMemo(() => {
    return drops.filter((d) => {
      if (dropCategory !== 'all' && d.category !== dropCategory) return false;
      if (dropSearch.trim() && !d.name.toLowerCase().includes(dropSearch.trim().toLowerCase())) return false;
      return true;
    });
  }, [drops, dropCategory, dropSearch]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = history.filter((h) => {
      if (historyCategory !== 'all' && h.category !== historyCategory) return false;
      if (q && !h.fileName.toLowerCase().includes(q) && !h.peerName.toLowerCase().includes(q)) return false;
      return true;
    });
    if (historySort === 'largest') return [...list].sort((a, b) => b.fileSize - a.fileSize);
    if (historySort === 'name') return [...list].sort((a, b) => a.fileName.localeCompare(b.fileName));
    return list;
  }, [history, historyCategory, historySearch, historySort]);

  const totalTransferredBytes = useMemo(
    () => history.filter((h) => h.status === 'completed').reduce((sum, h) => sum + h.fileSize, 0),
    [history]
  );

  const acceptIncoming = async (streamToDisk: boolean) => {
    if (!pendingIncoming) return;
    const { meta, resolve } = pendingIncoming;
    setPendingIncoming(null);
    let writable: FileSystemWritableFileStream | undefined;
    if (streamToDisk && 'showSaveFilePicker' in window) {
      try {
        const picker = (
          window as unknown as {
            showSaveFilePicker: (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>;
          }
        ).showSaveFilePicker;
        const handle = await picker({ suggestedName: meta.fileName });
        writable = await handle.createWritable();
      } catch {
        toast('Save picker cancelled — transfer declined.', 'info');
        resolve({ accept: false });
        return;
      }
    }
    resolve({ accept: true, writable });
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof Zap; badge?: number }> = [
    { id: 'share', label: 'Share', icon: Zap, badge: peers.length || undefined },
    { id: 'drops', label: 'Drop Box', icon: HardDrive, badge: drops.length || undefined },
    { id: 'text', label: 'Text', icon: MessageSquareText },
    { id: 'history', label: 'History', icon: HistoryIcon },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  const activeTransfers = transfers.filter((t) => t.status === 'active' || t.status === 'pending' || t.status === 'paused');

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Hidden File & Folder Pickers (accepts ANY file type) */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleFilesSelected(e.target.files, sendTargetPeer ?? undefined);
            setSendTargetPeer(null);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleFilesSelected(e.target.files, sendTargetPeer ?? undefined);
            setSendTargetPeer(null);
            e.target.value = '';
          }
        }}
      />

      {/* Fullscreen Drag & Drop Overlay */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-indigo-600/20 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-indigo-500 bg-white/95 px-12 py-10 shadow-2xl dark:bg-slate-900/95">
            <Upload className="h-12 w-12 text-indigo-600 dark:text-indigo-400" />
            <p className="text-xl font-bold">Drop any file to send instantly</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">PDF, Video, Movie, APK, Excel, Image, ZIP, anything up to 1 TB</p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setTab('share')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-sm shadow-indigo-500/30">
              <Zap className="h-5 w-5 fill-current" />
            </span>
            <div>
              <span className="block text-base leading-tight font-bold tracking-tight">FlashDrop</span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block dark:text-slate-400">
                1 TB Direct &amp; Offline Sharing
              </span>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white'
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="ml-0.5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Connection status + QR */}
          <div className="flex items-center gap-2">
            <span
              title={wsConnected ? `Connected as ${settings.deviceName}` : 'Offline / reconnecting'}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                wsConnected
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{wsConnected ? 'Ready' : 'Offline'}</span>
            </span>
            <button
              type="button"
              onClick={() =>
                setQrModal({
                  title: 'Connect Any Phone or Laptop',
                  subtitle: roomCode
                    ? `Scan to join Room ${roomCode} (App ↔ Web / Web ↔ Web)`
                    : 'Scan to open FlashDrop on the same Wi-Fi without internet',
                  url: roomCode ? shareUrl : offlineLanUrl,
                })
              }
              aria-label="Show QR code"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <QrIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-12">
        {settings.receiveOnly && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Receive-only mode is active. Outgoing transfers are disabled.
            </span>
            <button
              type="button"
              onClick={() => updateSettings({ receiveOnly: false })}
              className="rounded-lg bg-amber-200/70 px-2.5 py-1 text-xs font-semibold hover:bg-amber-200 dark:bg-amber-900 dark:hover:bg-amber-800"
            >
              Turn off
            </button>
          </div>
        )}

        {/* SHARE TAB */}
        {tab === 'share' && (
          <div className="space-y-6">
            {/* Hero Drop Zone + Quick Actions */}
            <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
              <section className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                      <Zap className="h-3 w-3" /> Max Speed • Direct P2P
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                      <HardDrive className="h-3 w-3" /> Up to 1 TB Stream
                    </span>
                    {settings.e2eePassphrase && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        <Lock className="h-3 w-3" /> AES-GCM-256
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    Share any file, anywhere.
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    PDFs, images, text, Excel, APKs, videos, full movies, or entire folders — app↔web, web↔web, and offline on local Wi-Fi.
                  </p>
                </div>

                {/* Primary Drop Target */}
                <button
                  type="button"
                  onClick={() => {
                    setSendTargetPeer(null);
                    fileInputRef.current?.click();
                  }}
                  className="group mt-6 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center transition hover:border-indigo-500 hover:bg-indigo-50/40 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-indigo-400 dark:hover:bg-indigo-950/30"
                >
                  <span className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/25 transition group-hover:scale-105">
                    <Plus className="h-7 w-7" />
                  </span>
                  <span className="text-base font-semibold">
                    {selectedPeerId
                      ? `Send to ${peers.find((p) => p.id === selectedPeerId)?.name || 'selected device'}`
                      : 'Choose files or drag & drop here'}
                  </span>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    No file-type restriction • Paste with Ctrl+V •{' '}
                    {selectedPeerId && settings.transferMode !== 'stream'
                      ? 'Direct WebRTC P2P'
                      : 'Streams to Local Drop Box'}
                  </span>
                </button>

                {/* Action strip */}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSendTargetPeer(null);
                      folderInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <FolderOpen className="h-4 w-4 text-amber-500" /> Send Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('text')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <MessageSquareText className="h-4 w-4 text-sky-500" /> Send Text / Link
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQrModal({
                        title: 'Offline Local Wi-Fi Sharing',
                        subtitle: 'Connect both devices to the same Wi-Fi or Hotspot (no internet needed) and open this URL.',
                        url: offlineLanUrl,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <WifiOff className="h-4 w-4 text-emerald-500" /> Offline Hotspot QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('help')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Smartphone className="h-4 w-4 text-indigo-500" /> Android App Guide
                  </button>
                </div>
              </section>

              {/* Right Panel: Room Code & Offline URL */}
              <section className="flex flex-col gap-4">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Room Code (App ↔ Web)</h2>
                    {roomCode ? (
                      <button
                        type="button"
                        onClick={() => joinRoom('')}
                        className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Leave
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => joinRoom(generateRoomCode())}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        <Plus className="h-3.5 w-3.5" /> Create Room
                      </button>
                    )}
                  </div>

                  {roomCode ? (
                    <div className="mt-3 space-y-3">
                      <div className="flex items-center justify-between rounded-2xl bg-indigo-50 px-4 py-3 dark:bg-indigo-950/60">
                        <div>
                          <span className="block text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                            Active Room
                          </span>
                          <span className="font-mono text-2xl font-bold tracking-[0.2em] text-indigo-900 dark:text-white">
                            {roomCode}
                          </span>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              copyToClipboard(roomCode).then(() => toast('Room code copied!', 'success'));
                            }}
                            aria-label="Copy room code"
                            className="rounded-xl p-2 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQrModal({
                                title: `Join Room ${roomCode}`,
                                subtitle: 'Scan from another phone, tablet, or FlashDrop Android app.',
                                url: shareUrl,
                              })
                            }
                            aria-label="Room QR code"
                            className="rounded-xl p-2 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900"
                          >
                            <QrIcon className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(shareUrl).then(() => toast('Share link copied!', 'success'))}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Link2 className="h-3.5 w-3.5" /> Copy Room Invite Link
                      </button>
                    </div>
                  ) : (
                    <form
                      className="mt-3 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (roomInput.trim()) joinRoom(roomInput);
                      }}
                    >
                      <input
                        type="text"
                        value={roomInput}
                        onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                        placeholder="Enter 6-digit code"
                        maxLength={12}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase tracking-wider outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="submit"
                        className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                      >
                        Join
                      </button>
                    </form>
                  )}
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    Your device name: <strong className="text-slate-700 dark:text-slate-200">{settings.deviceName}</strong>
                    {myPeerId && <span className="ml-1 opacity-70">({myPeerId.slice(0, 4).toUpperCase()})</span>}
                  </p>
                </div>

                {/* Storage & Local Offline URL card */}
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Local Wi-Fi URL</h2>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      NO INTERNET
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800">
                    <code className="min-w-0 flex-1 truncate text-xs font-medium">{offlineLanUrl}</code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(offlineLanUrl).then(() => toast('Local URL copied!', 'success'))}
                      aria-label="Copy local URL"
                      className="rounded-lg p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Direct Stream Limit</span>
                      <span className="font-semibold">1 TB (1,024 GB)</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-500 transition-all"
                        style={{
                          width: `${Math.max(
                            3,
                            Math.min(100, ((serverInfo?.usedDropBytes || 0) / ONE_TB_BYTES) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Drop Box using {formatBytes(serverInfo?.usedDropBytes || 0)}
                      {serverInfo?.disk ? ` • ${formatBytes(serverInfo.disk.freeBytes)} free on host disk` : ''}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* Active Transfer Queue */}
            {transfers.length > 0 && (
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">
                    Transfers {activeTransfers.length > 0 ? `(${activeTransfers.length} active)` : ''}
                  </h2>
                  {activeTransfers.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setTransfers([])}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      Clear finished
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {transfers.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex items-start gap-3">
                        <FileCategoryIcon category={t.category} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="truncate text-sm font-semibold">{t.fileName}</p>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {t.method}
                              </span>
                              {t.encrypted && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  <Lock className="h-2.5 w-2.5" /> E2EE
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              {t.direction === 'send' ? (
                                <ArrowUpRight className="h-3 w-3 text-indigo-500" />
                              ) : (
                                <ArrowDownLeft className="h-3 w-3 text-emerald-500" />
                              )}
                              {t.peerName}
                            </span>
                            <span>•</span>
                            <span>
                              {formatBytes(t.bytesTransferred)} / {formatBytes(t.fileSize)}
                            </span>
                            {t.status === 'active' && (
                              <>
                                <span>•</span>
                                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                  {formatSpeed(t.speedBps)}
                                </span>
                                <span>• ETA {formatEta(t.etaSec)}</span>
                              </>
                            )}
                            {t.status === 'completed' && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" /> Done ({formatSpeed(t.speedBps)})
                                </span>
                              </>
                            )}
                            {t.status === 'failed' && (
                              <span className="font-medium text-rose-600 dark:text-rose-400">
                                • {t.error || 'Failed'}
                              </span>
                            )}
                            {t.status === 'cancelled' && (
                              <span className="font-medium text-slate-500">• Cancelled</span>
                            )}
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${
                                t.status === 'failed'
                                  ? 'bg-rose-500'
                                  : t.status === 'completed'
                                  ? 'bg-emerald-500'
                                  : t.status === 'paused'
                                  ? 'bg-amber-500'
                                  : 'bg-indigo-600'
                              }`}
                              style={{ width: `${Math.round(t.progress)}%` }}
                            />
                          </div>
                        </div>

                        {/* Transfer controls */}
                        <div className="flex shrink-0 items-center gap-1">
                          {t.method === 'WebRTC P2P' && t.direction === 'send' && t.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => p2pRef.current?.pauseSend(t.id)}
                              aria-label="Pause transfer"
                              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Pause className="h-4 w-4" />
                            </button>
                          )}
                          {t.method === 'WebRTC P2P' && t.direction === 'send' && t.status === 'paused' && (
                            <button
                              type="button"
                              onClick={() => p2pRef.current?.resumeSend(t.id)}
                              aria-label="Resume transfer"
                              className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-400 dark:hover:bg-indigo-950"
                            >
                              <Play className="h-4 w-4" />
                            </button>
                          )}
                          {(t.status === 'active' || t.status === 'pending' || t.status === 'paused') && (
                            <button
                              type="button"
                              onClick={() => {
                                if (t.method === 'Local Stream') {
                                  activeUploadXhrs.current.get(t.id)?.abort();
                                } else {
                                  const peer = peers.find((p) => p.name === t.peerName);
                                  if (peer) p2pRef.current?.cancelSend(peer.id, t.id);
                                }
                              }}
                              aria-label="Cancel transfer"
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-950"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                          {t.status === 'completed' && t.blobUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewTarget({
                                  name: t.fileName,
                                  mimeType: t.mimeType,
                                  size: t.fileSize,
                                  category: t.category,
                                  url: t.blobUrl!,
                                  downloadUrl: t.blobUrl!,
                                  sha256: t.sha256,
                                })
                              }
                              aria-label="Preview received file"
                              className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-400 dark:hover:bg-indigo-950"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                          {t.status === 'completed' && t.downloadUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setQrModal({
                                  title: t.fileName,
                                  subtitle: 'Scan on any phone or tablet to download directly.',
                                  url: t.downloadUrl!,
                                })
                              }
                              aria-label="Show download QR code"
                              className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-400 dark:hover:bg-indigo-950"
                            >
                              <QrIcon className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Nearby Devices Radar */}
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">Nearby Devices Radar</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {roomCode
                      ? `Showing devices on your Wi-Fi and in Room ${roomCode}`
                      : 'Open FlashDrop on another phone, laptop, or browser on the same Wi-Fi — it appears instantly.'}
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {peers.length} device{peers.length === 1 ? '' : 's'} discovered
                </span>
              </div>

              {peers.length === 0 ? (
                <div className="relative flex flex-col items-center justify-center overflow-hidden py-12 text-center">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <span className="animate-radar absolute inset-0 rounded-full border border-indigo-500/40" />
                    <span className="animate-radar-delay-1 absolute inset-0 rounded-full border border-sky-500/40" />
                    <span className="animate-radar-delay-2 absolute inset-0 rounded-full border border-indigo-400/30" />
                    <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-500/30">
                      <Wifi className="h-6 w-6" />
                    </span>
                  </div>
                  <p className="mt-4 text-sm font-semibold">Scanning for nearby devices…</p>
                  <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                    Open this page on a second tab, phone, or laptop — or drop a file above to create a shareable QR Drop Link immediately.
                  </p>
                </div>
              ) : (
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {peers.map((peer) => {
                    const selected = selectedPeerId === peer.id;
                    return (
                      <div
                        key={peer.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/40'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPeerId(selected ? null : peer.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            <DeviceIcon type={peer.deviceType} className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{peer.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {peer.platform} • {peer.sameRoom ? 'Same Room' : 'Same Wi-Fi'}
                              {peer.receiveOnly ? ' • Receive-only' : ''}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSendTargetPeer(peer);
                            fileInputRef.current?.click();
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                        >
                          <Send className="h-3.5 w-3.5" /> Send
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* DROP BOX TAB (Local Streaming / Link & QR Share) */}
        {tab === 'drops' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Local Drop Box</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Stream any file straight to host disk with resume support, QR link, expiry timer, and optional PIN lock.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchDrops}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>

            {/* Upload Options Card */}
            <div className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Auto-Expiry</span>
                <select
                  value={dropTtl}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDropTtl(v);
                    updateSettings({ dropTtlSec: v });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={600}>10 minutes</option>
                  <option value={3600}>1 hour</option>
                  <option value={86400}>24 hours</option>
                  <option value={0}>Keep until deleted</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Download Limit</span>
                <select
                  value={dropMaxDl}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDropMaxDl(v);
                    updateSettings({ dropMaxDownloads: v });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={0}>Unlimited</option>
                  <option value={1}>Self-destruct after 1 download</option>
                  <option value={5}>Max 5 downloads</option>
                  <option value={25}>Max 25 downloads</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <KeyRound className="h-3 w-3" /> Optional PIN
                </span>
                <input
                  type="text"
                  value={dropPin}
                  maxLength={12}
                  onChange={(e) => {
                    setDropPin(e.target.value);
                    updateSettings({ dropPin: e.target.value });
                  }}
                  placeholder="No PIN"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    setSendTargetPeer(null);
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  <Upload className="h-4 w-4" /> Upload File
                </button>
              </div>
            </div>

            {/* Filter & Search */}
            <div className="space-y-3">
              <div className="relative max-w-sm">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={dropSearch}
                  onChange={(e) => setDropSearch(e.target.value)}
                  placeholder="Search shared files…"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CATEGORY_LABELS) as FileCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDropCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      dropCategory === cat
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-300/70 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            {/* Drops List */}
            {filteredDrops.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
                <HardDrive className="mx-auto h-10 w-10 text-slate-400" />
                <p className="mt-3 text-sm font-semibold">No files in the Drop Box yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Upload any movie, APK, PDF, Excel, or image above to get a shareable link &amp; QR code.
                </p>
              </div>
            ) : (
              <div className="grid gap-3">
                {filteredDrops.map((d) => {
                  const fullUrl = `${apiBase || window.location.origin}/api/drop/${d.id}`;
                  return (
                    <div
                      key={d.id}
                      className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <FileCategoryIcon category={d.category} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                            <span className="truncate">{d.name}</span>
                            {d.hasPin && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="PIN protected" />}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>{formatBytes(d.size)}</span>
                            <span>•</span>
                            <span>{d.senderName}</span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {formatExpiry(d.expiresAt)}
                            </span>
                            <span>•</span>
                            <span>
                              {d.downloads}
                              {d.maxDownloads > 0 ? `/${d.maxDownloads}` : ''} downloads
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDropAction(d, true)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDropAction(d, false)}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setQrModal({
                              title: d.name,
                              subtitle: `${formatBytes(d.size)}${d.hasPin ? ' • PIN protected' : ''}`,
                              url: fullUrl,
                            })
                          }
                          aria-label="QR code"
                          className="rounded-xl border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <QrIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(fullUrl).then(() => toast('Download link copied!', 'success'))}
                          aria-label="Copy link"
                          className="rounded-xl border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDrop(d.id)}
                          aria-label="Delete file"
                          className="rounded-xl border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TEXT & LINKS TAB */}
        {tab === 'text' && (
          <div className="mx-auto max-w-3xl space-y-5">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Instant Text &amp; Links</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Share notes, URLs, passwords, or code snippets instantly between phones and computers.
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <textarea
                rows={4}
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
                placeholder="Type or paste text, a link, or code snippet here…"
                className="w-full resize-y rounded-2xl border border-slate-300 bg-slate-50 p-3.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedPeerId
                    ? `Sending directly to ${peers.find((p) => p.id === selectedPeerId)?.name || 'Peer'}`
                    : roomCode
                    ? `Sharing to Room ${roomCode}`
                    : 'Sharing to local Wi-Fi / connected room'}
                </span>
                <button
                  type="button"
                  onClick={handleSendText}
                  disabled={!textDraft.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" /> Send Text
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {texts.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  No text messages shared yet.
                </p>
              ) : (
                texts.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{item.senderName}</span>
                      <span>{formatTimeAgo(item.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(item.text).then(() => toast('Copied!', 'success'))}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                      {isUrl(item.text) && (
                        <a
                          href={item.text.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          <Link2 className="h-3 w-3" /> Open Link
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadBlob(new Blob([item.text], { type: 'text/plain' }), `flashdrop-note-${item.id}.txt`)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                      >
                        <Download className="h-3 w-3" /> Save .txt
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* HISTORY TAB */}
        {tab === 'history' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Transfer History</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {history.length} total records • {formatBytes(totalTransferredBytes)} transferred on this device
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => exportHistory('csv')}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => exportHistory('json')}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    saveHistory([]);
                    toast('Transfer history cleared', 'info');
                  }}
                  className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter by file or device…"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <select
                value={historySort}
                onChange={(e) => setHistorySort(e.target.value as 'newest' | 'largest' | 'name')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="newest">Sort: Newest</option>
                <option value="largest">Sort: Largest</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_LABELS) as FileCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setHistoryCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    historyCategory === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200/70 text-slate-700 hover:bg-slate-300/70 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
                <HistoryIcon className="mx-auto h-10 w-10 text-slate-400" />
                <p className="mt-3 text-sm font-semibold">No transfer history yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {settings.incognito
                    ? 'Incognito mode is ON, so history is not being recorded.'
                    : 'Your sent and received files will show up here.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {filteredHistory.map((h) => (
                  <div key={h.id} className="flex items-center gap-3 px-4 py-3.5">
                    <FileCategoryIcon category={h.category} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{h.fileName}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          {h.direction === 'send' ? (
                            <ArrowUpRight className="h-3 w-3 text-indigo-500" />
                          ) : (
                            <ArrowDownLeft className="h-3 w-3 text-emerald-500" />
                          )}
                          {h.direction === 'send' ? 'Sent to' : 'Received from'} {h.peerName}
                        </span>
                        <span>• {formatBytes(h.fileSize)}</span>
                        <span>• {h.method}</span>
                        {h.avgSpeedBps > 0 && <span>• {formatSpeed(h.avgSpeedBps)}</span>}
                        <span>• {formatTimeAgo(h.timestamp)}</span>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        h.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : h.status === 'failed'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {h.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SETTINGS TAB */}
        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            themePref={themePref}
            onUpdate={updateSettings}
            onThemeChange={handleThemeChange}
            onReset={() => {
              const def = getDefaultSettings();
              setSettings(def);
              saveSettings(def);
              handleThemeChange('system');
              toast('Settings reset to defaults', 'info');
            }}
          />
        )}

        {/* INFO / LEGAL PAGES */}
        {(tab === 'about' || tab === 'terms' || tab === 'privacy' || tab === 'security' || tab === 'help') && (
          <InfoPage page={tab} onNavigate={setTab} />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {(
              [
                ['about', 'About'],
                ['terms', 'Terms'],
                ['privacy', 'Privacy'],
                ['security', 'Security'],
                ['help', 'Help & FAQ'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`transition hover:text-indigo-600 dark:hover:text-indigo-400 ${
                  tab === id ? 'font-semibold text-indigo-600 dark:text-indigo-400' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span>
              Developed by <strong className="text-slate-800 dark:text-slate-200">Piyush Pal</strong>
            </span>
            <a
              href={DEVELOPER_GITHUB}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <Github className="h-3.5 w-3.5" /> GitHub
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-slate-950/95"
      >
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
                active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <item.icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setTab('about')}
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
            ['about', 'terms', 'privacy', 'security', 'help'].includes(tab)
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Info className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* QR Code Modal */}
      <Modal
        open={Boolean(qrModal)}
        onClose={() => setQrModal(null)}
        title={qrModal?.title || 'QR Code'}
        subtitle={qrModal?.subtitle}
        maxWidthClass="max-w-sm"
      >
        {qrModal && (
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <QrCode value={qrModal.url} size={220} allowDownload label={qrModal.title} />
            <div className="flex w-full items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800">
              <code className="min-w-0 flex-1 truncate text-xs">{qrModal.url}</code>
              <button
                type="button"
                onClick={() => copyToClipboard(qrModal.url).then(() => toast('Link copied!', 'success'))}
                className="rounded-lg p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* PIN Prompt Modal */}
      <Modal
        open={Boolean(pinPrompt)}
        onClose={() => setPinPrompt(null)}
        title="PIN Protected File"
        subtitle={pinPrompt ? `Enter PIN to access ${pinPrompt.drop.name}` : undefined}
        maxWidthClass="max-w-sm"
      >
        {pinPrompt && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const p = pinPrompt;
              const val = pinInput.trim();
              setPinPrompt(null);
              handleDropAction(p.drop, p.inline, val);
            }}
          >
            <input
              type="password"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPinPrompt(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Unlock
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Incoming P2P File Request Modal */}
      <Modal
        open={Boolean(pendingIncoming)}
        onClose={() => {
          pendingIncoming?.resolve({ accept: false });
          setPendingIncoming(null);
        }}
        title="Incoming File"
        subtitle={pendingIncoming ? `From ${pendingIncoming.meta.peerName}` : undefined}
        maxWidthClass="max-w-md"
      >
        {pendingIncoming && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl bg-slate-100 p-4 dark:bg-slate-800">
              <FileCategoryIcon
                category={classifyFile(pendingIncoming.meta.fileName, pendingIncoming.meta.mimeType)}
              />
              <div className="min-w-0">
                <p className="truncate font-semibold">{pendingIncoming.meta.fileName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(pendingIncoming.meta.fileSize)}
                  {pendingIncoming.meta.encrypted ? ' • Encrypted (AES-GCM-256)' : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  pendingIncoming.resolve({ accept: false });
                  setPendingIncoming(null);
                }}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
              >
                Decline
              </button>
              {'showSaveFilePicker' in window && (
                <button
                  type="button"
                  onClick={() => acceptIncoming(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <HardDrive className="h-4 w-4" /> Save to Disk (1 TB)
                </button>
              )}
              <button
                type="button"
                onClick={() => acceptIncoming(false)}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Accept
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Preview Modal */}
      <PreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />

      {/* Toasts */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-20 z-50 flex flex-col items-end gap-2 md:bottom-5"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
              t.tone === 'success'
                ? 'bg-emerald-600'
                : t.tone === 'error'
                ? 'bg-rose-600'
                : 'bg-slate-900 dark:bg-slate-800'
            }`}
          >
            {t.tone === 'success' && <Check className="h-4 w-4" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

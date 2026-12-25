export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'laptop' | 'android' | 'web';

export type FileCategory =
  | 'all'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'spreadsheet'
  | 'apk'
  | 'archive'
  | 'text'
  | 'other';

export type ThemePreference = 'system' | 'light' | 'dark';

export type TransferMode = 'auto' | 'p2p' | 'stream';

export type TabId = 'share' | 'drops' | 'text' | 'history' | 'settings' | 'about' | 'terms' | 'privacy' | 'security' | 'help';

export interface PeerInfo {
  id: string;
  name: string;
  deviceType: DeviceType;
  platform: string;
  roomCode: string | null;
  receiveOnly: boolean;
  sameNetwork: boolean;
  sameRoom?: boolean;
}

export interface LocalAddress {
  name: string;
  address: string;
  url: string;
}

export interface ServerInfo {
  name: string;
  version: string;
  developer: string;
  github: string;
  port: number;
  uptimeSec: number;
  localAddresses: LocalAddress[];
  activePeers: number;
  activeDrops: number;
  usedDropBytes: number;
  maxDirectTransferBytes: number;
  disk: { freeBytes: number; totalBytes: number } | null;
}

export interface DropItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  senderName: string;
  roomCode: string | null;
  hasPin: boolean;
  sha256: string | null;
  createdAt: number;
  expiresAt: number;
  maxDownloads: number;
  downloads: number;
  category: Exclude<FileCategory, 'all'>;
}

export interface SharedTextItem {
  id: string;
  text: string;
  senderName: string;
  roomCode: string | null;
  createdAt: number;
  direction?: 'sent' | 'received';
}

export interface TransferItem {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  category: Exclude<FileCategory, 'all'>;
  direction: 'send' | 'receive';
  method: 'WebRTC P2P' | 'Local Stream';
  peerName: string;
  progress: number; // 0..100
  bytesTransferred: number;
  speedBps: number;
  etaSec: number | null;
  status: 'pending' | 'active' | 'paused' | 'completed' | 'failed' | 'cancelled';
  error?: string;
  startedAt: number;
  completedAt?: number;
  encrypted?: boolean;
  sha256?: string | null;
  downloadUrl?: string;
  blobUrl?: string;
  savedToDisk?: boolean;
  dropId?: string;
}

export interface HistoryEntry {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  category: Exclude<FileCategory, 'all'>;
  direction: 'send' | 'receive';
  method: 'WebRTC P2P' | 'Local Stream';
  peerName: string;
  status: 'completed' | 'failed' | 'cancelled';
  avgSpeedBps: number;
  encrypted?: boolean;
  sha256?: string | null;
  timestamp: number;
  dropId?: string;
}

export interface AppSettings {
  deviceName: string;
  deviceType: DeviceType;
  transferMode: TransferMode;
  chunkSizeKb: 64 | 128 | 256 | 512;
  autoAccept: boolean;
  verifyChecksum: boolean;
  e2eePassphrase: string;
  receiveOnly: boolean;
  incognito: boolean;
  soundEnabled: boolean;
  customServerUrl: string;
  dropTtlSec: number;
  dropMaxDownloads: number;
  dropPin: string;
}

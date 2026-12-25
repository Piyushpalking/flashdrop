import express from 'express';
import http from 'http';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DROPS_DIR = path.join(DATA_DIR, 'drops');
const META_FILE = path.join(DATA_DIR, 'drops.json');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_DIRECT_TRANSFER_BYTES = 1024 * 1024 * 1024 * 1024; // 1 TB
const MAX_TEXT_ITEMS = 100;
const DROP_ID_RE = /^[a-f0-9]{16}$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/;

// Ensure data directories exist
await fsp.mkdir(DROPS_DIR, { recursive: true });

/**
 * @typedef {{
 *   id: string;
 *   name: string;
 *   mimeType: string;
 *   size: number;
 *   senderName: string;
 *   roomCode: string | null;
 *   pinHash: string | null;
 *   sha256: string | null;
 *   createdAt: number;
 *   expiresAt: number;
 *   maxDownloads: number;
 *   downloads: number;
 *   category: string;
 * }} DropMeta
 */

/** @type {Map<string, DropMeta>} */
const drops = new Map();
/** @type {Array<{id: string, text: string, senderName: string, roomCode: string | null, createdAt: number}>} */
const sharedTexts = [];

function hashPin(pin) {
  return crypto.createHash('sha256').update(`flashdrop:${pin}`).digest('hex');
}

function sanitizeFilename(raw) {
  if (!raw || typeof raw !== 'string') return 'file.bin';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep raw string if malformed URI sequence
  }
  const base = path.basename(decoded.replace(/\\/g, '/'));
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').trim();
  return (cleaned || 'file.bin').slice(0, 200);
}

function classifyFile(name, mimeType) {
  const ext = path.extname(name).toLowerCase().replace('.', '');
  const mime = (mimeType || '').toLowerCase();
  if (ext === 'apk' || ext === 'xapk' || ext === 'aab' || mime.includes('android.package-archive')) return 'apk';
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic', 'heif', 'raw', 'ico'].includes(ext)) return 'image';
  if (mime.startsWith('video/') || ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'wmv', 'm4v', '3gp', 'ts'].includes(ext)) return 'video';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus', 'wma'].includes(ext)) return 'audio';
  if (['xls', 'xlsx', 'csv', 'ods', 'tsv'].includes(ext) || mime.includes('spreadsheet') || mime.includes('excel')) return 'spreadsheet';
  if (ext === 'pdf' || mime === 'application/pdf' || ['doc', 'docx', 'ppt', 'pptx', 'odt', 'rtf', 'epub'].includes(ext)) return 'document';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'].includes(ext)) return 'archive';
  if (mime.startsWith('text/') || ['txt', 'md', 'json', 'xml', 'yaml', 'yml', 'js', 'ts', 'tsx', 'jsx', 'py', 'java', 'kt', 'dart', 'c', 'cpp', 'h', 'go', 'rs', 'html', 'css', 'sql', 'log', 'ini'].includes(ext)) return 'text';
  return 'other';
}

function getSafeDropView(meta) {
  return {
    id: meta.id,
    name: meta.name,
    mimeType: meta.mimeType,
    size: meta.size,
    senderName: meta.senderName,
    roomCode: meta.roomCode,
    hasPin: Boolean(meta.pinHash),
    sha256: meta.sha256,
    createdAt: meta.createdAt,
    expiresAt: meta.expiresAt,
    maxDownloads: meta.maxDownloads,
    downloads: meta.downloads,
    category: meta.category,
  };
}

function isInlineSafe(mimeType, name) {
  const mime = (mimeType || '').toLowerCase();
  const ext = path.extname(name || '').toLowerCase();
  // Never render HTML/SVG/JS/APK inline to prevent XSS or unwanted execution
  if (['.html', '.htm', '.xhtml', '.svg', '.js', '.mjs', '.apk', '.xapk', '.exe', '.bat', '.sh'].includes(ext)) {
    return false;
  }
  return (
    mime.startsWith('image/') && !mime.includes('svg') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf' ||
    mime.startsWith('text/plain')
  );
}

async function loadMeta() {
  try {
    const raw = await fsp.readFile(META_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && DROP_ID_RE.test(item.id)) {
          const binPath = path.join(DROPS_DIR, `${item.id}.bin`);
          if (fs.existsSync(binPath)) {
            drops.set(item.id, item);
          }
        }
      }
    }
  } catch {
    // No existing metadata file yet
  }
}

let saveTimer = null;
function scheduleSaveMeta() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      const list = Array.from(drops.values());
      const tmp = `${META_FILE}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(list, null, 2), 'utf8');
      await fsp.rename(tmp, META_FILE);
    } catch (err) {
      console.error('Failed to persist drops metadata:', err);
    }
  }, 300);
}

async function deleteDrop(id) {
  if (!DROP_ID_RE.test(id)) return false;
  const existed = drops.delete(id);
  const binPath = path.join(DROPS_DIR, `${id}.bin`);
  try {
    await fsp.unlink(binPath);
  } catch {
    // Ignore if already deleted
  }
  if (existed) {
    scheduleSaveMeta();
    broadcastDropsUpdate();
  }
  return existed;
}

async function cleanupExpiredDrops() {
  const now = Date.now();
  const toDelete = [];
  for (const [id, meta] of drops.entries()) {
    if (meta.expiresAt > 0 && meta.expiresAt <= now) {
      toDelete.push(id);
    }
  }
  for (const id of toDelete) {
    await deleteDrop(id);
  }
  // Also remove orphaned .part files older than 1 hour
  try {
    const entries = await fsp.readdir(DROPS_DIR);
    for (const entry of entries) {
      if (entry.endsWith('.part')) {
        const full = path.join(DROPS_DIR, entry);
        const stat = await fsp.stat(full).catch(() => null);
        if (stat && now - stat.mtimeMs > 60 * 60 * 1000) {
          await fsp.unlink(full).catch(() => undefined);
        }
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

await loadMeta();
setInterval(cleanupExpiredDrops, 60 * 1000).unref();

function getLocalAddresses() {
  const results = [];
  const interfaces = os.networkInterfaces();
  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        results.push({ name, address: net.address, url: `http://${net.address}:${PORT}` });
      }
    }
  }
  return results;
}

function getNetworkKey(req) {
  const fwd = req.headers['x-forwarded-for'];
  let ip = (Array.isArray(fwd) ? fwd[0] : (fwd || '')).split(',')[0].trim();
  if (!ip) ip = req.socket?.remoteAddress || 'unknown';
  ip = ip.replace(/^::ffff:/, '');
  if (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
    ip === 'localhost'
  ) {
    return 'local-lan';
  }
  return crypto.createHash('sha256').update(`net:${ip}`).digest('hex').slice(0, 16);
}

function normalizeRoomCode(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return ROOM_CODE_RE.test(upper) ? upper : null;
}

function getSafeName(raw, fallback = 'Device') {
  if (!raw || typeof raw !== 'string') return fallback;
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48) || fallback;
}

// Express App
const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Range, X-File-Name, X-File-Type, X-File-Size, X-Drop-Pin, X-Drop-TTL, X-Drop-Max-Downloads, X-Sender-Name, X-Sha256, X-Room-Code'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Accept-Ranges, X-Drop-Id, X-File-Sha256'
  );
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json({ limit: '512kb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'flashdrop', version: '1.0.0', timestamp: Date.now() });
});

// Server info for LAN offline QR & stats
app.get('/api/info', async (_req, res) => {
  let disk = null;
  try {
    const stat = await fsp.statfs(DROPS_DIR);
    disk = {
      freeBytes: Number(stat.bavail) * Number(stat.bsize),
      totalBytes: Number(stat.blocks) * Number(stat.bsize),
    };
  } catch {
    disk = null;
  }
  let usedDropBytes = 0;
  for (const d of drops.values()) usedDropBytes += d.size;

  res.json({
    name: 'FlashDrop',
    version: '1.0.0',
    developer: 'Piyush Pal',
    github: 'https://github.com/piyushpalking',
    port: PORT,
    uptimeSec: Math.floor(process.uptime()),
    localAddresses: getLocalAddresses(),
    activePeers: peers.size,
    activeDrops: drops.size,
    usedDropBytes,
    maxDirectTransferBytes: MAX_DIRECT_TRANSFER_BYTES,
    disk,
  });
});

// List drops (optionally by roomCode)
app.get('/api/drops', (req, res) => {
  const room = normalizeRoomCode(typeof req.query.room === 'string' ? req.query.room : '');
  const now = Date.now();
  const list = Array.from(drops.values())
    .filter((d) => (d.expiresAt === 0 || d.expiresAt > now) && (!room || d.roomCode === room || d.roomCode === null))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(getSafeDropView);
  res.json({ drops: list });
});

// Drop metadata
app.get('/api/drop/:id/meta', (req, res) => {
  const { id } = req.params;
  if (!DROP_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid drop ID' });
    return;
  }
  const meta = drops.get(id);
  if (!meta) {
    res.status(404).json({ error: 'File not found or expired' });
    return;
  }
  if (meta.expiresAt > 0 && meta.expiresAt <= Date.now()) {
    deleteDrop(id);
    res.status(404).json({ error: 'File expired' });
    return;
  }
  res.json({ drop: getSafeDropView(meta) });
});

// Streaming raw binary upload (zero RAM limit, supports huge files up to 1 TB directly to disk)
app.post('/api/drop', (req, res) => {
  const id = crypto.randomBytes(8).toString('hex');
  const rawName = req.headers['x-file-name'];
  const fileName = sanitizeFilename(Array.isArray(rawName) ? rawName[0] : rawName);
  const rawMime = req.headers['x-file-type'];
  const mimeType = ((Array.isArray(rawMime) ? rawMime[0] : rawMime) || 'application/octet-stream').slice(0, 128);
  const rawSender = req.headers['x-sender-name'];
  const senderName = getSafeName(Array.isArray(rawSender) ? rawSender[0] : rawSender, 'Anonymous Device');
  const rawPin = req.headers['x-drop-pin'];
  const pin = (Array.isArray(rawPin) ? rawPin[0] : rawPin || '').trim();
  const rawTtl = req.headers['x-drop-ttl'];
  const ttlSec = Number(Array.isArray(rawTtl) ? rawTtl[0] : rawTtl || 3600);
  const rawMaxDl = req.headers['x-drop-max-downloads'];
  const maxDownloads = Math.max(0, Math.min(10000, Number(Array.isArray(rawMaxDl) ? rawMaxDl[0] : rawMaxDl || 0) || 0));
  const rawSha = req.headers['x-sha256'];
  const sha256Header = (Array.isArray(rawSha) ? rawSha[0] : rawSha || '').trim().toLowerCase();
  const rawRoom = req.headers['x-room-code'];
  const roomCode = normalizeRoomCode(Array.isArray(rawRoom) ? rawRoom[0] : rawRoom || '');

  const declaredSize = Number(req.headers['x-file-size'] || req.headers['content-length'] || 0);
  if (declaredSize > MAX_DIRECT_TRANSFER_BYTES) {
    res.status(413).json({ error: 'File exceeds the 1 TB transfer limit.' });
    return;
  }

  const partPath = path.join(DROPS_DIR, `${id}.part`);
  const finalPath = path.join(DROPS_DIR, `${id}.bin`);
  const writeStream = fs.createWriteStream(partPath);
  const hash = crypto.createHash('sha256');
  let bytesWritten = 0;
  let aborted = false;

  const abortUpload = async (status, message) => {
    if (aborted) return;
    aborted = true;
    writeStream.destroy();
    await fsp.unlink(partPath).catch(() => undefined);
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  };

  req.on('data', (chunk) => {
    if (aborted) return;
    bytesWritten += chunk.length;
    if (bytesWritten > MAX_DIRECT_TRANSFER_BYTES) {
      abortUpload(413, 'Upload exceeded 1 TB limit.');
      req.destroy();
      return;
    }
    hash.update(chunk);
  });

  req.on('aborted', () => {
    abortUpload(499, 'Upload aborted by sender.');
  });

  req.on('error', () => {
    abortUpload(500, 'Upload stream error.');
  });

  writeStream.on('error', (err) => {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
    if (code === 'ENOSPC') {
      abortUpload(507, 'Not enough free disk space on server.');
    } else {
      abortUpload(500, 'Failed to write file to disk.');
    }
  });

  req.pipe(writeStream);

  writeStream.on('finish', async () => {
    if (aborted) return;
    if (bytesWritten === 0) {
      await fsp.unlink(partPath).catch(() => undefined);
      if (!res.headersSent) res.status(400).json({ error: 'Empty file upload rejected.' });
      return;
    }
    const computedSha = hash.digest('hex');
    if (sha256Header && /^[a-f0-9]{64}$/.test(sha256Header) && sha256Header !== computedSha) {
      await fsp.unlink(partPath).catch(() => undefined);
      if (!res.headersSent) res.status(422).json({ error: 'SHA-256 checksum mismatch. File may be corrupted.' });
      return;
    }

    try {
      await fsp.rename(partPath, finalPath);
    } catch {
      await abortUpload(500, 'Failed to finalize uploaded file.');
      return;
    }

    const now = Date.now();
    const safeTtl = Number.isFinite(ttlSec) && ttlSec > 0 ? Math.min(ttlSec, 7 * 24 * 3600) : 0;
    const meta = {
      id,
      name: fileName,
      mimeType,
      size: bytesWritten,
      senderName,
      roomCode,
      pinHash: pin ? hashPin(pin) : null,
      sha256: computedSha,
      createdAt: now,
      expiresAt: safeTtl > 0 ? now + safeTtl * 1000 : 0,
      maxDownloads,
      downloads: 0,
      category: classifyFile(fileName, mimeType),
    };
    drops.set(id, meta);
    scheduleSaveMeta();
    broadcastDropsUpdate(roomCode);

    res.status(201).json({
      drop: getSafeDropView(meta),
      downloadUrl: `/api/drop/${id}`,
    });
  });
});

// Streaming download with HTTP Range support (pause/resume + smooth video/movie playback)
app.get('/api/drop/:id', async (req, res) => {
  const { id } = req.params;
  if (!DROP_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid drop ID' });
    return;
  }
  const meta = drops.get(id);
  if (!meta) {
    res.status(404).json({ error: 'File not found or expired' });
    return;
  }
  if (meta.expiresAt > 0 && meta.expiresAt <= Date.now()) {
    await deleteDrop(id);
    res.status(404).json({ error: 'File expired' });
    return;
  }
  if (meta.pinHash) {
    const provided = (
      (typeof req.query.pin === 'string' ? req.query.pin : '') ||
      (typeof req.headers['x-drop-pin'] === 'string' ? req.headers['x-drop-pin'] : '')
    ).trim();
    if (!provided || hashPin(provided) !== meta.pinHash) {
      res.status(403).json({ error: 'PIN required or incorrect', pinRequired: true });
      return;
    }
  }

  const binPath = path.join(DROPS_DIR, `${id}.bin`);
  const stat = await fsp.stat(binPath).catch(() => null);
  if (!stat) {
    await deleteDrop(id);
    res.status(404).json({ error: 'File payload missing' });
    return;
  }

  const inlineRequested = req.query.inline === '1' && isInlineSafe(meta.mimeType, meta.name);
  const encodedName = encodeURIComponent(meta.name);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', inlineRequested ? meta.mimeType : (meta.mimeType || 'application/octet-stream'));
  res.setHeader(
    'Content-Disposition',
    `${inlineRequested ? 'inline' : 'attachment'}; filename="${meta.name.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
  );
  if (meta.sha256) res.setHeader('X-File-Sha256', meta.sha256);

  const rangeHeader = req.headers.range;
  const total = stat.size;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    const stream = fs.createReadStream(binPath, { start, end });
    stream.pipe(res);
    stream.on('error', () => res.destroy());
    return;
  }

  res.setHeader('Content-Length', String(total));
  const stream = fs.createReadStream(binPath);
  stream.on('end', () => {
    if (req.query.preview !== '1') {
      meta.downloads += 1;
      scheduleSaveMeta();
      if (meta.maxDownloads > 0 && meta.downloads >= meta.maxDownloads) {
        deleteDrop(id);
      } else {
        broadcastDropsUpdate(meta.roomCode);
      }
    }
  });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
});

app.delete('/api/drop/:id', async (req, res) => {
  const { id } = req.params;
  if (!DROP_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid drop ID' });
    return;
  }
  const removed = await deleteDrop(id);
  if (!removed) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.json({ deleted: true, id });
});

// Shared text notes API (works for HTTP-only/offline Android↔Browser sharing)
app.get('/api/texts', (req, res) => {
  const room = normalizeRoomCode(typeof req.query.room === 'string' ? req.query.room : '');
  const list = sharedTexts.filter((t) => !room || t.roomCode === room || t.roomCode === null);
  res.json({ texts: list });
});

app.post('/api/text', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'Text cannot be empty' });
    return;
  }
  if (text.length > 100000) {
    res.status(413).json({ error: 'Text exceeds 100,000 character limit' });
    return;
  }
  const item = {
    id: crypto.randomBytes(6).toString('hex'),
    text,
    senderName: getSafeName(req.body?.senderName, 'Device'),
    roomCode: normalizeRoomCode(req.body?.roomCode || ''),
    createdAt: Date.now(),
  };
  sharedTexts.unshift(item);
  if (sharedTexts.length > MAX_TEXT_ITEMS) sharedTexts.length = MAX_TEXT_ITEMS;
  broadcastText(item);
  res.status(201).json({ item });
});

// Serve built SPA static assets
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { maxAge: '1h', index: false }));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('FlashDrop backend is running. Run "npm run build" to serve the web UI.');
  });
}

// Create HTTP + WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

/**
 * @typedef {{
 *   id: string;
 *   ws: WebSocket;
 *   name: string;
 *   deviceType: string;
 *   platform: string;
 *   networkKey: string;
 *   roomCode: string | null;
 *   receiveOnly: boolean;
 *   isAlive: boolean;
 * }} Peer
 */

/** @type {Map<string, Peer>} */
const peers = new Map();

function serializePeer(p) {
  return {
    id: p.id,
    name: p.name,
    deviceType: p.deviceType,
    platform: p.platform,
    roomCode: p.roomCode,
    receiveOnly: p.receiveOnly,
    sameNetwork: true,
  };
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function peersVisibleTo(target) {
  const result = [];
  for (const peer of peers.values()) {
    if (peer.id === target.id) continue;
    const sameNet = peer.networkKey === target.networkKey;
    const sameRoom = Boolean(target.roomCode && peer.roomCode === target.roomCode);
    if (sameNet || sameRoom) {
      result.push({
        ...serializePeer(peer),
        sameNetwork: sameNet,
        sameRoom,
      });
    }
  }
  return result;
}

function syncPeersFor(peer) {
  sendJson(peer.ws, {
    type: 'peers',
    peers: peersVisibleTo(peer),
  });
}

function syncAllVisiblePeers() {
  for (const peer of peers.values()) {
    syncPeersFor(peer);
  }
}

function broadcastDropsUpdate(roomCode = null) {
  for (const peer of peers.values()) {
    if (!roomCode || peer.roomCode === roomCode) {
      sendJson(peer.ws, { type: 'drops-updated' });
    }
  }
}

function broadcastText(item) {
  for (const peer of peers.values()) {
    if (!item.roomCode || peer.roomCode === item.roomCode) {
      sendJson(peer.ws, { type: 'clipboard-text', item });
    }
  }
}

wss.on('connection', (ws, req) => {
  const id = crypto.randomBytes(6).toString('hex');
  const networkKey = getNetworkKey(req);

  /** @type {Peer} */
  const peer = {
    id,
    ws,
    name: `Device-${id.slice(0, 4).toUpperCase()}`,
    deviceType: 'desktop',
    platform: 'Web',
    networkKey,
    roomCode: null,
    receiveOnly: false,
    isAlive: true,
  };
  peers.set(id, peer);

  sendJson(ws, {
    type: 'welcome',
    id,
    name: peer.name,
    localAddresses: getLocalAddresses(),
    port: PORT,
  });
  syncAllVisiblePeers();

  ws.on('pong', () => {
    peer.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON message' });
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'hello':
      case 'peer-update': {
        if (typeof msg.name === 'string') peer.name = getSafeName(msg.name, peer.name);
        if (typeof msg.deviceType === 'string') {
          peer.deviceType = ['mobile', 'tablet', 'desktop', 'laptop', 'android', 'web'].includes(msg.deviceType)
            ? msg.deviceType
            : 'desktop';
        }
        if (typeof msg.platform === 'string') peer.platform = msg.platform.slice(0, 24);
        if (typeof msg.receiveOnly === 'boolean') peer.receiveOnly = msg.receiveOnly;
        if ('roomCode' in msg) peer.roomCode = normalizeRoomCode(msg.roomCode);
        syncAllVisiblePeers();
        break;
      }

      case 'join-room': {
        peer.roomCode = normalizeRoomCode(msg.roomCode);
        sendJson(ws, { type: 'room-joined', roomCode: peer.roomCode });
        syncAllVisiblePeers();
        break;
      }

      case 'leave-room': {
        peer.roomCode = null;
        sendJson(ws, { type: 'room-joined', roomCode: null });
        syncAllVisiblePeers();
        break;
      }

      case 'signal':
      case 'transfer-invite':
      case 'transfer-response':
      case 'transfer-cancel':
      case 'pair-request':
      case 'pair-response':
      case 'direct-text': {
        const target = typeof msg.to === 'string' ? peers.get(msg.to) : null;
        if (!target) {
          sendJson(ws, { type: 'peer-offline', peerId: msg.to });
          return;
        }
        const canCommunicate =
          target.networkKey === peer.networkKey ||
          (peer.roomCode && target.roomCode === peer.roomCode);
        if (!canCommunicate) {
          sendJson(ws, { type: 'error', message: 'Peer is not on your network or room.' });
          return;
        }
        sendJson(target.ws, {
          ...msg,
          from: peer.id,
          fromName: peer.name,
        });
        break;
      }

      case 'ping': {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    peers.delete(id);
    syncAllVisiblePeers();
  });

  ws.on('error', () => {
    peers.delete(id);
    syncAllVisiblePeers();
  });
});

// Keep-alive heartbeat
const heartbeat = setInterval(() => {
  for (const peer of peers.values()) {
    if (!peer.isAlive) {
      peer.ws.terminate();
      peers.delete(peer.id);
      continue;
    }
    peer.isAlive = false;
    peer.ws.ping();
  }
}, 25000).unref();

server.listen(PORT, HOST, () => {
  const addrs = getLocalAddresses();
  console.log(`\n⚡ FlashDrop server running at http://localhost:${PORT}`);
  for (const a of addrs) {
    console.log(`   Local Wi-Fi / Offline URL (${a.name}): ${a.url}`);
  }
  console.log(`   Developed by Piyush Pal • https://github.com/piyushpalking\n`);
});

function shutdown() {
  clearInterval(heartbeat);
  wss.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

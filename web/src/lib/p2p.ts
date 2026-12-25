import { classifyFile, decryptChunk, encryptChunk, sha256Hex } from '../utils';
import type { TransferItem } from '../types';

export interface SignalSender {
  (toPeerId: string, signal: Record<string, unknown>): void;
}

export interface TransferCallbacks {
  onUpdate: (item: TransferItem) => void;
  onComplete: (item: TransferItem, blob?: Blob) => void;
  onIncomingRequest?: (meta: IncomingOfferMeta) => Promise<{ accept: boolean; writable?: FileSystemWritableFileStream }>;
  onDirectText?: (peerId: string, text: string) => void;
  getPassphrase: () => string;
  getChunkSizeKb: () => number;
  shouldVerifyChecksum: () => boolean;
}

export interface IncomingOfferMeta {
  transferId: string;
  peerId: string;
  peerName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  encrypted: boolean;
  sha256: string | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface ReceiveState {
  item: TransferItem;
  chunks: ArrayBuffer[];
  writable?: FileSystemWritableFileStream;
  encrypted: boolean;
  expectedSha: string | null;
  lastTickBytes: number;
  lastTickTime: number;
  startedAt: number;
}

interface SendControl {
  paused: boolean;
  cancelled: boolean;
  resumeWaiters: Array<() => void>;
}

export class PeerConnectionManager {
  private pcs = new Map<string, RTCPeerConnection>();
  private dcs = new Map<string, RTCDataChannel>();
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private pendingChannelWaiters = new Map<string, Array<(dc: RTCDataChannel) => void>>();
  private activeReceives = new Map<string, ReceiveState>();
  private currentReceiveIdByPeer = new Map<string, string>();
  private sendControls = new Map<string, SendControl>();
  private peerNames = new Map<string, string>();

  constructor(private sendSignal: SignalSender, private cb: TransferCallbacks) {}

  setPeerName(peerId: string, name: string) {
    this.peerNames.set(peerId, name);
  }

  private getPeerName(peerId: string): string {
    return this.peerNames.get(peerId) || `Peer-${peerId.slice(0, 4)}`;
  }

  private createPeerConnection(peerId: string): RTCPeerConnection {
    const existing = this.pcs.get(peerId);
    if (existing && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') {
      return existing;
    }
    if (existing) {
      try {
        existing.close();
      } catch {
        // Ignore
      }
    }
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pcs.set(peerId, pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal(peerId, { kind: 'candidate', candidate: e.candidate.toJSON() });
      }
    };

    pc.ondatachannel = (e) => {
      this.setupDataChannel(peerId, e.channel);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.cleanupPeer(peerId);
      }
    };

    return pc;
  }

  private setupDataChannel(peerId: string, dc: RTCDataChannel) {
    dc.binaryType = 'arraybuffer';
    this.dcs.set(peerId, dc);

    dc.onopen = () => {
      const waiters = this.pendingChannelWaiters.get(peerId) || [];
      this.pendingChannelWaiters.delete(peerId);
      for (const w of waiters) w(dc);
    };

    dc.onmessage = (e) => {
      this.handleDataMessage(peerId, e.data).catch((err) => {
        console.error('DataChannel message error:', err);
      });
    };

    dc.onclose = () => {
      if (this.dcs.get(peerId) === dc) {
        this.dcs.delete(peerId);
      }
    };
  }

  async ensureChannel(peerId: string): Promise<RTCDataChannel> {
    const existing = this.dcs.get(peerId);
    if (existing && existing.readyState === 'open') return existing;

    const pc = this.createPeerConnection(peerId);
    if (!this.dcs.has(peerId)) {
      const dc = pc.createDataChannel('flashdrop', { ordered: true });
      this.setupDataChannel(peerId, dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal(peerId, { kind: 'sdp', sdp: offer });
    }

    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Peer connection timed out. Both devices must be reachable or use Local Stream mode.'));
      }, 20000);
      const list = this.pendingChannelWaiters.get(peerId) || [];
      list.push((dc) => {
        window.clearTimeout(timeout);
        resolve(dc);
      });
      this.pendingChannelWaiters.set(peerId, list);
    });
  }

  async handleSignal(peerId: string, peerName: string, signal: Record<string, unknown>) {
    this.setPeerName(peerId, peerName);
    const kind = signal.kind;
    const pc = this.createPeerConnection(peerId);

    if (kind === 'sdp' && signal.sdp) {
      const desc = signal.sdp as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(desc));

      const queued = this.pendingCandidates.get(peerId) || [];
      this.pendingCandidates.delete(peerId);
      for (const c of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // Ignore stale candidate
        }
      }

      if (desc.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(peerId, { kind: 'sdp', sdp: answer });
      }
    } else if (kind === 'candidate' && signal.candidate) {
      const cand = signal.candidate as RTCIceCandidateInit;
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // Ignore bad ICE candidate
        }
      } else {
        const list = this.pendingCandidates.get(peerId) || [];
        list.push(cand);
        this.pendingCandidates.set(peerId, list);
      }
    }
  }

  private async handleDataMessage(peerId: string, raw: string | ArrayBuffer) {
    if (typeof raw === 'string') {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (msg.type === 'text' && typeof msg.text === 'string') {
        this.cb.onDirectText?.(peerId, msg.text);
        return;
      }
      if (msg.type === 'file-start') {
        const transferId = String(msg.transferId || '');
        const fileName = String(msg.fileName || 'received-file');
        const fileSize = Number(msg.fileSize || 0);
        const mimeType = String(msg.mimeType || 'application/octet-stream');
        const encrypted = Boolean(msg.encrypted);
        const sha256 = typeof msg.sha256 === 'string' ? msg.sha256 : null;

        let accept = true;
        let writable: FileSystemWritableFileStream | undefined;
        if (this.cb.onIncomingRequest) {
          const decision = await this.cb.onIncomingRequest({
            transferId,
            peerId,
            peerName: this.getPeerName(peerId),
            fileName,
            fileSize,
            mimeType,
            encrypted,
            sha256,
          });
          accept = decision.accept;
          writable = decision.writable;
        }

        const dc = this.dcs.get(peerId);
        if (!accept) {
          dc?.send(JSON.stringify({ type: 'file-reject', transferId }));
          return;
        }

        const item: TransferItem = {
          id: transferId,
          fileName,
          fileSize,
          mimeType,
          category: classifyFile(fileName, mimeType),
          direction: 'receive',
          method: 'WebRTC P2P',
          peerName: this.getPeerName(peerId),
          progress: 0,
          bytesTransferred: 0,
          speedBps: 0,
          etaSec: null,
          status: 'active',
          startedAt: Date.now(),
          encrypted,
          sha256,
          savedToDisk: Boolean(writable),
        };
        this.activeReceives.set(transferId, {
          item,
          chunks: [],
          writable,
          encrypted,
          expectedSha: sha256,
          lastTickBytes: 0,
          lastTickTime: Date.now(),
          startedAt: Date.now(),
        });
        this.currentReceiveIdByPeer.set(peerId, transferId);
        this.cb.onUpdate({ ...item });
        dc?.send(JSON.stringify({ type: 'file-accept', transferId }));
        return;
      }
      if (msg.type === 'file-end') {
        const transferId = String(msg.transferId || this.currentReceiveIdByPeer.get(peerId) || '');
        const state = this.activeReceives.get(transferId);
        if (!state) return;
        this.activeReceives.delete(transferId);
        this.currentReceiveIdByPeer.delete(peerId);

        const elapsed = Math.max(0.05, (Date.now() - state.startedAt) / 1000);
        const avgSpeed = state.item.bytesTransferred / elapsed;

        if (state.writable) {
          await state.writable.close();
          const done: TransferItem = {
            ...state.item,
            progress: 100,
            speedBps: avgSpeed,
            etaSec: 0,
            status: 'completed',
            completedAt: Date.now(),
            savedToDisk: true,
          };
          this.cb.onComplete(done);
        } else {
          const blob = new Blob(state.chunks, { type: state.item.mimeType || 'application/octet-stream' });
          let verifiedSha = state.expectedSha;
          if (state.expectedSha && this.cb.shouldVerifyChecksum()) {
            const actual = await sha256Hex(blob);
            if (actual && actual !== state.expectedSha) {
              const failed: TransferItem = {
                ...state.item,
                status: 'failed',
                error: 'SHA-256 integrity mismatch. Please retry transfer.',
                completedAt: Date.now(),
              };
              this.cb.onUpdate(failed);
              return;
            }
            verifiedSha = actual || state.expectedSha;
          }
          const blobUrl = URL.createObjectURL(blob);
          const done: TransferItem = {
            ...state.item,
            progress: 100,
            speedBps: avgSpeed,
            etaSec: 0,
            status: 'completed',
            completedAt: Date.now(),
            blobUrl,
            sha256: verifiedSha,
          };
          this.cb.onComplete(done, blob);
        }
        return;
      }
      if (msg.type === 'file-cancel') {
        const transferId = String(msg.transferId || '');
        const state = this.activeReceives.get(transferId);
        if (state) {
          this.activeReceives.delete(transferId);
          if (state.writable) {
            try {
              await state.writable.abort();
            } catch {
              // Ignore
            }
          }
          this.cb.onUpdate({ ...state.item, status: 'cancelled', completedAt: Date.now() });
        }
        return;
      }
      if (msg.type === 'file-accept' || msg.type === 'file-reject') {
        const key = `ack:${String(msg.transferId)}`;
        const listener = this.ackListeners.get(key);
        if (listener) {
          this.ackListeners.delete(key);
          listener(msg.type === 'file-accept');
        }
      }
      return;
    }

    // Binary file chunk
    const transferId = this.currentReceiveIdByPeer.get(peerId);
    if (!transferId) return;
    const state = this.activeReceives.get(transferId);
    if (!state) return;

    let chunk = raw;
    if (state.encrypted) {
      const pass = this.cb.getPassphrase();
      if (!pass) {
        this.activeReceives.delete(transferId);
        this.cb.onUpdate({
          ...state.item,
          status: 'failed',
          error: 'Encrypted file received. Set the matching E2EE passphrase in Settings.',
          completedAt: Date.now(),
        });
        return;
      }
      try {
        chunk = await decryptChunk(raw, pass);
      } catch {
        this.activeReceives.delete(transferId);
        this.cb.onUpdate({
          ...state.item,
          status: 'failed',
          error: 'Failed to decrypt chunk — wrong E2EE passphrase.',
          completedAt: Date.now(),
        });
        return;
      }
    }

    if (state.writable) {
      await state.writable.write(chunk);
    } else {
      state.chunks.push(chunk);
    }

    state.item.bytesTransferred += chunk.byteLength;
    const now = Date.now();
    const dt = (now - state.lastTickTime) / 1000;
    if (dt >= 0.2 || state.item.bytesTransferred >= state.item.fileSize) {
      const deltaBytes = state.item.bytesTransferred - state.lastTickBytes;
      state.item.speedBps = dt > 0 ? deltaBytes / dt : state.item.speedBps;
      state.lastTickBytes = state.item.bytesTransferred;
      state.lastTickTime = now;
      state.item.progress = state.item.fileSize > 0 ? Math.min(99, (state.item.bytesTransferred / state.item.fileSize) * 100) : 50;
      const remaining = Math.max(0, state.item.fileSize - state.item.bytesTransferred);
      state.item.etaSec = state.item.speedBps > 0 ? remaining / state.item.speedBps : null;
      this.cb.onUpdate({ ...state.item });
    }
  }

  private ackListeners = new Map<string, (accepted: boolean) => void>();

  pauseSend(transferId: string) {
    const ctrl = this.sendControls.get(transferId);
    if (ctrl) ctrl.paused = true;
  }

  resumeSend(transferId: string) {
    const ctrl = this.sendControls.get(transferId);
    if (ctrl) {
      ctrl.paused = false;
      const waiters = ctrl.resumeWaiters.splice(0);
      for (const w of waiters) w();
    }
  }

  cancelSend(peerId: string, transferId: string) {
    const ctrl = this.sendControls.get(transferId);
    if (ctrl) {
      ctrl.cancelled = true;
      ctrl.paused = false;
      const waiters = ctrl.resumeWaiters.splice(0);
      for (const w of waiters) w();
    }
    const dc = this.dcs.get(peerId);
    if (dc && dc.readyState === 'open') {
      dc.send(JSON.stringify({ type: 'file-cancel', transferId }));
    }
  }

  async sendDirectText(peerId: string, text: string): Promise<boolean> {
    try {
      const dc = await this.ensureChannel(peerId);
      dc.send(JSON.stringify({ type: 'text', text }));
      return true;
    } catch {
      return false;
    }
  }

  async sendFile(peerId: string, peerName: string, file: File): Promise<void> {
    this.setPeerName(peerId, peerName);
    const transferId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const passphrase = this.cb.getPassphrase().trim();
    const encrypted = passphrase.length > 0;
    const sha256 = this.cb.shouldVerifyChecksum() && !encrypted ? await sha256Hex(file) : null;

    const item: TransferItem = {
      id: transferId,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/octet-stream',
      category: classifyFile(file.name, file.type),
      direction: 'send',
      method: 'WebRTC P2P',
      peerName,
      progress: 0,
      bytesTransferred: 0,
      speedBps: 0,
      etaSec: null,
      status: 'pending',
      startedAt: Date.now(),
      encrypted,
      sha256,
    };
    this.cb.onUpdate({ ...item });

    let dc: RTCDataChannel;
    try {
      dc = await this.ensureChannel(peerId);
    } catch (err) {
      item.status = 'failed';
      item.error = err instanceof Error ? err.message : 'Connection failed';
      item.completedAt = Date.now();
      this.cb.onUpdate({ ...item });
      return;
    }

    const ctrl: SendControl = { paused: false, cancelled: false, resumeWaiters: [] };
    this.sendControls.set(transferId, ctrl);

    // Send metadata header and await peer acceptance
    const accepted = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => {
        this.ackListeners.delete(`ack:${transferId}`);
        resolve(false);
      }, 45000);
      this.ackListeners.set(`ack:${transferId}`, (ok) => {
        window.clearTimeout(timer);
        resolve(ok);
      });
      dc.send(
        JSON.stringify({
          type: 'file-start',
          transferId,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || 'application/octet-stream',
          encrypted,
          sha256,
        })
      );
    });

    if (!accepted) {
      this.sendControls.delete(transferId);
      item.status = 'cancelled';
      item.error = 'Peer declined or timed out';
      item.completedAt = Date.now();
      this.cb.onUpdate({ ...item });
      return;
    }

    item.status = 'active';
    item.startedAt = Date.now();
    this.cb.onUpdate({ ...item });

    const pc = this.pcs.get(peerId);
    const maxMsg = pc?.sctp?.maxMessageSize || 262144;
    const requestedChunk = this.cb.getChunkSizeKb() * 1024;
    // Account for AES-GCM overhead (16 salt + 12 iv + 16 tag = 44 bytes)
    const chunkSize = Math.max(16384, Math.min(requestedChunk, maxMsg - 256));
    const HIGH_WATERMARK = Math.max(chunkSize * 8, 2 * 1024 * 1024);
    dc.bufferedAmountLowThreshold = Math.floor(HIGH_WATERMARK / 2);

    const waitForBuffer = () =>
      new Promise<void>((resolve) => {
        if (dc.bufferedAmount <= HIGH_WATERMARK || dc.readyState !== 'open') {
          resolve();
          return;
        }
        const onLow = () => {
          dc.removeEventListener('bufferedamountlow', onLow);
          resolve();
        };
        dc.addEventListener('bufferedamountlow', onLow);
      });

    let offset = 0;
    let lastTickTime = Date.now();
    let lastTickBytes = 0;

    try {
      while (offset < file.size) {
        if (ctrl.cancelled) {
          item.status = 'cancelled';
          item.completedAt = Date.now();
          this.cb.onUpdate({ ...item });
          this.sendControls.delete(transferId);
          return;
        }
        if (ctrl.paused) {
          item.status = 'paused';
          this.cb.onUpdate({ ...item });
          await new Promise<void>((resolve) => ctrl.resumeWaiters.push(resolve));
          if (ctrl.cancelled) continue;
          item.status = 'active';
          lastTickTime = Date.now();
          lastTickBytes = offset;
          this.cb.onUpdate({ ...item });
        }

        if (dc.readyState !== 'open') {
          throw new Error('Connection closed during transfer.');
        }

        await waitForBuffer();
        const slice = file.slice(offset, offset + chunkSize);
        let buf = await slice.arrayBuffer();
        if (encrypted) {
          buf = await encryptChunk(buf, passphrase);
        }
        dc.send(buf);
        offset += slice.size;
        item.bytesTransferred = offset;

        const now = Date.now();
        const dt = (now - lastTickTime) / 1000;
        if (dt >= 0.2 || offset >= file.size) {
          item.speedBps = dt > 0 ? (offset - lastTickBytes) / dt : item.speedBps;
          lastTickBytes = offset;
          lastTickTime = now;
          item.progress = file.size > 0 ? Math.min(99, (offset / file.size) * 100) : 100;
          const remaining = Math.max(0, file.size - offset);
          item.etaSec = item.speedBps > 0 ? remaining / item.speedBps : null;
          this.cb.onUpdate({ ...item });
        }
      }

      dc.send(JSON.stringify({ type: 'file-end', transferId }));
      const totalSec = Math.max(0.05, (Date.now() - item.startedAt) / 1000);
      item.progress = 100;
      item.speedBps = file.size / totalSec;
      item.etaSec = 0;
      item.status = 'completed';
      item.completedAt = Date.now();
      this.cb.onComplete({ ...item });
    } catch (err) {
      item.status = 'failed';
      item.error = err instanceof Error ? err.message : 'Transfer failed';
      item.completedAt = Date.now();
      this.cb.onUpdate({ ...item });
    } finally {
      this.sendControls.delete(transferId);
    }
  }

  cleanupPeer(peerId: string) {
    const dc = this.dcs.get(peerId);
    if (dc) {
      try {
        dc.close();
      } catch {
        // Ignore
      }
      this.dcs.delete(peerId);
    }
    const pc = this.pcs.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
      this.pcs.delete(peerId);
    }
    this.pendingCandidates.delete(peerId);
    this.pendingChannelWaiters.delete(peerId);
  }

  dispose() {
    for (const peerId of Array.from(this.pcs.keys())) {
      this.cleanupPeer(peerId);
    }
  }
}

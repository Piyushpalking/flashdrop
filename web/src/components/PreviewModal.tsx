import { useEffect, useState } from 'react';
import { Download, ExternalLink, Package, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';
import { FileCategoryIcon } from './FileIcon';
import { formatBytes } from '../utils';
import type { FileCategory } from '../types';

export interface PreviewTarget {
  name: string;
  mimeType: string;
  size: number;
  category: Exclude<FileCategory, 'all'>;
  url: string;
  downloadUrl: string;
  sha256?: string | null;
}

export function PreviewModal({
  target,
  onClose,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
}) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string>('');

  useEffect(() => {
    setTextContent(null);
    setTextError('');
    if (!target) return;
    if (target.category === 'text' && target.size <= 512 * 1024) {
      fetch(target.url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('Could not load text preview'))))
        .then((t) => setTextContent(t))
        .catch(() => setTextError('Preview unavailable for this file.'));
    }
  }, [target]);

  if (!target) return null;

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={target.name}
      subtitle={`${formatBytes(target.size)} • ${target.mimeType || 'Unknown type'}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
          {target.category === 'image' && (
            <img
              src={target.url}
              alt={target.name}
              className="mx-auto max-h-[60vh] w-auto object-contain p-2"
            />
          )}

          {target.category === 'video' && (
            <video src={target.url} controls className="max-h-[60vh] w-full bg-black" />
          )}

          {target.category === 'audio' && (
            <div className="flex flex-col items-center gap-4 p-8">
              <FileCategoryIcon category="audio" className="h-8 w-8" />
              <audio src={target.url} controls className="w-full max-w-md" />
            </div>
          )}

          {target.category === 'document' && target.mimeType === 'application/pdf' && (
            <iframe
              src={target.url}
              title={target.name}
              className="h-[60vh] w-full border-0 bg-white"
            />
          )}

          {target.category === 'text' && (
            <pre className="max-h-[55vh] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {textError || (textContent ?? 'Loading preview…')}
            </pre>
          )}

          {target.category === 'apk' && (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-lime-100 text-lime-700 dark:bg-lime-950/60 dark:text-lime-400">
                <Package className="h-7 w-7" />
              </span>
              <h3 className="text-lg font-semibold">Android Package (APK)</h3>
              <p className="max-w-md text-sm text-slate-600 dark:text-slate-400">
                Download this APK to your Android device to install it. Enable &ldquo;Install unknown apps&rdquo; in Android Settings if prompted.
              </p>
              <div className="mt-1 inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Only install APKs from people you personally trust.
              </div>
            </div>
          )}

          {!(
            target.category === 'image' ||
            target.category === 'video' ||
            target.category === 'audio' ||
            target.category === 'text' ||
            target.category === 'apk' ||
            (target.category === 'document' && target.mimeType === 'application/pdf')
          ) && (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <FileCategoryIcon category={target.category} className="h-7 w-7" />
              <p className="text-sm font-medium">Inline preview is not available for this file format.</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Download to open it with your device&apos;s app (Excel, Word, VLC, ZIP extractor, etc.).</p>
            </div>
          )}
        </div>

        {target.sha256 && (
          <div className="rounded-xl bg-slate-100 px-3 py-2 font-mono text-[11px] break-all text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <span className="font-sans font-semibold text-slate-800 dark:text-slate-100">SHA-256: </span>
            {target.sha256}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <a
            href={target.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-4 w-4" /> Open
          </a>
          <a
            href={target.downloadUrl}
            download={target.name}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" /> Download
          </a>
        </div>
      </div>
    </Modal>
  );
}

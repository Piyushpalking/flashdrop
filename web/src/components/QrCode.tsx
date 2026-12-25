import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeProps {
  value: string;
  size?: number;
  label?: string;
  allowDownload?: boolean;
}

export function QrCode({ value, size = 180, label = 'QR Code', allowDownload = false }: QrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-100 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
      >
        Generating QR…
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <img src={dataUrl} alt={label} width={size} height={size} className="block rounded-lg" />
      </div>
      {allowDownload && (
        <a
          href={dataUrl}
          download="flashdrop-qr.png"
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
        >
          <Download className="h-3.5 w-3.5" /> Save QR PNG
        </a>
      )}
    </div>
  );
}

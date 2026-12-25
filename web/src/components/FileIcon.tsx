import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File,
  Package,
  Monitor,
  Laptop,
  Smartphone,
  Tablet,
  Globe,
} from 'lucide-react';
import type { DeviceType, FileCategory } from '../types';

export function FileCategoryIcon({
  category,
  className = 'h-5 w-5',
  withBadge = true,
}: {
  category: Exclude<FileCategory, 'all'>;
  className?: string;
  withBadge?: boolean;
}) {
  const map: Record<
    Exclude<FileCategory, 'all'>,
    { icon: typeof File; bg: string; fg: string; label: string }
  > = {
    image: { icon: FileImage, bg: 'bg-pink-100 dark:bg-pink-950/60', fg: 'text-pink-600 dark:text-pink-400', label: 'Image' },
    video: { icon: FileVideo, bg: 'bg-purple-100 dark:bg-purple-950/60', fg: 'text-purple-600 dark:text-purple-400', label: 'Video' },
    audio: { icon: FileAudio, bg: 'bg-amber-100 dark:bg-amber-950/60', fg: 'text-amber-600 dark:text-amber-400', label: 'Audio' },
    document: { icon: FileText, bg: 'bg-blue-100 dark:bg-blue-950/60', fg: 'text-blue-600 dark:text-blue-400', label: 'Doc' },
    spreadsheet: { icon: FileSpreadsheet, bg: 'bg-emerald-100 dark:bg-emerald-950/60', fg: 'text-emerald-600 dark:text-emerald-400', label: 'Sheet' },
    apk: { icon: Package, bg: 'bg-lime-100 dark:bg-lime-950/60', fg: 'text-lime-700 dark:text-lime-400', label: 'APK' },
    archive: { icon: FileArchive, bg: 'bg-orange-100 dark:bg-orange-950/60', fg: 'text-orange-600 dark:text-orange-400', label: 'ZIP' },
    text: { icon: FileCode2, bg: 'bg-cyan-100 dark:bg-cyan-950/60', fg: 'text-cyan-600 dark:text-cyan-400', label: 'Text' },
    other: { icon: File, bg: 'bg-slate-100 dark:bg-slate-800', fg: 'text-slate-600 dark:text-slate-400', label: 'File' },
  };
  const cfg = map[category] || map.other;
  const Icon = cfg.icon;
  if (!withBadge) return <Icon className={`${className} ${cfg.fg}`} aria-hidden="true" />;
  return (
    <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cfg.bg} ${cfg.fg}`}>
      <Icon className={className} aria-hidden="true" />
    </span>
  );
}

export function DeviceIcon({ type, className = 'h-6 w-6' }: { type: DeviceType; className?: string }) {
  switch (type) {
    case 'android':
    case 'mobile':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'tablet':
      return <Tablet className={className} aria-hidden="true" />;
    case 'laptop':
      return <Laptop className={className} aria-hidden="true" />;
    case 'web':
      return <Globe className={className} aria-hidden="true" />;
    default:
      return <Monitor className={className} aria-hidden="true" />;
  }
}

export const CATEGORY_LABELS: Record<FileCategory, string> = {
  all: 'All Files',
  image: 'Images',
  video: 'Videos & Movies',
  audio: 'Audio',
  document: 'PDF & Docs',
  spreadsheet: 'Excel & Sheets',
  apk: 'APKs',
  archive: 'Archives',
  text: 'Text & Code',
  other: 'Other',
};

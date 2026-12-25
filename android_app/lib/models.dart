import 'package:flutter/material.dart';

const String kDeveloperName = 'Piyush Pal';
const String kDeveloperGithub = 'https://github.com/piyushpalking';
const String kAppVersion = '1.0.0';
const int kOneTbBytes = 1024 * 1024 * 1024 * 1024;

String formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  double val = bytes.toDouble();
  int idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return '${val >= 100 || idx == 0 ? val.toStringAsFixed(0) : val.toStringAsFixed(1)} ${units[idx]}';
}

String classifyFile(String name) {
  final dot = name.lastIndexOf('.');
  final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
  if (['apk', 'xapk', 'aab'].contains(ext)) return 'apk';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif', 'svg'].contains(ext)) return 'image';
  if (['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'wmv', 'm4v', '3gp'].contains(ext)) return 'video';
  if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus'].contains(ext)) return 'audio';
  if (['xls', 'xlsx', 'csv', 'ods', 'tsv'].contains(ext)) return 'spreadsheet';
  if (['pdf', 'doc', 'docx', 'ppt', 'pptx', 'odt', 'rtf', 'epub'].contains(ext)) return 'document';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'].contains(ext)) return 'archive';
  if (['txt', 'md', 'json', 'xml', 'yaml', 'js', 'ts', 'py', 'dart', 'java', 'kt', 'html', 'css', 'log'].contains(ext)) return 'text';
  return 'other';
}

IconData categoryIcon(String category) {
  switch (category) {
    case 'image':
      return Icons.image_rounded;
    case 'video':
      return Icons.movie_rounded;
    case 'audio':
      return Icons.audiotrack_rounded;
    case 'document':
      return Icons.description_rounded;
    case 'spreadsheet':
      return Icons.table_chart_rounded;
    case 'apk':
      return Icons.android_rounded;
    case 'archive':
      return Icons.folder_zip_rounded;
    case 'text':
      return Icons.code_rounded;
    default:
      return Icons.insert_drive_file_rounded;
  }
}

Color categoryColor(String category) {
  switch (category) {
    case 'image':
      return Colors.pink;
    case 'video':
      return Colors.purple;
    case 'audio':
      return Colors.amber;
    case 'document':
      return Colors.blue;
    case 'spreadsheet':
      return const Color(0xFF10B981);
    case 'apk':
      return Colors.lightGreen;
    case 'archive':
      return Colors.deepOrange;
    case 'text':
      return Colors.cyan;
    default:
      return Colors.blueGrey;
  }
}

String guessMimeType(String name) {
  final dot = name.lastIndexOf('.');
  final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
  const map = {
    'pdf': 'application/pdf',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'gif': 'image/gif',
    'webp': 'image/webp',
    'mp4': 'video/mp4',
    'mkv': 'video/x-matroska',
    'mov': 'video/quicktime',
    'avi': 'video/x-msvideo',
    'webm': 'video/webm',
    'mp3': 'audio/mpeg',
    'wav': 'audio/wav',
    'm4a': 'audio/mp4',
    'apk': 'application/vnd.android.package-archive',
    'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'xls': 'application/vnd.ms-excel',
    'csv': 'text/csv',
    'txt': 'text/plain; charset=utf-8',
    'json': 'application/json',
    'zip': 'application/zip',
    'doc': 'application/msword',
    'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return map[ext] ?? 'application/octet-stream';
}

String sanitizeFileName(String raw) {
  String decoded = raw;
  try {
    decoded = Uri.decodeComponent(raw);
  } catch (_) {}
  final parts = decoded.replaceAll('\\', '/').split('/');
  final base = parts.isNotEmpty ? parts.last : 'file.bin';
  final cleaned = base.replaceAll(RegExp(r'[\x00-\x1f\x7f<>:"/\\|?*]+'), '_').trim();
  if (cleaned.isEmpty) return 'file.bin';
  return cleaned.length > 180 ? cleaned.substring(0, 180) : cleaned;
}

class SharedFileItem {
  final String id;
  final String name;
  final String path;
  final int size;
  final String category;
  final String sender;
  final DateTime createdAt;

  SharedFileItem({
    required this.id,
    required this.name,
    required this.path,
    required this.size,
    required this.category,
    required this.sender,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'size': size,
        'category': category,
        'sender': sender,
        'createdAt': createdAt.millisecondsSinceEpoch,
      };
}

class TransferRecord {
  final String id;
  final String name;
  final int size;
  final String category;
  final String direction; // 'sent' | 'received'
  final String method; // 'Offline Server' | 'Web Room'
  final String peer;
  final String status; // 'completed' | 'failed'
  final DateTime timestamp;

  TransferRecord({
    required this.id,
    required this.name,
    required this.size,
    required this.category,
    required this.direction,
    required this.method,
    required this.peer,
    required this.status,
    required this.timestamp,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'size': size,
        'category': category,
        'direction': direction,
        'method': method,
        'peer': peer,
        'status': status,
        'timestamp': timestamp.millisecondsSinceEpoch,
      };

  factory TransferRecord.fromJson(Map<String, dynamic> j) => TransferRecord(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? 'File',
        size: (j['size'] as num?)?.toInt() ?? 0,
        category: j['category']?.toString() ?? 'other',
        direction: j['direction']?.toString() ?? 'received',
        method: j['method']?.toString() ?? 'Offline Server',
        peer: j['peer']?.toString() ?? 'Device',
        status: j['status']?.toString() ?? 'completed',
        timestamp: DateTime.fromMillisecondsSinceEpoch((j['timestamp'] as num?)?.toInt() ?? 0),
      );
}

class SharedTextNote {
  final String id;
  final String text;
  final String sender;
  final DateTime createdAt;

  SharedTextNote({
    required this.id,
    required this.text,
    required this.sender,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'text': text,
        'sender': sender,
        'createdAt': createdAt.millisecondsSinceEpoch,
      };
}

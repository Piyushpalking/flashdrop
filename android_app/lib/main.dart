import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import 'info_screens.dart';
import 'local_server.dart';
import 'models.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const FlashDropApp());
}

class FlashDropApp extends StatefulWidget {
  const FlashDropApp({super.key});

  @override
  State<FlashDropApp> createState() => _FlashDropAppState();
}

class _FlashDropAppState extends State<FlashDropApp> {
  ThemeMode _themeMode = ThemeMode.system;

  @override
  void initState() {
    super.initState();
    _loadTheme();
  }

  Future<void> _loadTheme() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('theme_mode') ?? 'system';
    setState(() {
      _themeMode = raw == 'dark'
          ? ThemeMode.dark
          : raw == 'light'
              ? ThemeMode.light
              : ThemeMode.system;
    });
  }

  Future<void> _setTheme(ThemeMode mode) async {
    setState(() => _themeMode = mode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      'theme_mode',
      mode == ThemeMode.dark
          ? 'dark'
          : mode == ThemeMode.light
              ? 'light'
              : 'system',
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FlashDrop',
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF4F46E5),
        brightness: Brightness.light,
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
        cardTheme: CardThemeData(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          color: Colors.white,
        ),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF4F46E5),
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF020617),
        cardTheme: CardThemeData(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: Color(0xFF1E293B)),
          ),
          color: const Color(0xFF0F172A),
        ),
      ),
      home: FlashDropHome(
        themeMode: _themeMode,
        onThemeChanged: _setTheme,
      ),
    );
  }
}

class FlashDropHome extends StatefulWidget {
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeChanged;

  const FlashDropHome({
    super.key,
    required this.themeMode,
    required this.onThemeChanged,
  });

  @override
  State<FlashDropHome> createState() => _FlashDropHomeState();
}

class _FlashDropHomeState extends State<FlashDropHome> {
  int _tabIndex = 0;
  final LocalOfflineServer _server = LocalOfflineServer();

  // Preferences
  String _deviceName = 'Android Phone';
  int _port = 8080;
  String _pin = '';
  bool _receiveOnly = false;
  bool _incognito = false;
  String _webServerUrl = '';
  String _roomCode = '';

  // Web App Connection State
  final _serverUrlCtrl = TextEditingController();
  final _roomCodeCtrl = TextEditingController();
  final _textNoteCtrl = TextEditingController();
  bool _connectingWeb = false;
  String? _webStatus;
  List<Map<String, dynamic>> _remoteDrops = [];
  double? _uploadProgress;
  String? _uploadLabel;

  // History
  List<TransferRecord> _history = [];
  String _historyFilter = 'all';

  @override
  void initState() {
    super.initState();
    _server.onChanged = () {
      if (mounted) setState(() {});
    };
    _server.onFileEvent = (item, direction) {
      _recordHistory(TransferRecord(
        id: item.id,
        name: item.name,
        size: item.size,
        category: item.category,
        direction: direction,
        method: 'Offline Server',
        peer: item.sender,
        status: 'completed',
        timestamp: DateTime.now(),
      ));
      if (direction == 'received' && mounted) {
        _snack('Received ${item.name} (${formatBytes(item.size)})');
      }
    };
    _server.onTextReceived = (note) {
      if (mounted) _snack('Text received from ${note.sender}');
    };
    _loadPrefsAndHistory();
  }

  @override
  void dispose() {
    _server.onChanged = null;
    _server.onFileEvent = null;
    _server.onTextReceived = null;
    _server.stop();
    _serverUrlCtrl.dispose();
    _roomCodeCtrl.dispose();
    _textNoteCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadPrefsAndHistory() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _deviceName = prefs.getString('device_name') ?? 'Android Phone';
      _port = prefs.getInt('server_port') ?? 8080;
      _pin = prefs.getString('server_pin') ?? '';
      _receiveOnly = prefs.getBool('receive_only') ?? false;
      _incognito = prefs.getBool('incognito') ?? false;
      _webServerUrl = prefs.getString('web_server_url') ?? '';
      _roomCode = prefs.getString('room_code') ?? '';
      _serverUrlCtrl.text = _webServerUrl;
      _roomCodeCtrl.text = _roomCode;

      final rawHist = prefs.getString('history_v1');
      if (rawHist != null) {
        try {
          final list = jsonDecode(rawHist) as List<dynamic>;
          _history = list.map((e) => TransferRecord.fromJson(e as Map<String, dynamic>)).toList();
        } catch (_) {}
      }
    });
    _syncServerSettings();
  }

  void _syncServerSettings() {
    _server.deviceName = _deviceName;
    _server.pin = _pin.trim().isEmpty ? null : _pin.trim();
    _server.receiveOnly = _receiveOnly;
  }

  Future<void> _savePref(String key, dynamic val) async {
    final prefs = await SharedPreferences.getInstance();
    if (val is String) await prefs.setString(key, val);
    if (val is int) await prefs.setInt(key, val);
    if (val is bool) await prefs.setBool(key, val);
  }

  Future<void> _recordHistory(TransferRecord rec) async {
    if (_incognito) return;
    setState(() {
      _history.insert(0, rec);
      if (_history.length > 200) _history = _history.sublist(0, 200);
    });
    await _savePref('history_v1', jsonEncode(_history.map((e) => e.toJson()).toList()));
  }

  void _snack(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(msg), behavior: SnackBarBehavior.floating),
    );
  }

  Future<void> _toggleServer() async {
    if (_server.isRunning) {
      await _server.stop();
      _snack('Offline server stopped');
    } else {
      _syncServerSettings();
      await _server.start(desiredPort: _port);
      _snack('Offline server running at ${_server.primaryUrl}');
    }
  }

  Future<void> _pickAndShareOffline() async {
    if (_receiveOnly) {
      _snack('Receive-only mode is ON. Turn it off in More → Settings.');
      return;
    }
    final picked = await FilePicker.pickFiles(type: FileType.any);
    if (picked.isEmpty) return;
    if (!_server.isRunning) {
      _syncServerSettings();
      await _server.start(desiredPort: _port);
    }
    int count = 0;
    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      final size = await File(path).length();
      await _server.addLocalFile(path, pf.name, size);
      count++;
    }
    if (count > 0) _snack('Ready to share $count file(s) offline!');
  }

  Future<void> _connectWebServer() async {
    final raw = _serverUrlCtrl.text.trim().replaceAll(RegExp(r'/+$'), '');
    if (raw.isEmpty) {
      _snack('Enter your FlashDrop Web App URL first');
      return;
    }
    final normalized = (raw.startsWith('http://') || raw.startsWith('https://')) ? raw : 'http://$raw';
    final room = _roomCodeCtrl.text.trim().toUpperCase();

    setState(() {
      _connectingWeb = true;
      _webStatus = null;
      _webServerUrl = normalized;
      _roomCode = room;
    });
    await _savePref('web_server_url', normalized);
    await _savePref('room_code', room);

    try {
      final query = room.isNotEmpty ? '?room=${Uri.encodeComponent(room)}' : '';
      final res = await http.get(Uri.parse('$normalized/api/drops$query')).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final list = (data['drops'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
        setState(() {
          _remoteDrops = list;
          _webStatus = 'Connected! ${list.length} file(s) available.';
        });
      } else {
        setState(() => _webStatus = 'Server responded with HTTP ${res.statusCode}');
      }
    } catch (e) {
      setState(() => _webStatus = 'Could not reach server. Check URL & Wi-Fi.');
    } finally {
      if (mounted) setState(() => _connectingWeb = false);
    }
  }

  Future<void> _uploadToWebServer() async {
    if (_receiveOnly) {
      _snack('Receive-only mode is ON');
      return;
    }
    if (_webServerUrl.isEmpty) {
      _snack('Connect to a Web App URL first');
      return;
    }
    final picked = await FilePicker.pickFiles(type: FileType.any);
    if (picked.isEmpty) return;

    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      final file = File(path);
      final total = await file.length();
      setState(() {
        _uploadProgress = 0;
        _uploadLabel = 'Sending ${pf.name} (${formatBytes(total)})…';
      });
      try {
        final uri = Uri.parse('$_webServerUrl/api/drop');
        final req = http.StreamedRequest('POST', uri);
        req.contentLength = total;
        req.headers['X-File-Name'] = Uri.encodeComponent(pf.name);
        req.headers['X-File-Type'] = guessMimeType(pf.name);
        req.headers['X-File-Size'] = '$total';
        req.headers['X-Sender-Name'] = _deviceName;
        if (_roomCode.isNotEmpty) req.headers['X-Room-Code'] = _roomCode;

        int sent = 0;
        file.openRead().listen(
          (chunk) {
            req.sink.add(chunk);
            sent += chunk.length;
            if (mounted && total > 0) {
              setState(() => _uploadProgress = sent / total);
            }
          },
          onDone: () => req.sink.close(),
          onError: (e) => req.sink.addError(e),
        );

        final response = await req.send();
        if (response.statusCode >= 200 && response.statusCode < 300) {
          _recordHistory(TransferRecord(
            id: DateTime.now().millisecondsSinceEpoch.toString(),
            name: pf.name,
            size: total,
            category: classifyFile(pf.name),
            direction: 'sent',
            method: 'Web Room',
            peer: _roomCode.isNotEmpty ? 'Room $_roomCode' : 'Web App',
            status: 'completed',
            timestamp: DateTime.now(),
          ));
          _snack('Sent ${pf.name} to Web App!');
          await _connectWebServer();
        } else {
          _snack('Upload failed (HTTP ${response.statusCode})');
        }
      } catch (_) {
        _snack('Upload failed — check connection');
      } finally {
        if (mounted) {
          setState(() {
            _uploadProgress = null;
            _uploadLabel = null;
          });
        }
      }
    }
  }

  Future<void> _downloadFromWebServer(Map<String, dynamic> drop) async {
    final id = drop['id']?.toString() ?? '';
    final name = sanitizeFileName(drop['name']?.toString() ?? 'download.bin');
    final size = (drop['size'] as num?)?.toInt() ?? 0;
    if (id.isEmpty) return;

    setState(() {
      _uploadProgress = 0;
      _uploadLabel = 'Downloading $name…';
    });
    try {
      final dir = await getApplicationDocumentsDirectory();
      final saveDir = Directory('${dir.path}/FlashDropReceived');
      if (!await saveDir.exists()) await saveDir.create(recursive: true);
      final outFile = File('${saveDir.path}/$name');
      final sink = outFile.openWrite();

      final client = http.Client();
      final req = http.Request('GET', Uri.parse('$_webServerUrl/api/drop/$id'));
      final res = await client.send(req);
      if (res.statusCode != 200) {
        await sink.close();
        client.close();
        _snack('Download failed (HTTP ${res.statusCode})');
        return;
      }
      int received = 0;
      await for (final chunk in res.stream) {
        sink.add(chunk);
        received += chunk.length;
        if (mounted && size > 0) setState(() => _uploadProgress = received / size);
      }
      await sink.flush();
      await sink.close();
      client.close();

      _recordHistory(TransferRecord(
        id: id,
        name: name,
        size: received,
        category: classifyFile(name),
        direction: 'received',
        method: 'Web Room',
        peer: drop['senderName']?.toString() ?? 'Web App',
        status: 'completed',
        timestamp: DateTime.now(),
      ));
      _snack('Saved $name (${formatBytes(received)})');
    } catch (_) {
      _snack('Download failed');
    } finally {
      if (mounted) {
        setState(() {
          _uploadProgress = null;
          _uploadLabel = null;
        });
      }
    }
  }

  void _openInfo(String type) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => InfoDetailScreen(type: type)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _buildShareTab(),
      _buildConnectWebTab(),
      _buildHistoryTab(),
      _buildMoreTab(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF4F46E5), Color(0xFF0EA5E9)],
                ),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.bolt_rounded, color: Colors.white, size: 20),
            ),
            const SizedBox(width: 10),
            const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('FlashDrop', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
                Text('1 TB Direct & Offline Sharing', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w400)),
              ],
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: Chip(
              visualDensity: VisualDensity.compact,
              side: BorderSide.none,
              avatar: Icon(
                _server.isRunning ? Icons.wifi_tethering_rounded : Icons.wifi_off_rounded,
                size: 16,
                color: _server.isRunning ? Colors.green : null,
              ),
              label: Text(_server.isRunning ? 'Live' : 'Idle', style: const TextStyle(fontSize: 12)),
            ),
          ),
        ],
      ),
      body: pages[_tabIndex],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (i) => setState(() => _tabIndex = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.bolt_rounded), label: 'Share'),
          NavigationDestination(icon: Icon(Icons.language_rounded), label: 'Web Link'),
          NavigationDestination(icon: Icon(Icons.history_rounded), label: 'History'),
          NavigationDestination(icon: Icon(Icons.menu_rounded), label: 'More'),
        ],
      ),
    );
  }

  Widget _buildShareTab() {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Offline Hotspot Server Card
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Icon(
                      _server.isRunning ? Icons.wifi_tethering_rounded : Icons.portable_wifi_off_rounded,
                      color: _server.isRunning ? Colors.green : cs.primary,
                      size: 28,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _server.isRunning ? 'Offline Server Running' : 'Offline Wi-Fi / Hotspot Server',
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                          ),
                          Text(
                            _server.isRunning
                                ? 'Open this URL or scan QR on any phone/PC — zero internet!'
                                : 'Share movies, APKs, PDFs, Excel, images to any browser offline.',
                            style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (_server.isRunning) ...[
                  const SizedBox(height: 16),
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: QrImageView(
                        data: _server.primaryUrl,
                        version: QrVersions.auto,
                        size: 180,
                        backgroundColor: Colors.white,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: cs.surfaceContainerHighest.withAlpha(140),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: SelectableText(
                            _server.primaryUrl,
                            style: const TextStyle(fontWeight: FontWeight.w600, fontFamily: 'monospace'),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Copy URL',
                          icon: const Icon(Icons.copy_rounded, size: 18),
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: _server.primaryUrl));
                            _snack('Copied ${_server.primaryUrl}');
                          },
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _toggleServer,
                        icon: Icon(_server.isRunning ? Icons.stop_rounded : Icons.play_arrow_rounded),
                        label: Text(_server.isRunning ? 'Stop Server' : 'Start Offline Server'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.tonalIcon(
                        onPressed: _pickAndShareOffline,
                        icon: const Icon(Icons.add_rounded),
                        label: const Text('Send Any File'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),

        // Instant Text Box
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Instant Text & Links', style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _textNoteCtrl,
                        decoration: const InputDecoration(
                          hintText: 'Share a note or link to connected browsers…',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      onPressed: () {
                        final t = _textNoteCtrl.text.trim();
                        if (t.isEmpty) return;
                        _server.addText(t);
                        _textNoteCtrl.clear();
                        _snack('Shared text to offline portal');
                      },
                      icon: const Icon(Icons.send_rounded),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),

        // Shared Files List
        Text(
          'Shared & Received Files (${_server.files.length})',
          style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        if (_server.files.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Column(
                children: [
                  Icon(Icons.cloud_upload_outlined, size: 40, color: cs.outline),
                  const SizedBox(height: 8),
                  const Text('No files shared yet', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(
                    'Tap "Send Any File" to share PDFs, videos, movies, APKs, Excel, or images.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          )
        else
          for (final f in _server.files)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: categoryColor(f.category).withAlpha(35),
                  child: Icon(categoryIcon(f.category), color: categoryColor(f.category)),
                ),
                title: Text(f.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text('${formatBytes(f.size)} • ${f.sender}'),
                trailing: IconButton(
                  icon: const Icon(Icons.delete_outline_rounded),
                  onPressed: () => _server.removeFile(f.id),
                ),
              ),
            ),
        const SizedBox(height: 16),
        Center(
          child: Text(
            'Developed by $kDeveloperName • Up to 1 TB Local Stream',
            style: TextStyle(fontSize: 11, color: cs.onSurfaceVariant),
          ),
        ),
      ],
    );
  }

  Widget _buildConnectWebTab() {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('App ↔ Web Connection', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(
                  'Connect directly to the FlashDrop Web App (local PC or hosted server) to upload or download files.',
                  style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _serverUrlCtrl,
                  keyboardType: TextInputType.url,
                  decoration: const InputDecoration(
                    labelText: 'FlashDrop Web URL',
                    hintText: 'http://192.168.1.5:3000 or https://...',
                    border: OutlineInputBorder(),
                    prefixIcon: Icon(Icons.link_rounded),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _roomCodeCtrl,
                  textCapitalization: TextCapitalization.characters,
                  decoration: const InputDecoration(
                    labelText: '6-Digit Room Code (optional)',
                    hintText: 'e.g. AB12CD',
                    border: OutlineInputBorder(),
                    prefixIcon: Icon(Icons.meeting_room_outlined),
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _connectingWeb ? null : _connectWebServer,
                        icon: _connectingWeb
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                            : const Icon(Icons.sync_rounded),
                        label: const Text('Connect & Refresh'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.tonalIcon(
                        onPressed: _uploadToWebServer,
                        icon: const Icon(Icons.upload_file_rounded),
                        label: const Text('Send File'),
                      ),
                    ),
                  ],
                ),
                if (_webStatus != null) ...[
                  const SizedBox(height: 10),
                  Text(_webStatus!, style: TextStyle(fontSize: 12, color: cs.primary, fontWeight: FontWeight.w600)),
                ],
                if (_uploadProgress != null) ...[
                  const SizedBox(height: 12),
                  Text(_uploadLabel ?? 'Transferring…', style: const TextStyle(fontSize: 12)),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: _uploadProgress!.clamp(0.0, 1.0)),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'Files in Web Drop Box (${_remoteDrops.length})',
          style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        if (_remoteDrops.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'Connect to a FlashDrop Web App URL above to see and download shared files.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
              ),
            ),
          )
        else
          for (final d in _remoteDrops)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: categoryColor(d['category']?.toString() ?? 'other').withAlpha(35),
                  child: Icon(
                    categoryIcon(d['category']?.toString() ?? 'other'),
                    color: categoryColor(d['category']?.toString() ?? 'other'),
                  ),
                ),
                title: Text(d['name']?.toString() ?? 'File', maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text('${formatBytes((d['size'] as num?)?.toInt() ?? 0)} • ${d['senderName'] ?? 'Device'}'),
                trailing: IconButton(
                  tooltip: 'Download to phone',
                  icon: const Icon(Icons.download_rounded),
                  onPressed: () => _downloadFromWebServer(d),
                ),
              ),
            ),
      ],
    );
  }

  Widget _buildHistoryTab() {
    final cs = Theme.of(context).colorScheme;
    final filtered = _historyFilter == 'all'
        ? _history
        : _history.where((h) => h.category == _historyFilter).toList();
    final totalBytes = _history.fold<int>(0, (sum, h) => sum + h.size);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${_history.length} Transfers', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                      Text('${formatBytes(totalBytes)} total moved • Limit 1 TB', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                    ],
                  ),
                ),
                TextButton.icon(
                  onPressed: () async {
                    setState(() => _history.clear());
                    await _savePref('history_v1', '[]');
                    _snack('History cleared');
                  },
                  icon: const Icon(Icons.delete_sweep_rounded),
                  label: const Text('Clear'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final cat in ['all', 'image', 'video', 'document', 'spreadsheet', 'apk', 'archive', 'text'])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(cat == 'all' ? 'All' : cat.toUpperCase()),
                    selected: _historyFilter == cat,
                    onSelected: (_) => setState(() => _historyFilter = cat),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        if (filtered.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: Text(
                _incognito ? 'Incognito mode is ON — history is paused.' : 'No transfer history yet.',
                textAlign: TextAlign.center,
                style: TextStyle(color: cs.onSurfaceVariant),
              ),
            ),
          )
        else
          for (final h in filtered)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: categoryColor(h.category).withAlpha(35),
                  child: Icon(categoryIcon(h.category), color: categoryColor(h.category)),
                ),
                title: Text(h.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text('${h.direction == 'sent' ? 'Sent' : 'Received'} • ${formatBytes(h.size)} • ${h.method}'),
                trailing: Icon(
                  h.direction == 'sent' ? Icons.north_east_rounded : Icons.south_west_rounded,
                  color: h.direction == 'sent' ? const Color(0xFF4F46E5) : Colors.green,
                ),
              ),
            ),
      ],
    );
  }

  Widget _buildMoreTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.palette_outlined),
                title: const Text('Theme'),
                trailing: DropdownButton<ThemeMode>(
                  value: widget.themeMode,
                  underline: const SizedBox.shrink(),
                  items: const [
                    DropdownMenuItem(value: ThemeMode.system, child: Text('System')),
                    DropdownMenuItem(value: ThemeMode.light, child: Text('Light')),
                    DropdownMenuItem(value: ThemeMode.dark, child: Text('Dark')),
                  ],
                  onChanged: (m) {
                    if (m != null) widget.onThemeChanged(m);
                  },
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.badge_outlined),
                title: const Text('Device Name'),
                subtitle: Text(_deviceName),
                onTap: () => _editTextDialog('Device Name', _deviceName, (v) async {
                  setState(() => _deviceName = v.isEmpty ? 'Android Phone' : v);
                  await _savePref('device_name', _deviceName);
                  _syncServerSettings();
                }),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.pin_outlined),
                title: const Text('Offline Server PIN'),
                subtitle: Text(_pin.isEmpty ? 'Disabled (open on local Wi-Fi)' : 'Protected (PIN set)'),
                onTap: () => _editTextDialog('Optional PIN (blank to disable)', _pin, (v) async {
                  setState(() => _pin = v);
                  await _savePref('server_pin', _pin);
                  _syncServerSettings();
                }),
              ),
              const Divider(height: 1),
              SwitchListTile(
                secondary: const Icon(Icons.shield_outlined),
                title: const Text('Receive-Only Mode'),
                subtitle: const Text('Block outgoing sends'),
                value: _receiveOnly,
                onChanged: (v) async {
                  setState(() => _receiveOnly = v);
                  await _savePref('receive_only', v);
                  _syncServerSettings();
                },
              ),
              const Divider(height: 1),
              SwitchListTile(
                secondary: const Icon(Icons.visibility_off_outlined),
                title: const Text('Incognito Mode'),
                subtitle: const Text('Do not record transfer history'),
                value: _incognito,
                onChanged: (v) async {
                  setState(() => _incognito = v);
                  await _savePref('incognito', v);
                },
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.help_outline_rounded),
                title: const Text('Help & Offline Guide'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openInfo('help'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.lock_outline_rounded),
                title: const Text('Security & Encryption'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openInfo('security'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.privacy_tip_outlined),
                title: const Text('Privacy Policy'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openInfo('privacy'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.gavel_rounded),
                title: const Text('Terms of Service'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openInfo('terms'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.person_outline_rounded),
                title: const Text('About Developer'),
                subtitle: const Text('Piyush Pal • github.com/piyushpalking'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openInfo('about'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.code_rounded),
                title: const Text('Open GitHub Profile'),
                subtitle: const Text(kDeveloperGithub),
                trailing: const Icon(Icons.open_in_new_rounded),
                onTap: () async {
                  final uri = Uri.parse(kDeveloperGithub);
                  if (await canLaunchUrl(uri)) {
                    await launchUrl(uri, mode: LaunchMode.externalApplication);
                  }
                },
              ),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _editTextDialog(String title, String initial, Future<void> Function(String) onSave) async {
    final ctrl = TextEditingController(text: initial);
    final res = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(controller: ctrl, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: const Text('Save')),
        ],
      ),
    );
    if (res != null) await onSave(res);
  }
}

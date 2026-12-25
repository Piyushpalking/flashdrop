import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

import 'models.dart';

class LocalOfflineServer {
  HttpServer? _server;
  int port = 8080;
  String? pin;
  bool receiveOnly = false;
  String deviceName = 'Android Phone';
  String? _primaryIp;
  List<String> allIps = [];

  final List<SharedFileItem> files = [];
  final List<SharedTextNote> texts = [];

  void Function(SharedFileItem item, String direction)? onFileEvent;
  void Function(SharedTextNote note)? onTextReceived;
  void Function()? onChanged;

  bool get isRunning => _server != null;
  String get primaryUrl => _primaryIp != null ? 'http://$_primaryIp:$port' : 'http://127.0.0.1:$port';

  String _hashPin(String raw) {
    return sha256.convert(utf8.encode('flashdrop:$raw')).toString();
  }

  String _randomId() {
    final rng = Random.secure();
    return List.generate(8, (_) => rng.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  }

  Future<List<String>> _discoverLocalIps() async {
    final ips = <String>[];
    try {
      final ifaces = await NetworkInterface.list(type: InternetAddressType.IPv4);
      for (final iface in ifaces) {
        for (final addr in iface.addresses) {
          if (!addr.isLoopback) {
            ips.add(addr.address);
          }
        }
      }
    } catch (_) {}
    // Prefer hotspot/Wi-Fi ranges first
    ips.sort((a, b) {
      int score(String ip) {
        if (ip.startsWith('192.168.43.')) return 0; // Android hotspot default
        if (ip.startsWith('192.168.')) return 1;
        if (ip.startsWith('10.')) return 2;
        if (ip.startsWith('172.')) return 3;
        return 4;
      }

      return score(a).compareTo(score(b));
    });
    return ips;
  }

  Future<String> _getReceiveDir() async {
    final base = await getApplicationDocumentsDirectory();
    final dir = Directory('${base.path}/FlashDropReceived');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir.path;
  }

  Future<void> start({int desiredPort = 8080}) async {
    await stop();
    port = desiredPort;
    allIps = await _discoverLocalIps();
    _primaryIp = allIps.isNotEmpty ? allIps.first : '127.0.0.1';

    try {
      _server = await HttpServer.bind(InternetAddress.anyIPv4, port, shared: true);
    } catch (_) {
      // Fallback to an ephemeral port if desiredPort is busy
      _server = await HttpServer.bind(InternetAddress.anyIPv4, 0, shared: true);
      port = _server!.port;
    }

    _server!.listen(_handleRequest, onError: (_) {});
    onChanged?.call();
  }

  Future<void> stop() async {
    final srv = _server;
    _server = null;
    if (srv != null) {
      await srv.close(force: true);
    }
    onChanged?.call();
  }

  Future<void> addLocalFile(String filePath, String fileName, int size) async {
    final item = SharedFileItem(
      id: _randomId(),
      name: sanitizeFileName(fileName),
      path: filePath,
      size: size,
      category: classifyFile(fileName),
      sender: deviceName,
      createdAt: DateTime.now(),
    );
    files.insert(0, item);
    onFileEvent?.call(item, 'sent');
    onChanged?.call();
  }

  void removeFile(String id) {
    files.removeWhere((f) => f.id == id);
    onChanged?.call();
  }

  void addText(String text, {String? sender}) {
    final note = SharedTextNote(
      id: _randomId(),
      text: text.trim(),
      sender: sender ?? deviceName,
      createdAt: DateTime.now(),
    );
    texts.insert(0, note);
    if (texts.length > 100) texts.removeLast();
    onChanged?.call();
  }

  bool _checkPin(HttpRequest req) {
    if (pin == null || pin!.trim().isEmpty) return true;
    final provided = (req.headers.value('x-drop-pin') ?? req.uri.queryParameters['pin'] ?? '').trim();
    if (provided.isEmpty) return false;
    return _hashPin(provided) == _hashPin(pin!.trim());
  }

  void _setCorsHeaders(HttpResponse res) {
    res.headers.set('Access-Control-Allow-Origin', '*');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Range, X-File-Name, X-File-Size, X-Drop-Pin, X-Sender-Name');
    res.headers.set('X-Content-Type-Options', 'nosniff');
  }

  Future<void> _sendJson(HttpResponse res, int status, Map<String, dynamic> body) async {
    _setCorsHeaders(res);
    res.statusCode = status;
    res.headers.contentType = ContentType.json;
    res.write(jsonEncode(body));
    await res.close();
  }

  Future<void> _handleRequest(HttpRequest req) async {
    final res = req.response;
    _setCorsHeaders(res);

    if (req.method == 'OPTIONS') {
      res.statusCode = HttpStatus.noContent;
      await res.close();
      return;
    }

    final path = req.uri.path;

    try {
      if (path == '/' || path == '/index.html') {
        res.statusCode = HttpStatus.ok;
        res.headers.contentType = ContentType.html;
        res.write(_buildPortalHtml());
        await res.close();
        return;
      }

      if (path == '/api/info') {
        await _sendJson(res, HttpStatus.ok, {
          'name': 'FlashDrop Android Offline Server',
          'deviceName': deviceName,
          'developer': kDeveloperName,
          'github': kDeveloperGithub,
          'version': kAppVersion,
          'hasPin': pin != null && pin!.trim().isNotEmpty,
          'receiveOnly': receiveOnly,
          'maxDirectTransferBytes': kOneTbBytes,
          'localAddresses': allIps.map((ip) => {'address': ip, 'url': 'http://$ip:$port'}).toList(),
        });
        return;
      }

      if (path == '/api/files' && req.method == 'GET') {
        if (!_checkPin(req)) {
          await _sendJson(res, HttpStatus.forbidden, {'error': 'PIN required', 'pinRequired': true});
          return;
        }
        await _sendJson(res, HttpStatus.ok, {
          'files': files.map((f) => f.toJson()).toList(),
        });
        return;
      }

      if (path == '/api/upload' && req.method == 'POST') {
        if (!_checkPin(req)) {
          await _sendJson(res, HttpStatus.forbidden, {'error': 'PIN required', 'pinRequired': true});
          return;
        }
        final rawName = req.headers.value('x-file-name') ?? 'received-file.bin';
        final fileName = sanitizeFileName(rawName);
        final sender = (req.headers.value('x-sender-name') ?? 'Browser Device').trim();
        final id = _randomId();
        final dirPath = await _getReceiveDir();
        final targetPath = '$dirPath/${id}_$fileName';
        final outFile = File(targetPath);
        final sink = outFile.openWrite();
        int written = 0;

        try {
          await for (final chunk in req) {
            written += chunk.length;
            if (written > kOneTbBytes) {
              await sink.close();
              if (await outFile.exists()) await outFile.delete();
              await _sendJson(res, HttpStatus.requestEntityTooLarge, {'error': 'Exceeds 1 TB limit'});
              return;
            }
            sink.add(chunk);
          }
          await sink.flush();
          await sink.close();
        } catch (e) {
          await sink.close();
          if (await outFile.exists()) await outFile.delete();
          await _sendJson(res, HttpStatus.internalServerError, {'error': 'Upload failed'});
          return;
        }

        final item = SharedFileItem(
          id: id,
          name: fileName,
          path: targetPath,
          size: written,
          category: classifyFile(fileName),
          sender: sender.isEmpty ? 'Browser Device' : sender,
          createdAt: DateTime.now(),
        );
        files.insert(0, item);
        onFileEvent?.call(item, 'received');
        onChanged?.call();
        await _sendJson(res, HttpStatus.created, {'file': item.toJson()});
        return;
      }

      if (path.startsWith('/api/file/') && req.method == 'GET') {
        if (!_checkPin(req)) {
          await _sendJson(res, HttpStatus.forbidden, {'error': 'PIN required', 'pinRequired': true});
          return;
        }
        final id = path.substring('/api/file/'.length);
        final match = files.where((f) => f.id == id).toList();
        if (match.isEmpty) {
          await _sendJson(res, HttpStatus.notFound, {'error': 'File not found'});
          return;
        }
        final item = match.first;
        final file = File(item.path);
        if (!await file.exists()) {
          await _sendJson(res, HttpStatus.notFound, {'error': 'File no longer available on device'});
          return;
        }

        final total = await file.length();
        final mime = guessMimeType(item.name);
        final encoded = Uri.encodeComponent(item.name);
        res.headers.set('Accept-Ranges', 'bytes');
        res.headers.set('Content-Type', mime);
        res.headers.set('Content-Disposition', 'attachment; filename="${item.name.replaceAll('"', '')}"; filename*=UTF-8\'\'$encoded');

        final rangeHeader = req.headers.value('range');
        if (rangeHeader != null && rangeHeader.startsWith('bytes=')) {
          final rangeMatch = RegExp(r'^bytes=(\d*)-(\d*)$').firstMatch(rangeHeader);
          if (rangeMatch != null) {
            final startStr = rangeMatch.group(1) ?? '';
            final endStr = rangeMatch.group(2) ?? '';
            final start = startStr.isNotEmpty ? int.tryParse(startStr) ?? 0 : 0;
            final end = endStr.isNotEmpty ? min(int.tryParse(endStr) ?? (total - 1), total - 1) : total - 1;
            if (start <= end && start < total) {
              res.statusCode = HttpStatus.partialContent;
              res.headers.set('Content-Range', 'bytes $start-$end/$total');
              res.headers.set('Content-Length', '${end - start + 1}');
              await res.addStream(file.openRead(start, end + 1));
              await res.close();
              return;
            }
          }
          res.statusCode = HttpStatus.requestedRangeNotSatisfiable;
          await res.close();
          return;
        }

        res.statusCode = HttpStatus.ok;
        res.headers.set('Content-Length', '$total');
        await res.addStream(file.openRead());
        await res.close();
        return;
      }

      if (path == '/api/texts' && req.method == 'GET') {
        if (!_checkPin(req)) {
          await _sendJson(res, HttpStatus.forbidden, {'error': 'PIN required', 'pinRequired': true});
          return;
        }
        await _sendJson(res, HttpStatus.ok, {
          'texts': texts.map((t) => t.toJson()).toList(),
        });
        return;
      }

      if (path == '/api/text' && req.method == 'POST') {
        if (!_checkPin(req)) {
          await _sendJson(res, HttpStatus.forbidden, {'error': 'PIN required', 'pinRequired': true});
          return;
        }
        final bodyStr = await utf8.decoder.bind(req).join();
        final data = jsonDecode(bodyStr) as Map<String, dynamic>;
        final txt = (data['text']?.toString() ?? '').trim();
        if (txt.isEmpty) {
          await _sendJson(res, HttpStatus.badRequest, {'error': 'Empty text'});
          return;
        }
        final sender = (data['sender']?.toString() ?? 'Browser Device').trim();
        final note = SharedTextNote(
          id: _randomId(),
          text: txt,
          sender: sender.isEmpty ? 'Browser Device' : sender,
          createdAt: DateTime.now(),
        );
        texts.insert(0, note);
        if (texts.length > 100) texts.removeLast();
        onTextReceived?.call(note);
        onChanged?.call();
        await _sendJson(res, HttpStatus.created, {'note': note.toJson()});
        return;
      }

      await _sendJson(res, HttpStatus.notFound, {'error': 'Not found'});
    } catch (_) {
      try {
        await _sendJson(res, HttpStatus.internalServerError, {'error': 'Server error'});
      } catch (_) {}
    }
  }

  String _buildPortalHtml() {
    final safeName = const HtmlEscape().convert(deviceName);
    return '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FlashDrop Offline — $safeName</title>
<style>
  :root{--bg:#f8fafc;--card:#fff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--accent:#4f46e5;--accent2:#0ea5e9;}
  @media(prefers-color-scheme:dark){:root{--bg:#020617;--card:#0f172a;--text:#f8fafc;--muted:#94a3b8;--border:#1e293b;}}
  *{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  body{margin:0;background:var(--bg);color:var(--text);padding:16px}
  .wrap{max-width:760px;margin:0 auto}
  header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
  .brand{display:flex;align-items:center;gap:10px}
  .logo{width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:grid;place-items:center;color:#fff;font-weight:900;font-size:20px}
  .card{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:18px;margin-bottom:16px}
  .drop{border:2px dashed var(--border);border-radius:14px;padding:28px 16px;text-align:center;cursor:pointer;transition:.15s}
  .drop:hover{border-color:var(--accent)}
  button,.btn{background:var(--accent);color:#fff;border:0;border-radius:10px;padding:9px 16px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block;font-size:13px}
  button.sec{background:transparent;color:var(--text);border:1px solid var(--border)}
  input,textarea{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:14px}
  .row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)}
  .row:last-child{border-bottom:0}
  .bar{height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-top:8px}
  .bar>i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent2));width:0}
  small,.muted{color:var(--muted)}
  footer{text-align:center;color:var(--muted);font-size:12px;margin-top:24px}
  footer a{color:var(--accent);text-decoration:none}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo">⚡</div>
      <div><strong>FlashDrop Offline</strong><br><small>Connected to $safeName • No Internet Needed</small></div>
    </div>
    <button class="sec" onclick="refreshAll()">Refresh</button>
  </header>

  <div id="pinBox" class="card" style="display:none">
    <strong>PIN Required</strong>
    <p class="muted" style="font-size:13px;margin:6px 0 10px">Enter the PIN shown in the FlashDrop Android app.</p>
    <div style="display:flex;gap:8px"><input id="pinInput" type="password" placeholder="PIN"><button onclick="savePin()">Unlock</button></div>
  </div>

  <div class="card">
    <h3 style="margin:0 0 8px">Send Any File to $safeName</h3>
    <p class="muted" style="margin:0 0 12px;font-size:13px">PDF, Image, Video, Movie, Excel, APK, ZIP, Text — streams straight to disk up to 1 TB.</p>
    <label class="drop" style="display:block">
      <input id="fileInput" type="file" multiple style="display:none" onchange="uploadFiles(this.files)">
      <strong>Tap to pick files or drag & drop here</strong>
    </label>
    <div id="prog" style="margin-top:12px"></div>
  </div>

  <div class="card">
    <h3 style="margin:0 0 8px">Files on $safeName</h3>
    <div id="files"><small>Loading…</small></div>
  </div>

  <div class="card">
    <h3 style="margin:0 0 8px">Instant Text & Links</h3>
    <textarea id="txt" rows="3" placeholder="Type text or paste a link…"></textarea>
    <div style="margin-top:8px;text-align:right"><button onclick="sendText()">Send Text</button></div>
    <div id="texts" style="margin-top:12px"></div>
  </div>

  <footer>FlashDrop Offline Portal • Developed by <strong>$kDeveloperName</strong> • <a href="$kDeveloperGithub" target="_blank" rel="noopener">GitHub</a></footer>
</div>
<script>
let PIN = sessionStorage.getItem('fd_pin') || '';
function h(extra){return Object.assign(PIN?{'X-Drop-Pin':PIN}:{},extra||{})}
function fmt(b){if(!b)return'0 B';const u=['B','KB','MB','GB','TB'];let i=0;while(b>=1024&&i<u.length-1){b/=1024;i++}return(b>=100||i===0?b.toFixed(0):b.toFixed(1))+' '+u[i]}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function savePin(){PIN=document.getElementById('pinInput').value.trim();sessionStorage.setItem('fd_pin',PIN);refreshAll()}
async function refreshAll(){
  const r=await fetch('/api/files',{headers:h()});
  if(r.status===403){document.getElementById('pinBox').style.display='block';return}
  document.getElementById('pinBox').style.display='none';
  const d=await r.json();
  const box=document.getElementById('files');
  if(!d.files.length){box.innerHTML='<small>No files shared yet. Pick a file in the Android app or upload above.</small>';}
  else{box.innerHTML=d.files.map(f=>{const q=PIN?'?pin='+encodeURIComponent(PIN):'';return '<div class="row"><div style="min-width:0"><strong style="word-break:break-all">'+esc(f.name)+'</strong><br><small>'+fmt(f.size)+' • '+esc(f.sender)+'</small></div><a class="btn" href="/api/file/'+f.id+q+'" download>Download</a></div>'}).join('')}
  const tr=await fetch('/api/texts',{headers:h()});
  if(tr.ok){const td=await tr.json();document.getElementById('texts').innerHTML=td.texts.map(t=>'<div class="row"><div style="min-width:0"><small><strong>'+esc(t.sender)+'</strong></small><div style="white-space:pre-wrap;word-break:break-word;font-size:14px">'+esc(t.text)+'</div></div></div>').join('')}
}
function uploadFiles(list){
  const prog=document.getElementById('prog');
  Array.from(list).forEach(file=>{
    const el=document.createElement('div');
    el.style.marginTop='10px';
    el.innerHTML='<small><strong>'+esc(file.name)+'</strong> ('+fmt(file.size)+') — <span class="st">0%</span></small><div class="bar"><i></i></div>';
    prog.prepend(el);
    const bar=el.querySelector('i'),st=el.querySelector('.st');
    const xhr=new XMLHttpRequest();
    const t0=Date.now();
    xhr.open('POST','/api/upload',true);
    xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
    xhr.setRequestHeader('X-File-Size',String(file.size));
    if(PIN)xhr.setRequestHeader('X-Drop-Pin',PIN);
    xhr.upload.onprogress=e=>{if(e.lengthComputable){const p=Math.round(e.loaded/e.total*100);const sp=e.loaded/Math.max(0.1,(Date.now()-t0)/1000);bar.style.width=p+'%';st.textContent=p+'% • '+fmt(sp)+'/s'}};
    xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300){bar.style.width='100%';st.textContent='Done!';refreshAll()}else{st.textContent='Error ('+xhr.status+')'}};
    xhr.onerror=()=>{st.textContent='Network error'};
    xhr.send(file);
  });
}
async function sendText(){
  const el=document.getElementById('txt');const text=el.value.trim();if(!text)return;
  const r=await fetch('/api/text',{method:'POST',headers:h({'Content-Type':'application/json'}),body:JSON.stringify({text})});
  if(r.ok){el.value='';refreshAll()}
}
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();uploadFiles(e.dataTransfer.files)}});
refreshAll();
setInterval(refreshAll,8000);
</script>
</body>
</html>''';
  }
}

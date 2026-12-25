import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'models.dart';

class InfoDetailScreen extends StatelessWidget {
  final String type; // 'about' | 'terms' | 'privacy' | 'security' | 'help'

  const InfoDetailScreen({super.key, required this.type});

  Future<void> _openGithub() async {
    final uri = Uri.parse(kDeveloperGithub);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    String title = 'About';
    Widget body;

    switch (type) {
      case 'about':
        title = 'About Developer';
        body = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  children: [
                    Container(
                      width: 76,
                      height: 76,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF4F46E5), Color(0xFF0EA5E9)],
                        ),
                        borderRadius: BorderRadius.circular(22),
                      ),
                      child: const Center(
                        child: Text(
                          'PP',
                          style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Chip(
                      label: const Text('Developed by'),
                      backgroundColor: cs.primaryContainer,
                      side: BorderSide.none,
                    ),
                    const SizedBox(height: 6),
                    Text(kDeveloperName, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 6),
                    const Text(
                      'Creator & Lead Developer of FlashDrop — universal, ultra-fast, simple file sharing across Android and Web.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: _openGithub,
                      icon: const Icon(Icons.open_in_new_rounded),
                      label: const Text('github.com/piyushpalking'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            const Card(
              child: Column(
                children: [
                  ListTile(
                    leading: Icon(Icons.bolt_rounded, color: Color(0xFF4F46E5)),
                    title: Text('Maximum Speed Transfers'),
                    subtitle: Text('Direct streaming engine over local Wi-Fi/Hotspot and Web app servers.'),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.storage_rounded, color: Color(0xFF0EA5E9)),
                    title: Text('Up to 1 TB Direct Streaming'),
                    subtitle: Text('Zero full-file RAM buffering with HTTP Range pause/resume support.'),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.wifi_off_rounded, color: Color(0xFF10B981)),
                    title: Text('Works Offline Without Internet'),
                    subtitle: Text('Phone hosts a built-in Wi-Fi web portal + QR code for any browser.'),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.info_outline_rounded),
                    title: Text('Version $kAppVersion'),
                    subtitle: Text('Supports PDF, Images, Excel, APKs, Videos, Movies, ZIP, Text & more.'),
                  ),
                ],
              ),
            ),
          ],
        );
        break;

      case 'terms':
        title = 'Terms of Service';
        body = _docCard(context, 'Effective Date: December 23, 2026', const [
          ('1. Acceptance of Terms', 'By using FlashDrop (Android app, web app, or local offline server), you agree to these Terms of Service.'),
          ('2. Permitted & Prohibited Use', 'You may transfer any lawful file type including PDFs, images, spreadsheets, APKs, videos, movies, archives, and text. You are solely responsible for content you share. Distributing malware, pirated content, or unlawful material is prohibited.'),
          ('3. APK & Executable Caution', 'Only install APKs or open executable files sent by people you trust. FlashDrop does not scan third-party packages.'),
          ('4. 1 TB Streaming Limits', 'Direct and local transfers support files up to 1 TB (1,024 GB), subject to your device storage, filesystem limits, and Wi-Fi stability.'),
          ('5. Disclaimer', 'FlashDrop is provided "as is" without warranties. Developer Piyush Pal is not liable for data loss, interrupted transfers, or files received through the software.'),
          ('6. Contact', 'Reach out via GitHub: $kDeveloperGithub'),
        ]);
        break;

      case 'privacy':
        title = 'Privacy Policy';
        body = _docCard(context, 'Zero-Account • Privacy First', const [
          ('1. No Accounts or Tracking', 'FlashDrop requires no sign-up, phone number, email, or advertising trackers.'),
          ('2. Offline Local Transfers', 'When using the built-in Offline Server, files travel strictly over your local Wi-Fi or hotspot directly between your devices. No cloud server is involved.'),
          ('3. On-Device History', 'Settings and transfer history are stored only on your device. Enable Incognito Mode in Settings to skip saving history, or clear history anytime.'),
          ('4. PIN Protection', 'Optional local server PIN codes are compared using SHA-256 hashing and never exposed to clients.'),
          ('5. Web App Connections', 'When you explicitly connect to a FlashDrop Web Server URL, files are sent only to that server host.'),
          ('6. Contact', 'Developer: $kDeveloperName • $kDeveloperGithub'),
        ]);
        break;

      case 'security':
        title = 'Security & Encryption';
        body = _docCard(context, 'How FlashDrop protects your transfers', const [
          ('Local LAN Isolation', 'Offline Hotspot mode runs exclusively on your local Wi-Fi or hotspot network without sending bytes over the public internet.'),
          ('Optional PIN Lock', 'Require a shared PIN before any browser can view, upload, or download files from your phone.'),
          ('Receive-Only Mode', 'Block outgoing sharing with one toggle while still accepting incoming files.'),
          ('Safe File Handling', 'Filenames are sanitized against path traversal and active scripts/APKs are forced as downloads.'),
          ('Incognito Mode', 'Disable local transfer history logging whenever you want extra privacy.'),
        ]);
        break;

      default:
        title = 'Help & Offline Guide';
        body = _docCard(context, 'Quick start guides for every device combo', const [
          ('Offline (No Internet) Sharing', '1) Turn on your Phone Hotspot or join the same Wi-Fi.\n2) On the Share tab, tap "Start Offline Server".\n3) Scan the QR code from any laptop, iPhone, or Android browser to send & receive any file with zero internet!'),
          ('App ↔ Web Online Sharing', 'Open the "Connect Web" tab, enter your FlashDrop Web App URL (e.g. https://your-server or http://192.168.x.x:3000), optionally enter the 6-digit Room Code, and upload/download files directly.'),
          ('Sending Movies & Huge Files (Up to 1 TB)', 'FlashDrop streams uploads and downloads directly to disk with HTTP Range support so huge videos and archives do not crash your phone memory.'),
          ('Sharing APK Files', 'Select any APK using "Send Any File". On the receiving Android phone, allow "Install unknown apps" when prompted. Only install APKs you trust.'),
          ('Fastest Speed Tips', 'Use 5 GHz Wi-Fi or Phone Hotspot directly between devices for peak transfer speed.'),
        ]);
    }

    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [body],
      ),
    );
  }

  Widget _docCard(BuildContext context, String subtitle, List<(String, String)> sections) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(subtitle, style: TextStyle(color: Theme.of(context).colorScheme.primary, fontWeight: FontWeight.w600, fontSize: 13)),
            const SizedBox(height: 16),
            for (final s in sections) ...[
              Text(s.$1, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              Text(s.$2, style: TextStyle(fontSize: 14, height: 1.5, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              const SizedBox(height: 14),
            ],
          ],
        ),
      ),
    );
  }
}

import 'package:flutter_test/flutter_test.dart';
import 'package:flashdrop_android/main.dart';
import 'package:flashdrop_android/models.dart';

void main() {
  test('file classification and formatting work cleanly', () {
    expect(classifyFile('movie.mkv'), 'video');
    expect(classifyFile('app-release.apk'), 'apk');
    expect(classifyFile('budget.xlsx'), 'spreadsheet');
    expect(classifyFile('report.pdf'), 'document');
    expect(classifyFile('photo.png'), 'image');
    expect(classifyFile('notes.txt'), 'text');
    expect(formatBytes(1024), '1.0 KB');
    expect(formatBytes(kOneTbBytes), '1.0 TB');
  });

  testWidgets('FlashDrop app renders main navigation', (WidgetTester tester) async {
    await tester.pumpWidget(const FlashDropApp());
    await tester.pumpAndSettle();
    expect(find.text('FlashDrop'), findsOneWidget);
    expect(find.text('Share'), findsOneWidget);
    expect(find.text('Web Link'), findsOneWidget);
    expect(find.text('History'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
  });
}

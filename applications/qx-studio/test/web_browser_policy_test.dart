import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/web_browser_policy.dart';

void main() {
  group('parseWebBrowserAddress', () {
    test('adds HTTPS when the address has no scheme', () {
      expect(
        parseWebBrowserAddress('example.com/path')?.toString(),
        'https://example.com/path',
      );
    });

    test('preserves explicit HTTP and HTTPS addresses', () {
      expect(
        parseWebBrowserAddress('http://example.com')?.scheme,
        'http',
      );
      expect(
        parseWebBrowserAddress('https://example.com')?.scheme,
        'https',
      );
    });

    test('rejects empty and malformed addresses', () {
      expect(parseWebBrowserAddress('  '), isNull);
      expect(parseWebBrowserAddress('https://'), isNull);
      expect(parseWebBrowserAddress('not a valid address'), isNull);
    });

    test('rejects unsafe schemes and embedded credentials', () {
      expect(parseWebBrowserAddress('javascript:alert(1)'), isNull);
      expect(parseWebBrowserAddress('file:///etc/passwd'), isNull);
      expect(parseWebBrowserAddress('content://private/file'), isNull);
      expect(parseWebBrowserAddress('https://user:pass@example.com'), isNull);
    });
  });

  group('isAllowedWebBrowserUri', () {
    test('allows only HTTP and HTTPS URLs with a host and no credentials', () {
      expect(isAllowedWebBrowserUri(Uri.parse('https://example.com')), isTrue);
      expect(isAllowedWebBrowserUri(Uri.parse('http://example.com')), isTrue);
      expect(isAllowedWebBrowserUri(Uri.parse('javascript:alert(1)')), isFalse);
      expect(isAllowedWebBrowserUri(Uri.parse('file:///tmp/page.html')), isFalse);
      expect(
        isAllowedWebBrowserUri(Uri.parse('https://user:pass@example.com')),
        isFalse,
      );
    });
  });
}

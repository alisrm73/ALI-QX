import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/web_browser_policy.dart';
import 'package:qx_studio/services/web_browser_navigation.dart';

void main() {
  group('parseWebBrowserAddress', () {
    test('adds HTTPS when the address has no scheme', () {
      expect(
        parseWebBrowserAddress('example.com/path')?.toString(),
        'https://example.com/path',
      );
    });

    test('accepts explicit HTTPS addresses', () {
      expect(
        parseWebBrowserAddress('https://example.com')?.scheme,
        'https',
      );
    });

    test('rejects HTTP, empty, and malformed addresses', () {
      expect(parseWebBrowserAddress('http://example.com'), isNull);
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

  group('webBrowserSameWindowNavigationScript', () {
    test('routes new-context links into the current page and keeps HTTPS guard', () {
      expect(webBrowserSameWindowNavigationScript, contains("anchor.setAttribute('target', '_self')"));
      expect(webBrowserSameWindowNavigationScript, contains('window.open = function (url)'));
      expect(webBrowserSameWindowNavigationScript, contains("destination.protocol !== 'https:'"));
      expect(webBrowserSameWindowNavigationScript, contains('window.location.assign(destination.href)'));
    });
  });

  group('isAllowedWebBrowserUri', () {
    test('allows only HTTPS URLs with a host and no credentials', () {
      expect(isAllowedWebBrowserUri(Uri.parse('https://example.com')), isTrue);
      expect(isAllowedWebBrowserUri(Uri.parse('http://example.com')), isFalse);
      expect(isAllowedWebBrowserUri(Uri.parse('javascript:alert(1)')), isFalse);
      expect(isAllowedWebBrowserUri(Uri.parse('file:///tmp/page.html')), isFalse);
      expect(
        isAllowedWebBrowserUri(Uri.parse('https://user:pass@example.com')),
        isFalse,
      );
    });
  });
}


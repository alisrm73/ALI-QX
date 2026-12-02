import 'dart:io';

import 'package:html/dom.dart';
import 'package:html/parser.dart' as html_parser;

import 'qx_network_client.dart';

class WebPageContent {
  const WebPageContent({
    required this.url,
    required this.title,
    required this.description,
    required this.text,
    required this.headings,
  });

  final Uri url;
  final String title;
  final String description;
  final String text;
  final List<String> headings;
}

class WebReaderException implements Exception {
  const WebReaderException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Fetches public HTTPS pages and extracts readable text without executing page code.
class WebReaderService {
  WebReaderService({
    required QxNetworkClient client,
    this.maxRedirects = 5,
    this.maxTextCharacters = 30000,
  }) : _client = client;

  final QxNetworkClient _client;
  final int maxRedirects;
  final int maxTextCharacters;

  Future<WebPageContent> read(Uri url) async {
    var current = url;
    for (var redirects = 0; ; redirects++) {
      if (!_isAllowedUrl(current)) {
        throw const WebReaderException(
          'قارئ الصفحات يقبل روابط HTTPS الآمنة فقط.',
        );
      }

      final response = await _client.get(current, headers: const {
        'Accept': 'text/html,application/xhtml+xml',
        'User-Agent': 'ALI-QX/1.0 (QX Studio web reader)',
      });

      if (_isRedirect(response.statusCode)) {
        if (redirects >= maxRedirects) {
          throw const WebReaderException('تجاوزت الصفحة الحد الأقصى للتحويلات.');
        }
        final location = _header(response.headers, 'location');
        if (location == null || location.trim().isEmpty) {
          throw const WebReaderException('تحويل الصفحة لا يحتوي على وجهة صالحة.');
        }
        final next = current.resolve(location.trim());
        if (!_isAllowedUrl(next)) {
          throw const WebReaderException(
            'تم رفض تحويل غير آمن أو إلى اتصال غير مشفر.',
          );
        }
        current = next;
        continue;
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw WebReaderException(
          'تعذّر فتح الصفحة. رمز HTTP: ${response.statusCode}.',
        );
      }

      final contentType = _header(response.headers, 'content-type');
      if (contentType != null &&
          !contentType.toLowerCase().contains('text/html') &&
          !contentType.toLowerCase().contains('application/xhtml+xml')) {
        throw const WebReaderException('الرابط لا يعرض صفحة HTML قابلة للقراءة.');
      }

      return _extract(current, response.body);
    }
  }

  WebPageContent _extract(Uri url, String source) {
    final document = html_parser.parse(source);
    final title = _normalize(document.querySelector('title')?.text ?? '');
    final description = _normalize(
      document.querySelector('meta[name="description"]')?.attributes['content'] ??
          document.querySelector('meta[property="og:description"]')
              ?.attributes['content'] ??
          '',
    );

    document.querySelectorAll(
      'script,style,noscript,svg,canvas,iframe,nav,footer,header,aside,form,'
      'button,input,select,textarea,[hidden],[aria-hidden="true"]',
    ).forEach((element) => element.remove());

    final root = document.querySelector('article') ??
        document.querySelector('main') ??
        document.querySelector('[role="main"]') ??
        document.body ??
        document.createElement('body');
    final headings = root
        .querySelectorAll('h1,h2,h3')
        .map((element) => _normalize(element.text))
        .where((value) => value.isNotEmpty)
        .take(30)
        .toList(growable: false);
    final text = _normalize(root.text);
    if (text.isEmpty) {
      throw const WebReaderException('لم يُعثر على نص قابل للقراءة في الصفحة.');
    }

    return WebPageContent(
      url: url,
      title: title.isEmpty ? url.host : title,
      description: description,
      text: text.length > maxTextCharacters
          ? text.substring(0, maxTextCharacters)
          : text,
      headings: List.unmodifiable(headings),
    );
  }

  bool _isAllowedUrl(Uri uri) {
    if (!uri.hasAuthority ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        (uri.scheme != 'https' && uri.scheme != 'http')) {
      return false;
    }
    if (uri.scheme == 'https') return true;
    final address = InternetAddress.tryParse(uri.host);
    return uri.host == 'localhost' || (address?.isLoopback ?? false);
  }

  bool _isRedirect(int status) =>
      status == 301 ||
      status == 302 ||
      status == 303 ||
      status == 307 ||
      status == 308;

  String? _header(Map<String, List<String>> headers, String name) {
    for (final entry in headers.entries) {
      if (entry.key.toLowerCase() == name) {
        return entry.value.isEmpty ? null : entry.value.first;
      }
    }
    return null;
  }

  String _normalize(String value) =>
      value.replaceAll(RegExp(r'\s+'), ' ').trim();
}

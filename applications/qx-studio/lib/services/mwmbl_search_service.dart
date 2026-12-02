import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'qx_network_client.dart';

@immutable
class MwmblSearchResult {
  const MwmblSearchResult({
    required this.title,
    required this.url,
    required this.snippet,
  });

  final String title;
  final Uri url;
  final String snippet;
}

class MwmblSearchException implements Exception {
  const MwmblSearchException(this.message);
  final String message;

  @override
  String toString() => message;
}

/// Anonymous Mwmbl v2 integration. No API key or account is required.
class MwmblSearchService {
  MwmblSearchService({
    required QxNetworkClient client,
    Uri? endpoint,
    Uri? suggestionsEndpoint,
    this.maxResults = 10,
    this.maxSuggestions = 5,
    bool allowHttpForTesting = false,
  })  : _client = client,
        _allowHttpForTesting = allowHttpForTesting,
        _endpoint = endpoint ?? Uri.https(
          'api.mwmbl.org',
          '/api/v2/search/',
        ),
        _suggestionsEndpoint = suggestionsEndpoint ?? Uri.https(
          'api.mwmbl.org',
          '/api/v2/search/complete',
        );

  final QxNetworkClient _client;
  final bool _allowHttpForTesting;
  final Uri _endpoint;
  final Uri _suggestionsEndpoint;
  final int maxResults;
  final int maxSuggestions;

  // Mwmbl's anonymous API is rate-limited. Serialize search and autocomplete
  // requests and keep at least one second between request starts.
  Future<void> _requestGate = Future<void>.value();
  DateTime? _lastRequestStarted;

  Future<T> _runRateLimited<T>(Future<T> Function() action) async {
    final previous = _requestGate;
    final release = Completer<void>();
    _requestGate = release.future;
    await previous;
    try {
      final lastStarted = _lastRequestStarted;
      if (lastStarted != null) {
        final remaining =
            const Duration(seconds: 1) - DateTime.now().difference(lastStarted);
        if (remaining > Duration.zero) await Future<void>.delayed(remaining);
      }
      _lastRequestStarted = DateTime.now();
      return await action();
    } finally {
      release.complete();
    }
  }

  Future<List<MwmblSearchResult>> search(String query) async {
    final normalized = query.trim();
    if (normalized.isEmpty) {
      throw const MwmblSearchException('اكتب عبارة البحث أولاً.');
    }
    if (!_isAllowedEndpoint(_endpoint)) {
      throw const MwmblSearchException(
        'خدمة البحث يجب أن تستخدم HTTPS.',
      );
    }

    final uri = _endpoint.replace(
      queryParameters: {..._endpoint.queryParameters, 'q': normalized},
    );
    final response = await _runRateLimited(() => _client.get(uri, headers: const {
          'Accept': 'application/json',
          'User-Agent': 'ALI-QX/1.0 (QX Studio web search)',
        }));

    if (response.statusCode == 429) {
      throw const MwmblSearchException(
        'تم بلوغ حد طلبات البحث المؤقت. حاول لاحقاً.',
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw MwmblSearchException(
        'خدمة البحث أعادت رمز HTTP ${response.statusCode}.',
      );
    }

    final Object? decoded;
    try {
      decoded = response.jsonBody;
    } on FormatException {
      throw const MwmblSearchException('استجابة البحث ليست JSON صالحاً.');
    }

    final rawResults = decoded is List
        ? decoded
        : decoded is Map<String, dynamic>
            ? decoded['results']
            : null;
    if (rawResults is! List) {
      throw const MwmblSearchException('صيغة نتائج البحث غير معروفة.');
    }

    final results = <MwmblSearchResult>[];
    for (final item in rawResults) {
      if (item is! Map) continue;
      final title = _text(item['title']);
      final rawUrl = _text(item['url']);
      final snippet = _text(item['content'] ?? item['snippet'] ?? item['extract']);
      final parsedUrl = Uri.tryParse(rawUrl);
      if (title.isEmpty ||
          parsedUrl == null ||
          parsedUrl.scheme != 'https' ||
          !parsedUrl.hasAuthority ||
          parsedUrl.host.isEmpty ||
          parsedUrl.userInfo.isNotEmpty) {
        continue;
      }
      results.add(MwmblSearchResult(
        title: title,
        url: parsedUrl,
        snippet: snippet,
      ));
      if (results.length >= maxResults) break;
    }
    return List.unmodifiable(results);
  }

  /// Returns Mwmbl's query-completion suggestions for the supplied text.
  Future<List<String>> suggest(String query) async {
    final normalized = query.trim();
    if (normalized.length < 2) return const [];
    if (!_isAllowedEndpoint(_suggestionsEndpoint)) {
      throw const MwmblSearchException(
        'خدمة اقتراحات البحث يجب أن تستخدم HTTPS.',
      );
    }

    final uri = _suggestionsEndpoint.replace(
      queryParameters: {
        ..._suggestionsEndpoint.queryParameters,
        'q': normalized,
      },
    );
    final response = await _runRateLimited(() => _client.get(uri, headers: const {
          'Accept': 'application/json',
          'User-Agent': 'ALI-QX/1.0 (QX Studio search suggestions)',
        }));

    if (response.statusCode == 429) {
      throw const MwmblSearchException(
        'تم بلوغ حد طلبات البحث المؤقت. حاول لاحقاً.',
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw MwmblSearchException(
        'خدمة اقتراحات البحث أعادت رمز HTTP ${response.statusCode}.',
      );
    }

    final Object? decoded;
    try {
      decoded = response.jsonBody;
    } on FormatException {
      throw const MwmblSearchException(
        'استجابة اقتراحات البحث ليست JSON صالحاً.',
      );
    }

    final rawSuggestions = decoded is List && decoded.length > 1
        ? decoded[1]
        : decoded is Map<String, dynamic>
            ? decoded['suggestions']
            : null;
    if (rawSuggestions is! List) {
      throw const MwmblSearchException(
        'صيغة اقتراحات البحث غير معروفة.',
      );
    }

    final suggestions = <String>[];
    final seen = <String>{normalized.toLowerCase()};
    for (final item in rawSuggestions) {
      final suggestion = _text(item);
      final key = suggestion.toLowerCase();
      if (suggestion.isEmpty || !seen.add(key)) continue;
      suggestions.add(suggestion);
      if (suggestions.length >= maxSuggestions) break;
    }
    return List.unmodifiable(suggestions);
  }

  bool _isAllowedEndpoint(Uri uri) {
    if (!uri.hasAuthority || uri.host.isEmpty || uri.userInfo.isNotEmpty) {
      return false;
    }
    if (uri.scheme == 'https') return true;
    if (!_allowHttpForTesting || uri.scheme != 'http') return false;
    // Loopback HTTP is enabled only by isolated tests, never by app defaults.
    final address = InternetAddress.tryParse(uri.host);
    return uri.host == 'localhost' || (address?.isLoopback ?? false);
  }

  static String _text(Object? value) {
    if (value is String) return value.trim();
    if (value is List) {
      return value.map((part) {
        if (part is String) return part;
        if (part is Map) return _text(part['value']);
        return '';
      }).where((part) => part.isNotEmpty).join(' ');
    }
    if (value is Map) return _text(value['value']);
    return '';
  }
}

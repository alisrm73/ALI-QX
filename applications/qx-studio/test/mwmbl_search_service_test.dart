import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/mwmbl_search_service.dart';
import 'package:qx_studio/services/qx_network_client.dart';

void main() {
  late HttpServer server;
  late QxNetworkClient client;
  late MwmblSearchService service;

  setUp(() async {
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    client = QxNetworkClient(allowHttpForTesting: true);
    service = MwmblSearchService(
      client: client,
      endpoint: Uri.parse('http://127.0.0.1:${server.port}/api/v2/search/'),
      suggestionsEndpoint:
          Uri.parse('http://127.0.0.1:${server.port}/api/v2/search/complete'),
      allowHttpForTesting: true,
    );
  });

  tearDown(() async {
    client.close(force: true);
    await server.close(force: true);
  });

  test('sends the query and parses v2 results', () async {
    server.listen((request) async {
      expect(request.uri.queryParameters['q'], 'QX Studio');
      request.response.headers.contentType = ContentType.json;
      request.response.write(jsonEncode({
        'query': 'QX Studio',
        'results': [
          {
            'title': 'QX result',
            'url': 'https://example.org/qx',
            'content': 'A useful result',
          },
        ],
      }));
      await request.response.close();
    });

    final results = await service.search(' QX Studio ');

    expect(results, hasLength(1));
    expect(results.single.title, 'QX result');
    expect(results.single.url, Uri.parse('https://example.org/qx'));
    expect(results.single.snippet, 'A useful result');
  });

  test('fetches Mwmbl autocomplete suggestions and removes duplicates', () async {
    server.listen((request) async {
      expect(request.uri.path, '/api/v2/search/complete');
      expect(request.uri.queryParameters['q'], 'QX Studio');
      request.response.headers.contentType = ContentType.json;
      request.response.write(jsonEncode([
        'QX Studio',
        [
          'QX Studio docs',
          'QX Studio download',
          'QX Studio docs',
        ],
      ]));
      await request.response.close();
    });

    final suggestions = await service.suggest(' QX Studio ');

    expect(suggestions, ['QX Studio docs', 'QX Studio download']);
  });

  test('does not request autocomplete for fewer than two characters', () async {
    final suggestions = await service.suggest(' ');

    expect(suggestions, isEmpty);
  });

  test('rejects non-HTTPS external autocomplete endpoints', () async {
    final insecureService = MwmblSearchService(
      client: client,
      suggestionsEndpoint: Uri.parse('http://suggest.example.org/api/complete'),
    );

    await expectLater(
      insecureService.suggest('QX'),
      throwsA(isA<MwmblSearchException>()),
    );
  });

  test('accepts legacy list responses and structured text fields', () async {
    server.listen((request) async {
      request.response.headers.contentType = ContentType.json;
      request.response.write(jsonEncode([
        {
          'title': [
            {'value': 'Old '},
            {'value': 'format'},
          ],
          'url': 'https://example.org/legacy',
          'extract': [
            {'value': 'Legacy snippet'},
          ],
        },
      ]));
      await request.response.close();
    });

    final results = await service.search('legacy');

    expect(results.single.title, 'Old format');
    expect(results.single.snippet, 'Legacy snippet');
  });

  test('rejects empty queries without making a request', () async {
    await expectLater(
      service.search('  '),
      throwsA(isA<MwmblSearchException>()),
    );
  });

  test('rejects non-HTTPS external search endpoints', () async {
    final insecureService = MwmblSearchService(
      client: client,
      endpoint: Uri.parse('http://search.example.org/api/'),
    );

    await expectLater(
      insecureService.search('QX'),
      throwsA(isA<MwmblSearchException>()),
    );
  });

  test('maps rate limiting to a readable error', () async {
    server.listen((request) async {
      request.response.statusCode = HttpStatus.tooManyRequests;
      await request.response.close();
    });

    await expectLater(
      service.search('rate limit'),
      throwsA(isA<MwmblSearchException>()),
    );
  });

  test('ignores malformed, insecure, and unsafe result URLs', () async {
    server.listen((request) async {
      request.response.headers.contentType = ContentType.json;
      request.response.write(jsonEncode({
        'results': [
          {'title': 'Bad scheme', 'url': 'javascript:alert(1)', 'content': ''},
          {'title': 'HTTP page', 'url': 'http://example.org/page', 'content': ''},
          {'title': 'No host', 'url': '/relative', 'content': ''},
          {'title': 'Good', 'url': 'https://example.org', 'content': ''},
        ],
      }));
      await request.response.close();
    });

    final results = await service.search('safe results');

    expect(results, hasLength(1));
    expect(results.single.title, 'Good');
  });
}

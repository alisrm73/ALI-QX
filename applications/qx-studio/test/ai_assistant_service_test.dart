import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';

import 'package:qx_studio/services/ai_assistant_service.dart';
import 'package:qx_studio/services/ai_provider_settings_store.dart';
import 'package:qx_studio/services/mwmbl_search_service.dart';
import 'package:qx_studio/services/qx_network_client.dart';

QxNetworkResponse _response(Object payload, {int status = 200}) =>
    QxNetworkResponse(
      statusCode: status,
      headers: const {},
      bodyBytes: Uint8List.fromList(utf8.encode(jsonEncode(payload))),
    );

void main() {
  test('AI calls live web search and grounds its final answer with returned sources', () async {
    final client = QxNetworkClient();
    final requests = <Map<String, Object?>>[];
    var searches = 0;
    final service = AiAssistantService(
      client: client,
      webSearch: MwmblSearchService(client: client),
      webSearchQuery: (query) async {
        searches += 1;
        expect(query, 'latest QX news');
        return const [
          MwmblSearchResult(
            title: 'QX source',
            url: Uri.parse('https://example.com/qx'),
            snippet: 'Current source excerpt',
          ),
        ];
      },
      postJson: (uri, {required body, headers = const {}}) async {
        requests.add(Map<String, Object?>.from(body as Map));
        if (requests.length == 1) {
          return _response({
            'choices': [{
              'message': {
                'role': 'assistant',
                'content': null,
                'tool_calls': [{
                  'id': 'call_search_1',
                  'type': 'function',
                  'function': {
                    'name': 'qx_web_search',
                    'arguments': jsonEncode({
                      'query': 'latest QX news',
                      'limit': 3,
                    }),
                  },
                }],
              },
            }],
          });
        }
        return _response({
          'choices': [{
            'message': {
              'role': 'assistant',
              'content': 'وجدت مصدراً حديثاً. [QX source](https://example.com/qx)',
            },
          }],
        });
      },
    );
    try {
      final reply = await service.send(
        settings: const AiProviderSettings(
          baseUrl: 'https://api.example.test/v1',
          model: 'test-model',
          apiKey: 'secret',
        ),
        history: const [
          {'role': 'user', 'content': 'ابحث عن آخر أخبار QX'},
        ],
      );
      expect(searches, 1);
      expect(reply.text, contains('مصدراً حديثاً'));
      expect(reply.sources, hasLength(1));
      expect(reply.sources.single.url.toString(), 'https://example.com/qx');
      expect(requests, hasLength(2));
      expect(requests.first['tools'], isA<List>());
      final secondMessages = requests.last['messages'] as List;
      final toolMessage = secondMessages.whereType<Map>().last;
      expect(toolMessage['role'], 'tool');
      expect(toolMessage['content'], contains('https://example.com/qx'));
    } finally {
      client.close();
    }
  });

  test('connection test validates a Chat Completions-compatible response', () async {
    final client = QxNetworkClient();
    final service = AiAssistantService(
      client: client,
      webSearch: MwmblSearchService(client: client),
      postJson: (uri, {required body, headers = const {}}) async {
        expect((body as Map).containsKey('tools'), isFalse);
        return _response({
          'choices': [{
            'message': {'role': 'assistant', 'content': 'OK'},
          }],
        });
      },
    );
    try {
      await service.testConnection(const AiProviderSettings(
        baseUrl: 'https://api.example.test/v1',
        model: 'test-model',
        apiKey: '',
      ));
    } finally {
      client.close();
    }
  });

  test('AI cannot dispatch tools other than the explicitly exposed web search', () async {
    final client = QxNetworkClient();
    final service = AiAssistantService(
      client: client,
      webSearch: MwmblSearchService(client: client),
      postJson: (uri, {required body, headers = const {}}) async => _response({
        'choices': [{
          'message': {
            'role': 'assistant',
            'tool_calls': [{
              'id': 'call_unknown',
              'type': 'function',
              'function': {
                'name': 'shell_exec',
                'arguments': '{}',
              },
            }],
          },
        }],
      }),
    );
    try {
      await expectLater(
        service.send(
          settings: const AiProviderSettings(
            baseUrl: 'https://api.example.test/v1',
            model: 'test-model',
            apiKey: '',
          ),
          history: const [
            {'role': 'user', 'content': 'run'},
          ],
        ),
        throwsA(isA<AiAssistantException>()),
      );
    } finally {
      client.close();
    }
  });
}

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
        return [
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

  test('connection test verifies both AI tool calling and live web search', () async {
    final client = QxNetworkClient();
    var searches = 0;
    var requests = 0;
    final service = AiAssistantService(
      client: client,
      webSearch: MwmblSearchService(client: client),
      webSearchQuery: (query) async {
        searches += 1;
        expect(query, 'Mwmbl search API');
        return [
          MwmblSearchResult(
            title: 'Mwmbl API documentation',
            url: Uri.parse('https://api.mwmbl.org/api/v2/docs'),
            snippet: 'Search API v2 documentation',
          ),
        ];
      },
      postJson: (uri, {required body, headers = const {}}) async {
        requests += 1;
        if (requests == 1) {
          return _response({
            'choices': [{
              'message': {
                'role': 'assistant',
                'tool_calls': [{
                  'id': 'connection_search',
                  'type': 'function',
                  'function': {
                    'name': 'qx_web_search',
                    'arguments': jsonEncode({'query': 'Mwmbl search API'}),
                  },
                }],
              },
            }],
          });
        }
        return _response({
          'choices': [{
            'message': {'role': 'assistant', 'content': 'Connected and searched.'},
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
      expect(searches, 1);
      expect(requests, 2);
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
test('assistant advertises only allowlisted MCP tools and dispatches a draft call', () async {
  final client = QxNetworkClient();
  final requests = <Map<String, Object?>>[];
  var calls = 0;
  final service = AiAssistantService(
    client: client,
    webSearch: MwmblSearchService(client: client),
    mcpToolsLoader: () async => [
      {
        'name': 'qx_project_draft_create',
        'description': 'Create a non-persisted project draft',
        'inputSchema': {
          'type': 'object',
          'properties': {'projectId': {'type': 'string'}},
          'required': ['projectId'],
        },
      },
      {
        'name': 'qx_workspace_read',
        'description': 'Read one workspace file through the local bridge',
        'inputSchema': {
          'type': 'object',
          'properties': {
            'projectId': {'type': 'string'},
            'path': {'type': 'string'},
          },
        },
      },
      ...[
        'qx_android_toolchain_probe',
        'qx_android_build_debug_start',
        'qx_android_build_debug_status',
        'qx_android_build_debug_latest',
      ].map((name) {
        return {
          'name': name,
          'description': 'Termux Android build capability',
          'inputSchema': {
            'type': 'object',
            'properties': {'providerId': {'type': 'string'}},
          },
        };
      }),
      {
        'name': 'qx_project_approve',
        'description': 'Must never be exposed to the assistant',
        'inputSchema': {'type': 'object'},
      },
    ],
    mcpToolCall: (name, arguments) async {
      calls += 1;
      expect(name, 'qx_project_draft_create');
      expect(arguments['projectId'], 'draft-1');
      return {'status': 'draft', 'projectId': 'draft-1'};
    },
    streamPost: (uri, {required body, headers = const {}}) async {
      requests.add(Map<String, Object?>.from(body as Map));
      if (requests.length == 1) {
        return _streamResponse({
          'choices': [{
            'message': {
              'role': 'assistant',
              'content': null,
              'tool_calls': [{
                'id': 'draft-call-1',
                'type': 'function',
                'function': {
                  'name': 'qx_project_draft_create',
                  'arguments': jsonEncode({'projectId': 'draft-1'}),
                },
              }],
            },
          }],
        });
      }
      return _streamResponse({
        'choices': [{
          'message': {'role': 'assistant', 'content': 'تم إعداد مسودة دون حفظ ملفات.'},
        }],
      });
    },
  );
  try {
    final updates = await service.sendStream(
      settings: const AiProviderSettings(
        baseUrl: 'https://api.example.test/v1',
        model: 'test-model',
        apiKey: '',
      ),
      history: const [{'role': 'user', 'content': 'أنشئ مسودة مشروع'}],
    ).toList();
    expect(calls, 1);
    expect(updates.map((item) => item.textDelta).join(),
        contains('مسودة دون حفظ ملفات'));
    final tools = requests.first['tools'] as List;
    final names = tools.map((tool) => (tool as Map)['function']['name']).toList();
    expect(names, contains('qx_project_draft_create'));
    expect(names, contains('qx_workspace_read'));
    expect(names, contains('qx_android_toolchain_probe'));
    expect(names, contains('qx_android_build_debug_start'));
    expect(names, contains('qx_android_build_debug_status'));
    expect(names, contains('qx_android_build_debug_latest'));
    expect(names, isNot(contains('qx_project_approve')));
    final messages = requests.last['messages'] as List;
    expect((messages.last as Map)['role'], 'tool');
    expect((messages.last as Map)['content'], contains('draft-1'));
  } finally {
    client.close();
  }
});

test('assistant refuses a model tool call that was not advertised', () async {
  final client = QxNetworkClient();
  var calls = 0;
  final service = AiAssistantService(
    client: client,
    webSearch: MwmblSearchService(client: client),
    mcpToolsLoader: () async => [
      {
        'name': 'qx_environment_list',
        'description': 'List environments',
        'inputSchema': {'type': 'object'},
      },
    ],
    mcpToolCall: (name, arguments) async {
      calls += 1;
      return {};
    },
    streamPost: (uri, {required body, headers = const {}}) async =>
        _streamResponse({
      'choices': [{
        'message': {
          'role': 'assistant',
          'tool_calls': [{
            'id': 'hidden-call',
            'type': 'function',
            'function': {
              'name': 'qx_project_approve',
              'arguments': '{}',
            },
          }],
        },
      }],
    }),
  );
  try {
    await expectLater(
      service.sendStream(
        settings: const AiProviderSettings(
          baseUrl: 'https://api.example.test/v1',
          model: 'test-model',
          apiKey: '',
        ),
        history: const [{'role': 'user', 'content': 'اعتمد المشروع'}],
      ).toList(),
      throwsA(isA<AiAssistantException>()),
    );
    expect(calls, 0);
  } finally {
    client.close();
  }
});

  test('assistant bounds oversized MCP results before sending them to the model', () async {
    final client = QxNetworkClient();
    final requests = <Map<String, Object?>>[];
    final service = AiAssistantService(
      client: client,
      webSearch: MwmblSearchService(client: client),
      mcpToolsLoader: () async => [
        {
          'name': 'qx_workspace_read',
          'description': 'Read a workspace file',
          'inputSchema': {'type': 'object'},
        },
      ],
      mcpToolCall: (name, arguments) async => {
        'content': List<String>.filled(300000, 'x').join(),
      },
      streamPost: (uri, {required body, headers = const {}}) async {
        requests.add(Map<String, Object?>.from(body as Map));
        if (requests.length == 1) {
          return _streamResponse({
            'choices': [{
              'message': {
                'role': 'assistant',
                'tool_calls': [{
                  'id': 'read-large-file',
                  'type': 'function',
                  'function': {
                    'name': 'qx_workspace_read',
                    'arguments': jsonEncode({
                      'projectId': 'demo',
                      'path': 'lib/large.dart',
                    }),
                  },
                }],
              },
            }],
          });
        }
        return _streamResponse({
          'choices': [{
            'message': {'role': 'assistant', 'content': 'النتيجة كبيرة؛ اطلب ملفاً أصغر.'},
          }],
        });
      },
    );
    try {
      await service.sendStream(
        settings: const AiProviderSettings(
          baseUrl: 'https://api.example.test/v1',
          model: 'test-model',
          apiKey: '',
        ),
        history: const [{'role': 'user', 'content': 'اقرأ الملف'}],
      ).toList();
      final messages = requests.last['messages'] as List;
      final toolContent = (messages.last as Map)['content'] as String;
      expect(toolContent, contains('QX_AI_TOOL_RESULT_TOO_LARGE'));
      expect(toolContent.length, lessThan(1024));
      expect(toolContent.contains(List<String>.filled(1000, 'x').join()), false);
    } finally {
      client.close();
    }
  });
}

QxNetworkStreamResponse _streamResponse(Object payload) => QxNetworkStreamResponse(
  statusCode: 200,
  headers: const {'content-type': ['application/json']},
  body: Stream<List<int>>.value(utf8.encode(jsonEncode(payload))),
);


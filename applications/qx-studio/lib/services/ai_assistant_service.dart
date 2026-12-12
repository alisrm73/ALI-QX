import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'mwmbl_search_service.dart';
import 'qx_network_client.dart';
import 'ai_provider_settings_store.dart';

typedef AiJsonPost = Future<QxNetworkResponse> Function(
  Uri uri, {
  required Object body,
  required Map<String, String> headers,
});

typedef AiWebSearch = Future<List<MwmblSearchResult>> Function(String query);
typedef AiMcpToolsLoader = Future<List<Map<String, dynamic>>> Function();
typedef AiMcpToolCall = Future<Object?> Function(
  String name,
  Map<String, Object?> arguments,
);
typedef AiStreamPost = Future<QxNetworkStreamResponse> Function(
  Uri uri, {
  required Object body,
  required Map<String, String> headers,
});

class AiAssistantException implements Exception {
  const AiAssistantException(this.message);
  final String message;
  @override
  String toString() => message;
}

@immutable
class AiAssistantReply {
  const AiAssistantReply({
    required this.text,
    required this.sources,
    required this.model,
  });

  final String text;
  final List<MwmblSearchResult> sources;
  final String model;
}

@immutable
class AiAssistantStreamUpdate {
  const AiAssistantStreamUpdate({
    this.textDelta = '',
    this.sources,
    this.isDone = false,
  });

  final String textDelta;
  final List<MwmblSearchResult>? sources;
  final bool isDone;
}

class _AiStreamChunk {
  const _AiStreamChunk({this.textDelta = '', this.message});
  final String textDelta;
  final Map<String, dynamic>? message;
}

/// OpenAI Chat Completions-compatible client with Mwmbl web search tool calling.
/// No vendor is selected by default; endpoint/model/credentials are user supplied.
class AiAssistantService {
  AiAssistantService({
    required QxNetworkClient client,
    required MwmblSearchService webSearch,
    AiJsonPost? postJson,
    AiWebSearch? webSearchQuery,
    AiStreamPost? streamPost,
    AiMcpToolsLoader? mcpToolsLoader,
    AiMcpToolCall? mcpToolCall,
    this.maxToolRounds = 4,
  })  : _webSearchQuery = webSearchQuery ?? webSearch.search,
        _mcpToolsLoader = mcpToolsLoader,
        _mcpToolCall = mcpToolCall,
        _postJson = postJson ??
            ((uri, {required body, headers = const <String, String>{}}) =>
                client.postJson(uri, body: body, headers: headers)),
        _clientStreamPost = streamPost ??
            ((uri, {required body, headers = const <String, String>{}}) =>
                client.postJsonStream(uri, body: body, headers: headers));

  final AiWebSearch _webSearchQuery;
  final AiMcpToolsLoader? _mcpToolsLoader;
  final AiMcpToolCall? _mcpToolCall;
  final AiJsonPost _postJson;
  final AiStreamPost _clientStreamPost;
  final int maxToolRounds;

  static const _systemPrompt = '''
أنت مساعد ALI-QX. أجب بلغة المستخدم وبوضوح.
لأي سؤال عن معلومات حديثة أو أخبار أو أسعار أو توثيق حالي أو طلب بحث في الإنترنت، استدعِ أداة qx_web_search أولاً.
استخدم نتائج البحث الفعلية فقط، واذكر المصادر بروابطها. لا تختلق نتائج أو روابط ولا تدّعِ أنك بحثت إذا فشل البحث.
يمكنك الإجابة من معرفتك للأسئلة العامة التي لا تحتاج معلومات حديثة.
يمكنك إعداد مسودات ومقترحات ومعاينات QX دون كتابة ملفات. لا تطلب تنفيذ الإصلاح إلا بعد أن يطلب المستخدم التطبيق صراحة وبعد عرض المعاينة؛ تنفيذ الإصلاح يفتح نافذة موافقة Android تعرض التغييرات الدقيقة وتتطلب تأكيد المستخدم وتوقيعه المحلي. إذا رفض المستخدم فلا تُجرِ أي كتابة.
عندما يطلب المستخدم بناء APK Android صراحةً، استخدم أدوات Termux المحلية مع providerId=termux-local: اعرض المشاريع عبر qx_project_list، ثم احصل على digest الدقيق عبر qx_project_select، وافحص الأدوات عبر qx_android_toolchain_probe، وبعد التأكد من أن المشروع معتمد وهدفه android وأن toolchain جاهزة ابدأ qx_android_build_debug_start بالـ projectId والـ digest نفسيهما، ثم تابع qx_android_build_debug_status حتى تنتهي المهمة. استخدم qx_android_build_debug_latest عند الحاجة لاستعادة آخر مهمة. لا تدّعِ نجاح البناء قبل أن تعيد الأداة status=succeeded وبيانات APK المتحقق منها. لا تستدعِ أدوات بناء APK دون طلب صريح من المستخدم، ولا تستخدم أدوات اعتماد المشاريع أو أي أداة غير معلنة.
''';

  static const _webSearchTool = <String, Object?>{
    'type': 'function',
    'function': {
      'name': 'qx_web_search',
      'description':
          'Search the live public internet using QX Studio web search and return real source URLs and snippets.',
      'parameters': {
        'type': 'object',
        'properties': {
          'query': {'type': 'string', 'minLength': 1, 'maxLength': 500},
          'limit': {'type': 'integer', 'minimum': 1, 'maximum': 10},
        },
        'required': ['query'],
        'additionalProperties': false,
      },
    },
  };

  static const _allowedMcpToolNames = <String>{
    'qx_environment_list',
    'qx_project_list',
    'qx_project_select',
    'qx_project_manifest_validate',
    'qx_project_diagnose',
    'qx_project_draft_create',
    'qx_project_review_submit',
    'qx_repair_propose',
    'qx_repair_preview',
    'qx_workspace_project_list',
    'qx_workspace_entries',
    'qx_workspace_read',
    'qx_workspace_analyze',
    'qx_repair_execute',
    'qx_android_toolchain_probe',
    'qx_android_build_debug_start',
    'qx_android_build_debug_status',
    'qx_android_build_debug_latest',
  };

  Future<List<Map<String, dynamic>>> _loadMcpToolDefinitions() async {
    final loader = _mcpToolsLoader;
    if (loader == null) return const [];
    final definitions = await loader();
    if (definitions.length > 32) {
      throw const AiAssistantException('تجاوز خادم MCP الحد المسموح لتعريفات أدوات AI.');
    }
    return definitions.where((tool) {
      return tool['name'] is String &&
          _allowedMcpToolNames.contains(tool['name']) &&
          tool['inputSchema'] is Map;
    }).toList(growable: false);
  }

  Map<String, Object?> _asFunctionTool(Map<String, dynamic> tool) =>
      <String, Object?>{
        'type': 'function',
        'function': <String, Object?>{
          'name': tool['name'],
          'description': (tool['description'] ?? '').toString(),
          'parameters': Map<String, Object?>.from(tool['inputSchema'] as Map),
        },
      };

  Uri _endpoint(AiProviderSettings settings) {
    final raw = settings.baseUrl.replaceFirst(RegExp(r'/+$'), '');
    return Uri.parse('$raw${settings.chatCompletionsPath}');
  }

  Map<String, String> _headers(AiProviderSettings settings) => {
        'Accept': 'application/json',
        if (settings.apiKey.trim().isNotEmpty)
          'Authorization': 'Bearer ${settings.apiKey.trim()}',
      };

  Future<Map<String, dynamic>> _request(
    AiProviderSettings settings,
    List<Map<String, Object?>> messages, {
    bool includeTools = true,
  }) async {
    final response = await _postJson(
      _endpoint(settings),
      body: <String, Object?>{
        'model': settings.model,
        'messages': messages,
        if (includeTools) 'tools': [_webSearchTool],
        if (includeTools) 'tool_choice': 'auto',
      },
      headers: _headers(settings),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AiAssistantException(
        'خادم AI أعاد HTTP ${response.statusCode}: ${response.body.substring(0, response.body.length > 800 ? 800 : response.body.length)}',
      );
    }
    final Object? decoded;
    try {
      decoded = response.jsonBody;
    } on FormatException {
      throw const AiAssistantException('استجابة AI ليست JSON صالحاً.');
    }
    if (decoded is! Map<String, dynamic> ||
        decoded['choices'] is! List ||
        (decoded['choices'] as List).isEmpty ||
        (decoded['choices'] as List).first is! Map ||
        (decoded['choices'] as List).first['message'] is! Map) {
      throw const AiAssistantException(
        'واجهة AI لا تعيد صيغة Chat Completions المتوافقة.',
      );
    }
    return Map<String, dynamic>.from(
      (decoded['choices'] as List).first['message'] as Map,
    );
  }

  Stream<_AiStreamChunk> _requestStream(
    AiProviderSettings settings,
    List<Map<String, Object?>> messages, {
    required List<Map<String, Object?>> tools,
  }) async* {
    final response = await _clientStreamPost(
      _endpoint(settings),
      body: <String, Object?>{
        'model': settings.model,
        'messages': messages,
        'tools': tools,
        'tool_choice': 'auto',
        'stream': true,
      },
      headers: _headers(settings),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final body = await response.body.transform(utf8.decoder).join();
      throw AiAssistantException(
        'خادم AI أعاد HTTP ${response.statusCode}: ${body.substring(0, body.length > 800 ? 800 : body.length)}',
      );
    }

    final contentType = response.headers.entries
        .where((entry) => entry.key.toLowerCase() == 'content-type')
        .expand((entry) => entry.value)
        .join(';')
        .toLowerCase();
    if (!contentType.contains('text/event-stream')) {
      final body = await response.body.transform(utf8.decoder).join();
      final Object? decoded;
      try {
        decoded = jsonDecode(body);
      } on FormatException {
        throw const AiAssistantException('استجابة AI المتدفقة ليست SSE أو JSON صالحاً.');
      }
      if (decoded is! Map ||
          decoded['choices'] is! List ||
          (decoded['choices'] as List).isEmpty ||
          (decoded['choices'] as List).first is! Map ||
          (decoded['choices'] as List).first['message'] is! Map) {
        throw const AiAssistantException('واجهة AI لا تعيد صيغة Chat Completions المتوافقة.');
      }
      final message = Map<String, dynamic>.from(
        (decoded['choices'] as List).first['message'] as Map,
      );
      final content = message['content'];
      if (content is String && content.isNotEmpty) {
        yield _AiStreamChunk(textDelta: content);
      }
      yield _AiStreamChunk(message: message);
      return;
    }

    final toolCalls = <int, Map<String, dynamic>>{};
    final fullContent = StringBuffer();
    await for (final line in response.body
        .transform(utf8.decoder)
        .transform(const LineSplitter())) {
      if (!line.startsWith('data:')) continue;
      final data = line.substring(5).trim();
      if (data.isEmpty || data == '[DONE]') continue;
      final Object? decoded;
      try {
        decoded = jsonDecode(data);
      } on FormatException {
        throw const AiAssistantException('وصل جزء غير صالح من بث AI.');
      }
      if (decoded is! Map || decoded['choices'] is! List ||
          (decoded['choices'] as List).isEmpty ||
          (decoded['choices'] as List).first is! Map) {
        continue;
      }
      final choice = (decoded['choices'] as List).first as Map;
      final delta = choice['delta'];
      if (delta is! Map) continue;
      final textDelta = delta['content'];
      if (textDelta is String && textDelta.isNotEmpty) {
        fullContent.write(textDelta);
        yield _AiStreamChunk(textDelta: textDelta);
      }
      final rawDeltas = delta['tool_calls'];
      if (rawDeltas is List) {
        for (final raw in rawDeltas) {
          if (raw is! Map || raw['index'] is! int) continue;
          final index = raw['index'] as int;
          final call = toolCalls.putIfAbsent(index, () => {
            'id': '',
            'type': 'function',
            'function': {'name': '', 'arguments': ''},
          });
          if (raw['id'] is String) call['id'] = '${call['id']}${raw['id']}';
          if (raw['type'] is String) call['type'] = raw['type'];
          final function = raw['function'];
          if (function is Map) {
            final target = call['function'] as Map<String, dynamic>;
            if (function['name'] is String) {
              target['name'] = '${target['name']}${function['name']}';
            }
            if (function['arguments'] is String) {
              target['arguments'] = '${target['arguments']}${function['arguments']}';
            }
          }
        }
      }
    }
    final message = <String, dynamic>{
      'role': 'assistant',
      'content': fullContent.toString(),
      if (toolCalls.isNotEmpty)
        'tool_calls': toolCalls.entries.toList()
          ..sort((a, b) => a.key.compareTo(b.key)),
    };
    if (toolCalls.isNotEmpty) {
      message['tool_calls'] = (message['tool_calls'] as List)
          .map((entry) => entry.value)
          .toList();
    }
    yield _AiStreamChunk(message: message);
  }

  Stream<AiAssistantStreamUpdate> sendStream({
    required AiProviderSettings settings,
    required List<Map<String, Object?>> history,
  }) async* {
    if (!settings.isConfigured) {
      throw const AiAssistantException('اضبط عنوان API واسم النموذج أولاً.');
    }
    if (history.isEmpty || history.length > 100) {
      throw const AiAssistantException('سجل المحادثة فارغ أو تجاوز الحد المسموح.');
    }
    final conversation = <Map<String, Object?>>[
      const {'role': 'system', 'content': _systemPrompt},
      ...history.map((item) => Map<String, Object?>.from(item)),
    ];
    final sources = <MwmblSearchResult>[];
    final seenSources = <String>{};
    final mcpDefinitions = await _loadMcpToolDefinitions();
    final mcpToolsByName = <String, Map<String, dynamic>>{
      for (final tool in mcpDefinitions) tool['name'] as String: tool,
    };
    final advertisedTools = <Map<String, Object?>>[
      _webSearchTool,
      ...mcpDefinitions.map(_asFunctionTool),
    ];

    for (var round = 0; round <= maxToolRounds; round++) {
      Map<String, dynamic>? assistant;
      await for (final chunk in _requestStream(
        settings,
        conversation,
        tools: advertisedTools,
      )) {
        if (chunk.textDelta.isNotEmpty) {
          yield AiAssistantStreamUpdate(textDelta: chunk.textDelta);
        }
        if (chunk.message != null) assistant = chunk.message;
      }
      if (assistant == null) {
        throw const AiAssistantException('انتهى بث AI دون استجابة صالحة.');
      }
      final rawCalls = assistant['tool_calls'];
      if (rawCalls == null || rawCalls is! List || rawCalls.isEmpty) {
        final answer = assistant['content'];
        if (answer is! String || answer.trim().isEmpty) {
          throw const AiAssistantException('لم يُرجع النموذج إجابة نصية.');
        }
        yield AiAssistantStreamUpdate(
          sources: List.unmodifiable(sources),
          isDone: true,
        );
        return;
      }
      if (round == maxToolRounds || rawCalls.length > 8) {
        throw const AiAssistantException('تجاوز المساعد الحد المسموح لاستدعاءات الأدوات.');
      }
      conversation.add({
        'role': 'assistant',
        'content': assistant['content'],
        'tool_calls': rawCalls,
      });

      for (final rawCall in rawCalls) {
        if (rawCall is! Map || rawCall['type'] != 'function' ||
            rawCall['id'] is! String ||
            (rawCall['id'] as String).isEmpty ||
            (rawCall['id'] as String).length > 200 ||
            rawCall['function'] is! Map) {
          throw const AiAssistantException('استدعاء أداة AI غير صالح.');
        }
        final callId = rawCall['id'] as String;
        final function = rawCall['function'] as Map;
        final toolName = function['name'];
        final rawArguments = function['arguments'];
        if (toolName is! String || rawArguments is! String ||
            utf8.encode(rawArguments).length > 2 * 1024 * 1024) {
          throw const AiAssistantException('استدعاء أداة AI غير صالح أو تجاوز حد الحجم.');
        }
        final Object? decodedArgs;
        try {
          decodedArgs = jsonDecode(rawArguments);
        } on FormatException {
          throw const AiAssistantException('وسائط أداة AI ليست JSON صالحاً.');
        }
        if (decodedArgs is! Map) {
          throw const AiAssistantException('وسائط أداة AI يجب أن تكون كائن JSON.');
        }
        Object toolResult;
        if (toolName == 'qx_web_search') {
          if (decodedArgs['query'] is! String ||
              (decodedArgs['limit'] != null && decodedArgs['limit'] is! int)) {
            throw const AiAssistantException('طلب البحث لا يحتوي على عبارة بحث صالحة.');
          }
          try {
            final results = await _webSearchQuery(decodedArgs['query'] as String);
            final limit = decodedArgs['limit'] as int? ?? 5;
            final bounded = results.take(limit < 1 ? 1 : (limit > 10 ? 10 : limit)).toList();
            for (final item in bounded) {
              if (seenSources.add(item.url.toString())) sources.add(item);
            }
            toolResult = <String, Object?>{
              'provider': 'mwmbl',
              'query': decodedArgs['query'],
              'results': bounded.map((item) => <String, String>{
                'title': item.title,
                'url': item.url.toString(),
                'snippet': item.snippet,
              }).toList(),
            };
          } catch (error) {
            toolResult = <String, String>{'error': error.toString()};
          }
        } else if (mcpToolsByName.containsKey(toolName) &&
            _mcpToolCall != null) {
          try {
            toolResult = await _mcpToolCall(
              toolName,
              Map<String, Object?>.from(decodedArgs),
            ) ?? <String, Object?>{'result': null};
          } catch (error) {
            toolResult = <String, String>{'error': error.toString()};
          }
        } else {
          throw const AiAssistantException('طلب النموذج أداة QX غير معلنة أو غير مسموح بها.');
        }
        var encodedToolResult = jsonEncode(toolResult);
        if (utf8.encode(encodedToolResult).length > 256 * 1024) {
          encodedToolResult = jsonEncode(<String, String>{
            'error': 'QX_AI_TOOL_RESULT_TOO_LARGE: tool output exceeded the 256 KiB assistant context limit; request a smaller or more focused result.',
          });
        }
        conversation.add({
          'role': 'tool',
          'tool_call_id': callId,
          'content': encodedToolResult,
        });
      }
    }
    throw const AiAssistantException('انتهت جولات أدوات المساعد دون إجابة.');
  }

  Future<void> testConnection(AiProviderSettings settings) async {
    final reply = await send(
      settings: settings,
      history: const [
        {
          'role': 'user',
          'content':
              'اختبر الاتصال الآن: استدعِ qx_web_search للبحث عن Mwmbl search API، ثم أجب بجملة قصيرة من نتيجة البحث.',
        },
      ],
    );
    if (reply.sources.isEmpty) {
      throw const AiAssistantException(
        'وصلنا إلى خادم AI، لكن لم ينجح استدعاء البحث المباشر. تأكد من دعم النموذج لأدوات function calling ومن اتصال الإنترنت.',
      );
    }
  }

  Future<AiAssistantReply> send({
    required AiProviderSettings settings,
    required List<Map<String, Object?>> history,
  }) async {
    if (!settings.isConfigured) {
      throw const AiAssistantException('اضبط عنوان API واسم النموذج أولاً.');
    }
    if (history.isEmpty || history.length > 100) {
      throw const AiAssistantException('سجل المحادثة فارغ أو تجاوز الحد المسموح.');
    }
    final conversation = <Map<String, Object?>>[
      const {'role': 'system', 'content': _systemPrompt},
      ...history.map((item) => Map<String, Object?>.from(item)),
    ];
    final sources = <MwmblSearchResult>[];
    final seenSources = <String>{};

    for (var round = 0; round <= maxToolRounds; round++) {
      final assistant = await _request(settings, conversation);
      final rawCalls = assistant['tool_calls'];
      if (rawCalls == null || rawCalls is! List || rawCalls.isEmpty) {
        final answer = assistant['content'];
        if (answer is! String || answer.trim().isEmpty) {
          throw const AiAssistantException('لم يُرجع النموذج إجابة نصية.');
        }
        return AiAssistantReply(
          text: answer.trim(),
          sources: List.unmodifiable(sources),
          model: settings.model,
        );
      }
      if (round == maxToolRounds || rawCalls.length > 8) {
        throw const AiAssistantException('تجاوز المساعد الحد المسموح لاستدعاءات الأدوات.');
      }
      conversation.add({
        'role': 'assistant',
        'content': assistant['content'],
        'tool_calls': rawCalls,
      });

      for (final rawCall in rawCalls) {
        if (rawCall is! Map ||
            rawCall['type'] != 'function' ||
            rawCall['id'] is! String ||
            rawCall['function'] is! Map) {
          throw const AiAssistantException('استدعاء أداة AI غير صالح.');
        }
        final callId = rawCall['id'] as String;
        final function = rawCall['function'] as Map;
        if (function['name'] != 'qx_web_search' ||
            function['arguments'] is! String) {
          throw const AiAssistantException('طلب النموذج أداة غير مسموح بها.');
        }
        final Object? decodedArgs;
        try {
          decodedArgs = jsonDecode(function['arguments'] as String);
        } on FormatException {
          throw const AiAssistantException('وسائط البحث التي أنشأها النموذج غير صالحة.');
        }
        if (decodedArgs is! Map ||
            decodedArgs['query'] is! String ||
            (decodedArgs['limit'] != null && decodedArgs['limit'] is! int)) {
          throw const AiAssistantException('طلب البحث لا يحتوي على عبارة بحث صالحة.');
        }
        Object toolResult;
        try {
          final results = await _webSearchQuery(decodedArgs['query'] as String);
          final limit = decodedArgs['limit'] as int? ?? 5;
          final bounded = results.take(limit < 1 ? 1 : (limit > 10 ? 10 : limit)).toList();
          for (final item in bounded) {
            if (seenSources.add(item.url.toString())) sources.add(item);
          }
          toolResult = <String, Object?>{
            'provider': 'mwmbl',
            'query': decodedArgs['query'],
            'results': bounded
                .map((item) => <String, String>{
                      'title': item.title,
                      'url': item.url.toString(),
                      'snippet': item.snippet,
                    })
                .toList(),
          };
        } catch (error) {
          toolResult = <String, String>{'error': error.toString()};
        }
        conversation.add({
          'role': 'tool',
          'tool_call_id': callId,
          'content': jsonEncode(toolResult),
        });
      }
    }
    throw const AiAssistantException('انتهت جولات أدوات المساعد دون إجابة.');
  }
}

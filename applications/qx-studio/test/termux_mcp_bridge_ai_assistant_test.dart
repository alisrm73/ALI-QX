import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/termux_mcp_bridge.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('assistant bridge sends the aiAssistant envelope and discovers tool schemas', () async {
    const channel = MethodChannel('test.qxstudio/ai-assistant-mcp');
    Map<String, dynamic>? receivedHeader;
    Map<String, dynamic>? receivedRequest;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      expect(call.method, 'sendMcpRequest');
      final args = Map<String, dynamic>.from(call.arguments as Map);
      final lines = (args['requestJson'] as String).trim().split('\n');
      receivedHeader = jsonDecode(lines.first) as Map<String, dynamic>;
      receivedRequest = jsonDecode(lines.last) as Map<String, dynamic>;
      return <String, Object?>{
        'stdout': jsonEncode({
          'jsonrpc': '2.0',
          'id': 'ai-tools-list-1',
          'result': {
            'tools': [{
              'name': 'qx_project_draft_create',
              'description': 'Create an unpersisted draft',
              'inputSchema': {
                'type': 'object',
                'properties': {'projectId': {'type': 'string'}},
              },
            }],
          },
        }),
        'stderr': '',
        'exitCode': 0,
        'errorCode': -1,
        'errorMessage': '',
        'truncated': false,
      };
    });
    try {
      final bridge = TermuxMcpBridge(
        serverScriptPath: '/termux/ALI-QX/integrations/mcp-server/src/mobile-stdio.js',
        workingDirectory: '/termux/ALI-QX/integrations/mcp-server',
        aiAssistant: true,
        channel: channel,
      );
      final tools = await bridge.listToolDefinitions();
      expect(receivedHeader?['aiAssistant'], true);
      expect(receivedHeader?['aiReadOnly'], isNull);
      expect(receivedRequest?['method'], 'tools/list');
      expect(tools.single['name'], 'qx_project_draft_create');
      expect(tools.single['inputSchema'], isA<Map>());
    } finally {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    }
  });

  test('assistant and read-only modes cannot be combined', () async {
    const channel = MethodChannel('test.qxstudio/ai-assistant-mcp-conflict');
    var invoked = false;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      invoked = true;
      return <String, Object?>{};
    });
    try {
      final bridge = TermuxMcpBridge(
        serverScriptPath: '/termux/ALI-QX/integrations/mcp-server/src/mobile-stdio.js',
        workingDirectory: '/termux/ALI-QX/integrations/mcp-server',
        aiReadOnly: true,
        aiAssistant: true,
        channel: channel,
      );
      await expectLater(
        bridge.listToolDefinitions(),
        throwsA(isA<TermuxMcpException>()),
      );
      expect(invoked, false);
    } finally {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    }
  });
}

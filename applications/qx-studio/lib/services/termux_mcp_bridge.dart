import 'dart:convert';

import 'package:flutter/services.dart';

class TermuxMcpBridge {
  TermuxMcpBridge({
    required this.serverScriptPath,
    required this.workingDirectory,
    this.workspaceBridgeConfig,
    this.aiReadOnly = false,
    this.aiAssistant = false,
    MethodChannel? channel,
  }) : _channel = channel ?? const MethodChannel('com.qxstudio/termux_mcp');

  TermuxMcpBridge.forApprovalHost({MethodChannel? channel})
      : serverScriptPath = '',
        workingDirectory = '',
        workspaceBridgeConfig = null,
        aiReadOnly = false,
        aiAssistant = false,
        _channel = channel ?? const MethodChannel('com.qxstudio/termux_mcp');

  final String serverScriptPath;
  final String workingDirectory;
  final Map<String, String>? workspaceBridgeConfig;
  final bool aiReadOnly;
  final bool aiAssistant;
  final MethodChannel _channel;

  /// Returns the Android Keystore Ed25519 public key in PEM form.
  /// Fails closed when this device does not support the required algorithm.
  Future<String> repairApprovalPublicKey() async {
    final value = await _channel.invokeMethod<String>('repairApprovalPublicKey');
    if (value == null || value.isEmpty) {
      throw const TermuxMcpException('لم يُرجع Android Keystore مفتاح الموافقة العام.');
    }
    return value;
  }

  /// Displays the exact repair packet in the native Android host.
  /// The private key never leaves Android Keystore; denial returns approved=false.
  Future<Map<String, dynamic>> requestRepairApproval({
    required Map<String, Object?> project,
    required Map<String, Object?> proposal,
    required List<Map<String, Object?>> changes,
    required String serializedChallenge,
  }) async {
    final value = await _channel.invokeMapMethod<String, dynamic>(
      'requestRepairApproval',
      <String, Object?>{
        'project': project,
        'proposal': proposal,
        'changes': changes,
        'serializedChallenge': serializedChallenge,
      },
    );
    if (value == null || value['approved'] is! bool) {
      throw const TermuxMcpException('استجابة مضيف موافقة Android غير صالحة.');
    }
    return value;
  }

  Future<TermuxBridgeStatus> checkStatus() async {
    final result = await _channel.invokeMapMethod<String, dynamic>('termuxStatus');
    return TermuxBridgeStatus(
      installed: result?['installed'] == true,
      version: result?['version'] as String?,
      permissionGranted: result?['permissionGranted'] == true,
      message: result?['message'] as String?,
    );
  }

  Future<TermuxMcpResult> discover() => sendRequest(_request(
        id: 'discover-1',
        method: 'server/discover',
      ));

  Future<TermuxMcpResult> listTools() async {
    final tools = await sendRequest(_request(
      id: 'tools-1',
      method: 'tools/list',
    ));
    if (!tools.succeeded) return tools;

    final environments = await callTool(
      id: 'environment-list-1',
      name: 'qx_environment_list',
    );
    if (!environments.succeeded) {
      return _combineResults(<String, TermuxMcpResult>{
        'قائمة الأدوات': tools,
        'بيئات العمل': environments,
      });
    }

    final projects = await listProjects(providerId: 'termux-local');
    return _combineResults(<String, TermuxMcpResult>{
      'قائمة الأدوات': tools,
      'بيئات العمل': environments,
      'المشاريع المسجلة': projects,
    });
  }

  Future<TermuxMcpResult> inspectAndroidToolchain({bool requireNdk = false}) => callTool(
        id: 'android-toolchain-probe-1',
        name: 'qx_android_toolchain_probe',
        arguments: <String, Object?>{
          'providerId': 'termux-local',
          'requireNdk': requireNdk,
        },
      );

  Future<Map<String, dynamic>> startAndroidDebugBuild({
    required String projectId,
    required String expectedProjectDigest,
  }) => callToolStructured(
        id: 'android-build-start-$projectId',
        name: 'qx_android_build_debug_start',
        arguments: <String, Object?>{
          'providerId': 'termux-local',
          'projectId': projectId,
          'expectedProjectDigest': expectedProjectDigest,
        },
      );

  Future<Map<String, dynamic>> getAndroidDebugBuildStatus({
    required String projectId,
    required String jobId,
  }) => callToolStructured(
        id: 'android-build-status-$jobId',
        name: 'qx_android_build_debug_status',
        arguments: <String, Object?>{
          'providerId': 'termux-local',
          'projectId': projectId,
          'jobId': jobId,
        },
      );

  Future<Map<String, dynamic>> getLatestAndroidDebugBuild({
    required String projectId,
  }) => callToolStructured(
        id: 'android-build-latest-$projectId',
        name: 'qx_android_build_debug_latest',
        arguments: <String, Object?>{
          'providerId': 'termux-local',
          'projectId': projectId,
        },
      );

  Future<TermuxMcpResult> listEnvironments() => callTool(
        id: 'environment-list-1',
        name: 'qx_environment_list',
      );

  Future<TermuxMcpResult> listProjects({required String providerId}) => callTool(
        id: 'project-list-1',
        name: 'qx_project_list',
        arguments: <String, Object?>{'providerId': providerId},
      );

  Future<TermuxMcpResult> callTool({
    required String id,
    required String name,
    Map<String, Object?> arguments = const <String, Object?>{},
  }) {
    return sendRequest(_toolCallRequest(
      id: id,
      name: name,
      arguments: arguments,
    ));
  }

  Future<Map<String, dynamic>> callToolStructured({
    required String id,
    required String name,
    Map<String, Object?> arguments = const <String, Object?>{},
  }) async {
    final response = await callTool(
      id: id,
      name: name,
      arguments: arguments,
    );
    if (!response.succeeded) {
      throw TermuxMcpException(
        response.stderr.isNotEmpty
            ? response.stderr
            : response.errorMessage.isNotEmpty
                ? response.errorMessage
                : 'فشل تنفيذ أداة QX Core: $name',
      );
    }
    final decoded = jsonDecode(response.stdout);
    if (decoded is! Map<String, dynamic> || decoded['error'] is Map) {
      throw TermuxMcpException('استجابة MCP غير صالحة للأداة $name');
    }
    final result = decoded['result'];
    if (result is! Map<String, dynamic> || result['isError'] == true) {
      final content = result is Map ? result['content'] : null;
      final message = content is List && content.isNotEmpty &&
              content.first is Map
          ? (content.first as Map)['text']?.toString()
          : null;
      throw TermuxMcpException(message ?? 'رفضت أداة QX Core الطلب: $name');
    }
    final structured = result['structuredContent'];
    if (structured is! Map<String, dynamic>) {
      throw TermuxMcpException('لم تُرجع أداة QX Core بيانات منظمة: $name');
    }
    return structured;
  }

  Future<List<Map<String, dynamic>>> listToolDefinitions() async {
    final response = await sendRequest(_request(
      id: 'ai-tools-list-1',
      method: 'tools/list',
    ));
    if (!response.succeeded) {
      throw TermuxMcpException(
        response.stderr.isNotEmpty ? response.stderr : response.errorMessage,
      );
    }
    final decoded = jsonDecode(response.stdout);
    if (decoded is! Map<String, dynamic> ||
        decoded['error'] is Map ||
        decoded['result'] is! Map) {
      throw const TermuxMcpException('استجابة قائمة أدوات MCP غير صالحة.');
    }
    final tools = (decoded['result'] as Map)['tools'];
    if (tools is! List || tools.length > 128) {
      throw const TermuxMcpException('قائمة أدوات MCP غير صالحة أو تجاوزت الحد.');
    }
    return tools.map((item) {
      if (item is! Map || item['name'] is! String ||
          item['inputSchema'] is! Map) {
        throw const TermuxMcpException('تعريف إحدى أدوات MCP غير صالح.');
      }
      return Map<String, dynamic>.from(item);
    }).toList(growable: false);
  }

  Future<Object?> callToolValue({
    required String id,
    required String name,
    Map<String, Object?> arguments = const <String, Object?>{},
  }) async {
    final response = await callTool(
      id: id,
      name: name,
      arguments: arguments,
    );
    if (!response.succeeded) {
      throw TermuxMcpException(
        response.stderr.isNotEmpty
            ? response.stderr
            : response.errorMessage.isNotEmpty
                ? response.errorMessage
                : 'فشل تنفيذ أداة QX Core: $name',
      );
    }
    final decoded = jsonDecode(response.stdout);
    if (decoded is! Map<String, dynamic> || decoded['error'] is Map) {
      throw TermuxMcpException('استجابة MCP غير صالحة للأداة $name');
    }
    final result = decoded['result'];
    if (result is! Map<String, dynamic> || result['isError'] == true) {
      final content = result is Map ? result['content'] : null;
      final message = content is List && content.isNotEmpty &&
              content.first is Map
          ? (content.first as Map)['text']?.toString()
          : null;
      throw TermuxMcpException(message ?? 'رفضت أداة QX Core الطلب: $name');
    }
    if (result.containsKey('structuredContent')) {
      return result['structuredContent'];
    }
    return result['content'];
  }

  Future<TermuxMcpResult> sendRequest(String requestJson) async {
    if (aiReadOnly && aiAssistant) {
      throw const TermuxMcpException(
        'لا يمكن تشغيل وضعي AI للقراءة فقط ومساعد AI معاً.',
      );
    }
    final stdinPayload = '${jsonEncode(<String, Object?>{
      'workspaceBridge': workspaceBridgeConfig,
      if (aiReadOnly) 'aiReadOnly': true,
      if (aiAssistant) 'aiAssistant': true,
    })}\n$requestJson\n';
    final result = await _channel.invokeMapMethod<String, dynamic>(
      'sendMcpRequest',
      <String, Object?>{
        'requestJson': stdinPayload,
        'serverScriptPath': serverScriptPath,
        'workingDirectory': workingDirectory,
      },
    );
    if (result == null) {
      throw const TermuxMcpException('لم تصل استجابة من Termux');
    }

    return TermuxMcpResult(
      stdout: result['stdout'] as String? ?? '',
      stderr: result['stderr'] as String? ?? '',
      exitCode: result['exitCode'] as int? ?? -1,
      errorCode: result['errorCode'] as int? ?? -1,
      errorMessage: result['errorMessage'] as String? ?? '',
      truncated: result['truncated'] == true,
    );
  }

  TermuxMcpResult _combineResults(Map<String, TermuxMcpResult> results) {
    final output = StringBuffer();
    var succeeded = true;
    var exitCode = 0;
    var errorCode = -1;
    var errorMessage = '';
    var truncated = false;

    for (final entry in results.entries) {
      output.writeln('=== ' + entry.key + ' ===');
      output.writeln(entry.value.stdout.isNotEmpty
          ? entry.value.stdout
          : entry.value.stderr);
      if (entry.value.errorMessage.isNotEmpty) {
        output.writeln(entry.value.errorMessage);
      }
      if (!entry.value.succeeded) {
        succeeded = false;
        exitCode = entry.value.exitCode;
        errorCode = entry.value.errorCode;
        errorMessage = entry.value.errorMessage;
        truncated = truncated || entry.value.truncated;
      }
    }

    return TermuxMcpResult(
      stdout: output.toString().trim(),
      stderr: '',
      exitCode: succeeded ? 0 : (exitCode == 0 ? 1 : exitCode),
      errorCode: succeeded ? -1 : errorCode,
      errorMessage: errorMessage,
      truncated: truncated,
    );
  }

  String _request({required String id, required String method}) {
    return jsonEncode(<String, Object?>{
      'jsonrpc': '2.0',
      'id': id,
      'method': method,
      'params': <String, Object?>{
        '_meta': _requestMeta,
      },
    });
  }

  String _toolCallRequest({
    required String id,
    required String name,
    required Map<String, Object?> arguments,
  }) {
    return jsonEncode(<String, Object?>{
      'jsonrpc': '2.0',
      'id': id,
      'method': 'tools/call',
      'params': <String, Object?>{
        'name': name,
        'arguments': arguments,
        '_meta': _requestMeta,
      },
    });
  }

  static const Map<String, Object?> _requestMeta = <String, Object?>{
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': <String, Object?>{},
  };
}

class TermuxBridgeStatus {
  const TermuxBridgeStatus({
    required this.installed,
    required this.permissionGranted,
    this.version,
    this.message,
  });

  final bool installed;
  final bool permissionGranted;
  final String? version;
  final String? message;
}

class TermuxMcpResult {
  const TermuxMcpResult({
    required this.stdout,
    required this.stderr,
    required this.exitCode,
    required this.errorCode,
    required this.errorMessage,
    required this.truncated,
  });

  final String stdout;
  final String stderr;
  final int exitCode;
  final int errorCode;
  final String errorMessage;
  final bool truncated;

  bool get succeeded {
    if (exitCode != 0 || errorCode != -1 || truncated) return false;
    try {
      final decoded = jsonDecode(stdout);
      if (decoded is Map<String, dynamic>) {
        if (decoded['error'] is Map) return false;
        final result = decoded['result'];
        if (result is Map && result['isError'] == true) return false;
      }
    } catch (_) {
      // Combined display output is not a single JSON-RPC response.
    }
    return true;
  }
}

class TermuxMcpException implements Exception {
  const TermuxMcpException(this.message);

  final String message;

  @override
  String toString() => message;
}

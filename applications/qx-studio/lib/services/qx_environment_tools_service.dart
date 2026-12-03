import 'dart:convert';

import 'termux_mcp_bridge.dart';
import 'termux_mcp_settings_store.dart';

/// Read-only access to the optional MCP environment registry.
abstract interface class QxEnvironmentToolsService {
  Future<List<Map<String, dynamic>>> listEnvironments();
  Future<List<Map<String, dynamic>>> listProjects(String providerId);
  Future<Map<String, dynamic>> selectProject({
    required String providerId,
    required String projectId,
  });
  Future<Map<String, dynamic>> diagnose({
    required String message,
    required String phase,
    required String source,
    required String certainty,
    String? errorName,
    String? code,
    String severity = 'warning',
    String? filePath,
  });
}

class TermuxQxEnvironmentToolsService implements QxEnvironmentToolsService {
  TermuxQxEnvironmentToolsService({
    TermuxMcpSettingsStore? settingsStore,
    TermuxMcpBridge Function({
      required String serverScriptPath,
      required String workingDirectory,
    })? bridgeFactory,
  })  : _settingsStore = settingsStore ?? TermuxMcpSettingsStore(),
        _bridgeFactory = bridgeFactory;

  final TermuxMcpSettingsStore _settingsStore;
  final TermuxMcpBridge Function({
    required String serverScriptPath,
    required String workingDirectory,
  })? _bridgeFactory;

  Future<TermuxMcpBridge> _createBridge() async {
    final settings = await _settingsStore.read();
    if (settings == null) {
      throw const TermuxMcpException(
        'إعدادات خادم MCP غير موجودة. افتح إعدادات Termux وMCP.',
      );
    }
    final factory = _bridgeFactory;
    if (factory != null) {
      return factory(
        serverScriptPath: settings.serverScriptPath,
        workingDirectory: settings.workingDirectory,
      );
    }
    return TermuxMcpBridge(
      serverScriptPath: settings.serverScriptPath,
      workingDirectory: settings.workingDirectory,
    );
  }

  Future<dynamic> _call(
    String name, {
    Map<String, Object?> arguments = const <String, Object?>{},
  }) async {
    final bridge = await _createBridge();
    final response = await bridge.callTool(
      id: 'environment-$name-${DateTime.now().microsecondsSinceEpoch}',
      name: name,
      arguments: arguments,
    );
    if (!response.succeeded) {
      throw TermuxMcpException(
        response.stderr.isNotEmpty
            ? response.stderr
            : response.errorMessage.isNotEmpty
                ? response.errorMessage
                : 'فشل تنفيذ أداة MCP: $name',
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
      throw TermuxMcpException(message ?? 'رفضت أداة MCP الطلب: $name');
    }
    if (!result.containsKey('structuredContent')) {
      throw TermuxMcpException('لم تُرجع أداة MCP بيانات منظمة: $name');
    }
    return result['structuredContent'];
  }

  List<Map<String, dynamic>> _asMapList(dynamic value, String label) {
    if (value is! List || value.any((item) => item is! Map)) {
      throw TermuxMcpException('استجابة $label غير صالحة.');
    }
    return value
        .whereType<Map>()
        .map((item) => Map<String, dynamic>.from(item))
        .toList(growable: false);
  }

  @override
  Future<List<Map<String, dynamic>>> listEnvironments() async =>
      _asMapList(await _call('qx_environment_list'), 'قائمة البيئات');

  @override
  Future<List<Map<String, dynamic>>> listProjects(String providerId) async =>
      _asMapList(
        await _call(
          'qx_project_list',
          arguments: <String, Object?>{'providerId': providerId},
        ),
        'قائمة المشاريع',
      );

  @override
  Future<Map<String, dynamic>> diagnose({
    required String message,
    required String phase,
    required String source,
    required String certainty,
    String? errorName,
    String? code,
    String severity = 'warning',
    String? filePath,
  }) async {
    final arguments = <String, Object?>{
      'message': message,
      'phase': phase,
      'source': source,
      'certainty': certainty,
      'severity': severity,
      if (errorName != null) 'errorName': errorName,
      if (code != null) 'code': code,
      if (filePath != null) 'filePath': filePath,
    };
    final value = await _call('qx_project_diagnose', arguments: arguments);
    if (value is! Map) {
      throw const TermuxMcpException('استجابة تشخيص المشروع غير صالحة.');
    }
    return Map<String, dynamic>.from(value);
  }

  @override
  Future<Map<String, dynamic>> selectProject({
    required String providerId,
    required String projectId,
  }) async {
    final value = await _call(
      'qx_project_select',
      arguments: <String, Object?>{
        'providerId': providerId,
        'projectId': projectId,
      },
    );
    if (value is! Map) {
      throw const TermuxMcpException('استجابة اختيار المشروع غير صالحة.');
    }
    return Map<String, dynamic>.from(value);
  }
}

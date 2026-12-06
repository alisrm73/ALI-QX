import 'package:flutter/foundation.dart';

import 'termux_mcp_bridge.dart';
import 'termux_mcp_settings_store.dart';
import 'workspace_bridge_server.dart';

/// Read-only Workspace operations exposed by the optional QX Studio MCP bridge.
abstract interface class QxWorkspaceToolsService {
  Future<List<Map<String, dynamic>>> listProjects();
  Future<List<Map<String, dynamic>>> listEntries(String projectId);
  Future<Map<String, dynamic>> analyze(String projectId);
  Future<Map<String, dynamic>> readFile(String projectId, String path);
  Future<Map<String, dynamic>> previewRepair({
    required String providerId,
    required String projectId,
    required Map<String, Object?> proposal,
    required List<Map<String, Object?>> changes,
  });
}

class TermuxQxWorkspaceToolsService implements QxWorkspaceToolsService {
  TermuxQxWorkspaceToolsService({
    TermuxMcpSettingsStore? settingsStore,
    WorkspaceBridgeServer? workspaceBridge,
    @visibleForTesting TermuxMcpBridge Function({
      required String serverScriptPath,
      required String workingDirectory,
      required Map<String, String> workspaceBridgeConfig,
    })? bridgeFactory,
  })  : _settingsStore = settingsStore ?? TermuxMcpSettingsStore(),
        _workspaceBridge = workspaceBridge ?? WorkspaceBridgeServer.instance,
        _bridgeFactory = bridgeFactory;

  final TermuxMcpSettingsStore _settingsStore;
  final WorkspaceBridgeServer _workspaceBridge;
  final TermuxMcpBridge Function({
    required String serverScriptPath,
    required String workingDirectory,
    required Map<String, String> workspaceBridgeConfig,
  })? _bridgeFactory;

  Future<TermuxMcpBridge> _createBridge() async {
    if (!_workspaceBridge.isRunning ||
        _workspaceBridge.endpoint == null ||
        _workspaceBridge.token == null) {
      throw const TermuxMcpException(
        'فعّل وسيط Workspace للقراءة فقط من إعدادات MCP أولاً.',
      );
    }
    final settings = await _settingsStore.read();
    if (settings == null) {
      throw const TermuxMcpException(
        'إعدادات خادم MCP غير موجودة. افتح إعدادات Termux وMCP.',
      );
    }
    final config = <String, String>{
      'endpoint': _workspaceBridge.endpoint!,
      'token': _workspaceBridge.token!,
    };
    final factory = _bridgeFactory;
    if (factory != null) {
      return factory(
        serverScriptPath: settings.serverScriptPath,
        workingDirectory: settings.workingDirectory,
        workspaceBridgeConfig: config,
      );
    }
    return TermuxMcpBridge(
      serverScriptPath: settings.serverScriptPath,
      workingDirectory: settings.workingDirectory,
      workspaceBridgeConfig: config,
    );
  }

  Future<Map<String, dynamic>> _call(
    String name, {
    Map<String, Object?> arguments = const <String, Object?>{},
  }) async {
    final bridge = await _createBridge();
    return bridge.callToolStructured(
      id: 'workspace-${name.replaceAll('_', '-')}-${DateTime.now().microsecondsSinceEpoch}',
      name: name,
      arguments: arguments,
    );
  }

  @override
  Future<List<Map<String, dynamic>>> listProjects() async {
    final value = await _call('qx_workspace_project_list');
    final projects = value['projects'];
    if (projects is! List) {
      throw const TermuxMcpException('استجابة قائمة مشاريع Workspace غير صالحة.');
    }
    return projects.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  @override
  Future<List<Map<String, dynamic>>> listEntries(String projectId) async {
    final value = await _call(
      'qx_workspace_entries',
      arguments: <String, Object?>{'projectId': projectId},
    );
    final entries = value['entries'];
    if (entries is! List) {
      throw const TermuxMcpException('استجابة ملفات Workspace غير صالحة.');
    }
    return entries.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  @override
  Future<Map<String, dynamic>> analyze(String projectId) => _call(
        'qx_workspace_analyze',
        arguments: <String, Object?>{'projectId': projectId},
      );

  /// Returns an exact repair preview; this MCP operation never writes files.
  @override
  Future<Map<String, dynamic>> previewRepair({
    required String providerId,
    required String projectId,
    required Map<String, Object?> proposal,
    required List<Map<String, Object?>> changes,
  }) =>
      _call(
        'qx_repair_preview',
        arguments: <String, Object?>{
          'providerId': providerId,
          'projectId': projectId,
          'proposal': proposal,
          'changes': changes,
        },
      );

  @override
  Future<Map<String, dynamic>> readFile(String projectId, String path) =>
      _call(
        'qx_workspace_read',
        arguments: <String, Object?>{
          'projectId': projectId,
          'path': path,
        },
      );
}

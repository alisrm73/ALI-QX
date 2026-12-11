import 'package:qx_studio/services/qx_core_local_runtime.dart';
import 'package:qx_studio/services/termux_mcp_bridge.dart';
import 'package:qx_studio/services/termux_mcp_settings_store.dart';

enum QxCoreExecutionMode {
  embedded,
  termux,
}

/// Routes QX execution to the embedded engine by default, with Termux as an
/// explicit optional host. The Termux MCP server remains independently usable.
class QxCoreEngineService {
  QxCoreEngineService({
    TermuxMcpSettingsStore? settingsStore,
    QxCoreLocalRuntime? localRuntime,
  })  : _settingsStore = settingsStore ?? TermuxMcpSettingsStore(),
        _localRuntime = localRuntime ?? QxCoreLocalRuntime();

  final TermuxMcpSettingsStore _settingsStore;
  final QxCoreLocalRuntime _localRuntime;

  Future<Map<String, dynamic>> execute(
    String source, {
    QxCoreExecutionMode mode = QxCoreExecutionMode.embedded,
  }) async {
    if (source.trim().isEmpty || source.length > 100000) {
      throw const FormatException(
        'أدخل نص QX لا يتجاوز 100000 حرف / Enter QX source up to 100000 characters',
      );
    }

    if (mode == QxCoreExecutionMode.embedded) {
      return _localRuntime.execute(source);
    }

    final settings = await _settingsStore.read();
    final bridge = TermuxMcpBridge(
      serverScriptPath: settings?.serverScriptPath ??
          TermuxMcpSettingsStore.defaultServerScriptPath,
      workingDirectory: settings?.workingDirectory ??
          TermuxMcpSettingsStore.defaultWorkingDirectory,
    );
    return bridge.callToolStructured(
      id: 'qx-language-execute-${DateTime.now().microsecondsSinceEpoch}',
      name: 'qx_language_execute',
      arguments: <String, Object?>{'source': source},
    );
  }

  Future<void> dispose() => _localRuntime.dispose();
}

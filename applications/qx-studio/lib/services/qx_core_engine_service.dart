import 'package:qx_studio/services/termux_mcp_bridge.dart';
import 'package:qx_studio/services/termux_mcp_settings_store.dart';

/// Executes QX source through the optional local Termux MCP bridge.
class QxCoreEngineService {
  QxCoreEngineService({TermuxMcpSettingsStore? settingsStore})
      : _settingsStore = settingsStore ?? TermuxMcpSettingsStore();

  final TermuxMcpSettingsStore _settingsStore;

  Future<Map<String, dynamic>> execute(String source) async {
    if (source.trim().isEmpty || source.length > 100000) {
      throw const FormatException(
        'أدخل نص QX لا يتجاوز 100000 حرف / Enter QX source up to 100000 characters',
      );
    }

    final settings = await _settingsStore.read();
    final bridge = TermuxMcpBridge(
      serverScriptPath:
          settings?.serverScriptPath ?? TermuxMcpSettingsStore.defaultServerScriptPath,
      workingDirectory:
          settings?.workingDirectory ?? TermuxMcpSettingsStore.defaultWorkingDirectory,
    );
    return bridge.callToolStructured(
      id: 'qx-language-execute-${DateTime.now().microsecondsSinceEpoch}',
      name: 'qx_language_execute',
      arguments: <String, Object?>{'source': source},
    );
  }
}

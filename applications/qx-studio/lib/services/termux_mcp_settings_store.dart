import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

class TermuxMcpSettings {
  const TermuxMcpSettings({
    required this.serverScriptPath,
    required this.workingDirectory,
  });

  final String serverScriptPath;
  final String workingDirectory;
}

/// Keeps the local Termux bridge paths in QX Studio's app-private storage.
class TermuxMcpSettingsStore {
  TermuxMcpSettingsStore({Future<Directory> Function()? directoryProvider})
      : _directoryProvider =
            directoryProvider ?? getApplicationDocumentsDirectory;

  final Future<Directory> Function() _directoryProvider;
  static const _fileName = 'qx_termux_mcp_settings.json';

  // Stable shared-storage location used by the existing Termux installation.
  // If QX Studio is reinstalled, SettingsPage can repopulate these paths.
  static const defaultServerScriptPath =
      '/storage/emulated/0/Download/ALI-QX/integrations/mcp-server/src/mobile-stdio.js';
  static const defaultWorkingDirectory =
      '/storage/emulated/0/Download/ALI-QX/integrations/mcp-server';

  Future<TermuxMcpSettings?> read() async {
    final file = await _settingsFile();
    if (!await file.exists()) return null;
    final decoded = jsonDecode(await file.readAsString());
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('Invalid Termux MCP settings.');
    }
    final script = decoded['serverScriptPath'];
    final directory = decoded['workingDirectory'];
    if (script is! String || directory is! String ||
        script.trim().isEmpty || directory.trim().isEmpty ||
        !script.startsWith('/') || !directory.startsWith('/') ||
        script.split('/').contains('..') || directory.split('/').contains('..') ||
        !script.endsWith('/integrations/mcp-server/src/mobile-stdio.js')) {
      throw const FormatException('Termux MCP settings are incomplete or invalid.');
    }
    return TermuxMcpSettings(
      serverScriptPath: script,
      workingDirectory: directory,
    );
  }

  Future<void> save({
    required String serverScriptPath,
    required String workingDirectory,
  }) async {
    final script = serverScriptPath.trim();
    final directory = workingDirectory.trim();
    if (!script.startsWith('/') ||
        !script.endsWith('/integrations/mcp-server/src/mobile-stdio.js') ||
        !directory.startsWith('/') ||
        directory.split('/').contains('..')) {
      throw ArgumentError('Provide the absolute ALI-QX mobile-stdio.js path and MCP working directory.');
    }
    final file = await _settingsFile();
    await file.writeAsString(
      const JsonEncoder.withIndent('  ').convert({
        'serverScriptPath': script,
        'workingDirectory': directory,
      }),
      flush: true,
    );
  }

  Future<File> _settingsFile() async {
    final directory = await _directoryProvider();
    if (!await directory.exists()) {
      await directory.create(recursive: true);
    }
    return File('${directory.path}/$_fileName');
  }
}

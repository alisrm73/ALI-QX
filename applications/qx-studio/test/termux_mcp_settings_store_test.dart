import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/termux_mcp_settings_store.dart';

void main() {
  late Directory directory;
  late TermuxMcpSettingsStore store;

  setUp(() async {
    directory = await Directory.systemTemp.createTemp('qx-termux-settings-');
    store = TermuxMcpSettingsStore(directoryProvider: () async => directory);
  });

  tearDown(() async {
    if (await directory.exists()) await directory.delete(recursive: true);
  });

  test('provides the stable shared-storage MCP defaults', () {
    expect(
      TermuxMcpSettingsStore.defaultServerScriptPath,
      '/storage/emulated/0/Download/ALI-QX/integrations/mcp-server/src/mobile-stdio.js',
    );
    expect(
      TermuxMcpSettingsStore.defaultWorkingDirectory,
      '/storage/emulated/0/Download/ALI-QX/integrations/mcp-server',
    );
  });

  test('saves and reloads only local absolute MCP paths', () async {
    const script =
        '/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server/src/mobile-stdio.js';
    const working =
        '/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server';

    expect(await store.read(), isNull);
    await store.save(
      serverScriptPath: script,
      workingDirectory: working,
    );

    final saved = await store.read();
    expect(saved?.serverScriptPath, script);
    expect(saved?.workingDirectory, working);
  });

  test('rejects relative paths and path traversal', () async {
    expect(
      () => store.save(
        serverScriptPath: 'mobile-stdio.js',
        workingDirectory: '/tmp/mcp',
      ),
      throwsArgumentError,
    );
    expect(
      () => store.save(
        serverScriptPath:
            '/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server/src/mobile-stdio.js',
        workingDirectory: '/tmp/../shared',
      ),
      throwsArgumentError,
    );
  });
}

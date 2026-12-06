import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/models/qx_project.dart';
import 'package:qx_studio/services/workspace_store.dart';
import 'package:qx_studio/services/qx_workspace_tools_service.dart';
import 'package:qx_studio/services/termux_mcp_bridge.dart';
import 'package:qx_studio/services/termux_mcp_settings_store.dart';
import 'package:qx_studio/services/workspace_bridge_server.dart';

void main() {
  late Directory directory;
  late WorkspaceStore store;
  final project = QxProject(
    id: 'project-123',
    name: 'Workspace test',
    type: 'App',
    description: '',
    createdAt: DateTime(2026, 11, 9),
  );

  setUp(() async {
    directory = await Directory.systemTemp.createTemp('qx-workspace-');
    store = WorkspaceStore(directoryProvider: () async => directory);
  });

  tearDown(() async {
    if (await directory.exists()) await directory.delete(recursive: true);
  });

  test('creates an isolated local workspace for a project', () async {
    final workspace = await store.ensureWorkspace(project);
    expect(await workspace.exists(), isTrue);
    expect(workspace.path, '${directory.path}/qx_workspaces/project-123');
  });

  test('lists existing files and folders recursively without following links', () async {
    final workspace = await store.ensureWorkspace(project);
    await Directory('${workspace.path}/lib/models').create(recursive: true);
    await File('${workspace.path}/README.md').writeAsString('QX');
    await File('${workspace.path}/lib/models/item.dart').writeAsString('class Item {}');

    final entries = await store.listEntries(project);

    expect(entries.map((entry) => entry.relativePath),
        containsAll(['lib', 'lib/models', 'README.md', 'lib/models/item.dart']));
    final nestedFile = entries.singleWhere((entry) => entry.relativePath == 'lib/models/item.dart');
    expect(nestedFile.isDirectory, isFalse);
    expect(nestedFile.size, greaterThan(0));
  });

  test('creates nested folders and files without replacing existing content', () async {
    await store.createDirectory(project, directoryPath: 'lib/models');
    await store.createTextFile(project, fileName: 'lib/models/main.dart', content: 'first');

    expect(await store.readTextFile(project, 'lib/models/main.dart'), 'first');
    await expectLater(
      store.createTextFile(project, fileName: 'lib/models/main.dart', content: 'second'),
      throwsA(isA<FileSystemException>()),
    );
    expect(await store.readTextFile(project, 'lib/models/main.dart'), 'first');
  });

  test('creates, reads, and updates a local text file', () async {
    await store.createTextFile(project, fileName: 'main.dart', content: 'void main() {}');
    expect(await store.readTextFile(project, 'main.dart'), 'void main() {}');
    await store.writeTextFile(project, fileName: 'main.dart', content: 'void main() { print("QX"); }');
    expect(await store.readTextFile(project, 'main.dart'), 'void main() { print("QX"); }');
  });


  test('createTextFile rejects a path locked by an approved repair mutation', () async {
    final workspace = await store.ensureWorkspace(project);
    final lockDirectory = Directory('${workspace.path}/.qx-workspace/locks');
    await lockDirectory.create(recursive: true);
    final lockName = '${sha256.convert(utf8.encode('new-file.txt'))}.lock';
    final lockFile = File('${lockDirectory.path}/$lockName');
    await lockFile.create();

    await expectLater(
      store.createTextFile(project, fileName: 'new-file.txt', content: 'editor content'),
      throwsA(isA<FileSystemException>()),
    );
    expect(await File('${workspace.path}/new-file.txt').exists(), isFalse);
  });

  test('writeTextFile rejects a path locked by an approved repair mutation', () async {
    await store.createTextFile(project, fileName: 'existing.txt', content: 'original');
    final workspace = await store.ensureWorkspace(project);
    final lockDirectory = Directory('${workspace.path}/.qx-workspace/locks');
    await lockDirectory.create(recursive: true);
    final lockName = '${sha256.convert(utf8.encode('existing.txt'))}.lock';
    final lockFile = File('${lockDirectory.path}/$lockName');
    await lockFile.create();

    await expectLater(
      store.writeTextFile(project, fileName: 'existing.txt', content: 'editor overwrite'),
      throwsA(isA<FileSystemException>()),
    );
    expect(await store.readTextFile(project, 'existing.txt'), 'original');
  });

  test('analyzes project files, folders, extensions, and web entry points', () async {
    await store.createDirectory(project, directoryPath: 'assets');
    await store.createTextFile(project, fileName: 'index.html', content: '<html></html>');
    await store.createTextFile(project, fileName: 'style.css', content: 'body {}');
    await store.createTextFile(project, fileName: 'assets/data.json', content: '{}');

    final report = await store.analyzeWorkspace(project);

    expect(report.fileCount, 3);
    expect(report.directoryCount, 1);
    expect(report.totalBytes, greaterThan(0));
    expect(report.extensionCounts['.html'], 1);
    expect(report.extensionCounts['.json'], 1);
    expect(report.hasIndexHtml, isTrue);
    expect(report.hasStyleCss, isTrue);
    expect(report.hasScriptJs, isFalse);
  });

  test('loads the web preview entry point and optional local assets', () async {
    await store.createTextFile(project, fileName: 'index.html', content: '<html><head></head><body>QX</body></html>');
    await store.createTextFile(project, fileName: 'style.css', content: 'body { color: purple; }');
    await store.createTextFile(project, fileName: 'script.js', content: 'document.title = "QX";');
    final preview = await store.loadWebPreview(project);
    expect(preview.html, contains('<body>QX</body>'));
    expect(preview.css, 'body { color: purple; }');
    expect(preview.js, 'document.title = "QX";');
  });

  test('requires index.html to open a web preview', () async {
    await expectLater(store.loadWebPreview(project), throwsA(isA<FileSystemException>()));
  });

  test('rejects paths that could escape workspace storage', () async {
    await expectLater(store.createTextFile(project, fileName: '../outside.txt'), throwsArgumentError);
    await expectLater(store.readTextFile(project, '..\\outside.txt'), throwsArgumentError);
    await expectLater(store.createDirectory(project, directoryPath: 'lib/../../outside'), throwsArgumentError);
  });


  test('previewRepair forwards the exact non-writing MCP preview request', () async {
    final settings = TermuxMcpSettingsStore(directoryProvider: () async => directory);
    await settings.save(
      serverScriptPath: '/tmp/ALI-QX/integrations/mcp-server/src/mobile-stdio.js',
      workingDirectory: '/tmp/ALI-QX/integrations/mcp-server',
    );
    final workspaceBridge = WorkspaceBridgeServer.instance;
    await workspaceBridge.start();
    try {
      final fake = _PreviewCapturingBridge();
      final service = TermuxQxWorkspaceToolsService(
        settingsStore: settings,
        workspaceBridge: workspaceBridge,
        bridgeFactory: ({
          required String serverScriptPath,
          required String workingDirectory,
          required Map<String, String> workspaceBridgeConfig,
        }) => fake,
      );
      final proposal = <String, Object?>{'id': 'qxrepair:test', 'status': 'proposed'};
      final changes = <Map<String, Object?>>[
        <String, Object?>{
          'relativePath': 'notes.txt',
          'mode': 'create',
          'content': 'preview only',
          'expectedContentDigest': null,
        },
      ];

      final result = await service.previewRepair(
        providerId: 'termux-local',
        projectId: 'project-123',
        proposal: proposal,
        changes: changes,
      );

      expect(fake.lastName, 'qx_repair_preview');
      expect(fake.lastArguments, {
        'providerId': 'termux-local',
        'projectId': 'project-123',
        'proposal': proposal,
        'changes': changes,
      });
      expect(result['writesFiles'], isFalse);
      expect(result['approvalRequested'], isFalse);
    } finally {
      await workspaceBridge.stop();
    }
  });

  test('rejects project identifiers that could escape workspace storage', () async {
    final invalid = QxProject(
      id: '../outside',
      name: 'Invalid',
      type: 'App',
      description: '',
      createdAt: DateTime(2026, 11, 9),
    );
    expect(store.ensureWorkspace(invalid), throwsArgumentError);
  });
}


class _PreviewCapturingBridge extends TermuxMcpBridge {
  _PreviewCapturingBridge()
      : super(serverScriptPath: '/tmp/mobile-stdio.js', workingDirectory: '/tmp');

  String? lastName;
  Map<String, Object?>? lastArguments;

  @override
  Future<Map<String, dynamic>> callToolStructured({
    required String id,
    required String name,
    Map<String, Object?> arguments = const <String, Object?>{},
  }) async {
    lastName = name;
    lastArguments = arguments;
    return <String, dynamic>{
      'writesFiles': false,
      'approvalRequested': false,
    };
  }
}

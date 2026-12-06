import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/models/qx_project.dart';
import 'package:qx_studio/screens/tools_page.dart';
import 'package:qx_studio/services/qx_workspace_tools_service.dart';
import 'package:qx_studio/services/project_store.dart';
import 'package:qx_studio/services/workspace_store.dart';

void main() {
  final project = QxProject(
    id: 'tools-1',
    name: 'Tools demo',
    type: 'Website',
    description: '',
    createdAt: DateTime(2026, 11, 9),
  );

  testWidgets('shows saved projects and opens project tools', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ToolsPage(
          projectStore: _FakeProjectStore([project]),
          workspaceStore: _FakeWorkspaceStore(const []),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Tools demo'), findsOneWidget);
    await tester.tap(find.text('Tools demo'));
    await tester.pumpAndSettle();

    expect(find.text('فحص ملفات المشروع / Project file check'), findsOneWidget);
    expect(find.text('الملفات: 0 / Files'), findsOneWidget);
    expect(find.text('المجلدات: 0 / Folders'), findsOneWidget);
    expect(find.text('أنشئ index.html لتفعيل المعاينة / Create index.html to enable preview'), findsOneWidget);
    expect(find.text('تحليل مساحة العمل / Workspace analysis'), findsOneWidget);

    await tester.tap(find.text('تشغيل / Run'));
    await tester.pumpAndSettle();
    expect(find.textContaining('اكتمل التحليل:'), findsOneWidget);
  });

  testWidgets('detects web preview files and enables preview action', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ProjectToolsPage(
          project: project,
          store: _FakeWorkspaceStore(const [
            WorkspaceEntry(name: 'index.html', relativePath: 'index.html', isDirectory: false, size: 20),
            WorkspaceEntry(name: 'style.css', relativePath: 'style.css', isDirectory: false, size: 10),
            WorkspaceEntry(name: 'lib', relativePath: 'lib', isDirectory: true, size: 0),
          ]),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('موجود / Found'), findsOneWidget);
    expect(find.text('اختياري وموجود / Optional · Found'), findsOneWidget);
    expect(find.text('مفقود / Missing'), findsNothing);

    final previewButton = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'فتح المعاينة / Open preview'),
    );
    expect(previewButton.onPressed, isNotNull);
  });
  testWidgets('Workspace MCP tools list projects, entries, analysis and file content',
      (tester) async {
    final service = _FakeWorkspaceToolsService();

    await tester.pumpWidget(
      MaterialApp(
        home: ProjectToolsPage(
          project: project,
          store: _FakeWorkspaceStore(const [
            WorkspaceEntry(
              name: 'index.html',
              relativePath: 'index.html',
              isDirectory: false,
              size: 12,
            ),
          ]),
          workspaceMcpService: service,
        ),
      ),
    );
    await tester.pumpAndSettle();

    final pageScrollable = find.descendant(
      of: find.byType(ListView),
      matching: find.byType(Scrollable),
    ).first;
    final projectsButton = find.text('قائمة المشاريع / Projects');
    await tester.scrollUntilVisible(
      projectsButton,
      250,
      scrollable: pageScrollable,
    );
    await tester.tap(projectsButton);
    await tester.pumpAndSettle();
    expect(find.text('Tools demo'), findsWidgets);
    expect(find.textContaining('Current project is available'), findsOneWidget);

    final entriesButton = find.text('ملفات المشروع / Entries');
    await tester.scrollUntilVisible(
      entriesButton,
      250,
      scrollable: pageScrollable,
    );
    await tester.tap(entriesButton);
    await tester.pumpAndSettle();
    expect(find.text('index.html'), findsWidgets);
    expect(service.lastEntriesProjectId, project.id);

    final analyzeButton = find.text('تحليل / Analyze');
    await tester.scrollUntilVisible(
      analyzeButton,
      250,
      scrollable: pageScrollable,
    );
    await tester.tap(analyzeButton);
    await tester.pumpAndSettle();
    expect(find.text('الملفات: 1'), findsOneWidget);
    expect(service.lastAnalysisProjectId, project.id);

    final readButton = find.byTooltip('قراءة الملف / Read file');
    await tester.scrollUntilVisible(
      readButton,
      250,
      scrollable: pageScrollable,
    );
    await tester.ensureVisible(readButton);
    await tester.pumpAndSettle();
    await tester.tap(readButton);
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('قراءة ملف / Read file · index.html'), findsOneWidget);
    expect(find.text('<h1>QX</h1>'), findsOneWidget);
    expect(service.lastReadPath, 'index.html');
  });
}

class _FakeProjectStore extends ProjectStore {
  _FakeProjectStore(this.projects);

  final List<QxProject> projects;

  @override
  Future<List<QxProject>> getProjects() async => projects;
}

class _FakeWorkspaceStore extends WorkspaceStore {
  _FakeWorkspaceStore(this.entries);

  final List<WorkspaceEntry> entries;

  @override
  Future<List<WorkspaceEntry>> listEntries(QxProject project) async => entries;

  @override
  Future<WorkspaceAnalysis> analyzeWorkspace(QxProject project) async =>
      WorkspaceAnalysis(
        fileCount: entries.where((entry) => !entry.isDirectory).length,
        directoryCount: entries.where((entry) => entry.isDirectory).length,
        totalBytes: entries.fold<int>(0, (total, entry) => total + entry.size),
        extensionCounts: const {},
        hasIndexHtml: entries.any((entry) => entry.relativePath == 'index.html'),
        hasStyleCss: entries.any((entry) => entry.relativePath == 'style.css'),
        hasScriptJs: entries.any((entry) => entry.relativePath == 'script.js'),
      );
}

class _FakeWorkspaceToolsService implements QxWorkspaceToolsService {
  String? lastEntriesProjectId;
  String? lastAnalysisProjectId;
  String? lastReadPath;

  @override
  Future<List<Map<String, dynamic>>> listProjects() async => [
        {'id': 'tools-1', 'name': 'Tools demo'},
      ];

  @override
  Future<List<Map<String, dynamic>>> listEntries(String projectId) async {
    lastEntriesProjectId = projectId;
    return [
      {
        'name': 'index.html',
        'path': 'index.html',
        'directory': false,
        'size': 12,
      },
    ];
  }

  @override
  Future<Map<String, dynamic>> analyze(String projectId) async {
    lastAnalysisProjectId = projectId;
    return {
      'project': {'id': projectId},
      'analysis': {
        'fileCount': 1,
        'directoryCount': 0,
        'totalBytes': 12,
        'hasIndexHtml': true,
      },
    };
  }

  @override
  Future<Map<String, dynamic>> previewRepair({
    required String providerId,
    required String projectId,
    required Map<String, Object?> proposal,
    required List<Map<String, Object?>> changes,
  }) async =>
      {
        'writesFiles': false,
        'approvalRequested': false,
      };

  @override
  Future<Map<String, dynamic>> readFile(String projectId, String path) async {
    lastReadPath = path;
    return {
      'project': {'id': projectId},
      'path': path,
      'content': '<h1>QX</h1>',
    };
  }
}

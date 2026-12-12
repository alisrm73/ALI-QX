import 'dart:convert';
import 'dart:io';

import '../models/qx_project.dart';
import 'termux_mcp_bridge.dart';
import 'termux_mcp_settings_store.dart';
import 'workspace_bridge_server.dart';
import 'workspace_store.dart';

class QxProjectReview {
  const QxProjectReview({
    required this.project,
    required this.diagnostics,
  });

  final Map<String, Object?> project;
  final List<Map<String, String>> diagnostics;

  bool get ready => diagnostics.isEmpty;
}

/// Stores authoritative QX Core manifests in the app-private project workspace.
/// All lifecycle transitions are executed by QX Core through the existing
/// Termux MCP bridge; Dart does not calculate or approve project digests.
class QxProjectManifestStore {
  QxProjectManifestStore({
    WorkspaceStore? workspaceStore,
    TermuxMcpSettingsStore? settingsStore,
  })  : _workspaceStore = workspaceStore ?? WorkspaceStore(),
        _settingsStore = settingsStore ?? TermuxMcpSettingsStore();

  final WorkspaceStore _workspaceStore;
  final TermuxMcpSettingsStore _settingsStore;
  static const _fileName = '.qx-project.json';

  Map<String, String>? _workspaceBridgeConfig() {
    final workspace = WorkspaceBridgeServer.instance;
    if (!workspace.isRunning ||
        workspace.endpoint == null ||
        workspace.token == null) {
      return null;
    }
    return <String, String>{
      'endpoint': workspace.endpoint!,
      'token': workspace.token!,
    };
  }

  void _requireWorkspaceBridge() {
    if (_workspaceBridgeConfig() == null) {
      throw StateError(
        'فعّل وسيط مساحة العمل المحلية من إعدادات QX Studio قبل بناء APK؛ '
        'يحتاج Termux إلى قراءة ملف المشروع المعتمد من مساحة QX الخاصة.',
      );
    }
  }

  Future<TermuxMcpBridge> _bridge() async {
    final settings = await _settingsStore.read();
    if (settings == null) {
      throw StateError(
        'اضبط اتصال Termux و MCP من الإعدادات أولاً حتى ينفّذ QX Core اعتماد المشروع.',
      );
    }
    return TermuxMcpBridge(
      serverScriptPath: settings.serverScriptPath,
      workingDirectory: settings.workingDirectory,
      workspaceBridgeConfig: _workspaceBridgeConfig(),
    );
  }

  Future<Map<String, dynamic>?> load(QxProject project) async {
    final file = await _manifestFile(project);
    final type = await FileSystemEntity.type(file.path, followLinks: false);
    if (type == FileSystemEntityType.notFound) return null;
    if (type != FileSystemEntityType.file) {
      throw FileSystemException(
        'QX project manifest must be a regular file.',
        file.path,
      );
    }

    final decoded = jsonDecode(await file.readAsString());
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('Invalid QX project manifest.');
    }
    if (decoded['projectId'] != project.id) {
      throw const FormatException(
        'QX project manifest belongs to another project.',
      );
    }

    final validation = await (await _bridge()).callToolStructured(
      id: 'manifest-validate-${project.id}',
      name: 'qx_project_manifest_validate',
      arguments: <String, Object?>{'project': decoded},
    );
    if (validation['valid'] != true ||
        validation['projectId'] != project.id ||
        validation['digest'] != decoded['digest'] ||
        validation['status'] != decoded['status']) {
      throw const FormatException(
        'QX Core rejected the stored project manifest or its digest.',
      );
    }
    return decoded;
  }

  Future<Map<String, dynamic>> saveDraft({
    required QxProject project,
    required String target,
    required String description,
    required List<String> requirements,
    required List<Map<String, String>> pages,
  }) async {
    if (target != 'web' && target != 'android') {
      throw ArgumentError.value(
        target,
        'target',
        'Target must be web or android.',
      );
    }

    final title = project.name.trim();
    final cleanDescription = description.trim();
    if (title.isEmpty || title.length > 120) {
      throw ArgumentError.value(
        project.name,
        'title',
        'Project title must be 1–120 characters.',
      );
    }
    if (cleanDescription.isEmpty || cleanDescription.length > 4000) {
      throw ArgumentError.value(
        description,
        'description',
        'Description must be 1–4000 characters.',
      );
    }

    final cleanRequirements = requirements
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .toList();
    if (cleanRequirements.length > 200 ||
        cleanRequirements.any((value) => value.length > 4000)) {
      throw ArgumentError(
        'QX Core accepts at most 200 requirements of up to 4000 characters each.',
      );
    }
    if (pages.length > 100) {
      throw ArgumentError('QX Core accepts at most 100 project pages.');
    }

    final pageIds = <String>{};
    final cleanPages = pages.map((page) {
      final id = page['id']?.trim() ?? '';
      final pageTitle = page['title']?.trim() ?? '';
      final pageDescription = (page['description'] ?? '').trim();
      if (!RegExp(r'^[A-Za-z][A-Za-z0-9_-]{0,63}$').hasMatch(id) ||
          !pageIds.add(id) ||
          pageTitle.isEmpty ||
          pageTitle.length > 120 ||
          (pageDescription.isNotEmpty && pageDescription.length > 4000)) {
        throw ArgumentError(
          'Each page needs a unique valid ID and a title of up to 120 characters.',
        );
      }

      return <String, Object?>{
        'id': id,
        'title': pageTitle,
        if (pageDescription.isNotEmpty) 'description': pageDescription,
      };
    }).toList();

    final previous = await load(project);
    final arguments = <String, Object?>{
      'projectId': project.id,
      'target': target,
      'title': title,
      'description': cleanDescription,
      'requirements': cleanRequirements,
      'pages': cleanPages,
      if (previous != null) 'existingProject': previous,
    };
    final draft = await (await _bridge()).callToolStructured(
      id: 'project-draft-${project.id}',
      name: 'qx_project_draft_create',
      arguments: arguments,
    );
    if (draft['projectId'] != project.id || draft['status'] != 'draft') {
      throw const FormatException('QX Core returned an invalid project draft.');
    }
    await _write(project, draft);
    return draft;
  }

  Future<QxProjectReview> submitForReview(QxProject project) async {
    final current = await load(project);
    if (current == null) {
      throw StateError('Save the QX project draft before review.');
    }
    if (current['status'] != 'draft' &&
        current['status'] != 'needs_clarification') {
      throw StateError('Only a draft can be submitted for review.');
    }

    final response = await (await _bridge()).callToolStructured(
      id: 'project-review-${project.id}',
      name: 'qx_project_review_submit',
      arguments: <String, Object?>{'project': current},
    );
    final reviewed = response['project'];
    final rawDiagnostics = response['diagnostics'];
    if (reviewed is! Map<String, dynamic> || rawDiagnostics is! List) {
      throw const FormatException('QX Core returned an invalid review result.');
    }
    await _write(project, reviewed);
    final diagnostics = rawDiagnostics.map((item) {
      if (item is! Map) {
        throw const FormatException('QX Core returned an invalid diagnostic.');
      }
      return <String, String>{
        'code': item['code']?.toString() ?? '',
        'message': item['message']?.toString() ?? '',
      };
    }).toList();
    return QxProjectReview(
      project: reviewed,
      diagnostics: List.unmodifiable(diagnostics),
    );
  }

  Future<Map<String, dynamic>> startAndroidDebugBuild(
    QxProject project,
  ) async {
    _requireWorkspaceBridge();
    final current = await load(project);
    if (current == null ||
        current['status'] != 'approved' ||
        current['target'] != 'android') {
      throw StateError(
        'اعتمد مشروع Android أولاً قبل طلب بناء APK من QX Core.',
      );
    }
    return (await _bridge()).startAndroidDebugBuild(
      projectId: project.id,
      expectedProjectDigest: current['digest'] as String,
    );
  }

  Future<Map<String, dynamic>?> getAndroidDebugBuildStatus(
    QxProject project,
    String jobId,
  ) async {
    _requireWorkspaceBridge();
    final result = await (await _bridge()).getAndroidDebugBuildStatus(
      projectId: project.id,
      jobId: jobId,
    );
    return result;
  }

  Future<Map<String, dynamic>?> getLatestAndroidDebugBuild(
    QxProject project,
  ) async {
    _requireWorkspaceBridge();
    final result = await (await _bridge()).getLatestAndroidDebugBuild(
      projectId: project.id,
    );
    final job = result['job'];
    return job is Map<String, dynamic> ? job : null;
  }

  Future<Map<String, dynamic>> approve(QxProject project) async {
    final current = await load(project);
    if (current == null || current['status'] != 'ready_for_review') {
      throw StateError(
        'The project must be ready for review before approval.',
      );
    }
    final approved = await (await _bridge()).callToolStructured(
      id: 'project-approve-${project.id}',
      name: 'qx_project_approve',
      arguments: <String, Object?>{
        'project': current,
        'approvedDigest': current['digest'],
      },
    );
    if (approved['status'] != 'approved' ||
        approved['approval'] is! Map ||
        (approved['approval'] as Map)['digest'] != approved['digest']) {
      throw const FormatException('QX Core did not return a valid approval.');
    }
    await _write(project, approved);
    return approved;
  }

  Future<void> _write(
    QxProject project,
    Map<String, dynamic> manifest,
  ) async {
    final file = await _manifestFile(project);
    final type = await FileSystemEntity.type(file.path, followLinks: false);
    if (type != FileSystemEntityType.notFound &&
        type != FileSystemEntityType.file) {
      throw FileSystemException(
        'Unsafe QX project manifest path.',
        file.path,
      );
    }

    await file.writeAsString(
      const JsonEncoder.withIndent('  ').convert(manifest),
      flush: true,
    );
  }

  Future<File> _manifestFile(QxProject project) async {
    final workspace = await _workspaceStore.ensureWorkspace(project);
    return File('${workspace.path}/$_fileName');
  }
}

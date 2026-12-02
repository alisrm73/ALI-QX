import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';

import '../models/qx_project.dart';
import 'workspace_store.dart';

class QxProjectReview {
  const QxProjectReview({required this.project, required this.diagnostics});

  final Map<String, Object?> project;
  final List<Map<String, String>> diagnostics;

  bool get ready => diagnostics.isEmpty;
}

class QxProjectManifestStore {
  QxProjectManifestStore({WorkspaceStore? workspaceStore})
      : _workspaceStore = workspaceStore ?? WorkspaceStore();

  final WorkspaceStore _workspaceStore;
  static const _fileName = '.qx-project.json';

  Future<Map<String, dynamic>?> load(QxProject project) async {
    final file = await _manifestFile(project);
    if (!await file.exists()) return null;
    final type = await FileSystemEntity.type(file.path, followLinks: false);
    if (type != FileSystemEntityType.file) {
      throw FileSystemException('QX project manifest must be a regular file.', file.path);
    }
    final decoded = jsonDecode(await file.readAsString());
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('Invalid QX project manifest.');
    }
    _assertDigest(decoded);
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
      throw ArgumentError.value(target, 'target', 'Target must be web or android.');
    }
    final cleanDescription = description.trim();
    if (project.name.trim().isEmpty || project.name.trim().length > 120) {
      throw ArgumentError.value(project.name, 'title', 'Project title must be 1–120 characters.');
    }
    if (cleanDescription.isEmpty || cleanDescription.length > 4000) {
      throw ArgumentError.value(description, 'description', 'Description is required.');
    }
    final cleanRequirements = requirements
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .toList();
    if (cleanRequirements.length > 200 ||
        cleanRequirements.any((value) => value.length > 4000)) {
      throw ArgumentError('QX Core accepts at most 200 requirements of up to 4000 characters each.');
    }
    if (pages.length > 100) {
      throw ArgumentError('QX Core accepts at most 100 project pages.');
    }
    final pageIds = <String>{};
    final cleanPages = pages.map((page) {
      final id = page['id']?.trim() ?? '';
      final title = page['title']?.trim() ?? '';
      final pageDescription = (page['description'] ?? '').trim();
      if (!RegExp(r'^[A-Za-z][A-Za-z0-9_-]{0,63}
    final draft = _seal(content, 'draft');
    await _write(project, draft);
    return draft;
  }

  Future<QxProjectReview> submitForReview(QxProject project) async {
    final current = await load(project);
    if (current == null) throw StateError('Save the QX project draft before review.');
    if (current['status'] != 'draft' && current['status'] != 'needs_clarification') {
      throw StateError('Only a draft can be submitted for review.');
    }
    final diagnostics = <Map<String, String>>[];
    if (current['target'] != 'web' && current['target'] != 'android') {
      diagnostics.add({'code': 'QX_PROJECT_TARGET_MISSING', 'message': 'Select Web or Android.'});
    }
    if ((current['requirements'] as List).isEmpty) {
      diagnostics.add({'code': 'QX_PROJECT_REQUIREMENTS_MISSING', 'message': 'Add at least one requirement.'});
    }
    if ((current['pages'] as List).isEmpty) {
      diagnostics.add({'code': 'QX_PROJECT_PAGES_MISSING', 'message': 'Describe at least one page.'});
    }
    final status = diagnostics.isEmpty ? 'ready_for_review' : 'needs_clarification';
    final reviewed = _seal(_contentOf(current), status);
    await _write(project, reviewed);
    return QxProjectReview(project: reviewed, diagnostics: diagnostics);
  }

  Future<Map<String, dynamic>> approve(QxProject project) async {
    final current = await load(project);
    if (current == null || current['status'] != 'ready_for_review') {
      throw StateError('The project must be ready for review before approval.');
    }
    final digest = current['digest'];
    if (current['target'] != 'web' && current['target'] != 'android') {
      throw StateError('A Web or Android target is required.');
    }
    final approved = _seal(_contentOf(current), 'approved', {'digest': digest});
    await _write(project, approved);
    return approved;
  }

  Map<String, Object?> _contentOf(Map<String, dynamic> project) => <String, Object?>{
    'schemaVersion': project['schemaVersion'],
    'projectId': project['projectId'],
    'revision': project['revision'],
    'title': project['title'],
    'description': project['description'],
    'requirements': project['requirements'],
    'pages': project['pages'],
    'dataRequirements': project['dataRequirements'],
    'integrationRequirements': project['integrationRequirements'],
    'openQuestions': project['openQuestions'],
    'target': project['target'],
  };

  Map<String, dynamic> _seal(
    Map<String, Object?> content,
    String status, [
    Map<String, Object?>? approval,
  ]) {
    final digest = _digest(content);
    return <String, dynamic>{
      ...content,
      'status': status,
      'digest': digest,
      'approval': approval,
    };
  }

  String _digest(Object? value) =>
      'sha256:${sha256.convert(utf8.encode(_canonical(value))).toString()}';

  String _canonical(Object? value) {
    if (value == null || value is String || value is bool || value is num) {
      return jsonEncode(value);
    }
    if (value is List) return '[${value.map(_canonical).join(',')}]';
    if (value is Map) {
      final keys = value.keys.cast<String>().toList()..sort();
      return '{${keys.map((key) => '${jsonEncode(key)}:${_canonical(value[key])}').join(',')}}';
    }
    throw ArgumentError('QX project manifest must contain JSON values only.');
  }

  void _assertDigest(Map<String, dynamic> project) {
    final content = _contentOf(project);
    if (project['digest'] != _digest(content)) {
      throw const FormatException('QX project manifest digest does not match its content.');
    }
    final status = project['status'];
    if (status == 'approved') {
      final approval = project['approval'];
      if (approval is! Map || approval['digest'] != project['digest']) {
        throw const FormatException('QX project approval does not match its digest.');
      }
    }
  }

  Future<void> _write(QxProject project, Map<String, dynamic> manifest) async {
    final file = await _manifestFile(project);
    final type = await FileSystemEntity.type(file.path, followLinks: false);
    if (type == FileSystemEntityType.link || type == FileSystemEntityType.directory) {
      throw FileSystemException('Unsafe QX project manifest path.', file.path);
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
).hasMatch(id) ||
          !pageIds.add(id) || title.isEmpty || title.length > 120 ||
          pageDescription.length > 4000) {
        throw ArgumentError('Each page needs a unique valid ID and a title of up to 120 characters.');
      }
      return <String, Object?>{
        'id': id,
        'title': title,
        'description': pageDescription,
      };
    }).toList();
    final previous = await load(project);
    final content = <String, Object?>{
      'schemaVersion': '1.0.0',
      'projectId': project.id,
      'revision': (previous?['revision'] as int? ?? 0) + 1,
      'title': project.name.trim(),
      'description': cleanDescription,
      'requirements': cleanRequirements,
      'pages': cleanPages,
      'dataRequirements': <String>[],
      'integrationRequirements': <String>[],
      'openQuestions': <String>[],
      'target': target,
    };
    final draft = _seal(content, 'draft');
    await _write(project, draft);
    return draft;
  }

  Future<QxProjectReview> submitForReview(QxProject project) async {
    final current = await load(project);
    if (current == null) throw StateError('Save the QX project draft before review.');
    if (current['status'] != 'draft' && current['status'] != 'needs_clarification') {
      throw StateError('Only a draft can be submitted for review.');
    }
    final diagnostics = <Map<String, String>>[];
    if (current['target'] != 'web' && current['target'] != 'android') {
      diagnostics.add({'code': 'QX_PROJECT_TARGET_MISSING', 'message': 'Select Web or Android.'});
    }
    if ((current['requirements'] as List).isEmpty) {
      diagnostics.add({'code': 'QX_PROJECT_REQUIREMENTS_MISSING', 'message': 'Add at least one requirement.'});
    }
    if ((current['pages'] as List).isEmpty) {
      diagnostics.add({'code': 'QX_PROJECT_PAGES_MISSING', 'message': 'Describe at least one page.'});
    }
    final status = diagnostics.isEmpty ? 'ready_for_review' : 'needs_clarification';
    final reviewed = _seal(_contentOf(current), status);
    await _write(project, reviewed);
    return QxProjectReview(project: reviewed, diagnostics: diagnostics);
  }

  Future<Map<String, dynamic>> approve(QxProject project) async {
    final current = await load(project);
    if (current == null || current['status'] != 'ready_for_review') {
      throw StateError('The project must be ready for review before approval.');
    }
    final digest = current['digest'];
    if (current['target'] != 'web' && current['target'] != 'android') {
      throw StateError('A Web or Android target is required.');
    }
    final approved = _seal(_contentOf(current), 'approved', {'digest': digest});
    await _write(project, approved);
    return approved;
  }

  Map<String, Object?> _contentOf(Map<String, dynamic> project) => <String, Object?>{
    'schemaVersion': project['schemaVersion'],
    'projectId': project['projectId'],
    'revision': project['revision'],
    'title': project['title'],
    'description': project['description'],
    'requirements': project['requirements'],
    'pages': project['pages'],
    'dataRequirements': project['dataRequirements'],
    'integrationRequirements': project['integrationRequirements'],
    'openQuestions': project['openQuestions'],
    'target': project['target'],
  };

  Map<String, dynamic> _seal(
    Map<String, Object?> content,
    String status, [
    Map<String, Object?>? approval,
  ]) {
    final digest = _digest(content);
    return <String, dynamic>{
      ...content,
      'status': status,
      'digest': digest,
      'approval': approval,
    };
  }

  String _digest(Object? value) =>
      'sha256:${sha256.convert(utf8.encode(_canonical(value))).toString()}';

  String _canonical(Object? value) {
    if (value == null || value is String || value is bool || value is num) {
      return jsonEncode(value);
    }
    if (value is List) return '[${value.map(_canonical).join(',')}]';
    if (value is Map) {
      final keys = value.keys.cast<String>().toList()..sort();
      return '{${keys.map((key) => '${jsonEncode(key)}:${_canonical(value[key])}').join(',')}}';
    }
    throw ArgumentError('QX project manifest must contain JSON values only.');
  }

  void _assertDigest(Map<String, dynamic> project) {
    final content = _contentOf(project);
    if (project['digest'] != _digest(content)) {
      throw const FormatException('QX project manifest digest does not match its content.');
    }
    final status = project['status'];
    if (status == 'approved') {
      final approval = project['approval'];
      if (approval is! Map || approval['digest'] != project['digest']) {
        throw const FormatException('QX project approval does not match its digest.');
      }
    }
  }

  Future<void> _write(QxProject project, Map<String, dynamic> manifest) async {
    final file = await _manifestFile(project);
    final type = await FileSystemEntity.type(file.path, followLinks: false);
    if (type == FileSystemEntityType.link || type == FileSystemEntityType.directory) {
      throw FileSystemException('Unsafe QX project manifest path.', file.path);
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

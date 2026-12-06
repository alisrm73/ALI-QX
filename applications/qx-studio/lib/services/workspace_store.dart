import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';

import 'package:path_provider/path_provider.dart';

import '../models/qx_project.dart';

class WorkspaceEntry {
  const WorkspaceEntry({
    required this.name,
    required this.relativePath,
    required this.isDirectory,
    required this.size,
  });

  final String name;
  final String relativePath;
  final bool isDirectory;
  final int size;
}

class WorkspacePreviewContent {
  const WorkspacePreviewContent({required this.html, required this.css, required this.js});
  final String html;
  final String css;
  final String js;
}

class WorkspaceAnalysis {
  const WorkspaceAnalysis({
    required this.fileCount,
    required this.directoryCount,
    required this.totalBytes,
    required this.extensionCounts,
    required this.hasIndexHtml,
    required this.hasStyleCss,
    required this.hasScriptJs,
  });

  final int fileCount;
  final int directoryCount;
  final int totalBytes;
  final Map<String, int> extensionCounts;
  final bool hasIndexHtml;
  final bool hasStyleCss;
  final bool hasScriptJs;
}

class WorkspaceStore {
  WorkspaceStore({Future<Directory> Function()? directoryProvider})
      : _directoryProvider =
            directoryProvider ?? getApplicationDocumentsDirectory;

  static const maxTextFileBytes = 1024 * 1024;
  final Future<Directory> Function() _directoryProvider;

  Future<Directory> ensureWorkspace(QxProject project) async {
    if (!RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(project.id)) {
      throw ArgumentError.value(project.id, 'project.id', 'Invalid project id.');
    }
    final base = await _directoryProvider();
    final baseType = await FileSystemEntity.type(base.path, followLinks: false);
    if (baseType != FileSystemEntityType.directory) {
      throw FileSystemException('Application documents root is not a real directory.', base.path);
    }
    final projectsRoot = Directory('${base.path}/qx_workspaces');
    final projectsRootType =
        await FileSystemEntity.type(projectsRoot.path, followLinks: false);
    if (projectsRootType == FileSystemEntityType.notFound) {
      await projectsRoot.create();
    } else if (projectsRootType != FileSystemEntityType.directory) {
      throw FileSystemException('Workspace root must be a real directory.', projectsRoot.path);
    }
    final workspace = Directory('${projectsRoot.path}/${project.id}');
    final workspaceType =
        await FileSystemEntity.type(workspace.path, followLinks: false);
    if (workspaceType == FileSystemEntityType.notFound) {
      await workspace.create();
    } else if (workspaceType != FileSystemEntityType.directory) {
      throw FileSystemException('Project workspace must be a real directory.', workspace.path);
    }
    return workspace;
  }

  Future<List<WorkspaceEntry>> listEntries(QxProject project) async {
    final workspace = await ensureWorkspace(project);
    final entries = <WorkspaceEntry>[];
    await for (final entity in workspace.list(recursive: true, followLinks: false)) {
      final type = await FileSystemEntity.type(entity.path, followLinks: false);
      if (type != FileSystemEntityType.file &&
          type != FileSystemEntityType.directory) continue;
      final relativePath = entity.path.substring(workspace.path.length + 1);
      final normalizedPath = relativePath.replaceAll(Platform.pathSeparator, '/');
      if (normalizedPath.split('/').first == '.qx-workspace') continue;
      final name = relativePath.split(Platform.pathSeparator).last;
      final isDirectory = type == FileSystemEntityType.directory;
      entries.add(WorkspaceEntry(
        name: name,
        relativePath: normalizedPath,
        isDirectory: isDirectory,
        size: isDirectory ? 0 : await File(entity.path).length(),
      ));
    }
    entries.sort((a, b) {
      if (a.isDirectory != b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.relativePath.toLowerCase().compareTo(b.relativePath.toLowerCase());
    });
    return entries;
  }

  Future<WorkspaceAnalysis> analyzeWorkspace(QxProject project) async {
    final entries = await listEntries(project);
    final files = entries.where((entry) => !entry.isDirectory).toList();
    final extensions = <String, int>{};
    var totalBytes = 0;
    for (final file in files) {
      totalBytes += file.size;
      final dot = file.name.lastIndexOf('.');
      final extension = dot <= 0 ? '(no extension)' : file.name.substring(dot).toLowerCase();
      extensions.update(extension, (count) => count + 1, ifAbsent: () => 1);
    }
    final rootFiles = files.map((file) => file.relativePath).toSet();
    return WorkspaceAnalysis(
      fileCount: files.length,
      directoryCount: entries.where((entry) => entry.isDirectory).length,
      totalBytes: totalBytes,
      extensionCounts: Map.unmodifiable(extensions),
      hasIndexHtml: rootFiles.contains('index.html'),
      hasStyleCss: rootFiles.contains('style.css'),
      hasScriptJs: rootFiles.contains('script.js'),
    );
  }

  Future<String> readTextFile(QxProject project, String fileName) async {
    final file = await _fileFor(project, fileName);
    if (await FileSystemEntity.type(file.path, followLinks: false) != FileSystemEntityType.file) {
      throw FileSystemException('The selected item is not a regular file.', file.path);
    }
    if (await file.length() > maxTextFileBytes) {
      throw FileSystemException('Text file exceeds the 1 MB editor limit.', file.path);
    }
    return file.readAsString();
  }

  Future<WorkspacePreviewContent> loadWebPreview(QxProject project) async {
    final html = await readTextFile(project, 'index.html');
    Future<String> optional(String name) async {
      final file = await _fileFor(project, name);
      if (!await file.exists()) return '';
      return readTextFile(project, name);
    }
    return WorkspacePreviewContent(
      html: html,
      css: await optional('style.css'),
      js: await optional('script.js'),
    );
  }

  Future<void> createDirectory(QxProject project, {required String directoryPath}) async {
    final path = await _pathFor(project, directoryPath);
    if (await FileSystemEntity.type(path, followLinks: false) != FileSystemEntityType.notFound) {
      throw FileSystemException('The selected path already exists.', path);
    }
    await Directory(path).create(recursive: true);
  }

  Future<void> createTextFile(QxProject project, {
    required String fileName,
    String content = '',
  }) async {
    _validateRelativePath(fileName);
    _validateContent(content);
    final file = await _fileFor(project, fileName);
    await file.parent.create(recursive: true);
    await file.create(exclusive: true);
    await file.writeAsString(content, flush: true);
  }

  Future<void> writeTextFile(QxProject project, {
    required String fileName,
    required String content,
  }) async {
    _validateRelativePath(fileName);
    _validateContent(content);
    final file = await _fileFor(project, fileName);
    if (await FileSystemEntity.type(file.path, followLinks: false) != FileSystemEntityType.file) {
      throw FileSystemException('The selected item is not a regular file.', file.path);
    }
    await file.writeAsString(content, flush: true);
  }

  Future<Map<String, Object?>> applyApprovedRepairChange(
    QxProject project, {
    required String relativePath,
    required String mode,
    required String content,
    required String? expectedContentDigest,
    required String projectDigest,
  }) async {
    if (!RegExp(r'^[A-Za-z0-9_@+.-]+(?:/[A-Za-z0-9_@+.-]+)*$')
            .hasMatch(relativePath) ||
        relativePath.split('/').first == '.qx-workspace') {
      throw ArgumentError.value(relativePath, 'relativePath', 'Invalid repair path.');
    }
    if (!RegExp(r'^sha256:[a-f0-9]{64}$').hasMatch(projectDigest)) {
      throw ArgumentError.value(projectDigest, 'projectDigest', 'Invalid approved project digest.');
    }
    if (mode != 'create' && mode != 'replace') {
      throw ArgumentError.value(mode, 'mode', 'Invalid repair operation.');
    }
    _validateContent(content);
    if (mode == 'create' && expectedContentDigest != null) {
      throw ArgumentError('Create operations must expect an absent file.');
    }
    if (mode == 'replace' &&
        (expectedContentDigest == null ||
            !RegExp(r'^sha256:[a-f0-9]{64}$').hasMatch(expectedContentDigest))) {
      throw ArgumentError('Replace operations require the approved current-file digest.');
    }

    final workspace = await ensureWorkspace(project);
    final target = await _fileFor(project, relativePath);
    final segments = relativePath.split('/');
    var parent = workspace.path;
    for (final segment in segments.take(segments.length - 1)) {
      parent = '$parent/$segment';
      if (await FileSystemEntity.type(parent, followLinks: false) !=
          FileSystemEntityType.directory) {
        throw FileSystemException('Repair parent directories must already exist.', parent);
      }
    }

    final lockDirectory = await _ensureSafeDirectory(
      workspace,
      const ['.qx-workspace', 'locks'],
    );
    final lockName = '${sha256.convert(utf8.encode(relativePath))}.lock';
    final lockFile = File('${lockDirectory.path}/$lockName');
    try {
      await lockFile.create(exclusive: true);
    } on FileSystemException {
      throw FileSystemException('Another Workspace mutation holds this file lock.', lockFile.path);
    }

    try {
      final targetType = await FileSystemEntity.type(target.path, followLinks: false);
      if (targetType == FileSystemEntityType.link ||
          (targetType != FileSystemEntityType.notFound &&
              targetType != FileSystemEntityType.file)) {
        throw FileSystemException('Repair target must be a regular file.', target.path);
      }
      if (mode == 'create' && targetType != FileSystemEntityType.notFound) {
        throw FileSystemException('Create cannot replace an existing file.', target.path);
      }
      if (mode == 'replace' && targetType != FileSystemEntityType.file) {
        throw FileSystemException('Replace requires an existing regular file.', target.path);
      }

      String? backupId;
      if (targetType == FileSystemEntityType.file) {
        final file = File(target.path);
        if (await file.length() > maxTextFileBytes) {
          throw FileSystemException('Existing file exceeds the 1 MiB workspace limit.', target.path);
        }
        final previousBytes = await file.readAsBytes();
        final currentDigest = 'sha256:${sha256.convert(previousBytes)}';
        if (currentDigest != expectedContentDigest) {
          throw FileSystemException('Current file content no longer matches the approved digest.', target.path);
        }
        backupId = _newRepairId();
        final projectKey = sha256.convert(utf8.encode(project.id)).toString().substring(0, 32);
        final backupDirectory = await _ensureSafeDirectory(
          workspace,
          ['.qx-workspace', projectKey, 'backups'],
        );
        final backup = <String, Object?>{
          'schemaVersion': '1.0.0',
          'backupId': backupId,
          'projectId': project.id,
          'relativePath': relativePath,
          'reason': 'before_replace',
          'createdAt': DateTime.now().toUtc().toIso8601String(),
          'contentDigest': currentDigest,
          'contentBase64': base64Encode(previousBytes),
        };
        await _writeAtomicFile(
          File('${backupDirectory.path}/$backupId.json'),
          utf8.encode(jsonEncode(backup)),
        );
      }

      final latestType = await FileSystemEntity.type(target.path, followLinks: false);
      if (mode == 'create' && latestType != FileSystemEntityType.notFound) {
        throw FileSystemException('Create target appeared during repair preparation.', target.path);
      }
      if (mode == 'replace') {
        if (latestType != FileSystemEntityType.file) {
          throw FileSystemException('Replace target changed during repair preparation.', target.path);
        }
        final latestBytes = await File(target.path).readAsBytes();
        if ('sha256:${sha256.convert(latestBytes)}' != expectedContentDigest) {
          throw FileSystemException('Current file changed after the approved digest check.', target.path);
        }
      }

      final newBytes = utf8.encode(content);
      var publicationMode = 'atomic-rename';
      if (mode == 'create') {
        final created = File(target.path);
        await created.create(exclusive: true);
        try {
          await created.writeAsBytes(newBytes, flush: true);
        } catch (_) {
          await created.delete().catchError((_) => created);
          rethrow;
        }
        publicationMode = 'exclusive-create';
      } else {
        await _writeAtomicFile(target, newBytes);
      }

      Map<String, Object?>? changeLogWarning;
      try {
        final projectKey = sha256.convert(utf8.encode(project.id)).toString().substring(0, 32);
        final projectDirectory = await _ensureSafeDirectory(
          workspace,
          ['.qx-workspace', projectKey],
        );
        final changeLog = File('${projectDirectory.path}/changes.jsonl');
        final logType = await FileSystemEntity.type(changeLog.path, followLinks: false);
        if (logType == FileSystemEntityType.notFound) {
          await changeLog.create(exclusive: true);
        } else if (logType != FileSystemEntityType.file) {
          throw FileSystemException('Workspace change log is not a regular file.', changeLog.path);
        }
        await changeLog.writeAsString(
          jsonEncode({
            'timestamp': DateTime.now().toUtc().toIso8601String(),
            'event': 'write_completed',
            'relativePath': relativePath,
            'contentDigest': 'sha256:${sha256.convert(newBytes)}',
            'backupId': backupId,
            'projectDigest': projectDigest,
          }) + '\n',
          mode: FileMode.append,
          flush: true,
        );
      } catch (_) {
        changeLogWarning = {
          'code': 'QX_WORKSPACE_CHANGE_LOG_FAILED',
          'message': 'File content was written, but the completion event could not be recorded.',
        };
      }

      return <String, Object?>{
        'relativePath': relativePath,
        'contentDigest': 'sha256:${sha256.convert(newBytes)}',
        'backupId': backupId,
        'publicationMode': publicationMode,
        if (changeLogWarning != null) 'changeLogWarning': changeLogWarning,
      };
    } finally {
      await lockFile.delete();
    }
  }

  Future<Directory> _ensureSafeDirectory(
    Directory workspace,
    List<String> segments,
  ) async {
    var current = workspace.path;
    for (final segment in segments) {
      current = '$current/$segment';
      final type = await FileSystemEntity.type(current, followLinks: false);
      if (type == FileSystemEntityType.notFound) {
        await Directory(current).create();
      } else if (type != FileSystemEntityType.directory) {
        throw FileSystemException('Workspace metadata path is not a safe directory.', current);
      }
    }
    return Directory(current);
  }

  Future<void> _writeAtomicFile(File target, List<int> bytes) async {
    final temporary = File('${target.path}.qx-tmp-${_newRepairId()}');
    await temporary.create(exclusive: true);
    try {
      await temporary.writeAsBytes(bytes, flush: true);
      await temporary.rename(target.path);
    } catch (_) {
      await temporary.delete().catchError((_) => temporary);
      rethrow;
    }
  }

  String _newRepairId() {
    final bytes = List<int>.generate(16, (_) => Random.secure().nextInt(256));
    final hex = bytes.map((value) => value.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  Future<File> _fileFor(QxProject project, String relativePath) async =>
      File(await _pathFor(project, relativePath));

  Future<String> _pathFor(QxProject project, String relativePath) async {
    _validateRelativePath(relativePath);
    final workspace = await ensureWorkspace(project);
    final segments = relativePath.split('/');
    var parent = workspace.path;
    for (final segment in segments.take(segments.length - 1)) {
      parent = '$parent/$segment';
      final type = await FileSystemEntity.type(parent, followLinks: false);
      if (type == FileSystemEntityType.link) {
        throw FileSystemException('Symbolic links are not allowed in workspace paths.', parent);
      }
      if (type != FileSystemEntityType.directory && type != FileSystemEntityType.notFound) {
        throw FileSystemException('A path segment is not a directory.', parent);
      }
    }
    final target = '$parent/${segments.last}';
    if (await FileSystemEntity.type(target, followLinks: false) == FileSystemEntityType.link) {
      throw FileSystemException('Symbolic links are not allowed in workspace paths.', target);
    }
    return target;
  }

  void _validateRelativePath(String path) {
    if (path.isEmpty || path != path.trim() ||
        path.contains(String.fromCharCode(92)) || path.contains('\u0000')) {
      throw ArgumentError.value(path, 'path', 'Invalid relative path.');
    }
    final segments = path.split('/');
    if (segments.any((part) => part.isEmpty || part == '.' || part == '..' || part != part.trim())) {
      throw ArgumentError.value(path, 'path', 'Invalid relative path.');
    }
  }

  void _validateContent(String content) {
    if (utf8.encode(content).length > maxTextFileBytes) {
      throw ArgumentError.value(content, 'content', 'Text file is too large.');
    }
  }
}
).hasMatch(projectDigest)) {
      throw ArgumentError.value(projectDigest, 'projectDigest', 'Invalid approved project digest.');
    }
    if (mode != 'create' && mode != 'replace') {
      throw ArgumentError.value(mode, 'mode', 'Invalid repair operation.');
    }
    _validateContent(content);
    if (mode == 'create' && expectedContentDigest != null) {
      throw ArgumentError('Create operations must expect an absent file.');
    }
    if (mode == 'replace' &&
        (expectedContentDigest == null ||
            !RegExp(r'^sha256:[a-f0-9]{64}$').hasMatch(expectedContentDigest))) {
      throw ArgumentError('Replace operations require the approved current-file digest.');
    }

    final workspace = await ensureWorkspace(project);
    final target = await _fileFor(project, relativePath);
    final segments = relativePath.split('/');
    var parent = workspace.path;
    for (final segment in segments.take(segments.length - 1)) {
      parent = '$parent/$segment';
      if (await FileSystemEntity.type(parent, followLinks: false) !=
          FileSystemEntityType.directory) {
        throw FileSystemException('Repair parent directories must already exist.', parent);
      }
    }

    final lockDirectory = await _ensureSafeDirectory(
      workspace,
      const ['.qx-workspace', 'locks'],
    );
    final lockName = '${sha256.convert(utf8.encode(relativePath))}.lock';
    final lockFile = File('${lockDirectory.path}/$lockName');
    try {
      await lockFile.create(exclusive: true);
    } on FileSystemException {
      throw FileSystemException('Another Workspace mutation holds this file lock.', lockFile.path);
    }

    try {
      final targetType = await FileSystemEntity.type(target.path, followLinks: false);
      if (targetType == FileSystemEntityType.link ||
          (targetType != FileSystemEntityType.notFound &&
              targetType != FileSystemEntityType.file)) {
        throw FileSystemException('Repair target must be a regular file.', target.path);
      }
      if (mode == 'create' && targetType != FileSystemEntityType.notFound) {
        throw FileSystemException('Create cannot replace an existing file.', target.path);
      }
      if (mode == 'replace' && targetType != FileSystemEntityType.file) {
        throw FileSystemException('Replace requires an existing regular file.', target.path);
      }

      String? backupId;
      if (targetType == FileSystemEntityType.file) {
        final file = File(target.path);
        if (await file.length() > maxTextFileBytes) {
          throw FileSystemException('Existing file exceeds the 1 MiB workspace limit.', target.path);
        }
        final previousBytes = await file.readAsBytes();
        final currentDigest = 'sha256:${sha256.convert(previousBytes)}';
        if (currentDigest != expectedContentDigest) {
          throw FileSystemException('Current file content no longer matches the approved digest.', target.path);
        }
        backupId = _newRepairId();
        final projectKey = sha256.convert(utf8.encode(project.id)).toString().substring(0, 32);
        final backupDirectory = await _ensureSafeDirectory(
          workspace,
          ['.qx-workspace', projectKey, 'backups'],
        );
        final backup = <String, Object?>{
          'schemaVersion': '1.0.0',
          'backupId': backupId,
          'projectId': project.id,
          'relativePath': relativePath,
          'reason': 'before_replace',
          'createdAt': DateTime.now().toUtc().toIso8601String(),
          'contentDigest': currentDigest,
          'contentBase64': base64Encode(previousBytes),
        };
        await _writeAtomicFile(
          File('${backupDirectory.path}/$backupId.json'),
          utf8.encode(jsonEncode(backup)),
        );
      }

      final latestType = await FileSystemEntity.type(target.path, followLinks: false);
      if (mode == 'create' && latestType != FileSystemEntityType.notFound) {
        throw FileSystemException('Create target appeared during repair preparation.', target.path);
      }
      if (mode == 'replace') {
        if (latestType != FileSystemEntityType.file) {
          throw FileSystemException('Replace target changed during repair preparation.', target.path);
        }
        final latestBytes = await File(target.path).readAsBytes();
        if ('sha256:${sha256.convert(latestBytes)}' != expectedContentDigest) {
          throw FileSystemException('Current file changed after the approved digest check.', target.path);
        }
      }

      final newBytes = utf8.encode(content);
      var publicationMode = 'atomic-rename';
      if (mode == 'create') {
        final created = File(target.path);
        await created.create(exclusive: true);
        try {
          await created.writeAsBytes(newBytes, flush: true);
        } catch (_) {
          await created.delete().catchError((_) => created);
          rethrow;
        }
        publicationMode = 'exclusive-create';
      } else {
        await _writeAtomicFile(target, newBytes);
      }

      Map<String, Object?>? changeLogWarning;
      try {
        final projectKey = sha256.convert(utf8.encode(project.id)).toString().substring(0, 32);
        final projectDirectory = await _ensureSafeDirectory(
          workspace,
          ['.qx-workspace', projectKey],
        );
        final changeLog = File('${projectDirectory.path}/changes.jsonl');
        final logType = await FileSystemEntity.type(changeLog.path, followLinks: false);
        if (logType == FileSystemEntityType.notFound) {
          await changeLog.create(exclusive: true);
        } else if (logType != FileSystemEntityType.file) {
          throw FileSystemException('Workspace change log is not a regular file.', changeLog.path);
        }
        await changeLog.writeAsString(
          jsonEncode({
            'timestamp': DateTime.now().toUtc().toIso8601String(),
            'event': 'write_completed',
            'relativePath': relativePath,
            'contentDigest': 'sha256:${sha256.convert(newBytes)}',
            'backupId': backupId,
            'projectDigest': projectDigest,
          }) + '\n',
          mode: FileMode.append,
          flush: true,
        );
      } catch (_) {
        changeLogWarning = {
          'code': 'QX_WORKSPACE_CHANGE_LOG_FAILED',
          'message': 'File content was written, but the completion event could not be recorded.',
        };
      }

      return <String, Object?>{
        'relativePath': relativePath,
        'contentDigest': 'sha256:${sha256.convert(newBytes)}',
        'backupId': backupId,
        'publicationMode': publicationMode,
        if (changeLogWarning != null) 'changeLogWarning': changeLogWarning,
      };
    } finally {
      await lockFile.delete();
    }
  }

  Future<Directory> _ensureSafeDirectory(
    Directory workspace,
    List<String> segments,
  ) async {
    var current = workspace.path;
    for (final segment in segments) {
      current = '$current/$segment';
      final type = await FileSystemEntity.type(current, followLinks: false);
      if (type == FileSystemEntityType.notFound) {
        await Directory(current).create();
      } else if (type != FileSystemEntityType.directory) {
        throw FileSystemException('Workspace metadata path is not a safe directory.', current);
      }
    }
    return Directory(current);
  }

  Future<void> _writeAtomicFile(File target, List<int> bytes) async {
    final temporary = File('${target.path}.qx-tmp-${_newRepairId()}');
    await temporary.create(exclusive: true);
    try {
      await temporary.writeAsBytes(bytes, flush: true);
      await temporary.rename(target.path);
    } catch (_) {
      await temporary.delete().catchError((_) => temporary);
      rethrow;
    }
  }

  String _newRepairId() {
    final bytes = List<int>.generate(16, (_) => Random.secure().nextInt(256));
    final hex = bytes.map((value) => value.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  Future<File> _fileFor(QxProject project, String relativePath) async =>
      File(await _pathFor(project, relativePath));

  Future<String> _pathFor(QxProject project, String relativePath) async {
    _validateRelativePath(relativePath);
    final workspace = await ensureWorkspace(project);
    final segments = relativePath.split('/');
    var parent = workspace.path;
    for (final segment in segments.take(segments.length - 1)) {
      parent = '$parent/$segment';
      final type = await FileSystemEntity.type(parent, followLinks: false);
      if (type == FileSystemEntityType.link) {
        throw FileSystemException('Symbolic links are not allowed in workspace paths.', parent);
      }
      if (type != FileSystemEntityType.directory && type != FileSystemEntityType.notFound) {
        throw FileSystemException('A path segment is not a directory.', parent);
      }
    }
    final target = '$parent/${segments.last}';
    if (await FileSystemEntity.type(target, followLinks: false) == FileSystemEntityType.link) {
      throw FileSystemException('Symbolic links are not allowed in workspace paths.', target);
    }
    return target;
  }

  void _validateRelativePath(String path) {
    if (path.isEmpty || path != path.trim() ||
        path.contains(String.fromCharCode(92)) || path.contains('\u0000')) {
      throw ArgumentError.value(path, 'path', 'Invalid relative path.');
    }
    final segments = path.split('/');
    if (segments.any((part) => part.isEmpty || part == '.' || part == '..' || part != part.trim())) {
      throw ArgumentError.value(path, 'path', 'Invalid relative path.');
    }
  }

  void _validateContent(String content) {
    if (utf8.encode(content).length > maxTextFileBytes) {
      throw ArgumentError.value(content, 'content', 'Text file is too large.');
    }
  }
}

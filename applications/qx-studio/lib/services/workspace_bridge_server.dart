import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';

import '../models/qx_project.dart';
import 'project_store.dart';
import 'workspace_store.dart';
import 'termux_mcp_bridge.dart';

/// Optional, read-only HTTP adapter for the app-private QX Studio workspace.
/// It binds only to IPv4 loopback and requires a fresh bearer token per session.
class WorkspaceBridgeServer {
  WorkspaceBridgeServer._();

  static final WorkspaceBridgeServer instance = WorkspaceBridgeServer._();

  final ProjectStore _projects = ProjectStore();
  final WorkspaceStore _workspace = WorkspaceStore();
  final TermuxMcpBridge _approvalHost = TermuxMcpBridge.forApprovalHost();
  static const _maxApprovalBodyBytes = 22 * 1024 * 1024;
  final Map<String, _PendingRepairApproval> _pendingRepairApprovals = {};
  HttpServer? _server;
  String? _token;

  bool get isRunning => _server != null;
  String? get endpoint =>
      _server == null ? null : 'http://127.0.0.1:${_server!.port}';
  String? get token => _token;

  Future<void> start() async {
    if (_server != null) return;
    final bytes = List<int>.generate(32, (_) => Random.secure().nextInt(256));
    final token = base64Url.encode(bytes).replaceAll('=', '');
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _token = token;
    _server = server;
    server.listen(_handle, onError: (_) {});
  }

  Future<void> stop() async {
    final server = _server;
    _server = null;
    _token = null;
    _pendingRepairApprovals.clear();
    await server?.close(force: true);
  }

  Future<void> _handle(HttpRequest request) async {
    request.response.headers
      ..set(HttpHeaders.cacheControlHeader, 'no-store')
      ..set(HttpHeaders.contentTypeHeader, 'application/json; charset=utf-8')
      ..set('X-Content-Type-Options', 'nosniff');

    if (request.connectionInfo?.remoteAddress.address != '127.0.0.1') {
      await _respond(request, HttpStatus.forbidden, {'error': 'loopback_only'});
      return;
    }
    if (!_authorized(request)) {
      await _respond(request, HttpStatus.unauthorized, {'error': 'unauthorized'});
      return;
    }
    if (request.uri.path == '/v1/approval/public-key') {
      if (request.method != 'GET') {
        await _respond(request, HttpStatus.methodNotAllowed, {'error': 'method_not_allowed'});
        return;
      }
      try {
        final publicKey = await _approvalHost.repairApprovalPublicKey();
        await _respond(request, HttpStatus.ok, {'publicKey': publicKey});
      } on TermuxMcpException {
        await _respond(request, HttpStatus.serviceUnavailable, {
          'error': 'ed25519_unavailable',
        });
      } catch (_) {
        await _respond(request, HttpStatus.serviceUnavailable, {
          'error': 'approval_host_unavailable',
        });
      }
      return;
    }

    if (request.uri.path == '/v1/approval/request') {
      if (request.method != 'POST') {
        await _respond(request, HttpStatus.methodNotAllowed, {'error': 'method_not_allowed'});
        return;
      }
      try {
        if (request.headers.contentType?.mimeType != 'application/json') {
          await _respond(request, HttpStatus.unsupportedMediaType, {
            'error': 'application_json_required',
          });
          return;
        }
        final bodyBytes = <int>[];
        await for (final chunk in request) {
          if (bodyBytes.length + chunk.length > _maxApprovalBodyBytes) {
            await _respond(request, HttpStatus.payloadTooLarge, {
              'error': 'approval_request_too_large',
            });
            return;
          }
          bodyBytes.addAll(chunk);
        }
        final decoded = jsonDecode(utf8.decode(bodyBytes));
        if (decoded is! Map) {
          throw const FormatException('Approval request must be a JSON object.');
        }
        final project = _objectMap(decoded['project']);
        final proposal = _objectMap(decoded['proposal']);
        final projects = await _projects.getProjects();
        QxProject? localProject;
        for (final item in projects) {
          if (item.id == project['projectId']) {
            localProject = item;
            break;
          }
        }
        if (localProject == null || localProject.name != project['title']) {
          await _respond(request, HttpStatus.notFound, {
            'error': 'QX_WORKSPACE_PROJECT_NOT_FOUND',
          });
          return;
        }
        final rawChanges = decoded['changes'];
        final serializedChallenge = decoded['serializedChallenge'];
        if (rawChanges is! List || rawChanges.isEmpty || rawChanges.length > 20 ||
            serializedChallenge is! String || serializedChallenge.isEmpty) {
          throw const FormatException('Approval request fields are invalid.');
        }
        final changes = rawChanges.map(_objectMap).toList(growable: false);
        final challenge = _validateRepairApprovalPacket(
          project: project,
          proposal: proposal,
          changes: changes,
          serializedChallenge: serializedChallenge,
        );
        final decision = await _approvalHost.requestRepairApproval(
          project: project,
          proposal: proposal,
          changes: changes,
          serializedChallenge: serializedChallenge,
        );
        if (decision['approved'] == true) {
          final signature = decision['signature'];
          if (signature is! String || signature.isEmpty) {
            throw const FormatException('Native approval signature is missing.');
          }
          _pendingRepairApprovals.removeWhere(
            (_, pending) => DateTime.now().isAfter(pending.expiresAt),
          );
          _pendingRepairApprovals[challenge['challengeId'] as String] =
              _PendingRepairApproval(
            projectId: challenge['projectId'] as String,
            projectDigest: challenge['projectDigest'] as String,
            signature: signature,
            expiresAt: DateTime.now().add(const Duration(minutes: 2)),
            changes: {
              for (final change in changes)
                change['relativePath'] as String: _ApprovedRepairChange(
                  mode: change['mode'] as String,
                  content: change['content'] as String,
                  expectedContentDigest: change['expectedContentDigest'] as String?,
                ),
            },
          );
        }
        await _respond(request, HttpStatus.ok, decision);
      } on FormatException {
        await _respond(request, HttpStatus.badRequest, {'error': 'invalid_approval_request'});
      } on ArgumentError {
        await _respond(request, HttpStatus.badRequest, {'error': 'invalid_approval_request'});
      } on TermuxMcpException {
        await _respond(request, HttpStatus.serviceUnavailable, {
          'error': 'approval_host_unavailable',
        });
      } catch (_) {
        await _respond(request, HttpStatus.internalServerError, {
          'error': 'approval_request_failed',
        });
      }
      return;
    }

    final repairSegments = request.uri.pathSegments;
    if (repairSegments.length == 4 &&
        repairSegments[0] == 'v1' &&
        repairSegments[1] == 'projects' &&
        repairSegments[3] == 'repair-file') {
      if (request.method != 'POST') {
        await _respond(request, HttpStatus.methodNotAllowed, {'error': 'method_not_allowed'});
        return;
      }
      try {
        final body = await _readJsonObject(request, 2 * 1024 * 1024);
        final projectId = repairSegments[2];
        final challengeId = body['challengeId'];
        final signature = body['signature'];
        final projectDigest = body['projectDigest'];
        final relativePath = body['relativePath'];
        final mode = body['mode'];
        final fileContent = body['content'];
        final expectedContentDigest = body['expectedContentDigest'];
        if (challengeId is! String || signature is! String ||
            projectDigest is! String || relativePath is! String ||
            mode is! String || fileContent is! String ||
            (expectedContentDigest != null && expectedContentDigest is! String)) {
          throw const FormatException('Repair write fields are invalid.');
        }
        final pending = _pendingRepairApprovals[challengeId];
        if (pending == null || DateTime.now().isAfter(pending.expiresAt) ||
            pending.projectId != projectId ||
            pending.projectDigest != projectDigest ||
            pending.signature != signature) {
          await _respond(request, HttpStatus.forbidden, {'error': 'QX_WORKSPACE_APPROVAL_INVALID'});
          return;
        }
        final approvedChange = pending.changes[relativePath];
        if (approvedChange == null ||
            approvedChange.mode != mode ||
            approvedChange.content != fileContent ||
            approvedChange.expectedContentDigest != expectedContentDigest) {
          await _respond(request, HttpStatus.forbidden, {'error': 'QX_WORKSPACE_APPROVAL_INVALID'});
          return;
        }
        final projects = await _projects.getProjects();
        QxProject? project;
        for (final item in projects) {
          if (item.id == projectId) {
            project = item;
            break;
          }
        }
        if (project == null) {
          await _respond(request, HttpStatus.notFound, {'error': 'QX_WORKSPACE_PROJECT_NOT_FOUND'});
          return;
        }
        final receipt = await _workspace.applyApprovedRepairChange(
          project,
          relativePath: relativePath,
          mode: mode,
          content: fileContent,
          expectedContentDigest: expectedContentDigest as String?,
        );
        pending.changes.remove(relativePath);
        if (pending.changes.isEmpty) {
          _pendingRepairApprovals.remove(challengeId);
        }
        await _respond(request, HttpStatus.ok, receipt);
      } on FormatException {
        await _respond(request, HttpStatus.badRequest, {'error': 'QX_WORKSPACE_WRITE_INVALID'});
      } on ArgumentError {
        await _respond(request, HttpStatus.badRequest, {'error': 'invalid_repair_write'});
      } on FileSystemException {
        await _respond(request, HttpStatus.conflict, {'error': 'QX_WORKSPACE_WRITE_CONFLICT'});
      } catch (_) {
        await _respond(request, HttpStatus.internalServerError, {'error': 'QX_WORKSPACE_WRITE_FAILED'});
      }
      return;
    }

    if (request.method != 'GET') {
      await _respond(request, HttpStatus.methodNotAllowed, {'error': 'read_only'});
      return;
    }

    try {
      final segments = request.uri.pathSegments;
      if (request.uri.path == '/v1/projects') {
        final projects = await _projects.getProjects();
        await _respond(request, HttpStatus.ok, {
          'projects': projects.map(_projectJson).toList(growable: false),
        });
        return;
      }

      if (segments.length >= 3 &&
          segments[0] == 'v1' &&
          segments[1] == 'projects') {
        final projectId = segments[2];
        if (!RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(projectId)) {
          await _respond(request, HttpStatus.badRequest, {'error': 'invalid_project_id'});
          return;
        }
        final projects = await _projects.getProjects();
        QxProject? project;
        for (final item in projects) {
          if (item.id == projectId) {
            project = item;
            break;
          }
        }
        if (project == null) {
          await _respond(request, HttpStatus.notFound, {'error': 'project_not_found'});
          return;
        }

        if (segments.length == 4 && segments[3] == 'entries') {
          final entries = await _workspace.listEntries(project);
          await _respond(request, HttpStatus.ok, {
            'project': _projectJson(project),
            'entries': entries.map((entry) => {
              'name': entry.name,
              'path': entry.relativePath,
              'directory': entry.isDirectory,
              'size': entry.size,
            }).toList(growable: false),
          });
          return;
        }

        if (segments.length == 4 && segments[3] == 'analysis') {
          final analysis = await _workspace.analyzeWorkspace(project);
          await _respond(request, HttpStatus.ok, {
            'project': _projectJson(project),
            'analysis': {
              'fileCount': analysis.fileCount,
              'directoryCount': analysis.directoryCount,
              'totalBytes': analysis.totalBytes,
              'extensionCounts': analysis.extensionCounts,
              'hasIndexHtml': analysis.hasIndexHtml,
              'hasStyleCss': analysis.hasStyleCss,
              'hasScriptJs': analysis.hasScriptJs,
            },
          });
          return;
        }

        if (segments.length == 4 && segments[3] == 'file') {
          final relativePath = request.uri.queryParameters['path'];
          if (relativePath == null || relativePath.isEmpty) {
            await _respond(request, HttpStatus.badRequest, {'error': 'path_required'});
            return;
          }
          final content = await _workspace.readTextFile(project, relativePath);
          await _respond(request, HttpStatus.ok, {
            'project': _projectJson(project),
            'path': relativePath,
            'content': content,
          });
          return;
        }
      }

      await _respond(request, HttpStatus.notFound, {'error': 'not_found'});
    } on FileSystemException {
      await _respond(request, HttpStatus.notFound, {'error': 'file_not_found_or_unreadable'});
    } on ArgumentError {
      await _respond(request, HttpStatus.badRequest, {'error': 'invalid_path'});
    } catch (_) {
      await _respond(request, HttpStatus.internalServerError, {'error': 'workspace_read_failed'});
    }
  }

  Future<Map<String, Object?>> _readJsonObject(
    HttpRequest request,
    int maxBytes,
  ) async {
    if (request.headers.contentType?.mimeType != 'application/json') {
      throw const FormatException('application/json is required.');
    }
    final bytes = <int>[];
    await for (final chunk in request) {
      if (bytes.length + chunk.length > maxBytes) {
        throw const FormatException('Request body is too large.');
      }
      bytes.addAll(chunk);
    }
    final decoded = jsonDecode(utf8.decode(bytes));
    return _objectMap(decoded);
  }

  Map<String, Object?> _validateRepairApprovalPacket({
    required Map<String, Object?> project,
    required Map<String, Object?> proposal,
    required List<Map<String, Object?>> changes,
    required String serializedChallenge,
  }) {
    final decoded = jsonDecode(serializedChallenge);
    final challenge = _objectMap(decoded);
    const requiredKeys = {
      'schemaVersion', 'challengeId', 'projectId',
      'projectDigest', 'proposalId', 'changesDigest',
    };
    if (challenge.keys.toSet().difference(requiredKeys).isNotEmpty ||
        challenge.keys.toSet().length != requiredKeys.length ||
        challenge['schemaVersion'] != '1.0.0' ||
        challenge['projectId'] != project['projectId'] ||
        challenge['projectDigest'] != project['digest'] ||
        challenge['proposalId'] != proposal['id'] ||
        challenge['challengeId'] is! String ||
        !RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
    if (value is! Map) {
      throw const FormatException('Expected a JSON object.');
    }
    return value.map(
      (key, item) => MapEntry(key.toString(), item as Object?),
    );
  }

  bool _authorized(HttpRequest request) {
    final expected = _token;
    final header = request.headers.value(HttpHeaders.authorizationHeader);
    if (expected == null || header == null || !header.startsWith('Bearer ')) {
      return false;
    }
    final supplied = header.substring(7);
    if (supplied.length != expected.length) return false;
    var difference = 0;
    for (var i = 0; i < expected.length; i++) {
      difference |= expected.codeUnitAt(i) ^ supplied.codeUnitAt(i);
    }
    return difference == 0;
  }

  Map<String, Object?> _projectJson(QxProject project) => {
    'id': project.id,
    'name': project.name,
    'type': project.type,
    'description': project.description,
  };

  Future<void> _respond(
    HttpRequest request,
    int status,
    Map<String, Object?> body,
  ) async {
    request.response.statusCode = status;
    request.response.write(jsonEncode(body));
    await request.response.close();
  }
}
)
            .hasMatch(challenge['challengeId'] as String) ||
        challenge['changesDigest'] is! String ||
        !RegExp(r'^sha256:[a-f0-9]{64}
    if (value is! Map) {
      throw const FormatException('Expected a JSON object.');
    }
    return value.map(
      (key, item) => MapEntry(key.toString(), item as Object?),
    );
  }

  bool _authorized(HttpRequest request) {
    final expected = _token;
    final header = request.headers.value(HttpHeaders.authorizationHeader);
    if (expected == null || header == null || !header.startsWith('Bearer ')) {
      return false;
    }
    final supplied = header.substring(7);
    if (supplied.length != expected.length) return false;
    var difference = 0;
    for (var i = 0; i < expected.length; i++) {
      difference |= expected.codeUnitAt(i) ^ supplied.codeUnitAt(i);
    }
    return difference == 0;
  }

  Map<String, Object?> _projectJson(QxProject project) => {
    'id': project.id,
    'name': project.name,
    'type': project.type,
    'description': project.description,
  };

  Future<void> _respond(
    HttpRequest request,
    int status,
    Map<String, Object?> body,
  ) async {
    request.response.statusCode = status;
    request.response.write(jsonEncode(body));
    await request.response.close();
  }
}
)
            .hasMatch(challenge['changesDigest'] as String) ||
        _canonicalJson(challenge) != serializedChallenge) {
      throw const FormatException('Repair challenge does not match the reviewed project and proposal.');
    }

    final normalized = <Map<String, Object?>>[];
    final seen = <String>{};
    for (final change in changes) {
      final path = change['relativePath'];
      final mode = change['mode'];
      final fileContent = change['content'];
      final expected = change['expectedContentDigest'];
      if (path is! String ||
          !RegExp(r'^[A-Za-z0-9_@+.-]+(?:/[A-Za-z0-9_@+.-]+)*
    if (value is! Map) {
      throw const FormatException('Expected a JSON object.');
    }
    return value.map(
      (key, item) => MapEntry(key.toString(), item as Object?),
    );
  }

  bool _authorized(HttpRequest request) {
    final expected = _token;
    final header = request.headers.value(HttpHeaders.authorizationHeader);
    if (expected == null || header == null || !header.startsWith('Bearer ')) {
      return false;
    }
    final supplied = header.substring(7);
    if (supplied.length != expected.length) return false;
    var difference = 0;
    for (var i = 0; i < expected.length; i++) {
      difference |= expected.codeUnitAt(i) ^ supplied.codeUnitAt(i);
    }
    return difference == 0;
  }

  Map<String, Object?> _projectJson(QxProject project) => {
    'id': project.id,
    'name': project.name,
    'type': project.type,
    'description': project.description,
  };

  Future<void> _respond(
    HttpRequest request,
    int status,
    Map<String, Object?> body,
  ) async {
    request.response.statusCode = status;
    request.response.write(jsonEncode(body));
    await request.response.close();
  }
}
).hasMatch(path) ||
          path.split('/').first == '.qx-workspace' ||
          !seen.add(path) ||
          (mode != 'create' && mode != 'replace') ||
          fileContent is! String ||
          utf8.encode(fileContent).length > WorkspaceStore.maxTextFileBytes ||
          (expected != null && expected is! String) ||
          (mode == 'create' && expected != null) ||
          (mode == 'replace' &&
              (expected is! String ||
                  !RegExp(r'^sha256:[a-f0-9]{64}
    if (value is! Map) {
      throw const FormatException('Expected a JSON object.');
    }
    return value.map(
      (key, item) => MapEntry(key.toString(), item as Object?),
    );
  }

  bool _authorized(HttpRequest request) {
    final expected = _token;
    final header = request.headers.value(HttpHeaders.authorizationHeader);
    if (expected == null || header == null || !header.startsWith('Bearer ')) {
      return false;
    }
    final supplied = header.substring(7);
    if (supplied.length != expected.length) return false;
    var difference = 0;
    for (var i = 0; i < expected.length; i++) {
      difference |= expected.codeUnitAt(i) ^ supplied.codeUnitAt(i);
    }
    return difference == 0;
  }

  Map<String, Object?> _projectJson(QxProject project) => {
    'id': project.id,
    'name': project.name,
    'type': project.type,
    'description': project.description,
  };

  Future<void> _respond(
    HttpRequest request,
    int status,
    Map<String, Object?> body,
  ) async {
    request.response.statusCode = status;
    request.response.write(jsonEncode(body));
    await request.response.close();
  }
}
).hasMatch(expected)))) {
        throw const FormatException('Repair change set contains an invalid file operation.');
      }
      normalized.add({
        'relativePath': path,
        'mode': mode,
        'expectedContentDigest': expected,
        'contentDigest': 'sha256:${sha256.convert(utf8.encode(fileContent))}',
      });
    }
    if (normalized.isEmpty || normalized.length > 20) {
      throw const FormatException('Repair change count is outside the permitted range.');
    }
    final actualDigest =
        'sha256:${sha256.convert(utf8.encode(_canonicalJson(normalized)))}';
    if (actualDigest != challenge['changesDigest']) {
      throw const FormatException('Repair challenge digest does not match the exact file changes.');
    }
    return challenge;
  }

  String _canonicalJson(Object? value) {
    if (value == null || value is String || value is num || value is bool) {
      return jsonEncode(value);
    }
    if (value is List) {
      return '[${value.map(_canonicalJson).join(',')}]';
    }
    if (value is Map) {
      final keys = value.keys.map((key) => key.toString()).toList()..sort();
      return '{${keys.map((key) => '${jsonEncode(key)}:${_canonicalJson(value[key])}').join(',')}}';
    }
    throw const FormatException('Unsupported canonical JSON value.');
  }

  Map<String, Object?> _objectMap(Object? value) {
    if (value is! Map) {
      throw const FormatException('Expected a JSON object.');
    }
    return value.map(
      (key, item) => MapEntry(key.toString(), item as Object?),
    );
  }

  bool _authorized(HttpRequest request) {
    final expected = _token;
    final header = request.headers.value(HttpHeaders.authorizationHeader);
    if (expected == null || header == null || !header.startsWith('Bearer ')) {
      return false;
    }
    final supplied = header.substring(7);
    if (supplied.length != expected.length) return false;
    var difference = 0;
    for (var i = 0; i < expected.length; i++) {
      difference |= expected.codeUnitAt(i) ^ supplied.codeUnitAt(i);
    }
    return difference == 0;
  }

  Map<String, Object?> _projectJson(QxProject project) => {
    'id': project.id,
    'name': project.name,
    'type': project.type,
    'description': project.description,
  };

  Future<void> _respond(
    HttpRequest request,
    int status,
    Map<String, Object?> body,
  ) async {
    request.response.statusCode = status;
    request.response.write(jsonEncode(body));
    await request.response.close();
  }
}


class _ApprovedRepairChange {
  const _ApprovedRepairChange({
    required this.mode,
    required this.content,
    required this.expectedContentDigest,
  });

  final String mode;
  final String content;
  final String? expectedContentDigest;
}

class _PendingRepairApproval {
  _PendingRepairApproval({
    required this.projectId,
    required this.projectDigest,
    required this.signature,
    required this.expiresAt,
    required this.changes,
  });

  final String projectId;
  final String projectDigest;
  final String signature;
  final DateTime expiresAt;
  final Map<String, _ApprovedRepairChange> changes;
}

import 'dart:convert';
import 'dart:io';
import 'dart:math';

import '../models/qx_project.dart';
import 'project_store.dart';
import 'workspace_store.dart';

/// Optional, read-only HTTP adapter for the app-private QX Studio workspace.
/// It binds only to IPv4 loopback and requires a fresh bearer token per session.
class WorkspaceBridgeServer {
  WorkspaceBridgeServer._();

  static final WorkspaceBridgeServer instance = WorkspaceBridgeServer._();

  final ProjectStore _projects = ProjectStore();
  final WorkspaceStore _workspace = WorkspaceStore();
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

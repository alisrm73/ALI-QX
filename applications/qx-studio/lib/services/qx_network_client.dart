import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

enum QxNetworkError {
  invalidUrl,
  insecureConnection,
  timeout,
  connection,
  responseTooLarge,
}

class QxNetworkException implements Exception {
  const QxNetworkException(this.error, this.message);

  final QxNetworkError error;
  final String message;

  @override
  String toString() => 'QxNetworkException($error): $message';
}

class QxNetworkResponse {
  const QxNetworkResponse({
    required this.statusCode,
    required this.headers,
    required this.bodyBytes,
  });

  final int statusCode;
  final Map<String, List<String>> headers;
  final Uint8List bodyBytes;

  String get body => utf8.decode(bodyBytes, allowMalformed: true);

  Object? get jsonBody => jsonDecode(body);
}

/// Shared HTTPS transport for QX internet features.
///
/// Android automatically routes requests through the currently active network
/// (Wi-Fi or mobile data). This client does not configure or bind a network.
class QxNetworkClient {
  QxNetworkClient({
    HttpClient? httpClient,
    this.requestTimeout = const Duration(seconds: 20),
    this.maxResponseBytes = 5 * 1024 * 1024,
    bool allowHttpForTesting = false,
    bool allowLoopbackHttp = false,
  })  : _httpClient = httpClient ?? HttpClient(),
        _allowHttpForTesting = allowHttpForTesting,
        _allowLoopbackHttp = allowLoopbackHttp {
    _httpClient
      ..connectionTimeout = requestTimeout
      ..idleTimeout = const Duration(seconds: 15)
      ..maxConnectionsPerHost = 4;
  }

  final HttpClient _httpClient;
  final bool _allowHttpForTesting;
  final bool _allowLoopbackHttp;
  final Duration requestTimeout;
  final int maxResponseBytes;
  bool _closed = false;

  Future<QxNetworkResponse> get(
    Uri uri, {
    Map<String, String> headers = const {},
  }) =>
      _send('GET', uri, headers: headers);

  Future<QxNetworkResponse> postJson(
    Uri uri, {
    required Object body,
    Map<String, String> headers = const {},
  }) =>
      _send('POST', uri, headers: headers, jsonBody: body);

  Future<QxNetworkResponse> _send(
    String method,
    Uri uri, {
    required Map<String, String> headers,
    Object? jsonBody,
  }) async {
    if (_closed) {
      throw StateError('QxNetworkClient is closed.');
    }
    if (!uri.hasAuthority || uri.host.isEmpty || uri.userInfo.isNotEmpty) {
      throw const QxNetworkException(
        QxNetworkError.invalidUrl,
        'A valid absolute URL without embedded credentials is required.',
      );
    }
    final address = InternetAddress.tryParse(uri.host);
    final isLoopback = uri.host == 'localhost' || (address?.isLoopback ?? false);
    if (uri.scheme != 'https' &&
        !(_allowHttpForTesting && uri.scheme == 'http') &&
        !(_allowLoopbackHttp && uri.scheme == 'http' && isLoopback)) {
      throw const QxNetworkException(
        QxNetworkError.insecureConnection,
        'Only HTTPS connections are allowed.',
      );
    }
    if (maxResponseBytes <= 0) {
      throw ArgumentError.value(maxResponseBytes, 'maxResponseBytes');
    }

    try {
      final request = await _httpClient
          .openUrl(method, uri)
          .timeout(requestTimeout);
      request
        ..followRedirects = false
        ..maxRedirects = 0;
      headers.forEach(request.headers.set);
      if (jsonBody != null) {
        request.headers.contentType = ContentType.json;
        request.write(jsonEncode(jsonBody));
      }

      final response = await request.close().timeout(requestTimeout);
      final bytes = BytesBuilder(copy: false);
      var received = 0;
      await for (final chunk
          in response.timeout(requestTimeout)) {
        received += chunk.length;
        if (received > maxResponseBytes) {
          throw const QxNetworkException(
            QxNetworkError.responseTooLarge,
            'The server response exceeded the configured size limit.',
          );
        }
        bytes.add(chunk);
      }

      final responseHeaders = <String, List<String>>{};
      response.headers.forEach((name, values) {
        responseHeaders[name] = List.unmodifiable(values);
      });

      return QxNetworkResponse(
        statusCode: response.statusCode,
        headers: Map.unmodifiable(responseHeaders),
        bodyBytes: bytes.takeBytes(),
      );
    } on QxNetworkException {
      rethrow;
    } on TimeoutException {
      throw const QxNetworkException(
        QxNetworkError.timeout,
        'The internet request timed out.',
      );
    } on SocketException catch (error) {
      throw QxNetworkException(
        QxNetworkError.connection,
        'The device could not connect to the requested host: ${error.message}',
      );
    } on HandshakeException catch (error) {
      throw QxNetworkException(
        QxNetworkError.connection,
        'The secure connection could not be established: ${error.message}',
      );
    } on HttpException catch (error) {
      throw QxNetworkException(
        QxNetworkError.connection,
        'The HTTP connection failed: ${error.message}',
      );
    } on IOException catch (error) {
      throw QxNetworkException(
        QxNetworkError.connection,
        'The network request failed: $error',
      );
    }
  }

  void close({bool force = false}) {
    if (_closed) return;
    _closed = true;
    _httpClient.close(force: force);
  }
}

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/qx_network_client.dart';

void main() {
  late HttpServer server;
  late QxNetworkClient client;

  setUp(() async {
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    client = QxNetworkClient(allowHttpForTesting: true);
  });

  tearDown(() async {
    client.close(force: true);
    await server.close(force: true);
  });

  test('sends GET requests and returns status, headers, and body', () async {
    server.listen((request) async {
      request.response.headers.contentType = ContentType.json;
      request.response.headers.set('x-qx-test', 'present');
      request.response.write(jsonEncode({'result': 'connected'}));
      await request.response.close();
    });

    final response = await client.get(
      Uri.parse('http://127.0.0.1:${server.port}/status'),
    );

    expect(response.statusCode, HttpStatus.ok);
    expect(response.headers['x-qx-test'], ['present']);
    expect(response.jsonBody, {'result': 'connected'});
  });

  test('sends JSON POST requests', () async {
    server.listen((request) async {
      final body = await utf8.decoder.bind(request).join();
      request.response.headers.contentType = ContentType.json;
      request.response.write(body);
      await request.response.close();
    });

    final response = await client.postJson(
      Uri.parse('http://127.0.0.1:${server.port}/query'),
      body: {'query': 'QX'},
    );

    expect(response.statusCode, HttpStatus.ok);
    expect(response.jsonBody, {'query': 'QX'});
  });

  test('streams response chunks before the server finishes', () async {
    final firstChunkSent = Completer<void>();
    final releaseResponse = Completer<void>();
    server.listen((request) async {
      request.response
        ..bufferOutput = false
        ..headers.contentType = ContentType('text', 'event-stream');
      request.response.write('data: first\\n\\n');
      await request.response.flush();
      if (!firstChunkSent.isCompleted) firstChunkSent.complete();
      await releaseResponse.future;
      request.response.write('data: second\\n\\n');
      await request.response.close();
    });

    final response = await client.postJsonStream(
      Uri.parse('http://127.0.0.1:${server.port}/stream'),
      body: {'model': 'test', 'stream': true},
    );
    expect(response.statusCode, HttpStatus.ok);
    final firstChunkReceived = Completer<void>();
    final streamDone = Completer<void>();
    final chunks = <String>[];
    response.body.transform(utf8.decoder).listen(
      (chunk) {
        chunks.add(chunk);
        if (!firstChunkReceived.isCompleted) firstChunkReceived.complete();
      },
      onError: streamDone.completeError,
      onDone: streamDone.complete,
    );
    await firstChunkSent.future;
    await firstChunkReceived.future.timeout(const Duration(seconds: 2));
    expect(chunks.join(), contains('data: first'));
    releaseResponse.complete();
    await streamDone.future;
    expect(chunks.join(), contains('data: second'));
  });

  test('does not follow redirects automatically', () async {
    server.listen((request) async {
      request.response
        ..statusCode = HttpStatus.found
        ..headers.set(HttpHeaders.locationHeader, '/redirected');
      await request.response.close();
    });

    final response = await client.get(
      Uri.parse('http://127.0.0.1:${server.port}/redirect'),
    );

    expect(response.statusCode, HttpStatus.found);
  });

  test('rejects insecure HTTP by default', () async {
    final secureClient = QxNetworkClient();

    await expectLater(
      secureClient.get(Uri.parse('http://example.com')),
      throwsA(
        isA<QxNetworkException>().having(
          (error) => error.error,
          'error',
          QxNetworkError.insecureConnection,
        ),
      ),
    );
    secureClient.close(force: true);
  });

  test('rejects URLs containing embedded credentials', () async {
    await expectLater(
      client.get(Uri.parse('https://user:password@example.com')),
      throwsA(
        isA<QxNetworkException>().having(
          (error) => error.error,
          'error',
          QxNetworkError.invalidUrl,
        ),
      ),
    );
  });

  test('enforces the maximum response size', () async {
    final limitedClient = QxNetworkClient(
      allowHttpForTesting: true,
      maxResponseBytes: 4,
    );

    server.listen((request) async {
      request.response.write('12345');
      await request.response.close();
    });

    await expectLater(
      limitedClient.get(Uri.parse('http://127.0.0.1:${server.port}/large')),
      throwsA(
        isA<QxNetworkException>().having(
          (error) => error.error,
          'error',
          QxNetworkError.responseTooLarge,
        ),
      ),
    );
    limitedClient.close(force: true);
  });

  test('a new request succeeds after a connection failure and recovery',
      () async {
    final port = server.port;
    final uri = Uri.parse('http://127.0.0.1:$port/recovered');

    await server.close(force: true);

    await expectLater(
      client.get(uri),
      throwsA(
        isA<QxNetworkException>().having(
          (error) => error.error,
          'error',
          QxNetworkError.connection,
        ),
      ),
    );

    server = await HttpServer.bind(InternetAddress.loopbackIPv4, port);
    server.listen((request) async {
      request.response.write('connection restored');
      await request.response.close();
    });

    final response = await client.get(uri);

    expect(response.statusCode, HttpStatus.ok);
    expect(response.body, 'connection restored');
  });
}

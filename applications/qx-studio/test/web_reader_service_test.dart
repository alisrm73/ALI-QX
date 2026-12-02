import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/qx_network_client.dart';
import 'package:qx_studio/services/web_reader_service.dart';

void main() {
  late HttpServer server;
  late QxNetworkClient client;
  late WebReaderService reader;

  setUp(() async {
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    client = QxNetworkClient(allowHttpForTesting: true);
    reader = WebReaderService(client: client);
  });

  tearDown(() async {
    client.close(force: true);
    await server.close(force: true);
  });

  Uri pageUri() => Uri.parse('http://127.0.0.1:${server.port}/page');

  test('extracts readable text and removes executable and navigation content',
      () async {
    server.listen((request) async {
      request.response.headers.contentType = ContentType.html;
      request.response.write('''
        <!doctype html>
        <html>
          <head>
            <title>Example article</title>
            <meta name="description" content="Article summary">
            <script>document.body.innerHTML = "unsafe";</script>
          </head>
          <body>
            <nav>Navigation must be removed</nav>
            <main>
              <h1>Welcome</h1>
              <p>Hello <strong>reader</strong>.</p>
              <h2>Details</h2>
            </main>
            <footer>Footer must be removed</footer>
          </body>
        </html>
      ''');
      await request.response.close();
    });

    final page = await reader.read(pageUri());

    expect(page.title, 'Example article');
    expect(page.description, 'Article summary');
    expect(page.headings, ['Welcome', 'Details']);
    expect(page.text, contains('Hello reader.'));
    expect(page.text, isNot(contains('Navigation')));
    expect(page.text, isNot(contains('unsafe')));
    expect(page.text, isNot(contains('Footer')));
  });

  test('follows a relative HTTPS-test redirect within the loopback host',
      () async {
    server.listen((request) async {
      if (request.uri.path == '/page') {
        request.response.statusCode = HttpStatus.found;
        request.response.headers.set(HttpHeaders.locationHeader, '/article');
      } else {
        request.response.headers.contentType = ContentType.html;
        request.response.write('<html><title>Redirected</title><body>Read me</body></html>');
      }
      await request.response.close();
    });

    final page = await reader.read(pageUri());

    expect(page.title, 'Redirected');
    expect(page.text, contains('Read me'));
    expect(page.url.path, '/article');
  });

  test('rejects redirects to non-HTTPS external destinations', () async {
    server.listen((request) async {
      request.response.statusCode = HttpStatus.found;
      request.response.headers.set(
        HttpHeaders.locationHeader,
        'http://example.org/insecure',
      );
      await request.response.close();
    });

    await expectLater(
      reader.read(pageUri()),
      throwsA(isA<WebReaderException>()),
    );
  });

  test('rejects non-HTML responses', () async {
    server.listen((request) async {
      request.response.headers.contentType = ContentType.json;
      request.response.write('{"ok":true}');
      await request.response.close();
    });

    await expectLater(
      reader.read(pageUri()),
      throwsA(isA<WebReaderException>()),
    );
  });
}

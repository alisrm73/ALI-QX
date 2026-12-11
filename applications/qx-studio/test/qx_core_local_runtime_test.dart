import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/qx_core_local_runtime.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late QxCoreLocalRuntime runtime;

  setUp(() {
    runtime = QxCoreLocalRuntime();
  });

  tearDown(() async {
    await runtime.dispose();
  });

  test('embedded engine starts without Termux and reports all QX symbols', () async {
    final health = await runtime.healthCheck();

    expect(health['ok'], isTrue);
    expect(health['engine'], 'QX Core');
    expect(health['symbolCount'], 72);
    expect(health['groupCount'], 12);
    expect(health['unicodeVersion'], '18.0.0');
  });

  test('embedded engine parses, analyzes, lowers and executes QX source', () async {
    final result = await runtime.execute('DATA.CREATE(total, 2 + 3)');

    expect(result['ok'], isTrue, reason: jsonEncode(result));
    expect(result['phase'], 'executed');
    final execution = result['execution'] as Map;
    final globals = execution['globals'] as Map;
    expect(globals['total'], 5);
    expect(result['writesFiles'], isFalse);
    expect(result['usesExternalProviders'], isFalse);
  });

  test('embedded engine preserves Arabic identifiers and Unicode rules', () async {
    final result = await runtime.execute('DATA.CREATE(نتيجة, 7)');

    expect(result['ok'], isTrue);
    final globals = (result['execution'] as Map)['globals'] as Map;
    expect(globals['نتيجة'], 7);
  });

  test('embedded engine returns semantic diagnostics as structured output', () async {
    final result = await runtime.execute('DATA.CREATE(value, missingName)');

    expect(result['ok'], isFalse);
    expect(result['phase'], 'semantic', reason: jsonEncode(result));
    expect(result['diagnostics'], isA<List>());
  });
}

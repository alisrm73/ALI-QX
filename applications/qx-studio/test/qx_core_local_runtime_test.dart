import 'dart:convert';

import 'package:flutter/services.dart';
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

  test('embedded QuickJS matches the shared Node conformance fixtures', () async {
    final fixtureSet = jsonDecode(
      await rootBundle.loadString('assets/qx_runtime_conformance.json'),
    ) as Map<String, dynamic>;
    expect(fixtureSet['version'], 1);
    final cases = fixtureSet['cases'] as List<dynamic>;
    expect(cases.length, greaterThanOrEqualTo(9));

    for (final item in cases) {
      final fixture = item as Map<String, dynamic>;
      final expected = fixture['expected'] as Map<String, dynamic>;
      final result = await runtime.execute(fixture['source'] as String);

      expect(result['ok'], expected['ok'], reason: fixture['id'] as String);
      expect(result['phase'], expected['phase'], reason: fixture['id'] as String);
      if (expected['ok'] == true) {
        final execution = result['execution'] as Map;
        expect(
          execution['globals'],
          expected['globals'],
          reason: fixture['id'] as String,
        );
        if (expected.containsKey('qirVersion')) {
          expect(
            result['qirVersion'],
            expected['qirVersion'],
            reason: fixture['id'] as String,
          );
        }
        expect(result['writesFiles'], isFalse, reason: fixture['id'] as String);
        expect(
          result['usesExternalProviders'],
          isFalse,
          reason: fixture['id'] as String,
        );
      }
    }
  });

  test('embedded engine returns semantic diagnostics as structured output', () async {
    final result = await runtime.execute('DATA.CREATE(value, missingName)');

    expect(result['ok'], isFalse);
    expect(result['phase'], 'semantic', reason: jsonEncode(result));
    expect(result['diagnostics'], isA<List>());
  });
}

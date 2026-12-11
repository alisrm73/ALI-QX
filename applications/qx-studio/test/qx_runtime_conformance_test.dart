import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/services/qx_core_local_runtime.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('embedded QuickJS runtime matches the shared QX conformance corpus',
      () async {
    final fixtureDocument = jsonDecode(
      await rootBundle.loadString('assets/qx_runtime_conformance.json'),
    ) as Map<String, dynamic>;

    expect(fixtureDocument['version'], 1);
    final fixtures = fixtureDocument['cases'] as List<dynamic>;
    expect(fixtures.length, greaterThanOrEqualTo(9));

    final runtime = QxCoreLocalRuntime();
    try {
      for (final item in fixtures) {
        final fixture = item as Map<String, dynamic>;
        final expected = fixture['expected'] as Map<String, dynamic>;
        final id = fixture['id'] as String;
        final result = await runtime.execute(fixture['source'] as String);

        expect(result['ok'], expected['ok'], reason: id);
        expect(result['phase'], expected['phase'], reason: id);

        if (expected['ok'] == true) {
          final execution = result['execution'] as Map;
          expect(
            Map<String, dynamic>.from(execution['globals'] as Map),
            Map<String, dynamic>.from(expected['globals'] as Map),
            reason: id,
          );
          expect(result['writesFiles'], false, reason: id);
          expect(result['usesExternalProviders'], false, reason: id);
          if (expected.containsKey('qirVersion')) {
            expect(result['qirVersion'], expected['qirVersion'], reason: id);
          }
        }
      }
    } finally {
      await runtime.dispose();
    }
  });
}

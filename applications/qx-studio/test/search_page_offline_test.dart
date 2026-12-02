import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/screens/search_page.dart';
import 'package:qx_studio/services/project_store.dart';

void main() {
  late Directory directory;
  late ProjectStore store;

  setUp(() async {
    directory = await Directory.systemTemp.createTemp('qx-local-search-');
    store = ProjectStore(directoryProvider: () async => directory);
    await store.createProject(
      name: 'ALI offline project',
      type: 'General',
      description: 'Stored locally on this device',
    );
  });

  tearDown(() async {
    await directory.delete(recursive: true);
  });

  testWidgets('local project search remains available without web requests',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(home: SearchPage(store: store)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    await tester.enterText(find.byType(TextField), 'ALI offline');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('ALI offline project'), findsOneWidget);
    expect(find.text('General'), findsOneWidget);
  });
}

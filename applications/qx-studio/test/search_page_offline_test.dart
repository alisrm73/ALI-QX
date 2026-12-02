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

    // ProjectStore uses real filesystem I/O. Let the test binding process it
    // outside fake async time before asserting the FutureBuilder's contents.
    await tester.runAsync(() async {
      await store.getProjects();
    });
    await tester.pump();

    await tester.enterText(find.byType(TextField), 'ALI offline');
    await tester.pump();

    expect(find.text('ALI offline project'), findsOneWidget);
    expect(find.text('General'), findsOneWidget);
  });
}

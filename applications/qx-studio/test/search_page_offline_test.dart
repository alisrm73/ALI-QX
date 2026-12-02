import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/models/qx_project.dart';
import 'package:qx_studio/screens/search_page.dart';
import 'package:qx_studio/services/project_store.dart';

void main() {
  testWidgets('local project search remains available without web requests',
      (tester) async {
    final store = _FakeProjectStore([
      QxProject(
        id: 'offline-project',
        name: 'ALI offline project',
        type: 'General',
        description: 'Stored locally on this device',
        createdAt: DateTime(2026, 12, 2),
      ),
    ]);

    await tester.pumpWidget(
      MaterialApp(home: SearchPage(store: store)),
    );
    await tester.pump();

    await tester.enterText(find.byType(TextField), 'ALI offline');
    await tester.pump();

    expect(find.text('ALI offline project'), findsOneWidget);
    expect(find.text('General'), findsOneWidget);
  });

  testWidgets('local project search displays a project loaded from disk',
      (tester) async {
    final directory = await tester.runAsync(
      () => Directory.systemTemp.createTemp('qx-search-integration-'),
    );
    expect(directory, isNotNull);
    final projectDirectory = directory!;
    addTearDown(() async {
      await tester.runAsync(() async {
        if (await projectDirectory.exists()) {
          await projectDirectory.delete(recursive: true);
        }
      });
    });

    final store = ProjectStore(
      directoryProvider: () async => projectDirectory,
    );
    await tester.runAsync(() async {
      await store.createProject(
        name: 'ALI persisted project',
        type: 'General',
        description: 'Loaded from the real local project file',
      );
    });

    await tester.pumpWidget(
      MaterialApp(home: SearchPage(store: store)),
    );

    // Allow the real filesystem Future used by SearchPage's FutureBuilder
    // to complete outside the widget test's fake async clock.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.enterText(find.byType(TextField), 'ALI persisted');
    await tester.pump();

    expect(find.text('ALI persisted project'), findsOneWidget);
    expect(find.text('General'), findsOneWidget);
  });
}

class _FakeProjectStore extends ProjectStore {
  _FakeProjectStore(this.projects);

  final List<QxProject> projects;

  @override
  Future<List<QxProject>> getProjects() async => projects;
}

import 'dart:async';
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

    final writer = ProjectStore(
      directoryProvider: () async => projectDirectory,
    );
    await tester.runAsync(() async {
      await writer.createProject(
        name: 'ALI persisted project',
        type: 'General',
        description: 'Loaded from the real local project file',
      );
    });

    final store = _DiskBackedProjectStore(
      directoryProvider: () async => projectDirectory,
    );
    await tester.pumpWidget(
      MaterialApp(home: SearchPage(store: store)),
    );

    // Complete the exact Future observed by SearchPage's FutureBuilder.
    // The disk read runs in the real async zone; the completer then notifies
    // FutureBuilder, and the next pump renders the loaded project.
    await tester.runAsync(store.loadFromDisk);
    await tester.pump();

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

class _DiskBackedProjectStore extends ProjectStore {
  _DiskBackedProjectStore({required super.directoryProvider});

  final Completer<List<QxProject>> _projects = Completer<List<QxProject>>();

  @override
  Future<List<QxProject>> getProjects() => _projects.future;

  Future<void> loadFromDisk() async {
    final projects = await super.getProjects();
    _projects.complete(projects);
  }
}

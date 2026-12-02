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
}

class _FakeProjectStore extends ProjectStore {
  _FakeProjectStore(this.projects);

  final List<QxProject> projects;

  @override
  Future<List<QxProject>> getProjects() async => projects;
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qx_studio/models/qx_project.dart';
import 'package:qx_studio/screens/search_page.dart';
import 'package:qx_studio/services/mwmbl_search_service.dart';
import 'package:qx_studio/services/project_store.dart';

void main() {
  testWidgets(
    'follow-up suggestions load only on demand and selected query runs a new search',
    (tester) async {
      final searchedQueries = <String>[];
      final requestedFollowUps = <String>[];

      await tester.pumpWidget(
        MaterialApp(
          home: SearchPage(
            store: _EmptyProjectStore(),
            webSearchLoader: (query) async {
              searchedQueries.add(query);
              return [
                MwmblSearchResult(
                  title: 'Result for $query',
                  url: Uri.parse('https://example.org'),
                  snippet: 'Search result',
                ),
              ];
            },
            followUpLoader: (query) async {
              requestedFollowUps.add(query);
              return ['$query advanced guide', '$query examples'];
            },
          ),
        ),
      );
      await tester.pump();

      expect(find.text('استكشف عبارات متابعة البحث'), findsNothing);

      await tester.tap(find.text('الإنترنت'));
      await tester.pump();
      await tester.enterText(find.byType(TextField), 'QX Studio');
      await tester.pump();
      await tester.tap(find.byTooltip('بحث / Search'));
      await tester.pumpAndSettle();

      expect(searchedQueries, ['QX Studio']);
      expect(find.text('Result for QX Studio'), findsOneWidget);
      expect(find.text('استكشف عبارات متابعة البحث'), findsOneWidget);
      expect(requestedFollowUps, isEmpty);

      await tester.tap(find.text('استكشف عبارات متابعة البحث'));
      await tester.pumpAndSettle();

      expect(requestedFollowUps, ['QX Studio']);
      expect(find.text('Result for QX Studio'), findsOneWidget);
      expect(find.text('QX Studio advanced guide'), findsOneWidget);
      expect(find.text('QX Studio examples'), findsOneWidget);

      await tester.tap(find.text('QX Studio advanced guide'));
      await tester.pumpAndSettle();

      expect(searchedQueries, ['QX Studio', 'QX Studio advanced guide']);
      expect(find.text('Result for QX Studio advanced guide'), findsOneWidget);
      expect(requestedFollowUps, ['QX Studio']);
    },
  );
}

class _EmptyProjectStore extends ProjectStore {
  @override
  Future<List<QxProject>> getProjects() async => const [];
}

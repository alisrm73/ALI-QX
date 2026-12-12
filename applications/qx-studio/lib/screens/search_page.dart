import 'dart:async';

import 'package:flutter/material.dart';

import '../models/qx_project.dart';
import '../services/mwmbl_search_service.dart';
import '../services/project_store.dart';
import '../services/qx_network_client.dart';
import '../services/workspace_store.dart';
import 'workspace_page.dart';
import 'web_reader_page.dart';
import 'web_browser_page.dart';

class SearchPage extends StatefulWidget {
  const SearchPage({
    super.key,
    this.store,
    this.webSearchLoader,
    this.followUpLoader,
  });

  final ProjectStore? store;
  final Future<List<MwmblSearchResult>> Function(String query)? webSearchLoader;
  final Future<List<String>> Function(String query)? followUpLoader;

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  final _controller = TextEditingController();
  late Future<List<QxProject>> _projects;
  late final QxNetworkClient _networkClient;
  late final MwmblSearchService _webSearch;
  bool _searchWeb = false;
  bool _isSearching = false;
  Timer? _suggestionDebounce;
  String? _webError;
  List<String> _suggestions = const [];
  List<String> _followUpSuggestions = const [];
  bool _isLoadingFollowUps = false;
  String? _followUpError;
  String? _lastSuccessfulWebQuery;
  List<MwmblSearchResult> _webResults = const [];

  @override
  void initState() {
    super.initState();
    _projects = (widget.store ?? ProjectStore()).getProjects();
    _networkClient = QxNetworkClient();
    _webSearch = MwmblSearchService(client: _networkClient);
  }

  @override
  void dispose() {
    _suggestionDebounce?.cancel();
    _controller.dispose();
    _networkClient.close();
    super.dispose();
  }

  void _scheduleSuggestions(String value) {
    _suggestionDebounce?.cancel();
    final query = value.trim();
    if (query.length < 2) {
      setState(() {
        _suggestions = const [];
      });
      return;
    }
    setState(() {
      _suggestions = const [];
    });
    // Debounce typing so we do not send a request for every keystroke.
    _suggestionDebounce = Timer(const Duration(milliseconds: 1200), () {
      _loadSuggestions(query);
    });
  }

  Future<void> _loadSuggestions(String query) async {
    if (!mounted || !_searchWeb || _isSearching) return;
    try {
      final suggestions = await _webSearch.suggest(query);
      if (!mounted || _controller.text.trim() != query || !_searchWeb || _isSearching) return;
      setState(() {
        _suggestions = suggestions;
      });
    } catch (_) {
      if (!mounted || _controller.text.trim() != query) return;
      setState(() {
        _suggestions = const [];
      });
    }
  }

  void _selectSuggestion(String suggestion) {
    _suggestionDebounce?.cancel();
    _controller.value = TextEditingValue(
      text: suggestion,
      selection: TextSelection.collapsed(offset: suggestion.length),
    );
    setState(() {
      _suggestions = const [];
    });
    _runWebSearch();
  }

  Future<void> _loadFollowUpSuggestions() async {
    final query = _lastSuccessfulWebQuery;
    if (query == null || _isLoadingFollowUps) return;
    setState(() {
      _isLoadingFollowUps = true;
      _followUpError = null;
      _followUpSuggestions = const [];
    });
    try {
      final suggestions = await (widget.followUpLoader?.call(query) ??
          _webSearch.suggest(query));
      if (!mounted || _lastSuccessfulWebQuery != query) return;
      setState(() {
        _followUpSuggestions = suggestions;
      });
    } on QxNetworkException catch (error) {
      if (!mounted) return;
      setState(() => _followUpError = _networkErrorMessage(error));
    } on MwmblSearchException catch (error) {
      if (!mounted) return;
      setState(() => _followUpError = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _followUpError = 'تعذّر جلب عبارات متابعة البحث.');
    } finally {
      if (mounted) setState(() => _isLoadingFollowUps = false);
    }
  }

  Future<void> _runWebSearch() async {
    final query = _controller.text.trim();
    if (query.isEmpty || _isSearching) return;
    _suggestionDebounce?.cancel();
    setState(() {
      _isSearching = true;
      _webError = null;
      _suggestions = const [];
      _followUpSuggestions = const [];
      _followUpError = null;
      _lastSuccessfulWebQuery = null;
      _webResults = const [];
    });
    try {
      final results = await (widget.webSearchLoader?.call(query) ??
          _webSearch.search(query));
      if (!mounted) return;
      setState(() {
        _webResults = results;
        _lastSuccessfulWebQuery = query;
      });
    } on QxNetworkException catch (error) {
      if (!mounted) return;
      setState(() => _webError = _networkErrorMessage(error));
    } on MwmblSearchException catch (error) {
      if (!mounted) return;
      setState(() => _webError = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _webError = 'تعذّر إكمال البحث على الإنترنت.');
    } finally {
      if (mounted) setState(() => _isSearching = false);
    }
  }

  String _networkErrorMessage(QxNetworkException error) {
    switch (error.error) {
      case QxNetworkError.timeout:
        return 'انتهت مهلة الاتصال. تحقق من الإنترنت وحاول مجدداً.';
      case QxNetworkError.connection:
        return 'تعذّر الاتصال بالإنترنت. تحقق من Wi-Fi أو بيانات الهاتف.';
      case QxNetworkError.responseTooLarge:
        return 'استجابة البحث أكبر من الحد المسموح.';
      case QxNetworkError.invalidUrl:
      case QxNetworkError.insecureConnection:
        return 'تعذّر إنشاء اتصال آمن بخدمة البحث.';
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('البحث / Search')),
        backgroundColor: const Color(0xFFF5F7FC),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(
                    value: false,
                    icon: Icon(Icons.folder_outlined),
                    label: Text('مشاريعي'),
                  ),
                  ButtonSegment(
                    value: true,
                    icon: Icon(Icons.public),
                    label: Text('الإنترنت'),
                  ),
                ],
                selected: {_searchWeb},
                onSelectionChanged: (selection) {
                  _suggestionDebounce?.cancel();
                  setState(() {
                    _searchWeb = selection.first;
                    _webError = null;
                    _suggestions = const [];
                  });
                  if (selection.first && _controller.text.trim().length >= 2) {
                    _scheduleSuggestions(_controller.text);
                  }
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: TextField(
                controller: _controller,
                autofocus: true,
                textInputAction: TextInputAction.search,
                onChanged: (value) {
                  if (_searchWeb) {
                    _scheduleSuggestions(value);
                  } else {
                    setState(() {});
                  }
                },
                onSubmitted: (_) {
                  if (_searchWeb) _runWebSearch();
                },
                decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search_rounded),
                  hintText: _searchWeb
                      ? 'ابحث في الإنترنت / Search the web'
                      : 'ابحث في مشاريعك / Search your projects',
                  border: const OutlineInputBorder(),
                  suffixIcon: _searchWeb
                      ? IconButton(
                          tooltip: 'بحث / Search',
                          onPressed: _isSearching ? null : _runWebSearch,
                          icon: const Icon(Icons.arrow_forward_rounded),
                        )
                      : null,
                ),
              ),
            ),
            if (_searchWeb && _suggestions.isNotEmpty) _buildSuggestions(),
            Expanded(
              child: _searchWeb ? _buildWebResults() : _buildProjectResults(),
            ),
          ],
        ),
      );

  Widget _buildSuggestions() => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.only(left: 8, bottom: 4),
              child: Text(
                'اقتراحات البحث / Search suggestions',
                style: TextStyle(color: Color(0xFFAA9FFF), fontSize: 12),
              ),
            ),
            ..._suggestions.map((suggestion) => ListTile(
                  dense: true,
                  leading: const Icon(Icons.search_rounded, size: 19),
                  title: Text(suggestion, maxLines: 1, overflow: TextOverflow.ellipsis),
                  onTap: () => _selectSuggestion(suggestion),
                )),
          ],
        ),
      );

  Widget _buildWebResults() {
    if (_isSearching) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_webError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.wifi_off_rounded, size: 38),
              const SizedBox(height: 12),
              Text(_webError!, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _runWebSearch,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
              ),
            ],
          ),
        ),
      );
    }
    if (_webResults.isEmpty) {
      return const Center(
        child: Text('اكتب عبارة ثم ابدأ البحث على الإنترنت.'),
      );
    }
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              onPressed: _isLoadingFollowUps ? null : _loadFollowUpSuggestions,
              icon: const Icon(Icons.explore_outlined),
              label: const Text('استكشف عبارات متابعة البحث'),
            ),
          ),
        ),
        if (_isLoadingFollowUps)
          const LinearProgressIndicator(minHeight: 2),
        if (_followUpError != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Text(_followUpError!, textAlign: TextAlign.center),
          ),
        if (_followUpSuggestions.isNotEmpty)
          _buildFollowUpSuggestions(),
        Expanded(
          child: ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      itemCount: _webResults.length,
      separatorBuilder: (_, __) => const Divider(height: 1),
      itemBuilder: (context, index) {
        final result = _webResults[index];
        return ListTile(
          contentPadding: const EdgeInsets.symmetric(vertical: 8),
          leading: const Icon(Icons.public_rounded, color: Color(0xFFAA9FFF)),
          title: Text(result.title),
          subtitle: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (result.snippet.isNotEmpty) Text(result.snippet),
                const SizedBox(height: 5),
                Text(
                  result.url.toString(),
                  style: const TextStyle(
                    color: Color(0xFF8FBDAB),
                    fontSize: 11,
                  ),
                ),
              ],
            ),
          ),
          isThreeLine: result.snippet.isNotEmpty,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => WebReaderPage(
                url: result.url,
              ),
            ),
          ),
          trailing: IconButton(
            tooltip: 'فتح في المتصفح / Open in browser',
            icon: const Icon(Icons.open_in_browser_rounded),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => WebBrowserPage(initialUrl: result.url),
              ),
            ),
          ),
        );
      },
          ),
        ),
      ],
    );
  }

  Widget _buildFollowUpSuggestions() => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'عبارات متابعة مقترحة / Suggested follow-ups',
              style: TextStyle(color: Color(0xFFAA9FFF), fontSize: 12),
            ),
            ..._followUpSuggestions.map((suggestion) => ListTile(
                  dense: true,
                  leading: const Icon(Icons.manage_search_rounded, size: 19),
                  title: Text(suggestion, maxLines: 1, overflow: TextOverflow.ellipsis),
                  onTap: () => _selectSuggestion(suggestion),
                )),
          ],
        ),
      );

  Widget _buildProjectResults() => FutureBuilder<List<QxProject>>(
        future: _projects,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return const Center(
              child: Text('تعذّر تحميل المشاريع / Could not load projects'),
            );
          }
          final query = _controller.text.trim().toLowerCase();
          final matches = (snapshot.data ?? const <QxProject>[])
              .where((project) =>
                  project.name.toLowerCase().contains(query) ||
                  project.type.toLowerCase().contains(query) ||
                  project.description.toLowerCase().contains(query))
              .toList();
          if (matches.isEmpty) {
            return const Center(child: Text('لا توجد نتائج / No results'));
          }
          return ListView.builder(
            itemCount: matches.length,
            itemBuilder: (context, index) {
              final project = matches[index];
              return ListTile(
                leading: const Icon(Icons.folder_outlined),
                title: Text(project.name),
                subtitle: Text(project.type),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => ProjectWorkspacePage(
                      project: project,
                      store: WorkspaceStore(),
                    ),
                  ),
                ),
              );
            },
          );
        },
      );
}

import 'package:flutter/material.dart';

import '../services/qx_network_client.dart';
import '../services/web_reader_service.dart';

class WebReaderPage extends StatefulWidget {
  const WebReaderPage({
    super.key,
    required this.url,
    this.suggestedTitle,
  });

  final Uri url;
  final String? suggestedTitle;

  @override
  State<WebReaderPage> createState() => _WebReaderPageState();
}

class _WebReaderPageState extends State<WebReaderPage> {
  late final QxNetworkClient _client;
  late final WebReaderService _reader;
  WebPageContent? _page;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _client = QxNetworkClient();
    _reader = WebReaderService(client: _client);
    _load();
  }

  @override
  void dispose() {
    _client.close();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await _reader.read(widget.url);
      if (!mounted) return;
      setState(() => _page = page);
    } on QxNetworkException catch (error) {
      if (!mounted) return;
      setState(() => _error = _networkErrorMessage(error));
    } on WebReaderException catch (error) {
      if (!mounted) return;
      setState(() => _error = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'تعذّرت قراءة محتوى الصفحة.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _networkErrorMessage(QxNetworkException error) {
    switch (error.error) {
      case QxNetworkError.timeout:
        return 'انتهت مهلة الاتصال. حاول قراءة الصفحة مجدداً.';
      case QxNetworkError.connection:
        return 'تعذّر الاتصال بالموقع. تحقق من الإنترنت.';
      case QxNetworkError.responseTooLarge:
        return 'حجم الصفحة أكبر من الحد المسموح.';
      case QxNetworkError.invalidUrl:
      case QxNetworkError.insecureConnection:
        return 'تعذّر إنشاء اتصال HTTPS آمن بالصفحة.';
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFF0B0D13),
        appBar: AppBar(
          title: const Text('قارئ الويب / Web Reader'),
          actions: [
            IconButton(
              tooltip: 'إعادة التحميل',
              onPressed: _loading ? null : _load,
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? _buildError()
                : _buildArticle(),
      );

  Widget _buildError() => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.wifi_off_rounded, size: 40),
              const SizedBox(height: 12),
              Text(_error!, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _load,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
              ),
            ],
          ),
        ),
      );

  Widget _buildArticle() {
    final page = _page!;
    return SelectionArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
        children: [
          Text(
            page.title,
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          if (page.description.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              page.description,
              style: Theme.of(context).textTheme.bodyLarge,
            ),
          ],
          const SizedBox(height: 12),
          Text(
            page.url.toString(),
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: const Color(0xFF8FBDAB),
                ),
          ),
          const Divider(height: 28),
          for (final heading in page.headings) ...[
            const SizedBox(height: 12),
            Text(
              heading,
              style: Theme.of(context).textTheme.titleMedium,
            ),
          ],
          const SizedBox(height: 8),
          Text(
            page.text,
            style: Theme.of(context).textTheme.bodyLarge?.copyWith(height: 1.6),
          ),
        ],
      ),
    );
  }
}

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../services/qx_core_engine_service.dart';
import '../services/telegram_settings_store.dart';
import '../services/telegram_notification_service.dart';
import '../services/telegram_notification_manager.dart';
import '../models/qx_project.dart';
import '../services/project_store.dart';
import '../services/workspace_store.dart';
import 'tools_page.dart';

class QxCorePage extends StatefulWidget {
  const QxCorePage({
    super.key,
    this.store,
    this.workspaceStore,
    this.engineService,
  });

  final ProjectStore? store;
  final WorkspaceStore? workspaceStore;
  final QxCoreEngineService? engineService;

  @override
  State<QxCorePage> createState() => _QxCorePageState();
}

class _QxCorePageState extends State<QxCorePage> {
  late final ProjectStore _store;
  late final WorkspaceStore _workspaceStore;
  late final TelegramSettingsStore _telegramSettings;
  late final TelegramNotificationManager _telegramManager;
  late final QxCoreEngineService _engineService;
  late Future<List<({QxProject project, WorkspaceAnalysis analysis})>> _report;
  final TextEditingController _sourceController = TextEditingController();
  bool _isExecuting = false;
  QxCoreExecutionMode _executionMode = QxCoreExecutionMode.embedded;
  Map<String, dynamic>? _execution;
  String? _executionError;

  @override
  void initState() {
    super.initState();
    _store = widget.store ?? ProjectStore();
    _workspaceStore = widget.workspaceStore ?? WorkspaceStore();
    _engineService = widget.engineService ?? QxCoreEngineService();
    _telegramSettings = TelegramSettingsStore();
    _telegramManager = TelegramNotificationManager(
      settingsStore: _telegramSettings,
      notificationService: TelegramNotificationService(
        settingsStore: _telegramSettings,
      ),
    );
    _report = _loadReport();
  }

  Future<List<({QxProject project, WorkspaceAnalysis analysis})>>
      _loadReport() async {
    final projects = await _store.getProjects();
    final results = <({QxProject project, WorkspaceAnalysis analysis})>[];
    final analysisRunId = DateTime.now().microsecondsSinceEpoch;
    for (final project in projects) {
      final analysis = await _workspaceStore.analyzeWorkspace(project);
      results.add((project: project, analysis: analysis));
      unawaited(
        _telegramManager.notifyAnalysisCompleted(
          eventId: 'analysis:$analysisRunId:${project.id}',
        ),
      );
    }
    return results;
  }

  Future<void> _refresh() async {
    setState(() => _report = _loadReport());
    await _report;
  }

  Future<void> _executeSource() async {
    if (_isExecuting) return;
    setState(() {
      _isExecuting = true;
      _execution = null;
      _executionError = null;
    });
    try {
      final result = await _engineService.execute(
        _sourceController.text,
        mode: _executionMode,
      );
      if (!mounted) return;
      setState(() => _execution = result);
    } catch (error) {
      if (!mounted) return;
      setState(() => _executionError = error.toString());
    } finally {
      if (mounted) setState(() => _isExecuting = false);
    }
  }

  @override
  void dispose() {
    _sourceController.dispose();
    if (widget.engineService == null) {
      unawaited(_engineService.dispose());
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('QX Core'),
          actions: [
            IconButton(
              tooltip: 'تحديث التقرير / Refresh report',
              onPressed: _refresh,
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        backgroundColor: const Color(0xFF0B0D13),
        body: FutureBuilder<
            List<({QxProject project, WorkspaceAnalysis analysis})>>(
          future: _report,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return const Center(
                  child: Text(
                      'تعذّر إنشاء تقرير المشاريع / Could not analyze projects'));
            }
            final reports = snapshot.data ?? const [];
            final totalFiles = reports.fold<int>(
                0, (sum, item) => sum + item.analysis.fileCount);
            final totalFolders = reports.fold<int>(
                0, (sum, item) => sum + item.analysis.directoryCount);
            return ListView(
              padding: const EdgeInsets.all(20),
              children: [
                const Icon(Icons.hub_outlined,
                    size: 54, color: Color(0xFF25B99A)),
                const SizedBox(height: 12),
                const Text(
                  'مركز إدارة وتحليل المشاريع المحلي / Local project analysis hub',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                const Text(
                  'يعرض هذا التقرير بنية الملفات المحلية ومؤشرات الجاهزية الأساسية. لا يتضمن تحليلاً بالذكاء الاصطناعي أو اتصالاً بالإنترنت.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF9DA2B4)),
                ),
                const SizedBox(height: 20),
                Row(
                  children: [
                    Expanded(
                        child: _MetricCard(
                            label: 'المشاريع / Projects',
                            value: reports.length)),
                    const SizedBox(width: 8),
                    Expanded(
                        child: _MetricCard(
                            label: 'الملفات / Files', value: totalFiles)),
                    const SizedBox(width: 8),
                    Expanded(
                        child: _MetricCard(
                            label: 'المجلدات / Folders', value: totalFolders)),
                  ],
                ),
                const SizedBox(height: 16),
                if (reports.isEmpty)
                  const Card(
                    color: Color(0xFF151923),
                    child: Padding(
                      padding: EdgeInsets.all(16),
                      child: Text(
                          'لا توجد مشاريع لتحليلها حالياً / No projects to analyze yet'),
                    ),
                  ),
                for (final report in reports)
                  Card(
                    color: const Color(0xFF151923),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(report.project.name,
                              style:
                                  const TextStyle(fontWeight: FontWeight.w800)),
                          const SizedBox(height: 8),
                          Text(
                              '${report.analysis.fileCount} ملفات · ${report.analysis.directoryCount} مجلدات · ${report.analysis.totalBytes} bytes'),
                          const SizedBox(height: 8),
                          _CheckLine(
                              label: 'index.html',
                              present: report.analysis.hasIndexHtml),
                          _CheckLine(
                              label: 'style.css',
                              present: report.analysis.hasStyleCss),
                          _CheckLine(
                              label: 'script.js',
                              present: report.analysis.hasScriptJs),
                          if (report.analysis.extensionCounts.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            Text(
                                'أنواع الملفات / File types: ${report.analysis.extensionCounts.entries.map((e) => '${e.key}: ${e.value}').join(' · ')}',
                                style:
                                    const TextStyle(color: Color(0xFF9DA2B4))),
                          ],
                        ],
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                Card(
                  color: const Color(0xFF151923),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text(
                          'تشغيل لغة QX عبر المحرك / Execute QX language',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<QxCoreExecutionMode>(
                          initialValue: _executionMode,
                          decoration: const InputDecoration(
                            labelText: 'مسار التنفيذ / Execution route',
                            border: OutlineInputBorder(),
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: QxCoreExecutionMode.embedded,
                              child: Text('داخل التطبيق — دون Termux'),
                            ),
                            DropdownMenuItem(
                              value: QxCoreExecutionMode.termux,
                              child: Text('Termux MCP — يتطلب تشغيل Termux'),
                            ),
                          ],
                          onChanged: _isExecuting
                              ? null
                              : (value) {
                                  if (value != null) {
                                    setState(() => _executionMode = value);
                                  }
                                },
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _sourceController,
                          minLines: 3,
                          maxLines: 7,
                          autocorrect: false,
                          enableSuggestions: false,
                          decoration: const InputDecoration(
                            hintText: 'DATA.CREATE(total, 2 + 3)\nUI.TEXT("Hello")',
                            border: OutlineInputBorder(),
                            alignLabelWithHint: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        FilledButton.icon(
                          onPressed: _isExecuting ? null : _executeSource,
                          icon: _isExecuting
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.play_arrow_rounded),
                          label: Text(_isExecuting
                              ? 'جارٍ التنفيذ / Executing'
                              : 'تحليل وتنفيذ / Analyze and execute'),
                        ),
                        if (_executionError != null) ...[
                          const SizedBox(height: 10),
                          SelectableText(
                            _executionError!,
                            style: const TextStyle(color: Colors.redAccent),
                          ),
                        ],
                        if (_execution != null) ...[
                          const SizedBox(height: 10),
                          Text(
                            _execution!['ok'] == true
                                ? 'اكتمل التنفيذ / Execution completed'
                                : 'لم يكتمل التنفيذ / Execution did not complete',
                            style: TextStyle(
                              color: _execution!['ok'] == true
                                  ? const Color(0xFF25B99A)
                                  : Colors.orangeAccent,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 6),
                          SelectableText(
                            const JsonEncoder.withIndent('  ').convert(_execution),
                            style: const TextStyle(
                              color: Color(0xFFB8C0D4),
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const ToolsPage()),
                  ),
                  icon: const Icon(Icons.build_circle_outlined),
                  label: const Text('فتح أدوات الفحص / Open project tools'),
                ),
              ],
            );
          },
        ),
      );
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({required this.label, required this.value});
  final String label;
  final int value;

  @override
  Widget build(BuildContext context) => Card(
        color: const Color(0xFF151923),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Text(value.toString(),
                  style: const TextStyle(
                      fontSize: 22, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(label,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 11)),
            ],
          ),
        ),
      );
}

class _CheckLine extends StatelessWidget {
  const _CheckLine({required this.label, required this.present});
  final String label;
  final bool present;

  @override
  Widget build(BuildContext context) => Row(
        children: [
          Icon(
              present
                  ? Icons.check_circle_outline
                  : Icons.radio_button_unchecked,
              size: 17,
              color:
                  present ? const Color(0xFF25B99A) : const Color(0xFF969BAD)),
          const SizedBox(width: 7),
          Text(label),
          const Spacer(),
          Text(present ? 'موجود / Found' : 'غير موجود / Missing',
              style: const TextStyle(color: Color(0xFF9DA2B4), fontSize: 12)),
        ],
      );
}

import 'package:flutter/material.dart';

import '../services/telegram_settings_store.dart';
import '../services/telegram_notification_service.dart';
import '../services/telegram_notification_manager.dart';
import 'dart:async';
import '../models/qx_project.dart';
import '../services/project_store.dart';
import '../services/workspace_store.dart';
import '../services/tool_engine.dart';
import '../services/qx_workspace_tools_service.dart';
import '../services/qx_environment_tools_service.dart';
import 'project_preview_page.dart';

class ToolsPage extends StatefulWidget {
  const ToolsPage({
    super.key,
    this.projectStore,
    this.workspaceStore,
  });

  final ProjectStore? projectStore;
  final WorkspaceStore? workspaceStore;

  @override
  State<ToolsPage> createState() => _ToolsPageState();
}

class _ToolsPageState extends State<ToolsPage> {
  late Future<List<QxProject>> _projectsFuture;

  ProjectStore get _projects => widget.projectStore ?? ProjectStore();
  WorkspaceStore get _workspace => widget.workspaceStore ?? WorkspaceStore();

  @override
  void initState() {
    super.initState();
    _projectsFuture = _projects.getProjects();
  }

  Future<void> _reload() async {
    setState(() => _projectsFuture = _projects.getProjects());
    await _projectsFuture;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('الأدوات / Tools'),
          backgroundColor: const Color(0xFF0B0D13),
        ),
        backgroundColor: const Color(0xFF0B0D13),
        body: FutureBuilder<List<QxProject>>(
          future: _projectsFuture,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return _ToolsMessage(
                message: 'تعذّر تحميل المشاريع / Could not load projects',
                action: _reload,
              );
            }
            final projects = snapshot.data ?? const <QxProject>[];
            if (projects.isEmpty) {
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  const _ToolsMessage(
                    message:
                        'أنشئ مشروعاً أولاً لاستخدام أدوات المشروع / Create a project first to use project tools',
                  ),
                ],
              );
            }
            return RefreshIndicator(
              onRefresh: _reload,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  const Text(
                    'اختر مشروعاً لفحص ملفاته وأدواته / Choose a project to inspect its files and tools',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 12),
                  for (final project in projects)
                    Card(
                      color: const Color(0xFF151923),
                      child: ListTile(
                        leading: const Icon(
                          Icons.build_circle_outlined,
                          color: Color(0xFFD477B8),
                        ),
                        title: Text(project.name),
                        subtitle: Text(project.type),
                        trailing: const Icon(Icons.chevron_left_rounded),
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => ProjectToolsPage(
                              project: project,
                              store: _workspace,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            );
          },
        ),
      );
}

class ProjectToolsPage extends StatefulWidget {
  const ProjectToolsPage({
    super.key,
    required this.project,
    required this.store,
    this.toolRegistry,
    this.workspaceMcpService,
    this.environmentMcpService,
  });

  final QxProject project;
  final WorkspaceStore store;
  final QxToolRegistry? toolRegistry;
  final QxWorkspaceToolsService? workspaceMcpService;
  final QxEnvironmentToolsService? environmentMcpService;

  @override
  State<ProjectToolsPage> createState() => _ProjectToolsPageState();
}

class _ProjectToolsPageState extends State<ProjectToolsPage> {
  late Future<List<WorkspaceEntry>> _entriesFuture;
  late final QxToolRegistry _toolRegistry =
      widget.toolRegistry ?? QxToolRegistry.standard();
  QxToolResult? _lastToolResult;
  bool _isRunningTool = false;
  late final QxWorkspaceToolsService _workspaceMcpService =
      widget.workspaceMcpService ?? TermuxQxWorkspaceToolsService();
  bool _isWorkspaceMcpBusy = false;
  String? _workspaceMcpMessage;
  List<Map<String, dynamic>> _workspaceMcpProjects = <Map<String, dynamic>>[];
  List<Map<String, dynamic>> _workspaceMcpEntries = <Map<String, dynamic>>[];
  Map<String, dynamic>? _workspaceMcpAnalysis;
  late final QxEnvironmentToolsService _environmentMcpService =
      widget.environmentMcpService ?? TermuxQxEnvironmentToolsService();
  bool _isEnvironmentMcpBusy = false;
  String? _environmentMcpMessage;
  List<Map<String, dynamic>> _environmentMcpEnvironments =
      <Map<String, dynamic>>[];
  List<Map<String, dynamic>> _environmentMcpProjects =
      <Map<String, dynamic>>[];
  String? _selectedEnvironmentProviderId;
  Map<String, dynamic>? _selectedEnvironmentProject;
  Map<String, dynamic>? _workspaceMcpDiagnostic;
  late final TelegramSettingsStore _telegramSettings;
  late final TelegramNotificationManager _telegramManager;

  Future<void> _runTool(String toolId) async {
    setState(() => _isRunningTool = true);
    try {
      final result = await _toolRegistry.run(
        toolId,
        QxToolContext(project: widget.project, workspaceStore: widget.store),
      );
      if (!mounted) return;
      setState(() => _lastToolResult = result);
      if (result.success) {
        unawaited(
          _telegramManager.notifyToolExecuted(
            eventId:
                'tool:${widget.project.id}:$toolId:${DateTime.now().microsecondsSinceEpoch}',
          ),
        );
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _lastToolResult = QxToolResult(
          toolId: toolId,
          success: false,
          messageAr: 'فشل تشغيل الأداة. تحقق من مساحة العمل وحاول مجدداً.',
          messageEn:
              'Tool execution failed. Check the workspace and try again.',
        );
      });
    } finally {
      if (mounted) setState(() => _isRunningTool = false);
    }
  }

  Future<void> _loadWorkspaceMcpProjects() async {
    setState(() {
      _isWorkspaceMcpBusy = true;
      _workspaceMcpMessage = null;
    });
    try {
      final projects = await _workspaceMcpService.listProjects();
      final selected = projects.any((item) => item['id'] == widget.project.id);
      if (!mounted) return;
      setState(() {
        _workspaceMcpProjects = projects;
        _workspaceMcpMessage = selected
            ? 'المشروع الحالي متاح عبر MCP / Current project is available through MCP'
            : 'المشروع الحالي غير موجود في وسيط Workspace / Current project is not exposed by the Workspace bridge';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _workspaceMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isWorkspaceMcpBusy = false);
    }
  }

  Future<void> _loadWorkspaceMcpEntries() async {
    setState(() {
      _isWorkspaceMcpBusy = true;
      _workspaceMcpMessage = null;
    });
    try {
      final entries = await _workspaceMcpService.listEntries(widget.project.id);
      if (!mounted) return;
      setState(() {
        _workspaceMcpEntries = entries;
        _workspaceMcpMessage = 'تم جلب عناصر المشروع عبر MCP / Workspace entries loaded through MCP';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _workspaceMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isWorkspaceMcpBusy = false);
    }
  }

  Future<void> _analyzeWorkspaceMcp() async {
    setState(() {
      _isWorkspaceMcpBusy = true;
      _workspaceMcpMessage = null;
    });
    try {
      final result = await _workspaceMcpService.analyze(widget.project.id);
      if (!mounted) return;
      setState(() {
        _workspaceMcpAnalysis = Map<String, dynamic>.from(
          (result['analysis'] as Map?) ?? const <String, dynamic>{},
        );
        _workspaceMcpMessage = 'اكتمل تحليل Workspace عبر MCP / MCP workspace analysis completed';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _workspaceMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isWorkspaceMcpBusy = false);
    }
  }

  Future<void> _readWorkspaceMcpFile(String path) async {
    setState(() {
      _isWorkspaceMcpBusy = true;
      _workspaceMcpMessage = null;
    });
    try {
      final result = await _workspaceMcpService.readFile(widget.project.id, path);
      if (!mounted) return;
      final content = result['content']?.toString() ?? '';
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('قراءة ملف / Read file · $path'),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 480, maxWidth: 640),
            child: SingleChildScrollView(
              child: SelectableText(content.isEmpty ? '(ملف فارغ / Empty file)' : content),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('إغلاق / Close'),
            ),
          ],
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _workspaceMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isWorkspaceMcpBusy = false);
    }
  }

  Future<void> _diagnoseMissingIndex() async {
    setState(() {
      _isEnvironmentMcpBusy = true;
      _environmentMcpMessage = null;
      _workspaceMcpDiagnostic = null;
    });
    try {
      final diagnostic = await _environmentMcpService.diagnose(
        message: 'index.html is not present in the current local workspace listing.',
        errorName: 'MissingWorkspaceEntry',
        code: 'QX_WORKSPACE_ENTRY_MISSING',
        phase: 'workspace',
        source: 'qx-studio-tools-page',
        certainty: 'confirmed',
        severity: 'warning',
        filePath: 'index.html',
      );
      if (!mounted) return;
      setState(() {
        _workspaceMcpDiagnostic = diagnostic;
        _environmentMcpMessage =
            'تم إنشاء سجل تشخيص من حالة مساحة العمل الحالية فقط؛ لم يتم فحص سبب آخر أو تعديل أي ملف.';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _environmentMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isEnvironmentMcpBusy = false);
    }
  }

  Future<void> _loadMcpEnvironments() async {
    setState(() {
      _isEnvironmentMcpBusy = true;
      _environmentMcpMessage = null;
    });
    try {
      final environments = await _environmentMcpService.listEnvironments();
      final capable = environments.where((environment) {
        final capabilities = environment['capabilities'];
        return capabilities is List && capabilities.contains('project.list');
      }).toList();
      final current = capable.any(
        (item) => item['id'] == _selectedEnvironmentProviderId,
      );
      if (!mounted) return;
      setState(() {
        _environmentMcpEnvironments = environments;
        _selectedEnvironmentProviderId = current
            ? _selectedEnvironmentProviderId
            : capable.isEmpty
                ? null
                : capable.first['id']?.toString();
        _environmentMcpProjects = <Map<String, dynamic>>[];
        _selectedEnvironmentProject = null;
        _environmentMcpMessage = environments.isEmpty
            ? 'لا توجد بيئات MCP مسجّلة / No MCP environments are registered'
            : 'تم جلب بيئات MCP / MCP environments loaded';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _environmentMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isEnvironmentMcpBusy = false);
    }
  }

  Future<void> _loadMcpEnvironmentProjects(String providerId) async {
    setState(() {
      _isEnvironmentMcpBusy = true;
      _selectedEnvironmentProviderId = providerId;
      _environmentMcpMessage = null;
      _selectedEnvironmentProject = null;
    });
    try {
      final projects = await _environmentMcpService.listProjects(providerId);
      if (!mounted) return;
      setState(() {
        _environmentMcpProjects = projects;
        _environmentMcpMessage = projects.isEmpty
            ? 'لا توجد مشاريع معتمدة في هذه البيئة / No approved projects in this environment'
            : 'تم جلب المشاريع المسجّلة / Registered projects loaded';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _environmentMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isEnvironmentMcpBusy = false);
    }
  }

  Future<void> _selectMcpEnvironmentProject(String projectId) async {
    final providerId = _selectedEnvironmentProviderId;
    if (providerId == null) return;
    setState(() {
      _isEnvironmentMcpBusy = true;
      _environmentMcpMessage = null;
    });
    try {
      final selected = await _environmentMcpService.selectProject(
        providerId: providerId,
        projectId: projectId,
      );
      if (!mounted) return;
      setState(() {
        _selectedEnvironmentProject = selected;
        _environmentMcpMessage =
            'تم التحقق من المشروع. الاختيار خاص بهذا الطلب ولا يُحفظ بين طلبات MCP. / Project validated; selection is request-scoped and is not persisted between MCP calls.';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _environmentMcpMessage = error.toString());
    } finally {
      if (mounted) setState(() => _isEnvironmentMcpBusy = false);
    }
  }

  @override
  void initState() {
    super.initState();
    _telegramSettings = TelegramSettingsStore();
    _telegramManager = TelegramNotificationManager(
      settingsStore: _telegramSettings,
      notificationService: TelegramNotificationService(
        settingsStore: _telegramSettings,
      ),
    );
    _entriesFuture = widget.store.listEntries(widget.project);
  }

  Future<void> _reload() async {
    setState(() => _entriesFuture = widget.store.listEntries(widget.project));
    await _entriesFuture;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text('أدوات المشروع / Project tools · ' + widget.project.name),
          backgroundColor: const Color(0xFF0B0D13),
        ),
        backgroundColor: const Color(0xFF0B0D13),
        body: FutureBuilder<List<WorkspaceEntry>>(
          future: _entriesFuture,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return _ToolsMessage(
                message:
                    'تعذّر فحص ملفات المشروع / Could not inspect project files',
                action: _reload,
              );
            }

            final entries = snapshot.data ?? const <WorkspaceEntry>[];
            final files = entries.where((entry) => !entry.isDirectory).toList();
            final folders =
                entries.where((entry) => entry.isDirectory).toList();
            final hasIndex = files.any((entry) => entry.name == 'index.html');
            final hasCss = files.any((entry) => entry.name == 'style.css');
            final hasJs = files.any((entry) => entry.name == 'script.js');

            return RefreshIndicator(
              onRefresh: _reload,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Card(
                    color: const Color(0xFF151923),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'فحص ملفات المشروع / Project file check',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 10),
                          Text('الملفات: ' +
                              files.length.toString() +
                              ' / Files'),
                          Text('المجلدات: ' +
                              folders.length.toString() +
                              ' / Folders'),
                          const SizedBox(height: 8),
                          Text(
                            entries.isEmpty
                                ? 'مساحة العمل فارغة / Workspace is empty'
                                : 'تمت قراءة عناصر مساحة العمل / Workspace entries were read',
                            style: const TextStyle(color: Color(0xFF9DA2B4)),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  for (final tool in _toolRegistry.tools)
                    Card(
                      color: const Color(0xFF17231F),
                      child: ListTile(
                        leading: const Icon(Icons.play_circle_outline,
                            color: Color(0xFF55C99A)),
                        title: Text('${tool.nameAr} / ${tool.nameEn}'),
                        subtitle: Text(tool.descriptionAr),
                        trailing: FilledButton(
                          onPressed:
                              _isRunningTool ? null : () => _runTool(tool.id),
                          child: Text(_isRunningTool
                              ? 'جارٍ التنفيذ / Running'
                              : 'تشغيل / Run'),
                        ),
                      ),
                    ),
                  if (_lastToolResult != null)
                    Card(
                      color: const Color(0xFF151923),
                      child: ListTile(
                        leading: Icon(
                          _lastToolResult!.success
                              ? Icons.check_circle_outline
                              : Icons.error_outline,
                          color: _lastToolResult!.success
                              ? const Color(0xFF55C99A)
                              : const Color(0xFFE28A8A),
                        ),
                        title: Text(_lastToolResult!.messageAr),
                        subtitle: Text(_lastToolResult!.messageEn),
                      ),
                    ),
                  const SizedBox(height: 12),
                  Card(
                    color: const Color(0xFF151923),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'جاهزية معاينة الويب / Web preview readiness',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 10),
                          _ToolStatus(
                            label: 'index.html',
                            ready: hasIndex,
                            readyText: 'موجود / Found',
                            missingText: 'مفقود / Missing',
                          ),
                          _ToolStatus(
                            label: 'style.css',
                            ready: hasCss,
                            readyText: 'اختياري وموجود / Optional · Found',
                            missingText: 'اختياري / Optional',
                          ),
                          _ToolStatus(
                            label: 'script.js',
                            ready: hasJs,
                            readyText: 'اختياري وموجود / Optional · Found',
                            missingText: 'اختياري / Optional',
                          ),
                          const SizedBox(height: 12),
                          FilledButton.icon(
                            onPressed: hasIndex
                                ? () => Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) => ProjectPreviewPage(
                                          project: widget.project,
                                          store: widget.store,
                                        ),
                                      ),
                                    )
                                : null,
                            icon: const Icon(Icons.play_arrow_rounded),
                            label: const Text('فتح المعاينة / Open preview'),
                          ),
                          if (!hasIndex)
                            const Padding(
                              padding: EdgeInsets.only(top: 8),
                              child: Text(
                                'أنشئ index.html لتفعيل المعاينة / Create index.html to enable preview',
                                style: TextStyle(color: Color(0xFF9DA2B4)),
                              ),
                            ),
                          if (!hasIndex) ...[
                            const SizedBox(height: 8),
                            OutlinedButton.icon(
                              onPressed: _isEnvironmentMcpBusy
                                  ? null
                                  : _diagnoseMissingIndex,
                              icon: const Icon(Icons.manage_search_outlined),
                              label: const Text(
                                'إنشاء تشخيص / Create diagnostic',
                              ),
                            ),
                          ],
                          if (_workspaceMcpDiagnostic != null) ...[
                            const SizedBox(height: 10),
                            Card(
                              color: const Color(0xFF20232D),
                              child: Padding(
                                padding: const EdgeInsets.all(12),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'سجل التشخيص / Diagnostic record',
                                      style: TextStyle(fontWeight: FontWeight.w700),
                                    ),
                                    Text('ID: ${_workspaceMcpDiagnostic!['id'] ?? ''}'),
                                    Text('Severity: ${_workspaceMcpDiagnostic!['severity'] ?? ''}'),
                                    Text('Certainty: ${_workspaceMcpDiagnostic!['certainty'] ?? ''}'),
                                    Text('Phase: ${_workspaceMcpDiagnostic!['phase'] ?? ''}'),
                                    Text('File: ${_workspaceMcpDiagnostic!['filePath'] ?? ''}'),
                                    Text(
                                      _workspaceMcpDiagnostic!['message']?.toString() ?? '',
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: _reload,
                    icon: const Icon(Icons.refresh_rounded),
                    label: const Text('إعادة الفحص / Run check again'),
                  ),
                  const Padding(
                    padding: EdgeInsets.only(top: 10),
                    child: Text(
                      'الأدوات المحلية لا تعدّل الملفات. أدوات Workspace عبر MCP تستخدم وسيطاً محلياً موثّقاً للقراءة فقط، ولا تتصل بخدمات خارجية.',
                      style: TextStyle(color: Color(0xFF858B9D), fontSize: 12),
                      textAlign: TextAlign.center,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    color: const Color(0xFF14202A),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'أدوات Workspace عبر MCP / MCP Workspace tools',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 6),
                          const Text(
                            'أدوات قراءة فقط: قائمة المشاريع، ملفات المشروع، قراءة ملف، وتحليل مساحة العمل. فعّل وسيط Workspace من إعدادات Termux وMCP أولاً.',
                            style: TextStyle(color: Color(0xFF9DA2B4)),
                          ),
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: _isWorkspaceMcpBusy ? null : _loadWorkspaceMcpProjects,
                                icon: const Icon(Icons.folder_open_outlined),
                                label: const Text('قائمة المشاريع / Projects'),
                              ),
                              OutlinedButton.icon(
                                onPressed: _isWorkspaceMcpBusy ? null : _loadWorkspaceMcpEntries,
                                icon: const Icon(Icons.list_alt_rounded),
                                label: const Text('ملفات المشروع / Entries'),
                              ),
                              OutlinedButton.icon(
                                onPressed: _isWorkspaceMcpBusy ? null : _analyzeWorkspaceMcp,
                                icon: const Icon(Icons.analytics_outlined),
                                label: const Text('تحليل / Analyze'),
                              ),
                            ],
                          ),
                          if (_isWorkspaceMcpBusy) ...[
                            const SizedBox(height: 10),
                            const LinearProgressIndicator(),
                          ],
                          if (_workspaceMcpMessage != null) ...[
                            const SizedBox(height: 10),
                            SelectableText(
                              _workspaceMcpMessage!,
                              style: const TextStyle(color: Color(0xFFB8C6D8)),
                            ),
                          ],
                          if (_workspaceMcpProjects.isNotEmpty) ...[
                            const Divider(height: 20),
                            Text(
                              'المشاريع المكتشفة: ${_workspaceMcpProjects.length} / Discovered projects',
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            for (final item in _workspaceMcpProjects)
                              ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                leading: Icon(
                                  item['id'] == widget.project.id
                                      ? Icons.check_circle_outline
                                      : Icons.folder_outlined,
                                  color: const Color(0xFF55C99A),
                                ),
                                title: Text(item['name']?.toString() ?? item['id']?.toString() ?? 'Project'),
                                subtitle: Text(item['id']?.toString() ?? ''),
                              ),
                          ],
                          if (_workspaceMcpAnalysis != null) ...[
                            const Divider(height: 20),
                            const Text('نتيجة التحليل / Analysis result',
                                style: TextStyle(fontWeight: FontWeight.w700)),
                            Text('الملفات: ${_workspaceMcpAnalysis!['fileCount'] ?? 0}'),
                            Text('المجلدات: ${_workspaceMcpAnalysis!['directoryCount'] ?? 0}'),
                            Text('الحجم: ${_workspaceMcpAnalysis!['totalBytes'] ?? 0} bytes'),
                            Text('index.html: ${_workspaceMcpAnalysis!['hasIndexHtml'] == true ? 'موجود / Found' : 'غير موجود / Missing'}'),
                          ],
                          if (_workspaceMcpEntries.isNotEmpty) ...[
                            const Divider(height: 20),
                            const Text('عناصر مساحة العمل / Workspace entries',
                                style: TextStyle(fontWeight: FontWeight.w700)),
                            for (final entry in _workspaceMcpEntries)
                              ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                leading: Icon(
                                  entry['directory'] == true
                                      ? Icons.folder_outlined
                                      : Icons.insert_drive_file_outlined,
                                ),
                                title: Text(entry['name']?.toString() ?? ''),
                                subtitle: Text(entry['path']?.toString() ?? ''),
                                trailing: entry['directory'] == true
                                    ? null
                                    : IconButton(
                                        tooltip: 'قراءة الملف / Read file',
                                        onPressed: _isWorkspaceMcpBusy
                                            ? null
                                            : () => _readWorkspaceMcpFile(entry['path'].toString()),
                                        icon: const Icon(Icons.visibility_outlined),
                                      ),
                              ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    color: const Color(0xFF14202A),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'بيئات ومشاريع MCP / MCP environments and projects',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 6),
                          const Text(
                            'عرض موفّرات البيئة والمشاريع المعتمدة المسجّلة في Termux، ثم التحقق من مشروع محدد. هذه العمليات لا تكتب الملفات ولا تحفظ اختياراً دائماً.',
                            style: TextStyle(color: Color(0xFF9DA2B4)),
                          ),
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: _isEnvironmentMcpBusy
                                    ? null
                                    : _loadMcpEnvironments,
                                icon: const Icon(Icons.hub_outlined),
                                label: const Text('عرض البيئات / Environments'),
                              ),
                              OutlinedButton.icon(
                                onPressed: _isEnvironmentMcpBusy ||
                                        _selectedEnvironmentProviderId == null
                                    ? null
                                    : () => _loadMcpEnvironmentProjects(
                                          _selectedEnvironmentProviderId!,
                                        ),
                                icon: const Icon(Icons.folder_open_outlined),
                                label: const Text('عرض المشاريع / Projects'),
                              ),
                            ],
                          ),
                          if (_isEnvironmentMcpBusy) ...[
                            const SizedBox(height: 10),
                            const LinearProgressIndicator(),
                          ],
                          if (_environmentMcpMessage != null) ...[
                            const SizedBox(height: 10),
                            SelectableText(
                              _environmentMcpMessage!,
                              style: const TextStyle(color: Color(0xFFB8C6D8)),
                            ),
                          ],
                          if (_environmentMcpEnvironments.isNotEmpty) ...[
                            const Divider(height: 20),
                            const Text(
                              'البيئات المتاحة / Available environments',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                            for (final environment in _environmentMcpEnvironments)
                              ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                leading: const Icon(Icons.dns_outlined),
                                title: Text(
                                  environment['name']?.toString() ??
                                      environment['id']?.toString() ??
                                      'Environment',
                                ),
                                subtitle: Text(
                                  '${environment['id'] ?? ''} · ${(environment['capabilities'] is List ? (environment['capabilities'] as List).join(', ') : '')}',
                                ),
                                trailing: (environment['capabilities'] is List &&
                                        (environment['capabilities'] as List)
                                            .contains('project.list'))
                                    ? TextButton(
                                        onPressed: _isEnvironmentMcpBusy
                                            ? null
                                            : () => _loadMcpEnvironmentProjects(
                                                  environment['id'].toString(),
                                                ),
                                        child: const Text('مشاريع'),
                                      )
                                    : null,
                              ),
                          ],
                          if (_environmentMcpProjects.isNotEmpty) ...[
                            const Divider(height: 20),
                            Text(
                              'المشاريع المسجّلة: ${_environmentMcpProjects.length} / Registered projects',
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            for (final project in _environmentMcpProjects)
                              ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                leading: const Icon(Icons.folder_outlined),
                                title: Text(
                                  project['title']?.toString() ??
                                      project['projectId']?.toString() ??
                                      'Project',
                                ),
                                subtitle: Text(
                                  project['projectId']?.toString() ?? '',
                                ),
                                trailing: OutlinedButton(
                                  onPressed: _isEnvironmentMcpBusy
                                      ? null
                                      : () => _selectMcpEnvironmentProject(
                                            project['projectId'].toString(),
                                          ),
                                  child: const Text('اختيار / Select'),
                                ),
                              ),
                          ],
                          if (_selectedEnvironmentProject != null) ...[
                            const Divider(height: 20),
                            const Text(
                              'المشروع المحدد / Selected project',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                            Text(
                              'ID: ${_selectedEnvironmentProject!['projectId'] ?? ''}',
                            ),
                            Text(
                              'Revision: ${_selectedEnvironmentProject!['revision'] ?? ''}',
                            ),
                            Text(
                              'Target: ${_selectedEnvironmentProject!['target'] ?? ''}',
                            ),
                            Text(
                              'Digest: ${_selectedEnvironmentProject!['projectDigest'] ?? ''}',
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      );
}

class _ToolStatus extends StatelessWidget {
  const _ToolStatus({
    required this.label,
    required this.ready,
    required this.readyText,
    required this.missingText,
  });

  final String label;
  final bool ready;
  final String readyText;
  final String missingText;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            Icon(
              ready ? Icons.check_circle_outline : Icons.info_outline,
              color: ready ? const Color(0xFF55C99A) : const Color(0xFF9DA2B4),
              size: 18,
            ),
            const SizedBox(width: 8),
            Expanded(child: Text(label)),
            Text(
              ready ? readyText : missingText,
              style: const TextStyle(color: Color(0xFF9DA2B4), fontSize: 12),
            ),
          ],
        ),
      );
}

class _ToolsMessage extends StatelessWidget {
  const _ToolsMessage({required this.message, this.action});

  final String message;
  final VoidCallback? action;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.build_circle_outlined,
                size: 44,
                color: Color(0xFFD477B8),
              ),
              const SizedBox(height: 14),
              Text(message, textAlign: TextAlign.center),
              if (action != null) ...[
                const SizedBox(height: 14),
                FilledButton.tonal(
                  onPressed: action,
                  child: const Text('إعادة المحاولة / Retry'),
                ),
              ],
            ],
          ),
        ),
      );
}

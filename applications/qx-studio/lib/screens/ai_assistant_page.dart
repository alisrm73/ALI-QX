import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/ai_assistant_service.dart';
import '../services/ai_provider_settings_store.dart';
import '../services/mwmbl_search_service.dart';
import '../services/qx_network_client.dart';
import '../services/termux_mcp_bridge.dart';
import '../services/termux_mcp_settings_store.dart';
import '../services/workspace_bridge_server.dart';
import 'web_reader_page.dart';

class AiAssistantPage extends StatefulWidget {
  const AiAssistantPage({super.key});

  @override
  State<AiAssistantPage> createState() => _AiAssistantPageState();
}

class _AiAssistantPageState extends State<AiAssistantPage> {
  late final QxNetworkClient _networkClient;
  late final MwmblSearchService _webSearch;
  late final AiAssistantService _assistant;
  late final AiProviderSettingsStore _settingsStore;

  final _baseUrlController = TextEditingController();
  final _modelController = TextEditingController();
  final _apiKeyController = TextEditingController();
  final _pathController = TextEditingController(text: '/chat/completions');
  final _messageController = TextEditingController();
  final _messageScrollController = ScrollController();

  AiProviderSettings? _settings;
  final List<_AssistantMessage> _messages = [];
  bool _loading = true;
  bool _showSettings = true;
  bool _busy = false;
  bool _testing = false;
  bool _hideApiKey = true;
  bool _followNewMessages = true;
  String? _status;
  bool _statusIsError = false;

  @override
  void initState() {
    super.initState();
    _messageScrollController.addListener(_handleMessageScroll);
    _networkClient = QxNetworkClient(allowLoopbackHttp: true);
    _webSearch = MwmblSearchService(client: _networkClient);
    _assistant = AiAssistantService(
      client: _networkClient,
      webSearch: _webSearch,
      mcpToolsLoader: _loadMcpTools,
      mcpToolCall: _callMcpTool,
    );
    _settingsStore = AiProviderSettingsStore();
    _loadSettings();
  }

  Future<TermuxMcpBridge?> _createAssistantMcpBridge() async {
    final settings = await TermuxMcpSettingsStore().read();
    if (settings == null) return null;
    final workspace = WorkspaceBridgeServer.instance;
    final workspaceConfig = workspace.isRunning &&
            workspace.endpoint != null &&
            workspace.token != null
        ? <String, String>{
            'endpoint': workspace.endpoint!,
            'token': workspace.token!,
          }
        : null;
    return TermuxMcpBridge(
      serverScriptPath: settings.serverScriptPath,
      workingDirectory: settings.workingDirectory,
      workspaceBridgeConfig: workspaceConfig,
      aiAssistant: true,
    );
  }

  Future<List<Map<String, dynamic>>> _loadMcpTools() async {
    try {
      final bridge = await _createAssistantMcpBridge();
      if (bridge == null) {
        if (mounted) {
          setState(() {
            _status = 'أدوات MCP غير مهيأة. اضبط مسار Termux من الإعدادات.';
            _statusIsError = true;
          });
        }
        return const [];
      }
      final tools = await bridge.listToolDefinitions();
      if (mounted) {
        setState(() {
          _status = 'اتصال MCP يعمل: اكتُشف ${tools.length} أداة QX ضمن الصلاحيات المحددة.';
          _statusIsError = false;
        });
      }
      return tools;
    } catch (error) {
      if (mounted) {
        setState(() {
          _status = 'تعذّر اتصال مساعد AI بأدوات MCP. تحقّق من أن مسار mobile-stdio.js في إعدادات Termux يشير إلى نسخة main المحدثة داخل Termux، وليس نسخة Downloads قديمة. التفاصيل: $error';
          _statusIsError = true;
        });
      }
      return const [];
    }
  }

  Future<Object?> _callMcpTool(
    String name,
    Map<String, Object?> arguments,
  ) async {
    const allowed = <String>{
      'qx_environment_list',
      'qx_project_list',
      'qx_project_select',
      'qx_project_manifest_validate',
      'qx_project_diagnose',
      'qx_project_draft_create',
      'qx_project_review_submit',
      'qx_repair_propose',
      'qx_repair_preview',
      'qx_workspace_project_list',
      'qx_workspace_entries',
      'qx_workspace_read',
      'qx_workspace_analyze',
      'qx_repair_execute',
      'qx_android_toolchain_probe',
      'qx_android_build_debug_start',
      'qx_android_build_debug_status',
      'qx_android_build_debug_latest',
    };
    if (!allowed.contains(name)) {
      throw const TermuxMcpException('أداة QX المطلوبة غير مسموح بها في مساعد AI.');
    }
    final bridge = await _createAssistantMcpBridge();
    if (bridge == null) {
      throw const TermuxMcpException('إعداد اتصال Termux و MCP غير موجود.');
    }
    return bridge.callToolValue(
      id: 'ai-${name.replaceAll('_', '-')}-${DateTime.now().microsecondsSinceEpoch}',
      name: name,
      arguments: arguments,
    );
  }

  void _handleMessageScroll() {
    if (!_messageScrollController.hasClients) return;
    final position = _messageScrollController.position;
    final shouldFollow = position.maxScrollExtent - position.pixels < 140;
    if (shouldFollow != _followNewMessages && mounted) {
      setState(() => _followNewMessages = shouldFollow);
    }
  }

  void _scrollToLatest({bool force = false}) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_messageScrollController.hasClients) return;
      if (!force && !_followNewMessages) return;
      _messageScrollController.animateTo(
        _messageScrollController.position.maxScrollExtent,
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOutCubic,
      );
    });
  }

  Future<void> _loadSettings() async {
    try {
      final settings = await _settingsStore.read();
      if (!mounted) return;
      if (settings != null) {
        _settings = settings;
        _baseUrlController.text = settings.baseUrl;
        _modelController.text = settings.model;
        _apiKeyController.text = settings.apiKey;
        _pathController.text = settings.chatCompletionsPath;
        _showSettings = false;
      }
    } catch (error) {
      _status = 'تعذّرت قراءة إعدادات AI الآمنة: $error';
      _statusIsError = true;
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  AiProviderSettings _settingsFromForm() => AiProviderSettings(
        baseUrl: _baseUrlController.text.trim(),
        model: _modelController.text.trim(),
        apiKey: _apiKeyController.text.trim(),
        chatCompletionsPath: _pathController.text.trim(),
      );

  Future<AiProviderSettings?> _saveSettings() async {
    try {
      final settings = _settingsFromForm();
      await _settingsStore.save(settings);
      if (!mounted) return null;
      setState(() {
        _settings = settings;
        _showSettings = false;
        _status = 'حُفظت إعدادات AI بأمان على هذا الهاتف.';
        _statusIsError = false;
      });
      return settings;
    } catch (error) {
      if (!mounted) return null;
      setState(() {
        _status = error.toString();
        _statusIsError = true;
      });
      return null;
    }
  }

  Future<void> _testConnection() async {
    if (_testing || _busy) return;
    setState(() {
      _testing = true;
      _status = null;
    });
    try {
      final settings = _settingsFromForm();
      await _settingsStore.save(settings);
      await _assistant.testConnection(settings);
      if (!mounted) return;
      setState(() {
        _settings = settings;
        _showSettings = false;
        _status = 'نجح الاتصال بالذكاء الاصطناعي والبحث المباشر في الإنترنت.';
        _statusIsError = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _status = 'فشل اختبار الاتصال: $error';
        _statusIsError = true;
      });
    } finally {
      if (mounted) setState(() => _testing = false);
    }
  }

  Future<void> _send() async {
    final prompt = _messageController.text.trim();
    final settings = _settings;
    if (prompt.isEmpty || _busy) return;
    if (settings == null || !settings.isConfigured) {
      setState(() {
        _showSettings = true;
        _status = 'اضبط API والنموذج أولاً حتى يعمل المساعد.';
        _statusIsError = true;
      });
      return;
    }

    _messageController.clear();
    _followNewMessages = true;
    setState(() {
      _messages.add(_AssistantMessage(role: 'user', text: prompt));
      _busy = true;
      _status = null;
    });
    _scrollToLatest(force: true);

    final history = _messages
        .map((item) => <String, Object?>{
              'role': item.role,
              'content': item.text,
            })
        .toList();
    setState(() {
      _messages.add(const _AssistantMessage(role: 'assistant', text: ''));
    });
    final assistantIndex = _messages.length - 1;

    try {
      await for (final update in _assistant.sendStream(
        settings: settings,
        history: history,
      )) {
        if (!mounted) return;
        setState(() {
          final current = _messages[assistantIndex];
          _messages[assistantIndex] = _AssistantMessage(
            role: 'assistant',
            text: current.text + update.textDelta,
            sources: update.sources ?? current.sources,
          );
        });
        if (update.textDelta.isNotEmpty) _scrollToLatest();
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        final current = _messages[assistantIndex];
        _messages[assistantIndex] = _AssistantMessage(
          role: 'assistant',
          text: current.text.isEmpty
              ? 'تعذّر إكمال الطلب: $error'
              : '${current.text}\n\nتعذّر إكمال الرد: $error',
          sources: current.sources,
          isError: true,
        );
      });
      _scrollToLatest();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _copyMessage(String text) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(
          content: Text('تم نسخ الرد.'),
          duration: Duration(seconds: 2),
        ),
      );
  }

  @override
  void dispose() {
    _messageScrollController
      ..removeListener(_handleMessageScroll)
      ..dispose();
    _networkClient.close();
    _baseUrlController.dispose();
    _modelController.dispose();
    _apiKeyController.dispose();
    _pathController.dispose();
    _messageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        resizeToAvoidBottomInset: true,
        appBar: AppBar(
          title: const Text('مساعد AI / AI Assistant'),
          actions: [
            IconButton(
              tooltip: 'إعدادات مزوّد AI',
              onPressed: () => setState(() => _showSettings = !_showSettings),
              icon: const Icon(Icons.tune_rounded),
            ),
          ],
        ),
        backgroundColor: const Color(0xFFF5F7FC),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : Column(
                children: [
                  if (_status != null) _buildStatus(),
                  if (_showSettings)
                    Flexible(
                      flex: 5,
                      child: SingleChildScrollView(
                        keyboardDismissBehavior:
                            ScrollViewKeyboardDismissBehavior.onDrag,
                        child: _buildSettings(),
                      ),
                    ),
                  Expanded(
                    flex: _showSettings ? 5 : 1,
                    child: _buildMessages(),
                  ),
                  _buildComposer(),
                ],
              ),
      );

  Widget _buildSettings() => Card(
        margin: const EdgeInsets.fromLTRB(12, 12, 12, 8),
        color: const Color(0xFFFFFFFF),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'اربط أي API متوافق مع OpenAI Chat Completions وأداة استدعاء الوظائف. لا يوجد مزوّد مفروض.',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              const Text(
                'استخدم نقطة اتصال مجانية فعلاً أو خادماً محلياً فقط. لا يستطيع التطبيق التحقق من أسعار المزوّد. عند استخدام مزوّد بعيد، قد تُرسل إليه بيانات المشروع التي تطلب من أدوات QX قراءتها؛ لا تدخل أسراراً أو بيانات لا تريد مشاركتها.',
                style: TextStyle(color: Color(0xFFFFC078), fontSize: 12),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _baseUrlController,
                keyboardType: TextInputType.url,
                decoration: const InputDecoration(
                  labelText: 'عنوان API / Base URL',
                  hintText: 'https://server.example/v1',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _pathController,
                decoration: const InputDecoration(
                  labelText: 'مسار Chat Completions',
                  hintText: '/chat/completions',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _modelController,
                decoration: const InputDecoration(
                  labelText: 'اسم النموذج / Model',
                  hintText: 'model-name',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _apiKeyController,
                obscureText: _hideApiKey,
                decoration: InputDecoration(
                  labelText: 'API Key (اختياري للمحلي)',
                  border: const OutlineInputBorder(),
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _hideApiKey = !_hideApiKey),
                    icon: Icon(_hideApiKey ? Icons.visibility : Icons.visibility_off),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'مثال لخادم محلي متوافق: http://127.0.0.1:11434/v1 — يعمل فقط إذا كان خادم النموذج مثبتاً ويستمع على الهاتف. الاتصالات البعيدة تتطلب HTTPS.',
                style: TextStyle(color: Color(0xFF667085), fontSize: 12),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _testing ? null : _testConnection,
                      child: Text(_testing ? 'جارٍ الاختبار…' : 'اختبار الاتصال'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: _testing ? null : _saveSettings,
                      child: const Text('حفظ الإعدادات'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );

  Widget _buildStatus() => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
        child: Row(
          children: [
            Icon(
              _statusIsError ? Icons.error_outline : Icons.check_circle_outline,
              color: _statusIsError ? Colors.orangeAccent : Colors.greenAccent,
              size: 18,
            ),
            const SizedBox(width: 8),
            Expanded(child: Text(_status!, style: const TextStyle(fontSize: 12))),
            IconButton(
              visualDensity: VisualDensity.compact,
              tooltip: 'إخفاء الرسالة',
              onPressed: () => setState(() => _status = null),
              icon: const Icon(Icons.close, size: 18),
            ),
          ],
        ),
      );

  Widget _buildMessages() {
    if (_messages.isEmpty && !_showSettings) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(28),
          child: Text(
            'اسأل المساعد أي سؤال. عند الحاجة إلى معلومات حديثة سيبحث في الإنترنت ويعرض روابط المصادر.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF9DA2B4), fontSize: 15),
          ),
        ),
      );
    }
    return Stack(
      children: [
        ListView.builder(
          controller: _messageScrollController,
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 20),
          itemCount: _messages.length,
          itemBuilder: (context, index) {
            final message = _messages[index];
            final isUser = message.role == 'user';
            return Align(
              key: ValueKey('message-$index-${message.role}'),
              alignment: isUser ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: MediaQuery.sizeOf(context).width * 0.88,
                ),
                child: Card(
                  color: message.isError
                      ? const Color(0xFFFCE8E8)
                      : isUser
                          ? const Color(0xFFECEAFF)
                          : const Color(0xFFFFFFFF),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (message.text.isEmpty && _busy && !isUser)
                          const Text(
                            'يكتب الرد…',
                            style: TextStyle(color: Color(0xFF9DA2B4)),
                          )
                        else
                          SelectableText(
                            message.text,
                            textAlign: TextAlign.start,
                          ),
                        Align(
                          alignment: AlignmentDirectional.centerEnd,
                          child: IconButton(
                            visualDensity: VisualDensity.compact,
                            tooltip: 'نسخ الرسالة',
                            onPressed: () => _copyMessage(message.text),
                            icon: const Icon(Icons.copy_rounded, size: 17),
                          ),
                        ),
                        if (message.sources.isNotEmpty) ...[
                          const Divider(height: 20),
                          const Text(
                            'مصادر البحث / Web sources',
                            style: TextStyle(
                              color: Color(0xFFAA9FFF),
                              fontWeight: FontWeight.w700,
                              fontSize: 12,
                            ),
                          ),
                          for (final source in message.sources)
                            ListTile(
                              dense: true,
                              contentPadding: EdgeInsets.zero,
                              leading: const Icon(Icons.link_rounded, size: 18),
                              title: Text(source.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                              subtitle: Text(source.url.toString(), maxLines: 1, overflow: TextOverflow.ellipsis),
                              onTap: () => Navigator.of(context).push(
                                MaterialPageRoute<void>(
                                  builder: (_) => WebReaderPage(url: source.url),
                                ),
                              ),
                            ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            );
          },
        ),
        if (_messages.isNotEmpty && !_followNewMessages)
          PositionedDirectional(
            end: 16,
            bottom: 12,
            child: FloatingActionButton.small(
              heroTag: 'ai-scroll-latest',
              tooltip: 'الانتقال إلى أحدث رسالة',
              onPressed: () {
                _followNewMessages = true;
                _scrollToLatest(force: true);
              },
              child: const Icon(Icons.keyboard_double_arrow_down_rounded),
            ),
          ),
      ],
    );
  }

  Widget _buildComposer() => SafeArea(
        top: false,
        child: Material(
          color: const Color(0xFFF1F3F9),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: TextField(
                    controller: _messageController,
                    minLines: 1,
                    maxLines: 5,
                    enabled: _settings != null && _settings!.isConfigured,
                    keyboardType: TextInputType.multiline,
                    textInputAction: TextInputAction.send,
                    onSubmitted: (_) => _send(),
                    decoration: const InputDecoration(
                      hintText: 'اكتب سؤالك للمساعد…',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  tooltip: _busy ? 'انتظر اكتمال الرد' : 'إرسال الرسالة',
                  onPressed: _busy || _settings == null || !_settings!.isConfigured
                      ? null
                      : _send,
                  icon: const Icon(Icons.send_rounded),
                ),
              ],
            ),
          ),
        ),
      );
}

class _AssistantMessage {
  const _AssistantMessage({
    required this.role,
    required this.text,
    this.sources = const [],
    this.isError = false,
  });

  final String role;
  final String text;
  final List<MwmblSearchResult> sources;
  final bool isError;
}

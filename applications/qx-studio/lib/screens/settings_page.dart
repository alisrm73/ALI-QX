import 'dart:convert';

import 'package:flutter/material.dart';

import '../services/local_profile_store.dart';
import '../services/telegram_notification_service.dart';
import '../services/telegram_settings_store.dart';
import '../services/termux_mcp_bridge.dart';
import '../services/termux_mcp_settings_store.dart';
import '../services/workspace_bridge_server.dart';

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key, this.store, this.telegramStore, this.mcpSettingsStore});

  final LocalProfileStore? store;
  final TelegramSettingsStore? telegramStore;
  final TermuxMcpSettingsStore? mcpSettingsStore;

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  late final LocalProfileStore _store;
  late final TelegramSettingsStore _telegramStore;
  late final TermuxMcpSettingsStore _mcpSettingsStore;
  late final TelegramNotificationService _telegramService;

  final _nameController = TextEditingController();
  final _tokenController = TextEditingController();
  final _chatIdController = TextEditingController();

  bool _loading = true;
  bool _saving = false;
  bool _telegramBusy = false;
  bool _telegramConfigured = false;
  String? _error;
  String? _telegramMessage;
  String? _savedBotToken;
  final _mcpScriptPathController = TextEditingController();
  final _mcpWorkingDirectoryController = TextEditingController();
  bool _mcpBusy = false;
  String? _mcpMessage;
  String? _mcpToolsOutput;
  final WorkspaceBridgeServer _workspaceBridge = WorkspaceBridgeServer.instance;
  bool _workspaceBridgeEnabled = false;
  String? _workspaceBridgeMessage;

  @override
  void initState() {
    super.initState();
    _store = widget.store ?? LocalProfileStore();
    _telegramStore = widget.telegramStore ?? TelegramSettingsStore();
    _mcpSettingsStore = widget.mcpSettingsStore ?? TermuxMcpSettingsStore();
    _telegramService = TelegramNotificationService(
      settingsStore: _telegramStore,
    );
    _load();
  }

  Future<void> _load() async {
    try {
      final profile = await _store.load();
      if (!mounted) return;
      _nameController.text = profile.displayName;
    } catch (_) {
      if (!mounted) return;
      _error = 'تعذّر تحميل الملف المحلي / Could not load local profile';
    }

    try {
      final settings = await _telegramStore.read();
      if (!mounted) return;
      _savedBotToken = settings?.botToken;
      _chatIdController.text = settings?.chatId ?? '';
      _telegramConfigured = settings?.isConfigured ?? false;
    } catch (_) {
      if (!mounted) return;
      _telegramMessage = 'تعذّر قراءة إعدادات Telegram المحفوظة';
    }

    try {
      final mcpSettings = await _mcpSettingsStore.read();
      if (!mounted) return;
      final effectiveSettings = mcpSettings ?? const TermuxMcpSettings(
        serverScriptPath: TermuxMcpSettingsStore.defaultServerScriptPath,
        workingDirectory: TermuxMcpSettingsStore.defaultWorkingDirectory,
      );
      _mcpScriptPathController.text = effectiveSettings.serverScriptPath;
      _mcpWorkingDirectoryController.text = effectiveSettings.workingDirectory;
      if (mcpSettings == null) {
        // App-private settings are removed on uninstall. Re-seed them from
        // the stable Termux shared-storage location on the next installation.
        await _mcpSettingsStore.save(
          serverScriptPath: effectiveSettings.serverScriptPath,
          workingDirectory: effectiveSettings.workingDirectory,
        );
      }
    } catch (_) {
      if (!mounted) return;
      _mcpMessage = 'تعذّرت قراءة إعدادات MCP المحفوظة';
    }

    _workspaceBridgeEnabled = _workspaceBridge.isRunning;
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _saveMcpSettings() async {
    setState(() {
      _mcpBusy = true;
      _mcpMessage = null;
    });
    try {
      await _mcpSettingsStore.save(
        serverScriptPath: _mcpScriptPathController.text,
        workingDirectory: _mcpWorkingDirectoryController.text,
      );
      if (!mounted) return;
      setState(() => _mcpMessage = 'تم حفظ إعدادات جسر Termux محلياً');
    } catch (error) {
      if (!mounted) return;
      setState(() => _mcpMessage = 'تعذّر حفظ إعدادات MCP');
    } finally {
      if (mounted) setState(() => _mcpBusy = false);
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await _store.save(LocalProfile(displayName: _nameController.text));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم حفظ الملف على الهاتف / Profile saved on this device')),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'تعذّر الحفظ / Could not save profile');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _saveTelegramSettings() async {
    final token = _tokenController.text.trim().isNotEmpty
        ? _tokenController.text.trim()
        : (_savedBotToken ?? '');
    final chatId = _chatIdController.text.trim();

    if (token.isEmpty || chatId.isEmpty) {
      setState(() {
        _telegramMessage = 'أدخل Bot Token و Chat ID أولاً';
      });
      return;
    }

    setState(() {
      _telegramBusy = true;
      _telegramMessage = null;
    });
    try {
      await _telegramStore.save(botToken: token, chatId: chatId);
      if (!mounted) return;
      setState(() {
        _savedBotToken = token;
        _tokenController.clear();
        _telegramConfigured = true;
        _telegramMessage = 'تم حفظ إعدادات Telegram بأمان';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _telegramMessage = 'تعذّر حفظ إعدادات Telegram';
      });
    } finally {
      if (mounted) setState(() => _telegramBusy = false);
    }
  }

  Future<void> _testTelegram() async {
    setState(() {
      _telegramBusy = true;
      _telegramMessage = null;
    });
    try {
      final result = await _telegramService.sendMessage(
        'اختبار اتصال Telegram من QX Studio',
      );
      if (!mounted) return;

      final message = switch (result.status) {
        TelegramNotificationStatus.sent => 'نجح الاتصال وتم إرسال رسالة الاختبار',
        TelegramNotificationStatus.notConfigured => 'احفظ Bot Token و Chat ID أولاً',
        TelegramNotificationStatus.invalidMessage => 'رسالة الاختبار غير صالحة',
        TelegramNotificationStatus.rejected => 'رفض Telegram الطلب. تحقق من Token و Chat ID',
        TelegramNotificationStatus.invalidResponse => 'استجابة Telegram غير صالحة',
        TelegramNotificationStatus.timedOut => 'انتهت مهلة الاتصال. حاول مرة أخرى',
        TelegramNotificationStatus.networkError => 'تعذّر الاتصال بالشبكة أو بخدمة Telegram',
      };

      setState(() => _telegramMessage = message);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _telegramMessage = 'تعذّر اختبار اتصال Telegram';
      });
    } finally {
      if (mounted) setState(() => _telegramBusy = false);
    }
  }

  Future<void> _deleteTelegramSettings() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('حذف إعدادات Telegram؟'),
        content: const Text('سيتم حذف Bot Token و Chat ID من التخزين الآمن على هذا الجهاز.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    setState(() {
      _telegramBusy = true;
      _telegramMessage = null;
    });
    try {
      await _telegramStore.clear();
      if (!mounted) return;
      setState(() {
        _savedBotToken = null;
        _tokenController.clear();
        _chatIdController.clear();
        _telegramConfigured = false;
        _telegramMessage = 'تم حذف إعدادات Telegram';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _telegramMessage = 'تعذّر حذف إعدادات Telegram';
      });
    } finally {
      if (mounted) setState(() => _telegramBusy = false);
    }
  }


  Future<TermuxMcpBridge> _createMcpBridge() async {
    final workspaceConfig = _workspaceBridge.isRunning
        ? <String, String>{
            'endpoint': _workspaceBridge.endpoint!,
            'token': _workspaceBridge.token!,
          }
        : null;
    return TermuxMcpBridge(
      serverScriptPath: _mcpScriptPathController.text.trim(),
      workingDirectory: _mcpWorkingDirectoryController.text.trim(),
      workspaceBridgeConfig: workspaceConfig,
    );
  }

  Future<void> _toggleWorkspaceBridge(bool enabled) async {
    setState(() {
      _mcpBusy = true;
      _workspaceBridgeMessage = null;
    });
    try {
      if (enabled) {
        await _workspaceBridge.start();
      } else {
        await _workspaceBridge.stop();
      }
      if (!mounted) return;
      setState(() {
        _workspaceBridgeEnabled = _workspaceBridge.isRunning;
        _workspaceBridgeMessage = _workspaceBridgeEnabled
            ? 'وسيط Workspace مفعّل محلياً — قراءة فقط'
            : 'وسيط Workspace متوقف؛ اتصال Termux الأساسي مستقل';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _workspaceBridgeEnabled = _workspaceBridge.isRunning;
        _workspaceBridgeMessage = 'تعذّر تغيير حالة وسيط Workspace';
      });
    } finally {
      if (mounted) setState(() => _mcpBusy = false);
    }
  }

  Future<void> _checkTermuxBridge() async {
    setState(() {
      _mcpBusy = true;
      _mcpMessage = null;
    });
    try {
      final bridge = await _createMcpBridge();
      final status = await bridge.checkStatus();
      if (!mounted) return;
      setState(() {
        _mcpMessage = status.version == null
            ? status.message
            : '${status.message} (Termux ${status.version})';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _mcpMessage = 'تعذّر فحص Termux');
    } finally {
      if (mounted) setState(() => _mcpBusy = false);
    }
  }

  String _formatMcpToolResults(String output) {
    final matches = RegExp(r'^=== (.+) ===\s*$', multiLine: true)
        .allMatches(output)
        .toList();
    if (matches.isEmpty) return output;

    final formatted = StringBuffer();
    for (var index = 0; index < matches.length; index++) {
      final match = matches[index];
      final nextStart = index + 1 < matches.length
          ? matches[index + 1].start
          : output.length;
      final sectionName = match.group(1) ?? 'نتيجة';
      final sectionText = output.substring(match.end, nextStart).trim();
      if (sectionText.isEmpty) continue;

      try {
        final decoded = jsonDecode(sectionText);
        final rpcResult = decoded is Map ? decoded['result'] : null;
        if (sectionName == 'قائمة الأدوات') {
          final tools = rpcResult is Map ? rpcResult['tools'] : null;
          if (tools is List) {
            formatted.writeln('أدوات MCP المتاحة (${tools.length}):');
            for (final tool in tools) {
              if (tool is! Map) continue;
              formatted.writeln('• ${tool['name'] ?? 'أداة غير معروفة'}');
              final description = tool['description'];
              if (description is String && description.isNotEmpty) {
                formatted.writeln('  $description');
              }
            }
            formatted.writeln();
            continue;
          }
        }

        final structured = rpcResult is Map
            ? rpcResult['structuredContent']
            : null;
        if (structured is List) {
          formatted.writeln('$sectionName (${structured.length}):');
          for (final item in structured) {
            if (item is Map) {
              formatted.writeln(
                '• ${item['name'] ?? item['title'] ?? item['projectId'] ?? item['id'] ?? item}',
              );
            } else {
              formatted.writeln('• $item');
            }
          }
        } else {
          formatted.writeln('$sectionName:');
          formatted.writeln(const JsonEncoder.withIndent('  ').convert(decoded));
        }
      } catch (_) {
        formatted.writeln('$sectionName:');
        formatted.writeln(sectionText);
      }
      formatted.writeln();
    }
    return formatted.toString().trim();
  }

  Future<void> _discoverMcpTools() async {
    if (_mcpScriptPathController.text.trim().isEmpty ||
        _mcpWorkingDirectoryController.text.trim().isEmpty) {
      setState(() {
        _mcpMessage = 'أدخل مسار خادم MCP ومجلده أولاً';
        _mcpToolsOutput = null;
      });
      return;
    }
    setState(() {
      _mcpBusy = true;
      _mcpMessage = null;
      _mcpToolsOutput = null;
    });
    try {
      final bridge = await _createMcpBridge();
      final result = await bridge.listTools();
      if (!mounted) return;
      final output = result.stdout.isNotEmpty ? result.stdout : result.stderr;
      setState(() {
        _mcpMessage = result.succeeded
            ? 'تم الاتصال بخادم MCP بنجاح — قائمة الأدوات أدناه'
            : 'تعذّر إكمال فحص MCP؛ تفاصيل الاستجابة أدناه';
        _mcpToolsOutput = output.isEmpty
            ? result.errorMessage
            : _formatMcpToolResults(output);
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _mcpMessage = 'فشل الاتصال بخادم MCP';
        _mcpToolsOutput = error.toString();
      });
    } finally {
      if (mounted) setState(() => _mcpBusy = false);
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _tokenController.dispose();
    _chatIdController.dispose();
    _mcpScriptPathController.dispose();
    _mcpWorkingDirectoryController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الإعدادات والملف الشخصي / Settings & profile')),
        backgroundColor: const Color(0xFF0B0D13),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  const Icon(Icons.person_outline_rounded, size: 52, color: Color(0xFFAA9FFF)),
                  const SizedBox(height: 14),
                  const Text('ملف مستخدم محلي / Local user profile',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text(
                    'لا يوجد تسجيل دخول أو كلمة سر أو اتصال بخادم. تُحفظ البيانات على هذا الهاتف فقط.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  const SizedBox(height: 24),
                  TextField(
                    controller: _nameController,
                    decoration: const InputDecoration(
                      labelText: 'الاسم الظاهر / Display name',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, style: const TextStyle(color: Colors.orangeAccent)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _saving ? null : _save,
                    icon: const Icon(Icons.save_outlined),
                    label: Text(_saving ? 'جارٍ الحفظ / Saving' : 'حفظ على الهاتف / Save locally'),
                  ),
                  const SizedBox(height: 32),
                  const Divider(color: Color(0xFF343849)),
                  const SizedBox(height: 16),
                  const Text(
                    'إعدادات Telegram',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _telegramConfigured
                        ? 'الإعدادات محفوظة بأمان على هذا الجهاز'
                        : 'أدخل بيانات بوت Telegram لحفظها على هذا الجهاز',
                    style: const TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _tokenController,
                    obscureText: true,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: InputDecoration(
                      labelText: 'Bot Token',
                      hintText: _telegramConfigured ? 'محفوظ — اتركه فارغاً للإبقاء عليه' : null,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _chatIdController,
                    keyboardType: TextInputType.text,
                    decoration: const InputDecoration(
                      labelText: 'Chat ID',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _telegramBusy ? null : _saveTelegramSettings,
                    icon: const Icon(Icons.lock_outline),
                    label: const Text('حفظ إعدادات Telegram'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _telegramBusy || !_telegramConfigured ? null : _testTelegram,
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('اختبار الاتصال وإرسال رسالة'),
                  ),
                  TextButton.icon(
                    onPressed: _telegramBusy || !_telegramConfigured
                        ? null
                        : _deleteTelegramSettings,
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('حذف إعدادات Telegram'),
                  ),
                  if (_telegramMessage != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      _telegramMessage!,
                      style: const TextStyle(color: Color(0xFFAA9FFF)),
                    ),
                  ],

                  const SizedBox(height: 32),
                  const Divider(color: Color(0xFF343849)),
                  const SizedBox(height: 16),
                  const Text(
                    'ربط Termux و MCP',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'تُملأ مسارات MCP تلقائياً من موقع ALI-QX الثابت في مجلد Download. يمكنك تعديلها عند الحاجة؛ لا يتم تشغيل أوامر عامة.',
                    style: TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _workspaceBridgeEnabled,
                    onChanged: _mcpBusy ? null : _toggleWorkspaceBridge,
                    title: const Text('وسيط Workspace الاختياري (قراءة فقط)'),
                    subtitle: const Text(
                      'يتيح لـ MCP قراءة مشاريع وملفات QX Studio عبر 127.0.0.1 فقط. لا يكتب الملفات، ولا يلزم لتشغيل Termux.',
                    ),
                  ),
                  if (_workspaceBridgeMessage != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      _workspaceBridgeMessage!,
                      style: const TextStyle(color: Color(0xFFAA9FFF)),
                    ),
                  ],
                  const SizedBox(height: 14),
                  TextField(
                    controller: _mcpScriptPathController,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: const InputDecoration(
                      labelText: 'المسار الكامل لملف mobile-stdio.js',
                      hintText: '/data/data/com.termux/files/home/.../integrations/mcp-server/src/mobile-stdio.js',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _mcpWorkingDirectoryController,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: const InputDecoration(
                      labelText: 'مجلد integrations/mcp-server',
                      hintText: '/data/data/com.termux/files/home/.../integrations/mcp-server',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _mcpBusy ? null : _saveMcpSettings,
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('حفظ مسارات MCP على الهاتف'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _mcpBusy ? null : _checkTermuxBridge,
                    icon: const Icon(Icons.link_outlined),
                    label: const Text('فحص تثبيت Termux والصلاحية'),
                  ),
                  FilledButton.icon(
                    onPressed: _mcpBusy ? null : _discoverMcpTools,
                    icon: const Icon(Icons.hub_outlined),
                    label: Text(_mcpBusy ? 'جارٍ الاتصال...' : 'اختبار اتصال MCP وعرض الأدوات'),
                  ),
                  if (_mcpMessage != null) ...[
                    const SizedBox(height: 8),
                    Text(_mcpMessage!, style: const TextStyle(color: Color(0xFFAA9FFF))),
                  ],
                  if (_mcpToolsOutput != null) ...[
                    const SizedBox(height: 12),
                    const Text(
                      'أدوات MCP ونتائج الفحص / MCP tools and results',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF151925),
                        border: Border.all(color: const Color(0xFF343849)),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: SelectableText(
                        _mcpToolsOutput!.isEmpty ? 'لم يُرجع الخادم تفاصيل.' : _mcpToolsOutput!,
                        style: const TextStyle(color: Color(0xFFE1E4EF), height: 1.45),
                      ),
                    ),
                  ],
                ],
              ),
      );
}
, multiLine: true)
        .allMatches(output)
        .toList();
    if (matches.isEmpty) return output;

    final formatted = StringBuffer();
    for (var index = 0; index < matches.length; index++) {
      final match = matches[index];
      final nextStart = index + 1 < matches.length
          ? matches[index + 1].start
          : output.length;
      final sectionName = match.group(1) ?? 'نتيجة';
      final sectionText = output.substring(match.end, nextStart).trim();
      if (sectionText.isEmpty) continue;

      try {
        final decoded = jsonDecode(sectionText);
        final rpcResult = decoded is Map ? decoded['result'] : null;
        if (sectionName == 'قائمة الأدوات') {
          final tools = rpcResult is Map ? rpcResult['tools'] : null;
          if (tools is List) {
            formatted.writeln('أدوات MCP المتاحة (${tools.length}):');
            for (final tool in tools) {
              if (tool is! Map) continue;
              formatted.writeln('• ${tool['name'] ?? 'أداة غير معروفة'}');
              final description = tool['description'];
              if (description is String && description.isNotEmpty) {
                formatted.writeln('  $description');
              }
            }
            formatted.writeln();
            continue;
          }
        }

        final structured = rpcResult is Map
            ? rpcResult['structuredContent']
            : null;
        if (structured is List) {
          formatted.writeln('$sectionName (${structured.length}):');
          for (final item in structured) {
            if (item is Map) {
              formatted.writeln('• ${item['name'] ?? item['title'] ?? item['projectId'] ?? item['id'] ?? item}');
            } else {
              formatted.writeln('• $item');
            }
          }
        } else {
          formatted.writeln('$sectionName:');
          formatted.writeln(const JsonEncoder.withIndent('  ').convert(decoded));
        }
      } catch (_) {
        formatted.writeln('$sectionName:');
        formatted.writeln(sectionText);
      }
      formatted.writeln();
    }
    return formatted.toString().trim();
  }

  Future<void> _discoverMcpTools() async {
    if (_mcpScriptPathController.text.trim().isEmpty ||
        _mcpWorkingDirectoryController.text.trim().isEmpty) {
      setState(() {
        _mcpMessage = 'أدخل مسار خادم MCP ومجلده أولاً';
        _mcpToolsOutput = null;
      });
      return;
    }
    setState(() {
      _mcpBusy = true;
      _mcpMessage = null;
      _mcpToolsOutput = null;
    });
    try {
      final bridge = await _createMcpBridge();
      final result = await bridge.listTools();
      if (!mounted) return;
      final output = result.stdout.isNotEmpty ? result.stdout : result.stderr;
      setState(() {
        _mcpMessage = result.succeeded
            ? 'تم الاتصال بخادم MCP بنجاح — قائمة الأدوات أدناه'
            : 'تعذّر إكمال فحص MCP؛ تفاصيل الاستجابة أدناه';
        _mcpToolsOutput = output.isEmpty
            ? result.errorMessage
            : _formatMcpToolResults(output);
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _mcpMessage = 'فشل الاتصال بخادم MCP';
        _mcpToolsOutput = error.toString();
      });
    } finally {
      if (mounted) setState(() => _mcpBusy = false);
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _tokenController.dispose();
    _chatIdController.dispose();
    _mcpScriptPathController.dispose();
    _mcpWorkingDirectoryController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('الإعدادات والملف الشخصي / Settings & profile')),
        backgroundColor: const Color(0xFF0B0D13),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  const Icon(Icons.person_outline_rounded, size: 52, color: Color(0xFFAA9FFF)),
                  const SizedBox(height: 14),
                  const Text('ملف مستخدم محلي / Local user profile',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text(
                    'لا يوجد تسجيل دخول أو كلمة سر أو اتصال بخادم. تُحفظ البيانات على هذا الهاتف فقط.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  const SizedBox(height: 24),
                  TextField(
                    controller: _nameController,
                    decoration: const InputDecoration(
                      labelText: 'الاسم الظاهر / Display name',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, style: const TextStyle(color: Colors.orangeAccent)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _saving ? null : _save,
                    icon: const Icon(Icons.save_outlined),
                    label: Text(_saving ? 'جارٍ الحفظ / Saving' : 'حفظ على الهاتف / Save locally'),
                  ),
                  const SizedBox(height: 32),
                  const Divider(color: Color(0xFF343849)),
                  const SizedBox(height: 16),
                  const Text(
                    'إعدادات Telegram',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _telegramConfigured
                        ? 'الإعدادات محفوظة بأمان على هذا الجهاز'
                        : 'أدخل بيانات بوت Telegram لحفظها على هذا الجهاز',
                    style: const TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _tokenController,
                    obscureText: true,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: InputDecoration(
                      labelText: 'Bot Token',
                      hintText: _telegramConfigured ? 'محفوظ — اتركه فارغاً للإبقاء عليه' : null,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _chatIdController,
                    keyboardType: TextInputType.text,
                    decoration: const InputDecoration(
                      labelText: 'Chat ID',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _telegramBusy ? null : _saveTelegramSettings,
                    icon: const Icon(Icons.lock_outline),
                    label: const Text('حفظ إعدادات Telegram'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _telegramBusy || !_telegramConfigured ? null : _testTelegram,
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('اختبار الاتصال وإرسال رسالة'),
                  ),
                  TextButton.icon(
                    onPressed: _telegramBusy || !_telegramConfigured
                        ? null
                        : _deleteTelegramSettings,
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('حذف إعدادات Telegram'),
                  ),
                  if (_telegramMessage != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      _telegramMessage!,
                      style: const TextStyle(color: Color(0xFFAA9FFF)),
                    ),
                  ],

                  const SizedBox(height: 32),
                  const Divider(color: Color(0xFF343849)),
                  const SizedBox(height: 16),
                  const Text(
                    'ربط Termux و MCP',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'تُملأ مسارات MCP تلقائياً من موقع ALI-QX الثابت في مجلد Download. يمكنك تعديلها عند الحاجة؛ لا يتم تشغيل أوامر عامة.',
                    style: TextStyle(color: Color(0xFF9DA2B4)),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _workspaceBridgeEnabled,
                    onChanged: _mcpBusy ? null : _toggleWorkspaceBridge,
                    title: const Text('وسيط Workspace الاختياري (قراءة فقط)'),
                    subtitle: const Text(
                      'يتيح لـ MCP قراءة مشاريع وملفات QX Studio عبر 127.0.0.1 فقط. لا يكتب الملفات، ولا يلزم لتشغيل Termux.',
                    ),
                  ),
                  if (_workspaceBridgeMessage != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      _workspaceBridgeMessage!,
                      style: const TextStyle(color: Color(0xFFAA9FFF)),
                    ),
                  ],
                  const SizedBox(height: 14),
                  TextField(
                    controller: _mcpScriptPathController,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: const InputDecoration(
                      labelText: 'المسار الكامل لملف mobile-stdio.js',
                      hintText: '/data/data/com.termux/files/home/.../integrations/mcp-server/src/mobile-stdio.js',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _mcpWorkingDirectoryController,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: const InputDecoration(
                      labelText: 'مجلد integrations/mcp-server',
                      hintText: '/data/data/com.termux/files/home/.../integrations/mcp-server',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: _mcpBusy ? null : _saveMcpSettings,
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('حفظ مسارات MCP على الهاتف'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _mcpBusy ? null : _checkTermuxBridge,
                    icon: const Icon(Icons.link_outlined),
                    label: const Text('فحص تثبيت Termux والصلاحية'),
                  ),
                  FilledButton.icon(
                    onPressed: _mcpBusy ? null : _discoverMcpTools,
                    icon: const Icon(Icons.hub_outlined),
                    label: Text(_mcpBusy ? 'جارٍ الاتصال...' : 'اختبار اتصال MCP'),
                  ),
                  if (_mcpMessage != null) ...[
                    const SizedBox(height: 8),
                    Text(_mcpMessage!, style: const TextStyle(color: Color(0xFFAA9FFF))),
                  ],
                ],
              ),
      );
}

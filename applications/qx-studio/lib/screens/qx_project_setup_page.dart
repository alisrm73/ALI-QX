import 'dart:async';

import 'package:flutter/material.dart';

import '../models/qx_project.dart';
import '../services/qx_project_manifest_store.dart';

class QxProjectSetupPage extends StatefulWidget {
  const QxProjectSetupPage({super.key, required this.project, this.store});

  final QxProject project;
  final QxProjectManifestStore? store;

  @override
  State<QxProjectSetupPage> createState() => _QxProjectSetupPageState();
}

class _QxProjectSetupPageState extends State<QxProjectSetupPage> {
  late final QxProjectManifestStore _store =
      widget.store ?? QxProjectManifestStore();
  final _description = TextEditingController();
  final _requirements = TextEditingController();
  final _pages = TextEditingController();
  String _target = 'web';
  String _status = 'not_started';
  String? _digest;
  List<String> _diagnostics = [];
  bool _loading = true;
  bool _busy = false;
  bool _buildBusy = false;
  bool _pollingBuild = false;
  Map<String, dynamic>? _buildJob;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _description.dispose();
    _requirements.dispose();
    _pages.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final manifest = await _store.load(widget.project);
      if (!mounted) return;
      if (manifest != null) {
        _description.text = manifest['description'] as String? ?? '';
        _target = manifest['target'] as String? ?? 'web';
        _requirements.text =
            (manifest['requirements'] as List? ?? const []).join('\n');
        _pages.text = (manifest['pages'] as List? ?? const []).map((page) {
          final item = Map<String, dynamic>.from(page as Map);
          return '${item['id']} | ${item['title']} | ${item['description'] ?? ''}';
        }).join('\n');
        _status = manifest['status'] as String? ?? 'draft';
        _digest = manifest['digest'] as String?;
        if (_status == 'approved' && _target == 'android') {
          try {
            _buildJob = await _store.getLatestAndroidDebugBuild(widget.project);
          } catch (_) {
            _buildJob = null;
          }
        }
      }
      setState(() {
        _loading = false;
        _error = null;
      });
      final jobId = _buildJob?['jobId'] as String?;
      final jobStatus = _buildJob?['status'] as String?;
      if (jobId != null &&
          (jobStatus == 'queued' || jobStatus == 'preparing' ||
              jobStatus == 'building' || jobStatus == 'verifying')) {
        setState(() => _buildBusy = true);
        unawaited(_pollAndroidBuild(jobId));
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString();
      });
    }
  }

  List<Map<String, String>> _parsePages() {
    final lines = _pages.text.split('\n').map((line) => line.trim())
        .where((line) => line.isNotEmpty);
    return lines.map((line) {
      final parts = line.split('|').map((part) => part.trim()).toList();
      if (parts.length < 2 || parts[0].isEmpty || parts[1].isEmpty) {
        throw const FormatException(
          'اكتب كل صفحة بهذا الشكل: home | الرئيسية | وصف الصفحة',
        );
      }
      return <String, String>{
        'id': parts[0],
        'title': parts[1],
        'description': parts.length > 2 ? parts.sublist(2).join(' | ') : '',
      };
    }).toList();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = null;
      _diagnostics = [];
    });
    try {
      await _store.saveDraft(
        project: widget.project,
        target: _target,
        description: _description.text,
        requirements: _requirements.text.split('\n'),
        pages: _parsePages(),
      );
      final review = await _store.submitForReview(widget.project);
      if (!mounted) return;
      setState(() {
        _status = review.project['status'] as String;
        _digest = review.project['digest'] as String;
        _diagnostics = review.diagnostics
            .map((item) => item['message'] ?? item['code'] ?? '')
            .toList();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(review.ready
              ? 'المشروع جاهز لمراجعتك / Project ready for your review'
              : 'توجد معلومات ناقصة / More information is required'),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _approve() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('اعتماد المشروع / Approve project'),
        content: const Text(
          'أنت تعتمد هذه النسخة المحددة من المشروع في QX Core. أي تعديل لاحق يتطلب مراجعة واعتماداً جديدين. / You are approving this exact project revision. Later changes require a new review.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('إلغاء / Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('اعتماد / Approve'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final approved = await _store.approve(widget.project);
      if (!mounted) return;
      setState(() {
        _status = approved['status'] as String;
        _digest = approved['digest'] as String;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم اعتماد المشروع في QX Core / Project approved in QX Core')),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _buildAndroidDebugApk() async {
    if (_busy || _buildBusy) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('بناء APK تجريبي / Build Debug APK'),
        content: const Text(
          'سيبدأ QX بناء نسخة Debug لهذا المشروع المعتمد على جهازك عبر Termux. سيُحفظ ملف APK في مساحة بناء Termux الخاصة. لن يتم إنشاء نسخة Release أو نشر التطبيق.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('ابدأ البناء'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _buildBusy = true;
      _error = null;
    });
    try {
      final job = await _store.startAndroidDebugBuild(widget.project);
      final jobId = job['jobId'] as String?;
      if (jobId == null || job['status'] != 'queued') {
        throw const FormatException('QX Core returned an invalid Android build job.');
      }
      if (!mounted) return;
      setState(() => _buildJob = job);
      await _pollAndroidBuild(jobId);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _buildBusy = false);
    }
  }

  Future<void> _pollAndroidBuild(String jobId) async {
    if (_pollingBuild) return;
    _pollingBuild = true;
    try {
      for (var attempt = 0; attempt < 600; attempt++) {
        await Future<void>.delayed(const Duration(seconds: 3));
        if (!mounted) return;
        final status = await _store.getAndroidDebugBuildStatus(
          widget.project,
          jobId,
        );
        if (status == null) continue;
        setState(() => _buildJob = status);
        final phase = status['status'];
        if (phase == 'succeeded' || phase == 'failed') return;
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = 'تعذّرت متابعة بناء APK: $error');
    } finally {
      _pollingBuild = false;
      if (mounted) setState(() => _buildBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('اعتماد المشروع / Project approval'),
          backgroundColor: const Color(0xFF0B0D13),
        ),
        backgroundColor: const Color(0xFF0B0D13),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text(
                    widget.project.name,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  Text('حالة QX Core: $_status'),
                  if (_digest != null) ...[
                    const SizedBox(height: 6),
                    SelectableText('Digest: $_digest',
                        style: const TextStyle(fontSize: 11, color: Color(0xFF969BAD))),
                  ],
                  const SizedBox(height: 18),
                  DropdownButtonFormField<String>(
                    value: _target,
                    decoration: const InputDecoration(
                      labelText: 'منصة المشروع / Project target',
                      border: OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'web', child: Text('Web')),
                      DropdownMenuItem(value: 'android', child: Text('Android')),
                    ],
                    onChanged: _busy ? null : (value) {
                      if (value != null) setState(() => _target = value);
                    },
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _description,
                    minLines: 2,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: 'وصف المشروع / Project description',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _requirements,
                    minLines: 3,
                    maxLines: 6,
                    decoration: const InputDecoration(
                      labelText: 'متطلبات المشروع / Requirements',
                      hintText: 'اكتب كل متطلب في سطر مستقل / One requirement per line',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _pages,
                    minLines: 3,
                    maxLines: 7,
                    decoration: const InputDecoration(
                      labelText: 'صفحات المشروع / Project pages',
                      hintText: 'home | الرئيسية | وصف الصفحة',
                      helperText: 'سطر لكل صفحة: المعرّف | العنوان | الوصف',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    child: Text(_busy
                        ? 'جارٍ الحفظ... / Saving...'
                        : 'حفظ وإرسال للمراجعة / Save & submit for review'),
                  ),
                  if (_status == 'ready_for_review') ...[
                    const SizedBox(height: 10),
                    FilledButton.tonal(
                      onPressed: _busy ? null : _approve,
                      child: const Text('مراجعة واعتماد هذه النسخة / Review & approve this revision'),
                    ),
                  ],
                  if (_status == 'approved') ...[
                    const SizedBox(height: 10),
                    const ListTile(
                      leading: Icon(Icons.verified_rounded, color: Color(0xFF55C99A)),
                      title: Text('المشروع معتمد في QX Core'),
                      subtitle: Text('أي تعديل للمحتوى سيحتاج إلى مراجعة واعتماد جديدين.'),
                    ),
                  ],
                  if (_status == 'approved' && _target == 'android') ...[
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: _busy || _buildBusy ? null : _buildAndroidDebugApk,
                      icon: _buildBusy
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.android_rounded),
                      label: Text(_buildBusy
                          ? 'جارٍ إرسال مهمة البناء...'
                          : 'بناء APK تجريبي عبر Termux'),
                    ),
                    const Padding(
                      padding: EdgeInsets.only(top: 6),
                      child: Text(
                        'يتطلب تفعيل وسيط مساحة العمل المحلية من إعدادات QX Studio. يبدأ Debug فقط؛ لا ينشر التطبيق ولا يثبته تلقائياً.',
                        style: TextStyle(color: Color(0xFF9DA2B4), fontSize: 12),
                      ),
                    ),
                    if (_buildJob != null) ...[
                      const SizedBox(height: 10),
                      Card(
                        color: const Color(0xFF151923),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('حالة البناء: ${_buildJob!['status']}',
                                  style: const TextStyle(fontWeight: FontWeight.w800)),
                              if (_buildJob!['message'] is String)
                                Padding(
                                  padding: const EdgeInsets.only(top: 6),
                                  child: Text(_buildJob!['message'] as String),
                                ),
                              if (_buildJob!['artifact'] is Map) ...[
                                const SizedBox(height: 10),
                                SelectableText(
                                  'APK: ${(_buildJob!['artifact'] as Map)['path']}',
                                ),
                                SelectableText(
                                  'SHA-256: ${(_buildJob!['artifact'] as Map)['sha256']}',
                                  style: const TextStyle(fontSize: 11),
                                ),
                                Text(
                                  'توقيع APK: ${(_buildJob!['artifact'] as Map)['signatureVerified'] == true ? 'متحقق' : 'غير متحقق'} · محاذاة ZIP: ${(_buildJob!['artifact'] as Map)['zipalignVerified'] == true ? 'متحققة' : 'غير متحققة'}',
                                  style: const TextStyle(fontSize: 11, color: Color(0xFF9DA2B4)),
                                ),
                              ],
                              if (_buildJob!['errorCode'] is String)
                                Text(
                                  'الخطأ: ${_buildJob!['errorCode']}',
                                  style: const TextStyle(color: Colors.redAccent),
                                ),
                              if (_buildJob!['status'] == 'failed')
                                Text(_buildJob!['message']?.toString() ?? ''),
                              if (_buildJob!['status'] == 'queued' ||
                                  _buildJob!['status'] == 'preparing' ||
                                  _buildJob!['status'] == 'building' ||
                                  _buildJob!['status'] == 'verifying')
                                const Padding(
                                  padding: EdgeInsets.only(top: 8),
                                  child: LinearProgressIndicator(),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                  for (final diagnostic in _diagnostics)
                    ListTile(
                      leading: const Icon(Icons.info_outline_rounded, color: Color(0xFFE39A4D)),
                      title: Text(diagnostic),
                    ),
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
                    ),
                ],
              ),
      );
}

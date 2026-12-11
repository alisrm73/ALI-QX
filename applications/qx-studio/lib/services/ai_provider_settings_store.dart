import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class AiProviderSettings {
  const AiProviderSettings({
    required this.baseUrl,
    required this.model,
    required this.apiKey,
    this.chatCompletionsPath = '/chat/completions',
  });

  final String baseUrl;
  final String model;
  final String apiKey;
  final String chatCompletionsPath;

  bool get isConfigured => baseUrl.isNotEmpty && model.isNotEmpty;
}

/// Stores endpoint credentials in Android-backed secure storage, never in project files.
class AiProviderSettingsStore {
  AiProviderSettingsStore({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  static const _settingsKey = 'qx_studio.ai.provider.settings.v1';
  final FlutterSecureStorage _storage;

  Future<void> save(AiProviderSettings settings) async {
    final baseUrl = settings.baseUrl.trim();
    final model = settings.model.trim();
    final apiKey = settings.apiKey.trim();
    final path = settings.chatCompletionsPath.trim();
    if (baseUrl.isEmpty || model.isEmpty || path.isEmpty ||
        !path.startsWith('/') || path.startsWith('//') ||
        path.contains('..') || path.length > 256) {
      throw ArgumentError('أدخل عنوان API واسم النموذج ومساراً صالحاً.');
    }
    final uri = Uri.tryParse(baseUrl);
    if (uri == null || !uri.hasAuthority || uri.host.isEmpty ||
        uri.userInfo.isNotEmpty || uri.query.isNotEmpty || uri.fragment.isNotEmpty ||
        !const {'http', 'https'}.contains(uri.scheme)) {
      throw ArgumentError('عنوان API يجب أن يكون HTTP(S) صالحاً دون بيانات دخول مضمّنة.');
    }
    final isLoopback = uri.host == 'localhost' ||
        uri.host == '127.0.0.1' || uri.host == '::1';
    if (uri.scheme != 'https' && !isLoopback) {
      throw ArgumentError('الاتصال البعيد يجب أن يستخدم HTTPS. HTTP مسموح فقط للجهاز المحلي.');
    }
    await _storage.write(
      key: _settingsKey,
      value: jsonEncode(<String, String>{
        'baseUrl': baseUrl.replaceFirst(RegExp(r'/+$'), ''),
        'model': model,
        'apiKey': apiKey,
        'chatCompletionsPath': path,
      }),
    );
  }

  Future<AiProviderSettings?> read() async {
    final value = await _storage.read(key: _settingsKey);
    if (value == null || value.isEmpty) return null;
    final decoded = jsonDecode(value);
    if (decoded is! Map<String, dynamic> ||
        decoded['baseUrl'] is! String ||
        decoded['model'] is! String ||
        decoded['apiKey'] is! String ||
        decoded['chatCompletionsPath'] is! String) {
      throw const FormatException('إعدادات AI المحفوظة غير صالحة.');
    }
    return AiProviderSettings(
      baseUrl: decoded['baseUrl'] as String,
      model: decoded['model'] as String,
      apiKey: decoded['apiKey'] as String,
      chatCompletionsPath: decoded['chatCompletionsPath'] as String,
    );
  }

  Future<void> clear() => _storage.delete(key: _settingsKey);
}

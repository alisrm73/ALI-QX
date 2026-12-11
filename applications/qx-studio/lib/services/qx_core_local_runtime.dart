import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:flutter_qjs_next/flutter_qjs.dart';

/// Runs the authoritative QX parser, semantic analyzer, QIR lowerer and VM
/// inside the app process. It does not delegate to Termux or expose host I/O.
class QxCoreLocalRuntime {
  Future<IsolateQjs>? _runtimeFuture;

  Future<IsolateQjs> _getRuntime() async {
    final existing = _runtimeFuture;
    if (existing != null) return existing;

    final pending = _createRuntime();
    _runtimeFuture = pending;
    try {
      return await pending;
    } catch (_) {
      _runtimeFuture = null;
      rethrow;
    }
  }

  Future<IsolateQjs> _createRuntime() async {
    final encodedModules = await rootBundle.loadString(
      'assets/qx_core_mobile_modules.json',
    );
    final decoded = jsonDecode(encodedModules);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('QX Core mobile module bundle is invalid.');
    }
    final modules = decoded.map<String, String>(
      (key, value) => MapEntry(key, value as String),
    );

    // These are the only Node built-ins in the mobile dependency graph.
    // Their implementations are backed by Dart's standard gzip codec and the
    // app's already-approved SHA-256 package; no weaker fallback is allowed.
    modules['node:zlib'] = _zlibModule;
    modules['node:crypto'] = _cryptoModule;

    final runtime = IsolateQjs(
      moduleSources: modules,
      stackSize: 1024 * 1024,
      timeout: 10000,
      memoryLimit: 64 * 1024 * 1024,
    );
    runtime.setHostFunctions(<String, Function>{
      '__qxGunzip': (dynamic input) {
        final bytes = input is Uint8List
            ? input
            : Uint8List.fromList((input as List).cast<int>());
        return Uint8List.fromList(gzip.decode(bytes));
      },
      '__qxSha256Hex': (String value) =>
          sha256.convert(utf8.encode(value)).toString(),
    });
    return runtime;
  }

  Future<Map<String, dynamic>> execute(String source) async {
    if (source.trim().isEmpty || source.length > 100000) {
      throw const FormatException(
        'أدخل نص QX لا يتجاوز 100000 حرف / Enter QX source up to 100000 characters',
      );
    }

    final runtime = await _getRuntime();
    final command =
        "import('mobile-entry.js').then(({ executeQX }) => JSON.stringify(executeQX(${jsonEncode(source)})))";
    final raw = await runtime.evaluate(command, name: 'qx-studio-host.js');
    if (raw is! String) {
      throw const FormatException('QX Core returned a non-text response.');
    }
    final result = jsonDecode(raw);
    if (result is! Map<String, dynamic>) {
      throw const FormatException('QX Core returned an invalid response.');
    }
    return result;
  }

  Future<Map<String, dynamic>> healthCheck() async {
    final runtime = await _getRuntime();
    final raw = await runtime.evaluate(
      "import('mobile-entry.js').then(({ healthCheck }) => JSON.stringify(healthCheck()))",
      name: 'qx-studio-health.js',
    );
    if (raw is! String) {
      throw const FormatException('QX Core health response is invalid.');
    }
    final result = jsonDecode(raw);
    if (result is! Map<String, dynamic>) {
      throw const FormatException('QX Core health response is invalid.');
    }
    return result;
  }

  Future<void> dispose() async {
    final pending = _runtimeFuture;
    _runtimeFuture = null;
    if (pending != null) {
      await (await pending).close();
    }
  }

  static const String _zlibModule = r'''
globalThis.Buffer ??= {
  from(value, encoding) {
    if (encoding !== "base64" || typeof value !== "string") {
      throw new Error("QX mobile Buffer supports base64 input only");
    }
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
};
export function gunzipSync(input) {
  const output = globalThis.__qxGunzip(input);
  return output instanceof Uint8Array ? output : new Uint8Array(output);
}
''';

  static const String _cryptoModule = r'''
export function createHash(algorithm) {
  if (algorithm !== "sha256") {
    throw new Error("QX mobile crypto supports SHA-256 only");
  }
  let value = "";
  return {
    update(input, encoding) {
      if (typeof input !== "string" ||
          (encoding !== undefined && encoding !== "utf8" && encoding !== "utf-8")) {
        throw new Error("QX mobile SHA-256 expects UTF-8 text");
      }
      value += input;
      return this;
    },
    digest(encoding) {
      if (encoding !== "hex") {
        throw new Error("QX mobile SHA-256 supports hexadecimal output only");
      }
      return globalThis.__qxSha256Hex(value);
    }
  };
}
''';
}

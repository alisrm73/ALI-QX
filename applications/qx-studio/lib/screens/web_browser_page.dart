import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../services/web_browser_policy.dart';
import '../services/web_browser_navigation.dart';

class WebBrowserPage extends StatefulWidget {
  const WebBrowserPage({
    super.key,
    required this.initialUrl,
  });

  final Uri initialUrl;

  @override
  State<WebBrowserPage> createState() => _WebBrowserPageState();
}

class _WebBrowserPageState extends State<WebBrowserPage> {
  late final WebViewController _controller;
  late final TextEditingController _addressController;
  final FocusNode _addressFocus = FocusNode();

  bool _controllerReady = false;
  bool _loading = true;
  bool _canGoBack = false;
  bool _canGoForward = false;
  int _progress = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _addressController = TextEditingController(
      text: widget.initialUrl.toString(),
    );
    _controller = WebViewController();
    _initialize();
  }

  @override
  void dispose() {
    _addressController.dispose();
    _addressFocus.dispose();
    super.dispose();
  }

  Future<void> _initialize() async {
    if (!isAllowedWebBrowserUri(widget.initialUrl)) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'رابط غير صالح. المتصفح يقبل روابط HTTPS الآمنة فقط.';
        });
      }
      return;
    }

    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.setBackgroundColor(const Color(0xFFFFFFFF));
      await _controller.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) {
            final uri = Uri.tryParse(request.url);
            if (uri != null && isAllowedWebBrowserUri(uri)) {
              return NavigationDecision.navigate;
            }
            if (mounted) {
              setState(() {
                _error = 'تم حظر رابط غير مدعوم أو مخطط غير آمن.';
              });
            }
            return NavigationDecision.prevent;
          },
          onPageStarted: (url) {
            if (!mounted) return;
            setState(() {
              _loading = true;
              _progress = 0;
              _error = null;
              _addressController.text = url;
            });
          },
          onProgress: (progress) {
            if (mounted) setState(() => _progress = progress);
          },
          onPageFinished: (url) async {
            try {
              await _controller.runJavaScript(
                webBrowserSameWindowNavigationScript,
              );
            } catch (_) {
              // NavigationDelegate still enforces HTTPS if injection is unavailable.
            }
            if (!mounted) return;
            setState(() {
              _loading = false;
              _progress = 100;
              _addressController.text = url;
            });
            await _syncNavigationState();
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame ?? true) {
              if (mounted) {
                setState(() {
                  _loading = false;
                  _error = 'تعذّر تحميل الصفحة. تحقق من الاتصال وحاول مجدداً.';
                });
              }
            }
          },
        ),
      );
      if (!mounted) return;
      setState(() => _controllerReady = true);
      await _controller.loadRequest(widget.initialUrl);
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'تعذّر تشغيل متصفح الويب داخل QX Studio.';
        });
      }
    }
  }

  Future<void> _syncNavigationState() async {
    try {
      final canGoBack = await _controller.canGoBack();
      final canGoForward = await _controller.canGoForward();
      final currentUrl = await _controller.currentUrl();
      if (!mounted) return;
      setState(() {
        _canGoBack = canGoBack;
        _canGoForward = canGoForward;
        if (currentUrl != null) _addressController.text = currentUrl;
      });
    } catch (_) {
      // Navigation controls remain disabled if the platform cannot report state.
    }
  }

  Future<void> _navigateToAddress(String value) async {
    final uri = parseWebBrowserAddress(value);
    if (uri == null) {
      setState(() {
        _error = 'اكتب عنوان موقع صحيحاً يبدأ بـ HTTPS.';
      });
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _error = null;
      _addressController.text = uri.toString();
      _loading = true;
    });
    try {
      await _controller.loadRequest(uri);
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'تعذّر فتح العنوان. تحقق من الرابط والاتصال.';
        });
      }
    }
  }

  Future<void> _goBack() async {
    if (_canGoBack) await _controller.goBack();
    await _syncNavigationState();
  }

  Future<void> _goForward() async {
    if (_canGoForward) await _controller.goForward();
    await _syncNavigationState();
  }

  Future<void> _reload() async {
    if (!_controllerReady) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _controller.reload();
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'تعذّرت إعادة تحميل الصفحة.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFF0B0D13),
        appBar: AppBar(
          title: const Text('متصفح الويب / Web Browser'),
        ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
              child: TextField(
                controller: _addressController,
                focusNode: _addressFocus,
                keyboardType: TextInputType.url,
                textInputAction: TextInputAction.go,
                autocorrect: false,
                enableSuggestions: false,
                onSubmitted: _navigateToAddress,
                decoration: InputDecoration(
                  hintText: 'عنوان الموقع / Website address',
                  prefixIcon: const Icon(Icons.language_rounded),
                  suffixIcon: IconButton(
                    tooltip: 'فتح العنوان / Go',
                    onPressed: _controllerReady
                        ? () => _navigateToAddress(_addressController.text)
                        : null,
                    icon: const Icon(Icons.arrow_forward_rounded),
                  ),
                  border: const OutlineInputBorder(),
                ),
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton(
                  tooltip: 'رجوع / Back',
                  onPressed: _controllerReady && _canGoBack ? _goBack : null,
                  icon: const Icon(Icons.arrow_back_rounded),
                ),
                IconButton(
                  tooltip: 'تقدّم / Forward',
                  onPressed:
                      _controllerReady && _canGoForward ? _goForward : null,
                  icon: const Icon(Icons.arrow_forward_rounded),
                ),
                IconButton(
                  tooltip: 'تحديث / Reload',
                  onPressed: _controllerReady ? _reload : null,
                  icon: const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
            if (_loading)
              LinearProgressIndicator(
                value: _progress == 0 ? null : _progress / 100,
                minHeight: 2,
              )
            else
              const SizedBox(height: 2),
            if (_error != null)
              MaterialBanner(
                content: Text(_error!),
                actions: [
                  TextButton(
                    onPressed: _reload,
                    child: const Text('إعادة المحاولة'),
                  ),
                ],
              ),
            Expanded(
              child: _controllerReady
                  ? WebViewWidget(controller: _controller)
                  : const Center(child: CircularProgressIndicator()),
            ),
          ],
        ),
      );
}

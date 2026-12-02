/// URL validation shared by the QX Studio web browser UI and tests.
Uri? parseWebBrowserAddress(String value) {
  final input = value.trim();
  if (input.isEmpty) return null;

  final candidate = input.contains('://') ? input : 'https://$input';
  final uri = Uri.tryParse(candidate);
  if (uri == null || !isAllowedWebBrowserUri(uri)) return null;
  return uri;
}

/// Only HTTPS web URLs may be loaded in the embedded browser.
/// This blocks HTTP and unsafe schemes such as javascript:, file:, content:,
/// intent:, and URLs containing embedded credentials.
bool isAllowedWebBrowserUri(Uri uri) =>
    uri.hasAuthority &&
    uri.host.isNotEmpty &&
    !uri.host.contains(RegExp(r'[\\s%]')) &&
    uri.userInfo.isEmpty &&
    uri.scheme == 'https';

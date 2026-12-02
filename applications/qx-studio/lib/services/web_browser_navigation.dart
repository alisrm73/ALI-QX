/// Keeps links that request a separate browsing context inside the current
/// WebView. NavigationDelegate remains responsible for allowing HTTPS only.
const String webBrowserSameWindowNavigationScript = r'''
(function () {
  var marker = '__qxStudioSameWindowNavigationInstalled';
  if (window[marker]) return;
  window[marker] = true;

  document.addEventListener('click', function (event) {
    var element = event.target;
    var anchor = element && element.closest
      ? element.closest('a[href]')
      : null;
    if (!anchor) return;

    var target = (anchor.getAttribute('target') || '').trim().toLowerCase();
    if (target && target !== '_self') {
      anchor.setAttribute('target', '_self');
    }
  }, true);

  window.open = function (url) {
    if (typeof url !== 'string' || url.trim() === '' || url === 'about:blank') {
      return null;
    }
    try {
      var destination = new URL(url, window.location.href);
      if (destination.protocol !== 'https:') return null;
      window.location.assign(destination.href);
    } catch (_) {
      return null;
    }
    return null;
  };
})();
''';

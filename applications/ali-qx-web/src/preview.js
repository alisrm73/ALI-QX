const PREVIEW_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'";

export function createSandboxedPreviewDocument(html, css, js) {
  if ([html, css, js].some((value) => typeof value !== "string")) {
    throw new TypeError("Preview assets must be strings");
  }

  const stylesheet = /<link\\s+rel="stylesheet"\\s+href="\\.\\/styles\\.css"\\s*>/i;
  const script = /<script\\s+defer\\s+src="\\.\\/app\\.js"\\s*>\\s*<\\/script>/i;
  const policy = /<meta\\s+http-equiv="Content-Security-Policy"[^>]*>/i;
  if (!stylesheet.test(html) || !script.test(html) || !policy.test(html)) {
    throw new TypeError("QX build output does not match the supported preview template");
  }

  return html
    .replace(policy, '<meta http-equiv="Content-Security-Policy" content="' + PREVIEW_CSP + '">')
    .replace(stylesheet, '<style>\\n' + css.replace(/<\\/style/gi, '<\\\\/style') + '\\n</style>')
    .replace(script, '<script>\\n' + js.replace(/<\\/script/gi, '<\\\\/script') + '\\n</script>');
}

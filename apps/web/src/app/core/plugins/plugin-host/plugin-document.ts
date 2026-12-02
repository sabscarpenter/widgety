const FONTS = 'https://fonts.googleapis.com/css2?family=DotGothic16&family=Press+Start+2P&family=VT323&display=swap';

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The HTML page loaded in the plugin iframe (srcdoc). It only loads the plugin bundle.
 *
 * Its Content-Security-Policy adds a second wall around the sandbox:
 * - scripts and images only from the plugin server;
 * - connect-src 'none': the plugin cannot call the API or any other server (no fetch,
 *   no XHR, no WebSocket). Its only way out is the MessagePort given by the core.
 */
export function pluginDocument(entryUrl: string): string {
  const entry = new URL(entryUrl);
  const origin = entry.origin;
  const csp = [
    "default-src 'none'",
    `script-src ${origin}`,
    `style-src 'unsafe-inline' https://fonts.googleapis.com`,
    'font-src https://fonts.gstatic.com',
    `img-src ${origin} data: blob:`,
    'media-src data: blob:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${FONTS}">
</head>
<body>
<div id="widgety-root"></div>
<script type="module" src="${escapeAttribute(entry.href)}"></script>
</body>
</html>`;
}

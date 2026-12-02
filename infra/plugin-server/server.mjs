// Widgety plugin server (development).
//
// Plays the role of the place where plugins are published (like a CDN): the core never
// contains plugin code, it loads the bundles from here at runtime, inside sandboxed iframes.
//
//   1. finds every folder plugins/<id>/ with a plugin.json
//   2. builds it with Vite into plugins/<id>/dist/index.js
//   3. rebuilds it when its files (or the SDK) change  (polling: works with Docker on Windows)
//   4. serves   GET /plugins                 -> list of the manifests
//               GET /plugins/<id>/<file>     -> dist/<file>, or plugin.json / icon from the folder
//
// Adding a plugin = adding a folder: it is picked up at the next check, no restart needed.
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const PLUGINS_DIR = join(ROOT, 'plugins');
const SDK_DIR = join(ROOT, 'packages/plugin-sdk/src');
const PORT = Number(process.env.PORT ?? 4300);
const POLL_MS = 1500;

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FILE = /^[A-Za-z0-9._-]+$/;
const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8',
};

/** id -> { dir, manifest, signature, ok } */
const plugins = new Map();
let building = Promise.resolve();

async function exists(path) {
  return stat(path).then(() => true, () => false);
}

/** "Fingerprint" of a folder: changes when a file is added, removed or modified. */
async function signature(dir) {
  let result = '';
  const walk = async (d) => {
    for (const entry of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (entry.name === 'dist' || entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const path = join(d, entry.name);
      if (entry.isDirectory()) await walk(path);
      else result += `${path}:${(await stat(path)).mtimeMs};`;
    }
  };
  await walk(dir);
  return result;
}

async function buildPlugin(id, dir) {
  const started = Date.now();
  try {
    await build({ root: dir, configFile: join(dir, 'vite.config.ts'), logLevel: 'warn' });
    console.log(`[plugins] built ${id} in ${Date.now() - started} ms`);
    return true;
  } catch (error) {
    console.error(`[plugins] build of ${id} FAILED: ${error.message}`);
    return false;
  }
}

/** Looks for new or changed plugins and rebuilds them, one at a time. */
async function check() {
  const sdk = await signature(SDK_DIR);
  const entries = await readdir(PLUGINS_DIR, { withFileTypes: true });
  for (const entry of entries) {
    const dir = join(PLUGINS_DIR, entry.name);
    if (!entry.isDirectory() || !ID.test(entry.name) || !(await exists(join(dir, 'plugin.json')))) continue;
    const sig = sdk + (await signature(dir));
    const known = plugins.get(entry.name);
    if (known?.signature === sig) continue;
    const manifest = JSON.parse(await readFile(join(dir, 'plugin.json'), 'utf8'));
    const ok = await buildPlugin(entry.name, dir);
    plugins.set(entry.name, { dir, manifest, signature: sig, ok });
  }
}

function loop() {
  building = building
    .then(check)
    .catch((error) => console.error('[plugins]', error.message))
    .finally(() => setTimeout(loop, POLL_MS));
}

async function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    // Plugins run in sandboxed iframes with an opaque ("null") origin: they need CORS to load
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  const parts = new URL(req.url ?? '/', 'http://x').pathname.split('/').filter(Boolean);

  if (parts.length === 1 && parts[0] === 'plugins') {
    const list = [...plugins.values()].map((p) => ({ ...p.manifest, built: p.ok }));
    return send(res, 200, JSON.stringify(list, null, 2), TYPES['.json']);
  }

  const [prefix, id, file] = parts;
  const plugin = plugins.get(id);
  if (prefix !== 'plugins' || parts.length !== 3 || !plugin || !FILE.test(file)) return send(res, 404, 'Not found');

  // Built files come from dist/; the manifest and the icon from the plugin folder
  const candidates = [join(plugin.dir, 'dist', file)];
  if (file === 'plugin.json' || file === plugin.manifest.icon) candidates.push(join(plugin.dir, file));
  for (const path of candidates) {
    const body = await readFile(path).catch(() => null);
    if (body) return send(res, 200, body, TYPES[extname(file)] ?? 'application/octet-stream');
  }
  return send(res, 404, 'Not found');
});

await check();
server.listen(PORT, () => console.log(`[plugins] serving ${plugins.size} plugins on http://localhost:${PORT}/plugins`));
setTimeout(loop, POLL_MS);

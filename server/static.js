// Minimal static file handler for the production build. Only regular files inside `root` are ever opened.
import fs from 'node:fs'; import path from 'node:path';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary' };
export function resolveFile(root, url) {
  let p; try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  if (p.includes('\0') || p.includes('\\') || p.split('/').some((s) => s === '..' || (s.startsWith('.') && s.length > 1))) return null;
  if (p.endsWith('/')) p += 'index.html';
  try { const base = fs.realpathSync(root), file = fs.realpathSync(path.join(base, p)); return file.startsWith(base + path.sep) && fs.statSync(file).isFile() ? file : null; } catch { return null; }
}
export function serveStatic(root) {
  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
    const file = resolveFile(root, req.url);
    if (!file) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    const { size } = fs.statSync(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': size, 'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}

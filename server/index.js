#!/usr/bin/env node
// Halcyon GP server: one process for the game page, the phone controller page and WebSocket signalling/relay at /ws.
//   node server/index.js [--dev] [--http-only] [--port 5173] [--https-port 5174] [--host 0.0.0.0] [--public https://my.host] [--no-hmr]
import http from 'node:http'; import https from 'node:https'; import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { createRooms } from './rooms.js'; import { lanAddresses } from './lan.js'; import { loadCertificate } from './cert.js'; import { serveStatic } from './static.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), has = (k) => args.includes('--' + k), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const dev = has('dev'), port = +(opt('port', process.env.PORT) ?? 5173), bind = opt('host', process.env.HOST || '0.0.0.0'), publicUrl = opt('public', process.env.PUBLIC_URL || '');
if (!Number.isInteger(port) || port < 0 || port > 65534) { console.error('Invalid port'); process.exit(1); }
const dist = path.join(root, 'dist');
if (!dev && !fs.existsSync(path.join(dist, 'index.html'))) { console.error('No production build found. Run "npm run build" first, or use "npm run dev".'); process.exit(1); }

const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'accelerometer=(self), gyroscope=(self), magnetometer=(self), screen-wake-lock=(self), fullscreen=(self), gamepad=(self), camera=(), microphone=(), geolocation=()' };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' ws: wss: blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

let httpPort = port, httpsPort = 0;
/** Addresses for phones: secure first choice, and the plain ones beside it. The code sits in the hash, so it never reaches a server log. */
const pads = (code, secure = true) => {
  if (publicUrl) return secure ? [`${publicUrl.replace(/\/+$/, '')}/pad#${code}`] : []; if (!secure && !httpsPort) return [];
  const base = secure && httpsPort ? ['https', httpsPort] : ['http', httpPort], ips = lanAddresses(); return (ips.length ? ips : ['localhost']).map((ip) => `${base[0]}://${ip}:${base[1]}/pad#${code}`);
};
// Requests must come from a page we served: blocks other websites from driving a local server, and DNS rebinding.
const hostOk = (h) => { let n; try { n = new URL('http://' + h).hostname; } catch { return false; } n = n.replace(/^\[|\]$/g, ''); return n === 'localhost' || net.isIP(n) > 0 || !n.includes('.') || n.endsWith('.local') || (publicUrl && new URL(publicUrl).hostname === n); };
const originAllowed = (req) => { const h = req.headers.host, o = req.headers.origin; if (!h || !hostOk(h)) return false; if (!o) return true; try { return new URL(o).host === h; } catch { return false; } };
const rooms = createRooms({ padUrls: pads, originAllowed, secure: () => !!httpsPort || publicUrl.startsWith('https:') });

const hmrServer = http.createServer(); let files;
if (dev) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, appType: 'mpa', cacheDir: process.env.HGP_VITE_CACHE || undefined, server: { middlewareMode: true, ws: { server: hmrServer }, hmr: !has('no-hmr'), watch: has('no-hmr') ? null : undefined, allowedHosts: publicUrl ? [new URL(publicUrl).hostname] : undefined } });
  files = vite.middlewares;
} else files = serveStatic(dist);

function handle(req, res) {
  for (const k in HEADERS) res.setHeader(k, HEADERS[k]);
  if (!dev) res.setHeader('Content-Security-Policy', CSP);
  if (!hostOk(req.headers.host || '')) { res.writeHead(403); return res.end(); }
  let plain = req.url; try { plain = decodeURIComponent(req.url); } catch { /* served as it is, or not at all */ } if (/[\\/]\.certs|\.pem\b/i.test(plain)) { res.writeHead(404); return res.end(); } // the private key never leaves this computer, in development either
  const q = req.url.indexOf('?'), p = q < 0 ? req.url : req.url.slice(0, q);
  if (p === '/api/info') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ game: 'halcyon-gp', pairing: true, https: httpsPort > 0 })); }
  if (p === '/pad' || p === '/pad/') req.url = '/controller.html' + (q < 0 ? '' : req.url.slice(q));
  files(req, res);
}
function attach(server) {
  server.on('request', handle); server.headersTimeout = 15_000; server.requestTimeout = 60_000;
  server.on('clientError', (e, s) => { if (s.writable) s.end('HTTP/1.1 400 Bad Request\r\n\r\n'); else s.destroy(); });
  server.on('upgrade', (req, socket, head) => { socket.on('error', () => {}); if (req.url.split('?')[0] === '/ws') rooms.upgrade(req, socket, head); else if (dev && originAllowed(req)) hmrServer.emit('upgrade', req, socket, head); else socket.destroy(); });
  return server;
}
const listen = (server, p) => new Promise((ok, bad) => { server.once('error', bad); server.listen(p, bind, () => ok(server.address().port)); });
const servers = [];
try {
  const plain = attach(http.createServer()); httpPort = await listen(plain, port); servers.push(plain);
  if (!has('http-only') && !publicUrl) {
    try { const s = attach(https.createServer({ ...loadCertificate(root, lanAddresses()), minVersion: 'TLSv1.2' })), want = +(opt('https-port', 0)) || httpPort + 1; for (let n = 0; !httpsPort; n++) try { httpsPort = await listen(s, want + n); } catch (e) { if (n > 8 || e.code !== 'EADDRINUSE') throw e; } s.on('tlsClientError', () => {}); servers.push(s); }
    catch (e) { httpsPort = 0; console.warn(`  The secure address could not be set up (${e.message}). Motion steering will be unavailable; touch works.`); }
  }
} catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${e.port} is already in use. Try --port ${e.port + 10}.` : e.message); process.exit(1); }

const lan = lanAddresses();
console.log(`\n  Halcyon GP  ${dev ? '(development)' : ''}\n\n  Play on this computer   http://localhost:${httpPort}`);
if (lan.length) console.log(`  Phones on this network  ${httpsPort ? `https://${lan[0]}:${httpsPort}` : `http://${lan[0]}:${httpPort}`}/pad   (scan the code in Controllers)`);
console.log(httpsPort ? `  Each phone shows a certificate warning once: this computer made the certificate itself. Controllers explains what to tap.\n  Without motion steering   http://${lan[0] || 'localhost'}:${httpPort}/pad\n` : '  Motion steering needs the secure address, which is off. Touch steering works.\n');
const stop = () => { rooms.close(); for (const s of servers) { s.close(); s.closeAllConnections?.(); } setTimeout(() => process.exit(0), 200).unref(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);

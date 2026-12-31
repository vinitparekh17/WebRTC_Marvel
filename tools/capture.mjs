#!/usr/bin/env node
// Deterministic screenshots. Starts its own private vite server, waits on a machine-wide lock (software GL is CPU-bound).
// node tools/capture.mjs shots.json   or   node tools/capture.mjs --url "?mode=single" --t 8 --out shots/a.png [--size 1280x720] [--eval "js"]
// shots.json: { "url":"?mode=auto&quality=high", "size":[1280,720], "shots":[{ "out":"shots/a.png","advance":8,"eval":"optional js, `game` and `THREE` in scope","cam":{"pos":[x,y,z],"look":[x,y,z],"fov":40},"rel":{"car":0,"pos":[x,y,z],"look":[x,y,z],"fov":35} }] }
// rel = camera in car-local space (+Z forward, +X left, +Y up). "ui": false hides the DOM overlay.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { createServer } from 'vite';
import fs from 'node:fs'; import path from 'node:path';
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const spec = A[0] && !A[0].startsWith('--') ? JSON.parse(fs.readFileSync(A[0], 'utf8')) : { url: opt('url', '?mode=auto'), size: opt('size', '1280x720').split('x').map(Number), shots: [{ out: opt('out', 'shots/shot.png'), advance: +opt('t', 8), eval: opt('eval') }] };
const LOCK = '/tmp/hgp-capture.lock'; let slot = -1;
const alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
while (slot < 0) { for (let k = 0; k < 2 && slot < 0; k++) { try { fs.writeFileSync(`${LOCK}${k}`, String(process.pid), { flag: 'wx' }); slot = k; } catch { const p = +fs.readFileSync(`${LOCK}${k}`, 'utf8') || 0; if (p && !alive(p)) fs.rmSync(`${LOCK}${k}`, { force: true }); } } if (slot < 0) await new Promise((r) => setTimeout(r, 700)); }
process.on('exit', () => fs.rmSync(`${LOCK}${slot}`, { force: true })); process.on('SIGINT', () => process.exit(1)); process.on('SIGTERM', () => process.exit(1));
const server = await createServer({ root: path.resolve(import.meta.dirname, '..'), cacheDir: `/tmp/hgp-vite-${slot}`, logLevel: 'error', server: { port: 6100 + slot * 10 + Math.floor(Math.random() * 9), hmr: false, watch: null } }); await server.listen();
const base = server.resolvedUrls.local[0], browser = await chromium.launch(), [w, h] = spec.size || [1280, 720], page = await browser.newPage({ viewport: { width: w, height: h } });
let errors = 0; page.on('pageerror', (e) => { errors++; console.error('PAGEERROR', e.stack || e.message); }); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) console.error(m.type().toUpperCase(), m.text().slice(0, 1500)); });
try {
  const t0 = Date.now(); page.setDefaultTimeout(600000);
  await page.goto(base + (spec.url || '?') + (spec.url?.includes('?') ? '&' : '?') + 'manual=1'); await page.waitForFunction(() => window.__game?.ready, null, { timeout: 600000 }); console.log(`ready ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  for (const s of spec.shots) {
    const t1 = Date.now();
    const info = await page.evaluate(async (s) => {
      const game = window.__game, THREE = game.ctx.THREE; if (s.advance) game.advance(s.advance); let result; if (s.eval) result = await (0, eval)(`(async(game,THREE)=>{${s.eval}})`)(game, THREE);
      if (s.rel) { const c = game.cars[s.rel.car ?? game.cars.findIndex((c) => c.isPlayer)], f = (a) => new THREE.Vector3(...a).applyQuaternion(c.renderQuat).add(c.renderPos).toArray(); game.setCamera(f(s.rel.pos), f(s.rel.look), s.rel.fov || 40); } else if (s.cam) game.setCamera(s.cam.pos, s.cam.look, s.cam.fov); else game.setCamera(null);
      document.getElementById('ui').style.visibility = s.ui === false ? 'hidden' : ''; const R = game.gfx.renderer; R.info.autoReset = false; R.info.reset(); game.draw(); R.getContext().finish(); return { result, calls: R.info.render.calls, tris: R.info.render.triangles, tex: R.info.memory.textures };
    }, s);
    if (s.out) { fs.mkdirSync(path.dirname(s.out), { recursive: true }); await page.evaluate(() => { window.__game.draw(); }); await page.screenshot({ path: s.out, animations: 'disabled' }); }
    console.log(s.out || '-', JSON.stringify(info), `${((Date.now() - t1) / 1000).toFixed(1)}s`);
  }
} finally { await browser.close(); await server.close(); }
process.exit(errors ? 1 : 0);

// Phone pictures (individual display mode). One phone is served per PC frame, in turn: two phones get 30 pictures a second each on a 60 Hz PC,
// one phone gets 60 (30 on low quality). A phone whose player also has an identical camera in a PC pane receives a crop of that pane, which is free.
const SIZE = [960, 444], DETAIL = { low: 0.6, medium: 0.8, high: 1, ultra: 1 };
export function createStreams({ renderer, quality, drawView }) {
  const canvas = renderer.domElement, detail = DETAIL[quality.name] ?? 1, r = { x: 0, y: 0, z: 0, w: 0 }; let drew = false, turn = 0, last = -1e9, queue = null, busy = false, odd = false;
  const prepare = (v) => { const [w, h] = v.size || (v.size = SIZE.slice()), W = Math.max(2, Math.round(w / 2) * 2), H = Math.max(2, Math.round(h / 2) * 2); if (!v.canvas) { v.canvas = document.createElement('canvas'); v.canvas.width = 0; } if (v.canvas.width !== W || v.canvas.height !== H) { v.canvas.width = W; v.canvas.height = H; v.ctx2d = v.canvas.getContext('2d', { alpha: false }); v.ctx2d.imageSmoothingQuality = 'high'; } };
  /** Copy a canvas rectangle given in GL pixels (origin bottom left) to the phone's 2D canvas. Must run before the browser composites. */
  const copy = (v, x, y, w, h) => { v.ctx2d.drawImage(canvas, x, canvas.height - y - h, w, h, 0, 0, v.canvas.width, v.canvas.height); v.frames = (v.frames || 0) + 1; v.onFrame?.(); };
  const twin = (v, views) => views.find((p) => p.kind === 'pane' && p.player === v.player && !p.override && p.rig.mode === v.rig.mode && !p.lookBack === !v.lookBack && p.px && p.px[3] >= v.canvas.height * 0.4 && p.px[2] / p.px[3] >= (v.canvas.width / v.canvas.height) * 0.98);
  return {
    get busy() { return busy; }, get drew() { return drew; },
    render(scene, streams, game) {
      for (const v of streams) prepare(v); queue = null; drew = false; busy = streams.length > 0; const now = performance.now(), manual = game.capture || /[?&]manual/.test(location.search);
      if (!manual && now - last < 13) return; // above 75 Hz the phones sit some frames out
      if (streams.length === 1 && quality.post === 0 && (odd = !odd) && !manual) return; last = now;
      const v = streams[turn++ % streams.length]; if (twin(v, game.views)) { queue = v; return; }
      const k = Math.min(1, canvas.width / v.canvas.width, canvas.height / v.canvas.height) * detail; r.x = r.y = 0; r.z = Math.max(8, Math.floor(v.canvas.width * k)); r.w = Math.max(8, Math.floor(v.canvas.height * k));
      drew = true; drawView(scene, v, game, r); copy(v, 0, 0, r.z, r.w);
    },
    copyPanes(views) { const v = queue; queue = null; if (!v) return; const p = twin(v, views); if (!p) return; const [x, y, w, h] = p.px, cw = Math.min(w, Math.round(h * v.canvas.width / v.canvas.height)); copy(v, x + ((w - cw) >> 1), y, cw, h); },
  };
}

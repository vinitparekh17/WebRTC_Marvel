// The phone screen is always landscape. Where the browser can lock the orientation it does so during a race. Where it cannot, or while the phone
// is upright, the whole interface is turned by CSS instead, so a portrait layout never exists. Everything that reads coordinates asks this module.
const root = document.documentElement;
/** `down` returns gravity in phone axes, or null: with it, the turned picture follows whichever way the phone is held. */
export function createFrame(app, { down = () => null, onChange = () => {} } = {}) {
  const F = { turn: 0, w: 0, h: 0, locked: false, want: false, wantFull: true, mode: '' }; let sway = 0, side = 90;
  const own = () => screen.orientation?.angle ?? ((window.orientation || 0) + 360) % 360;
  // The turned interface works as it is, but a word of advice, upright for someone holding the phone upright, makes it clear that this is not how it is meant to be held.
  const hint = document.createElement('div'); hint.id = 'turn'; hint.setAttribute('role', 'status'); hint.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="9" width="24" height="46" rx="5"/><path d="M29 49h6"/></svg><b></b>'; document.body.append(hint);
  let until = 0; const sideways = () => Math.abs(down()?.[0] || 0) > 0.5, advise = (ms) => { if (!F.turn || sideways()) return; hint.lastChild.textContent = 'Turn your phone sideways'; until = performance.now() + ms; hint.className = 'show'; };
  /** How far the picture is turned on the glass, counter-clockwise: the browser's turn plus ours. */
  F.angle = () => (own() + F.turn) % 360;
  function fit() {
    const w = innerWidth, h = innerHeight, turn = h > w ? side : 0, W = turn ? h : w, H = turn ? w : h; if (turn === F.turn && W === F.w && H === F.h) return; const fresh = turn && !F.turn; F.turn = turn; F.w = W; F.h = H;
    root.dataset.turn = turn; app.style.width = W + 'px'; app.style.height = H + 'px'; app.style.transform = turn === 90 ? `translateX(${w}px) rotate(90deg)` : turn === 270 ? `translateY(${h}px) rotate(-90deg)` : ''; if (fresh) advise(3500); onChange();
  }
  /** Event or viewport point to interface coordinates. */
  F.at = (e) => (F.turn === 90 ? { x: e.clientY, y: innerWidth - e.clientX } : F.turn === 270 ? { x: innerHeight - e.clientY, y: e.clientX } : { x: e.clientX, y: e.clientY });
  F.box = (el) => { const r = el.getBoundingClientRect(), a = F.at({ clientX: r.left, clientY: r.top }), b = F.at({ clientX: r.right, clientY: r.bottom }), left = Math.min(a.x, b.x), top = Math.min(a.y, b.y), right = Math.max(a.x, b.x), bottom = Math.max(a.y, b.y); return { left, top, right, bottom, width: right - left, height: bottom - top }; };
  setInterval(() => { if (until && (performance.now() > until || !F.turn || sideways())) { until = 0; hint.className = ''; } }, 120);
  setInterval(() => { // upright page on a phone held sideways: put the top of the picture on the upper edge
    const d = down(), to = !d || Math.abs(d[0]) < 0.5 ? 0 : d[0] < 0 ? 90 : 270; sway = to && to !== side && !F.busy?.() ? sway + 1 : 0; if (sway > 3) { side = to; sway = 0; fit(); }
  }, 120);
  const later = () => { fit(); setTimeout(fit, 120); setTimeout(fit, 450); }; addEventListener('resize', fit); addEventListener('orientationchange', later); screen.orientation?.addEventListener?.('change', later); fit();

  const full = () => document.fullscreenElement || document.webkitFullscreenElement; F.canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen); F.full = () => !!full(); F.canLock = typeof screen.orientation?.lock === 'function';
  const lock = async () => { try { await screen.orientation.lock('landscape'); F.locked = true; } catch { F.locked = false; } if (F.locked && !F.want) F.release(); return F.locked; };
  /** Needs a tap. Full screen hides the browser bars, and the lock needs it too. */
  F.enter = async () => { try { if (!full() && F.canFull) await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); } catch { /* refused, or an iPhone */ } if (F.want && F.canLock) await lock(); onChange(); };
  F.leave = async () => { try { await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.()); } catch { /* not in full screen */ } };
  F.release = () => { try { screen.orientation?.unlock?.(); } catch { /* not supported */ } F.locked = false; };
  /** Gameplay starts and ends here: locked while it runs, free afterwards. */
  F.play = async (on) => { if (F.want === on) return; F.want = on; if (on) advise(3000); if (!on) { F.release(); onChange(); } else if (F.canLock) { await lock(); onChange(); } };
  addEventListener('pointerup', () => { if (F.want && !F.locked && F.wantFull && (F.canLock || F.canFull) && !full()) F.enter(); }, true); // the race began on the PC, so the first touch is what allows full screen and the lock
  document.addEventListener('fullscreenchange', () => { if (!full()) F.locked = false; else if (F.want && !F.locked && F.canLock) lock().then(onChange); later(); onChange(); });
  return F;
}

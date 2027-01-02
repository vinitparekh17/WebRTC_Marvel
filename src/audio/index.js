// Audio director. Cars, music and cues are synthesised at run time: dsp.js (cars), buffers.js (rooms, crowd, sea, impacts), music.js.
// recorded.js adds recordings to the crowd, tyres, ambience and impacts once they have loaded; without them everything still works.
import { clamp, smoothstep, lerp } from '../core/noise.js';
import { STANDS, standFrame } from '../track/layout.js';
import { createVoice, loadWorklet } from './voices.js';
import { impulse, crowd, sea, gull, impact, noise } from './buffers.js';
import { createMusic } from './music.js';
import { loadRecorded, woods } from './recorded.js';

const C_SOUND = 343, ALIAS = { sfx: 'effects', effect: 'effects', fx: 'effects', ambient: 'ambience', engines: 'engine', all: 'master' };
const BUS_GAIN = { engine: 0.95, effects: 1.2, ambience: 0.6, music: 0.62, ui: 0.85 }; // mix reference; user volumes multiply these
const REC = { crowd: 0.85, sea: 0.62, pines: 0.6, cicadas: 0.36, birds: 0.55 }, UNDER = { crowd: 0.45, sea: 0.4 }, TYRE = { squeal: 1.3, tone: 0.34, gravel: 1, stones: 0.78 }; // level of each recorded loop, and what is left of the synthesised bed beneath it

export function createAudio({ track, quality, context = null } = {}) {
  const vol = { master: 0.8, engine: 0.9, effects: 0.9, ambience: 0.7, music: 0.7, ui: 0.6 }, duck = { engine: 1, effects: 1, ambience: 1, music: 1, ui: 1 };
  let ownMusic = false, ctx = null, G = null, voices = [], ready = false, starting = null, paused = false, active = false, dead = false, music = null, mode = '', queued = null, lastEvent = 0, race = null, cheerAt = -9, gullAt = 5, hitAt = -9, time = 0;
  const stands = track ? STANDS.map((d) => standFrame(track, d)) : [], NV = quality?.name === 'low' ? 4 : 5; // nearest rivals on top of the players' own cars
  const views = [0, 1].map(() => ({ src: null, zoom: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 1, rz: 0, fx: 0, fz: 1, live: false, onboard: false })), score = new Float32Array(32), chosen = new Uint8Array(32);
  const gain = (v, ...to) => { const g = ctx.createGain(); g.gain.value = v; for (const t of to) g.connect(t); return g; };
  const vv = (v) => v * v; // perceptual taper for sliders

  function build() {
    const limit = ctx.createDynamicsCompressor(), glue = ctx.createDynamicsCompressor(), master = gain(vv(vol.master), ctx.destination), post = gain(0.92, master), pre = gain(1.35, limit);
    limit.threshold.value = -4; limit.knee.value = 3; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12; limit.connect(post);
    glue.threshold.value = -20; glue.knee.value = 14; glue.ratio.value = 2.6; glue.attack.value = 0.008; glue.release.value = 0.2; glue.connect(pre);
    G = { master, glue }; for (const k of ['engine', 'effects', 'ambience', 'music', 'ui']) G[k] = gain(BUS_GAIN[k] * vv(vol[k]), k === 'ui' ? pre : glue);
    const conv = ctx.createConvolver(), hall = ctx.createConvolver(), wet = gain(0.9, glue); conv.buffer = impulse(ctx, 1.5, true); hall.buffer = impulse(ctx, 3, false); conv.connect(wet); hall.connect(G.music); G.reverb = conv; G.hall = hall; G.wet = wet; // race reverb is ducked together with the engines
    const nb = noise(ctx, 1.2), loop = (buf, dest, pts) => { const s = ctx.createBufferSource(), g = gain(0), p = ctx.createStereoPanner(); s.buffer = buf; s.loop = true; if (pts) { s.loopStart = pts[0]; s.loopEnd = pts[1]; } s.connect(p); p.connect(g); g.connect(dest); s.start(0, pts ? pts[0] + Math.random() * 9 : 0); return { s, g: g.gain, p: p.pan }; };
    G.loop = loop; G.rec = {}; G.noise = nb; G.crowd = loop(crowd(ctx, 0), G.ambience); G.sea = loop(sea(ctx), G.ambience); G.cheer = crowd(ctx, 1); G.gulls = [gull(ctx, 5), gull(ctx, 9), gull(ctx, 23)];
    G.hits = [impact(ctx, 0.08, 1), impact(ctx, 0.3, 2), impact(ctx, 0.35, 3), impact(ctx, 0.75, 4), impact(ctx, 1, 5)];
    music = createMusic(ctx, G, nb);
  }
  async function start() {
    if (context) ctx = context; else { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC({ latencyHint: 'interactive' }); }
    ctx.resume?.()?.catch?.(() => {}); const worklet = await loadWorklet(ctx); if (dead) return; build();
    for (let i = 0; i < NV + 2; i++) voices.push(createVoice(ctx, worklet, i * 7 + 3, G)); ready = true; api.worklet = worklet; api.recorded = loadRecorded(ctx, quality?.name === 'low', (name, buf, pts) => { if (!dead) { if (name === 'squeal' || name === 'gravel') for (const v of voices) v.addLoop(name, buf, pts); G.rec[name] = typeof pts === 'number' ? { buf, at: pts } : name === 'squeal' || name === 'gravel' ? { k: 0 } : { ...G.loop(buf, G.ambience, pts), k: 0 }; } }); if (queued) { api.ui(queued); queued = null; }
  }
  const wake = () => { if (!starting) { starting = start().catch((e) => console.warn('Audio could not start:', e?.message)); } else if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume?.()?.catch?.(() => {}); };
  const onVis = () => { if (!ctx || context || ctx.state === 'closed') return; if (document.hidden) ctx.suspend?.(); else ctx.resume?.().catch?.(() => {}); }, EV = ['pointerdown', 'keydown', 'touchend'];
  if (!context && typeof addEventListener === 'function') { for (const e of EV) addEventListener(e, wake, { passive: true }); document.addEventListener('visibilitychange', onVis); }

  const setBus = (k, tc = 0.15) => { if (!G) return; const v = k === 'master' ? vv(vol.master) : BUS_GAIN[k] * vv(vol[k]) * duck[k]; G[k].gain.setTargetAtTime(v, ctx.currentTime, tc); if (k === 'engine') G.wet.gain.setTargetAtTime(0.9 * duck.engine, ctx.currentTime, tc); };
  const setDuck = (k, v, tc) => { if (duck[k] !== v) { duck[k] = v; setBus(k, tc); } };
  function shot(buf, dest, g, rate = 1, pan = 0, send = 0, cut = 0, at = 0) { const s = ctx.createBufferSource(), a = gain(g), p = ctx.createStereoPanner(); s.buffer = buf; s.playbackRate.value = rate; p.pan.value = pan; s.connect(a); let f = null; if (cut) { f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; a.connect(f); f.connect(p); } else a.connect(p); p.connect(dest); let r = null; if (send) { r = gain(send, G.reverb); p.connect(r); } s.onended = () => { s.disconnect(); a.disconnect(); p.disconnect(); f?.disconnect(); r?.disconnect(); }; s.start(0, at); }
  /** Short tuned blip: partials [[ratio, level]], soft attack so it never clicks. */
  function tone(f, at, len, v, parts = [[1, 1], [2, 0.18]], glide = 1, type = 'sine') { const t = ctx.currentTime + 0.005 + at, g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.setTargetAtTime(0, t + len * 0.4, len * 0.22); g.connect(G.ui); let last; for (const [r, l] of parts) { const o = ctx.createOscillator(), a = gain(l, g); o.type = type; o.frequency.setValueAtTime(f * r, t); if (glide !== 1) o.frequency.exponentialRampToValueAtTime(f * r * glide, t + len); o.connect(a); o.start(t); o.stop(t + len * 2.2 + 0.05); last = o; } last.onended = () => g.disconnect(); }
  const GLASS = [[1, 1], [2.01, 0.3], [5.4, 0.07]], BEEP = [[1, 1], [2, 0.3], [3, 0.12]];
  const UI = {
    move: () => tone(1175, 0, 0.05, 0.16, GLASS), ok: () => { tone(784, 0, 0.1, 0.24, GLASS); tone(1175, 0.055, 0.2, 0.24, GLASS); }, back: () => { tone(880, 0, 0.09, 0.2, GLASS); tone(587, 0.05, 0.15, 0.2, GLASS); }, deny: () => { tone(220, 0, 0.1, 0.26, BEEP); tone(208, 0.1, 0.16, 0.26, BEEP); },
    toggle: () => tone(988, 0, 0.08, 0.2, GLASS, 1.12), start: () => { [440, 659, 880, 1319].forEach((f, i) => tone(f, i * 0.06, 0.35, 0.2, GLASS)); }, notify: () => { tone(988, 0, 0.12, 0.18, GLASS); tone(1480, 0.09, 0.25, 0.18, GLASS); },
    light: () => tone(523.25, 0, 0.24, 0.6, BEEP), go: () => { tone(1046.5, 0, 0.6, 0.6, BEEP); tone(1568, 0, 0.55, 0.16, BEEP); }, lap: () => { tone(880, 0, 0.12, 0.2, GLASS); tone(1175, 0.1, 0.25, 0.2, GLASS); }, best: () => { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, i * 0.075, 0.3, 0.18, GLASS)); }, penalty: () => { tone(330, 0, 0.18, 0.26, BEEP); tone(262, 0.2, 0.3, 0.26, BEEP); }, finish: () => { [587, 740, 880, 1175, 1480].forEach((f, i) => tone(f, i * 0.11, 0.6, 0.18, GLASS)); },
  };
  UI.hover = UI.move; UI.select = UI.confirm = UI.click = UI.ok; UI.error = UI.deny; UI.cancel = UI.close = UI.back;

  function cheer(k, now) { if (now - cheerAt < 5) return; cheerAt = now; const near = clamp(G.crowdNear || 0, 0, 1) * 0.8 + 0.12; const r = Math.random() < 0.5 && G.rec.cheer_b || G.rec.cheer, q = 0.94 + Math.random() * 0.12; shot(G.cheer, G.ambience, k * near * (r ? 0.75 : 1), q, 0, 0.1); if (r) shot(r.buf, G.ambience, k * near * 0.75, q, 0, 0.1, 0, r.at); }
  function events(game, now) {
    const r = game.race; if (!r?.events) return; if (r !== race) { race = r; lastEvent = r.events.length ? r.events[r.events.length - 1].id : 0; return; }
    for (let i = 0; i < r.events.length; i++) {
      const e = r.events[i]; if (!(e.id > lastEvent)) continue; lastEvent = e.id; if (game.session?.attract) continue; const me = e.car?.isPlayer;
      if (e.type === 'light') UI.light(); else if (e.type === 'lightsOut') { UI.go(); cheer(1.1, now); } else if (e.type === 'penalty' && me) UI.penalty(); else if (e.type === 'fastestLap') { if (me) UI.best(); cheer(0.8, now); } else if (e.type === 'lap' && me && !e.car.finished) UI.lap(); else if (e.type === 'overtake') cheer(me || e.other?.isPlayer ? 0.9 : 0.35, now); else if (e.type === 'finish' && me) { UI.finish(); cheer(1.3, now); } else if (e.type === 'chequered') cheer(1.2, now);
    }
  }
  // Panes only (never phone pictures). The array can be replaced at any frame, so each slot remembers which view it was. A broadcast pane is a
  // trackside TV microphone: no car is its own, and a long lens brings the microphones closer (zoom).
  function listen(game, dt) {
    let n = 0; for (const v of game.views) { if (n > 1) break; const L = views[n++], cam = v.camera, p = cam.position, e = cam.matrixWorld.elements; cam.updateMatrixWorld();
      const dx = p.x - L.x, dy = p.y - L.y, dz = p.z - L.z, tele = v.kind === 'broadcast' && !v.override, jump = !L.live || L.src !== v || dx * dx + dy * dy + dz * dz > 100, k = Math.min(1, dt * 14); L.src = v; // a cut or a new layout must not chirp
      if (jump) { L.vx = L.vy = L.vz = 0; L.cut = true; } else if (dt > 0) { const tx = dx / dt, ty = dy / dt, tz = dz / dt; if (L.cut) { L.vx = tx; L.vy = ty; L.vz = tz; L.cut = false; } else { L.vx += (tx - L.vx) * k; L.vy += (ty - L.vy) * k; L.vz += (tz - L.vz) * k; } }
      L.x = p.x; L.y = p.y; L.z = p.z; L.rx = e[0]; L.rz = e[2]; L.fx = -e[8]; L.fz = -e[10]; L.live = true; L.car = tele ? null : v.car; L.zoom = tele ? clamp((cam.fov || 40) / 45, 0.3, 1) : 1; const m = v.rig?.mode; L.onboard = !tele && !v.override && (m === 'cockpit' || m === 'tcam' || m === 'nose'); L.cock = !v.override && m === 'cockpit'; }
    for (let i = n; i < 2; i++) { views[i].live = false; views[i].src = views[i].car = null; } return n;
  }
  const att = (d) => 8 / (8 + Math.max(0, d - 6));

  function drive(v, car, nViews, now, room) { // map public car state to synthesis parameters
    const S = v.set, W = car.wheels, sp = car.speed; let slip = 0, lock = 0, kerb = 0, grass = 0, gravel = 0, air = 0;
    for (let i = 0; i < 4; i++) { const w = W[i], s = w.surface; if (w.contact === false) { air++; continue; } const l = clamp(w.load ?? 1, 0.2, 2.2) / 2.2; if (s === 'gravel') gravel += 0.34; else if (s === 'grass') grass += 0.34; else { slip = Math.max(slip, (w.slip || 0) * (0.65 + 0.5 * l)); if (w.locked || (w.slipRatio || 0) < -0.5) lock = Math.max(lock, w.slip || 0); if (s === 'kerb') kerb += 0.42; } }
    let scrape = 0, floor = 0; for (let i = 0; i < car.impacts.length; i++) { const m = car.impacts[i]; if (m.kind === 'floor') floor = Math.max(floor, 0.3 + m.strength); else if (m.kind === 'scrape' || m.kind === 'wall') scrape = Math.max(scrape, (0.3 + m.strength) * smoothstep(3, 20, sp)); }
    const roll = smoothstep(2, 14, sp), scrub = clamp(Math.abs(car.gLat || 0) / 3.6, 0, 1) * 0.12 * roll; // loaded slicks always sing a little
    if (car.hold) { v.launch = car.rpm; v.launchAt = time; } // drivers keep the revs up until the clutch goes in
    const held = car.speed < 4 && time - v.launchAt < 0.7 ? v.launch || 0 : 0; S.rpm(Math.max(1200, car.rpm, held)); S.throttle(Math.max(car.throttle || 0, car.hold ? car.revs || 0 : held > 6000 ? 0.6 : 0)); S.gear(Math.max(0, car.gear)); S.speed(sp); S.boost(car.boost ? 1 : 0); S.harvest(car.brake > 0.05 && sp > 12 ? 0.55 + 0.45 * car.brake : 0); S.pop(car.exhaustPop || 0);
    S.slip(Math.max(smoothstep(0.05, 0.62, slip) * roll, scrub)); S.lock(lock * roll); S.kerb(Math.min(1, kerb) * smoothstep(3, 25, sp)); S.grass(Math.min(1, grass) * smoothstep(2, 30, sp)); S.gravel(Math.min(1, gravel) * smoothstep(2, 25, sp)); S.scrape(Math.min(1, scrape)); S.floor(Math.min(1, floor)); S.road(air === 4 ? 0 : clamp(sp / 85, 0, 1) * 0.8);
    const Q = G.rec.squeal, K = G.rec.gravel, sl = Math.max(smoothstep(0.05, 0.62, slip) * roll, scrub), lk = Math.min(1, lock * roll), gr = Math.min(1, gravel) * smoothstep(2, 25, sp); // recorded rubber and stones, driven by the same slip, load and wheel speed as the synthesis
    if (Q) { S.tone(lerp(1, TYRE.tone, Q.k)); v.tyreLevel('squeal', (Math.pow(sl, 1.4) * 0.5 + lk * 0.6) * TYRE.squeal * Q.k, (0.78 + 0.24 * sl + 0.26 * lk) * v.dop, now); }
    if (K) { S.stones(lerp(1, TYRE.stones, K.k)); v.tyreLevel('gravel', gr * TYRE.gravel * K.k, (0.72 + 0.5 * clamp(sp / 45, 0, 1)) * v.dop, now); }
    // gather both listeners
    let ge = 0, gc = 0, pw = 0, pan = 0, cut = 900, near = 1e9, dop = 1, on = 0;
    for (let i = 0; i < nViews; i++) {
      const L = views[i], own = L.car === car, dx = car.renderPos.x - L.x, dy = car.renderPos.y + 0.5 - L.y, dz = car.renderPos.z - L.z, d = Math.max(0.6, Math.hypot(dx, dy, dz)), g = att(d * L.zoom), q = car.renderQuat, hx = 2 * (q.x * q.z + q.w * q.y), hz = 1 - 2 * (q.x * q.x + q.y * q.y), behind = -(dx * hx + dz * hz) / d; // behind = -1 when the camera looks at the tail
      const tail = 0.5 - 0.5 * behind, dir = own && L.onboard ? 1 : lerp(0.62, 1, tail), side = ((dx * L.rx + dz * L.rz) / d) * smoothstep(1, 9, d) * 0.85, bias = nViews > 1 && own ? (i ? 0.3 : -0.3) : 0, a = g * dir * (own ? 1 : 0.8);
      ge += a * a; gc += g * g; pw += a; pan += (own ? side * 0.6 + bias : side) * a; cut = Math.max(cut, (own && L.onboard ? 15000 : lerp(5200, 14500, tail)) / (1 + d / 75)); if (own) on = L.onboard ? 1 : 0.45 * smoothstep(40, 8, d);
      if (d < near) { near = d; const vr = own && L.onboard ? 0 : ((car.vel.x - L.vx) * dx + (car.vel.y - L.vy) * dy + (car.vel.z - L.vz) * dz) / d; dop = C_SOUND / (C_SOUND + clamp(vr, -110, 130)); }
    }
    v.dop += (dop - v.dop) * 0.35; S.doppler(v.dop); S.wind(on * (sp / 88) ** 2 * (views[0].cock ? 0.75 : 1));
    v.body.gain.setTargetAtTime(on === 1 ? 3 : 0, now, 0.1); const split = nViews > 1 ? 0.8 : 1; v.level(Math.sqrt(ge) * 1.0 * split, Math.sqrt(gc) * 0.62 * split, clamp(pan / Math.max(pw, 1e-4), -0.95, 0.95), Math.min(16000, cut), room * (0.5 + 0.5 * smoothstep(4, 60, near)), now);
  }

  const api = {
    worklet: null, recorded: null, unlock: wake, get context() { return ctx; }, get ready() { return starting; }, get graph() { return G; }, get music() { return music; }, get voices() { return voices; },
    raceStart(game) { active = true; race = null; time = 0; for (const v of views) v.live = false; if (game?.race) { race = game.race; lastEvent = 0; } },
    raceStop() { active = false; race = null; if (!ready) return; const now = ctx.currentTime; for (const v of voices) if (v.car) { v.car = null; v.level(0, 0, 0, 2000, 0, now); v.hold = 0.12; } },
    update(dt, game) {
      if (!ready || dead) return; const now = ctx.currentTime, cars = game.cars, step = dt || 0; time += step;
      const menu = game.state === 'menu' || !!game.session?.attract, m = menu ? 'menu' : game.state; // menus play over the living race, which drops into the background
      if (m !== mode) { mode = m; const calm = m === 'menu' ? 0.2 : m === 'results' ? 0.35 : 1; setDuck('engine', calm, 0.4); setDuck('effects', calm, 0.4); setDuck('ambience', m === 'menu' ? 0.7 : 1, 0.4); if (m === 'menu' || m === 'results') music.start(); else music.stop(1.6); }
      for (const v of voices) if (!v.car && v.hold > 0) { v.hold -= step || 1 / 60; if (v.hold <= 0) v.silence(); }
      if (!active || !cars.length || paused) return;
      const n = listen(game, step); if (!n) return; if (game.race) events(game, now);
      // voice allocation: the players' own cars always, then whoever is loudest, with hysteresis against flapping
      for (const k of ['squeal', 'gravel']) if (G.rec[k]) G.rec[k].k = Math.min(1, G.rec[k].k + step);
      const N = Math.min(cars.length, 32); for (let i = 0; i < N; i++) { const c = cars[i]; let s = 0; for (let k = 0; k < n; k++) { const L = views[k], d = Math.hypot(c.renderPos.x - L.x, c.renderPos.y - L.y, c.renderPos.z - L.z); s = Math.max(s, L.car === c ? 9 : d < 320 ? att(d * L.zoom) : 0); } for (const v of voices) if (v.car === c) s *= 1.3; score[i] = s; chosen[i] = 0; }
      for (let k = 0; k < Math.min(voices.length, NV + n); k++) { let b = -1, bs = 0.02; for (let i = 0; i < N; i++) if (!chosen[i] && score[i] > bs) { bs = score[i]; b = i; } if (b < 0) break; chosen[b] = 1; }
      for (const v of voices) if (v.car) { const i = cars.indexOf(v.car); if (i < 0 || !chosen[i]) { v.car = null; v.hold = 0.14; v.level(0, 0, v.pan.pan.value, 3000, 0, now); } }
      // room: how much comes back from walls, pit building and stands
      const me = views[0].car; let room = 0.07; if (me && track) { const i = me.trackIndex, wl = Math.min(track.wallL[i] + me.lateral, track.wallR[i] - me.lateral); room += 0.13 * smoothstep(9, 1.5, wl) + 0.14 * clamp(G.crowdNear || 0, 0, 1); }
      for (let i = 0; i < N; i++) if (chosen[i]) { const c = cars[i]; let v = null; for (const x of voices) if (x.car === c) v = x; if (!v) { for (const x of voices) if (!x.car && x.hold <= 0) { v = x; break; } if (!v) continue; v.car = c; v.dop = 1; v.launch = 0; v.launchAt = -9; v.lastHit = 0; for (const m of c.impacts) v.lastHit = Math.max(v.lastHit, m.id || 0); } drive(v, c, n, now, room); hits(v, c, n, now, room); }
      ambience(n, now, step, menu);
    },
    setPaused(p) { paused = !!p; if (!ready) return; const now = ctx.currentTime; for (const v of voices) if (v.car) { if (paused) v.level(0, 0, 0, 1500, 0, now); } setDuck('engine', paused ? 0 : 1, 0.06); setDuck('effects', paused ? 0 : 1, 0.06); setDuck('ambience', paused ? 0.3 : 1, 0.2); if (!paused) mode = mode === 'race' ? 'race' : ''; },
    ui(name) { if (!ready) { wake(); queued = name; return; } (UI[name] || UI.move)(); },
    setVolume(bus, v) { const k = ALIAS[bus] || bus; if (!(k in vol)) return; vol[k] = clamp(+v || 0, 0, 1); setBus(k, 0.03); if (k === 'music') ownMusic = true; else if (k === 'ui' && !ownMusic) { vol.music = clamp(vol.ui * 1.17, 0, 1); setBus('music', 0.03); } } /* one "Menus" slider covers music and blips until a music slider exists */,
    getVolume: (bus) => vol[ALIAS[bus] || bus],
    dispose() { dead = true; if (typeof removeEventListener === 'function') { for (const e of EV) removeEventListener(e, wake); document.removeEventListener('visibilitychange', onVis); } music?.dispose(); for (const v of voices) v.dispose(); voices = []; ready = false; if (G) { G.crowd.s.stop(); G.sea.s.stop(); for (const k in G.rec) G.rec[k].s?.stop(); } if (ctx && !context) ctx.close?.().catch?.(() => {}); },
  };
  function hits(v, car, n, now, room) {
    for (let i = 0; i < car.impacts.length; i++) {
      const m = car.impacts[i], id = m.id || 0; if (id <= v.lastHit) continue; v.lastHit = id; if (m.kind === 'floor' || m.kind === 'scrape' || m.strength < 0.05 || now - hitAt < 0.045) continue; hitAt = now;
      let g = 0, pan = 0; for (let k = 0; k < n; k++) { const L = views[k], dx = m.x - L.x, dz = m.z - L.z, d = Math.max(1, Math.hypot(dx, dz)), a = att(d * L.zoom); if (a > g) { g = a; pan = (dx * L.rx + dz * L.rz) / d * smoothstep(1, 8, d) * 0.8; } }
      const s = m.strength, b = G.hits[s < 0.14 ? 0 : s < 0.4 ? 1 + ((id | 0) % 2) : s < 0.75 ? 3 : 4]; const q = 0.88 + Math.random() * 0.26, a = g * (0.3 + 1.0 * Math.min(1, s)), r = s > 0.55 && G.rec.hit_heavy || G.rec[['hit_a', 'hit_b', 'hit_c'][(id | 0) % 3]]; shot(b, G.effects, a, q, pan, room * 2, 2500 + 12000 * g);
      if (r) shot(r.buf, G.effects, a * lerp(0.55, 0.24, smoothstep(0.2, 0.6, s)), q * lerp(1.25, 0.72, Math.min(1, s)), pan, room * 2, 1800 + 12000 * g, r.at); // a real slam under the splinters, deeper the harder it is; held back in big hits so that the mix compressor does not pull their thump down
    }
  }
  function ambience(n, now, dt, menu) {
    let tr = 0, c = 0, cp = 0, se = 0, sp = 0, w = 0; for (let k = 0; k < n; k++) { const L = views[k]; tr = Math.max(tr, woods(L.x, L.z)); for (const f of stands) { const dx = f.x + f.ox * 8 - L.x, dz = f.z + f.oz * 8 - L.z, a = clamp(dx * f.ax + dz * f.az, -f.len / 2, f.len / 2), qx = dx - 0, qz = dz - 0, along = -(dx * f.ax + dz * f.az), nx = dx + f.ax * clamp(along, -f.len / 2, f.len / 2), nz = dz + f.az * clamp(along, -f.len / 2, f.len / 2), d = Math.hypot(nx, nz), g = (14 / (14 + d)) ** 1.35; c = Math.max(c, g) + 0.25 * Math.min(c, g); cp += g * (nx * L.rx + nz * L.rz) / Math.max(4, d); w += g; } const g = 1 / (1 + Math.max(0, 390 - L.z) / 90) * (1 / (1 + Math.max(0, L.y - 8) / 60)); if (g > se) { se = g; sp = L.rz; } }
    G.crowdNear = Math.min(1, c * 1.6); const cg = Math.min(0.8, c * 1.1), pc = clamp(cp / Math.max(w, 0.01), -0.7, 0.7), ps = clamp(sp, -1, 1) * 0.55, R = G.rec, quiet = 1 - 0.7 * G.crowdNear, sway = 0.75 + 0.25 * Math.sin(time * 0.23);
    const bed = (name, g, p, tc) => { const r = R[name]; if (!r) return 0; r.k = Math.min(1, r.k + dt / 3); r.g.setTargetAtTime(g * REC[name] * r.k, now, tc); r.p.setTargetAtTime(p, now, tc); return r.k; }; // fades in over 3 s when its file arrives
    G.crowd.g.setTargetAtTime(cg * lerp(1, UNDER.crowd, bed('crowd', cg, pc, 0.25)), now, 0.25); G.crowd.p.setTargetAtTime(pc, now, 0.2); G.sea.g.setTargetAtTime(se * 0.55 * lerp(1, UNDER.sea, bed('sea', se * 0.55, ps, 0.3)), now, 0.3); G.sea.p.setTargetAtTime(ps, now, 0.3);
    bed('pines', (0.1 + 0.9 * tr) * sway, 0, 0.5); bed('cicadas', tr * quiet * (0.6 + 0.4 * Math.sin(time * 0.071 + 1)), 0, 0.6); bed('birds', smoothstep(0.1, 0.6, tr) * quiet, 0, 0.6);
    if ((gullAt -= dt) < 0) { gullAt = 7 + Math.random() * 16; const r = R['gull_' + 'abcd'[(Math.random() * 4) | 0]]; if (se > 0.12) shot(r ? r.buf : G.gulls[(Math.random() * 3) | 0], G.ambience, 0.1 + 0.16 * se, 0.85 + Math.random() * 0.35, Math.random() * 1.6 - 0.8, 0.12, r ? 9000 : 5000, r ? r.at : 0); }
  }
  return api;
}

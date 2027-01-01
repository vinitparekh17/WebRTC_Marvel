import * as THREE from 'three';
import { createTrack } from './track.js';
import { TEAMS, DRIVERS, QUALITY, FIXED_DT } from './config.js';
import { createRenderer } from '../render/index.js';
import { createCameraRig } from '../render/cameras.js';
import { createTrackVisuals } from '../track/visual.js';
import { createWorld } from '../world/index.js';
import { createCarVisual } from '../car/index.js';
import { createCar, stepCars } from '../physics/index.js';
import { createDriverAI } from '../ai/index.js';
import { drawGrid, raceSeed, seedFor } from '../ai/form.js';
import { createRace } from '../race/index.js';
import { createFx } from '../fx/index.js';
import { createAudio } from '../audio/index.js';
import { createUI } from '../ui/index.js';
import { createInput } from '../net/input.js';
import { planDisplay, planKey, paneRect } from './display.js';
import { loadTextures } from './textures.js';

const qs = new URLSearchParams(location.search);
const quality = QUALITY[qs.get('quality')] || QUALITY[localStorage.getItem('hgp.quality')] || QUALITY.high;
const scene = new THREE.Scene();
const track = createTrack();
const canvas = document.getElementById('view');
const gfx = createRenderer({ canvas, scene, track, quality });
const ctx = { THREE, scene, track, quality, renderer: gfx.renderer, gfx, TEAMS, DRIVERS };
const input = createInput(ctx);
const audio = createAudio(ctx);
const ui = createUI({ ...ctx, input, audio, root: document.getElementById('ui') });
const tick = (label, p) => (ui.loading(label, p), new Promise((r) => setTimeout(r, 0)));

const game = {
  state: 'loading', // loading | menu | race | results
  paused: false, time: 0, session: null, cars: [], race: null, views: [], streams: [], allViews: [], timeScale: 1, ctx, input, audio, ui, gfx, scene, track,
};
window.__game = game;
let world, trackVis, fx, raceCount = 0;

/**
 * session: { mode:'single'|'versus'|'auto', laps, bots, difficulty 0..1,
 *            players:[{driver:index into DRIVERS, assists:{abs,tc,steer,line,autoGear,autoDrive}, inputId}] }
 * 'auto' = an AI drives your car while you watch or take over (assists.autoDrive toggles live).
 */
game.start = (session) => {
  game.clear();
  const s = { mode: 'single', laps: 3, bots: 11, difficulty: 0.8, players: [{ driver: 0, assists: {} }], ...session };
  game.session = s;
  // one seed per race decides the grid and everyone's form: new each time, or ?seed=N, or fixed under ?manual (see ai/form.js)
  const seed = s.seed ?? raceSeed(qs, s.attract ? 0 : raceCount++); game.seed = seed;
  const used = new Set(s.players.map((p) => p.driver)), order = drawGrid(DRIVERS, DRIVERS.map((_, i) => i).filter((i) => !used.has(i)), s.bots, seed);
  const entries = order.map((d) => ({ driver: d, player: null }));
  // players start mid-grid so there is traffic both ahead and behind
  s.players.forEach((p, i) => entries.splice(Math.min(entries.length, s.gridSlot ?? Math.floor(entries.length / 2) + i), 0, { driver: p.driver, player: i }));
  entries.forEach((e, slot) => {
    const driver = DRIVERS[e.driver], team = TEAMS[driver.team], player = e.player === null ? null : s.players[e.player];
    const car = createCar({ id: slot, driver, team, track, assists: { abs: true, tc: true, steer: true, autoGear: true, line: false, autoDrive: s.mode === 'auto', ...(player?.assists || {}) } });
    car.playerIndex = e.player; car.isPlayer = !!player; car.inputId = player?.inputId;
    car.placeOnGrid(slot);
    car.ai = createDriverAI({ car, track, driver, difficulty: player ? 0.9 : s.difficulty, seed: seedFor(seed, e.driver) });
    car.visual = createCarVisual({ ...ctx, team, driver, isPlayer: car.isPlayer });
    scene.add(car.visual.group);
    game.cars.push(car);
  });
  let draws = 5000; game.race = createRace({ cars: game.cars, track, laps: s.laps, session: s, random: () => seedFor(seed, draws++) / 0x7fffffff });
  const players = game.cars.filter((c) => c.isPlayer).sort((a, b) => a.playerIndex - b.playerIndex);
  game.players = players; displayKey = ''; viewPool.clear(); game.relayout();
  fx?.reset(game.cars); audio.raceStart(game); game.state = 'race'; game.paused = false; ui.show('race', game);
};
// Views are pooled per race so a rig keeps its camera mode and smoothing when the layout changes. See display.js.
const viewPool = new Map(); let displayKey = '';
const poolView = (key, make) => { let v = viewPool.get(key); if (!v) { v = { camera: new THREE.PerspectiveCamera(60, 1, 0.08, 9000), rect: [0, 0, 1, 1], ...make() }; v.rig = createCameraRig({ view: v, track, cars: game.cars, scene }); viewPool.set(key, v); } return v; };
/** Recomputes panes and phone streams. Called every frame; only acts when the plan changes. */
game.relayout = () => {
  const s = game.session, info = game.players.map((c, i) => ({ index: i, streaming: !!s.players[i].streaming, picture: !!input.hasPicture?.(c.inputId ?? i) })), plan = planDisplay(s.display, info), key = planKey(plan);
  if (key === displayKey) return; displayKey = key; const playerView = (i, kind) => poolView(`${kind}${i}`, () => ({ index: i, kind, player: i, car: game.players[i] }));
  game.views = plan.panes.map((p, i) => { const v = p.kind === 'broadcast' ? poolView('broadcast', () => ({ index: 0, kind: 'broadcast', player: -1, car: game.race.order[0] })) : playerView(p.player, 'pane'); v.rect = paneRect(i, plan.panes.length); return v; });
  game.streams = plan.streams.map((i) => playerView(i, 'stream')); game.allViews = [...game.views, ...game.streams];
  for (const v of game.views) if (v.kind === 'broadcast') v.rig.setMode('tv');
  ui.viewsChanged?.(game); input.viewsChanged?.(game);
};
/** The view a player is looking at: the phone picture if there is one, else the PC pane. Camera and look-back buttons act on this. */
game.viewOf = (player) => game.streams.find((v) => v.player === player) || game.views.find((v) => v.player === player) || null;
/** Per-player Streaming View switch. Takes effect at once; only matters when session.display is 'individual'. */
game.setStreaming = (player, on) => { const p = game.session?.players[player]; if (p) { p.streaming = !!on; game.relayout(); } };
game.setDisplay = (display) => { if (game.session) { game.session.display = display; game.relayout(); } };
game.clear = () => { for (const c of game.cars) { scene.remove(c.visual.group); c.visual.dispose?.(); } game.cars = []; game.race = null; game.views = []; game.streams = []; game.allViews = []; viewPool.clear(); audio.raceStop?.(); };
game.toMenu = () => { game.clear(); attract(); game.state = 'menu'; ui.show('menu', game); };
game.setPaused = (p) => { game.paused = p; ui.setPaused?.(p); audio.setPaused?.(p); };
function attract() { // living menu background: an all-AI race filmed by TV cameras
  game.start({ mode: 'auto', laps: 99, bots: 7, players: [{ driver: 0, assists: { autoDrive: true } }], attract: true });
  game.views[0].rig.setMode('tv'); game.race.skipCountdown?.();
}

const NEUTRAL = { steer: 0, throttle: 0, brake: 0, gearUp: false, gearDown: false, drs: false, boost: false };
function fixedStep(dt) {
  game.race.step(dt);
  for (const car of game.cars) {
    const raw = car.isPlayer ? input.read(car.inputId ?? car.playerIndex) : null;
    const auto = !car.isPlayer || car.assists.autoDrive || car.finished;
    const c = auto ? car.ai.update(dt, game.cars, game.race) : raw || NEUTRAL;
    car.setControls(game.race.phase === 'grid' ? { ...c, throttle: 0, brake: 1, steer: c.steer, revs: c.throttle } : c);
  }
  stepCars(game.cars, dt, track);
}
let acc = 0;
function simulate(dt) {
  acc = Math.min(acc + dt, 0.1);
  while (acc >= FIXED_DT) { for (const c of game.cars) c.savePrev(); fixedStep(FIXED_DT); acc -= FIXED_DT; }
  for (const c of game.cars) c.interpolate(acc / FIXED_DT); // fills c.renderPos / c.renderQuat
}
function present(dt, draw = true) {
  game.time += dt; if (game.race) game.relayout();
  for (const c of game.cars) { c.visual.group.position.copy(c.renderPos); c.visual.group.quaternion.copy(c.renderQuat); c.visual.update(c, dt, game); }
  for (const v of game.allViews) v.override ? v.override(v.camera) : v.rig.update(dt, game);
  world.update(dt, game.time, game.allViews); trackVis.update(dt, game); fx.update(dt, game); audio.update(dt, game); ui.update(dt, game);
  if (draw) { if (game.streams.length) gfx.renderStreams?.(scene, game.streams, dt, game); gfx.render(scene, game.views, dt, game); }
}
let last = 0, manual = qs.has('manual');
function frame(now) {
  if (manual) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  input.update(dt, game);
  if (game.state !== 'loading' && !game.paused) simulate(dt * game.timeScale);
  present(game.paused ? 0 : dt * game.timeScale);
}

/* Deterministic hooks for tools/capture.js and tests (use ?manual=1): advance without drawing, then draw once. */
game.advance = (seconds, fps = 60) => { for (let i = 0, n = Math.round(seconds * fps); i < n; i++) { simulate(1 / fps); present(1 / fps, false); } };
game.draw = () => present(1 / 60, true);
game.setCamera = (pos, look, fov = 50, view = 0) => { const v = game.views[view]; v.override = pos ? (cam) => { cam.position.set(...pos); cam.up.set(0, 1, 0); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(...look); } : null; };

(async () => {
  await tick('Loading surfaces', 0.04); await loadTextures();
  await tick('Laying asphalt', 0.1); trackVis = createTrackVisuals(ctx);
  await tick('Shaping the coastline', 0.35); world = createWorld(ctx);
  await tick('Building cars', 0.7); fx = createFx(ctx);
  await Promise.all([trackVis.ready, world.ready, gfx.ready].filter(Boolean));
  await tick('Warming tyres', 0.9);
  const resize = () => gfx.setSize(innerWidth, innerHeight); addEventListener('resize', resize); resize();
  if (qs.has('mode')) { const m = qs.get('mode'), a = { autoDrive: m === 'auto' || qs.has('auto') }; game.start({ mode: m, laps: +qs.get('laps') || 3, bots: +(qs.get('bots') ?? 11), players: m === 'versus' ? [{ driver: 0, assists: a }, { driver: 2, assists: a }] : [{ driver: +qs.get('driver') || 0, assists: a }] }); } else game.toMenu();
  game.ready = true; requestAnimationFrame(frame);
})();

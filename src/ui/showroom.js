// In-engine car preview for driver selection: the real car model, parked on the grid in the real light.
import { createCarVisual } from '../car/index.js'; import { createCar } from '../physics/index.js';
export function createShowroom(game) {
  const { ctx, track, scene } = game, cache = new Map(), slots = []; let t = 0, view = null, savedCar = null, hidden = [], orbit = 0, failed = false, two = false;
  const UP = new ctx.THREE.Vector3(0, 1, 0);
  function pose(e, side) { // one car in the middle of the road, or two staggered side by side
    const p = track.point(track.length - 26 - (two ? side * 4.2 : 0), two ? (side ? -2.1 : 1.7) : 0), c = e.car; c.pos.set(p.x, p.y, p.z); c.quat.setFromAxisAngle(UP, p.yaw); c.savePrev(); c.interpolate(1); e.visual.group.position.copy(c.renderPos); e.visual.group.quaternion.copy(c.renderQuat);
  }
  function entry(d, side) {
    const key = d + ':' + side; if (cache.has(key)) return cache.get(key);
    const driver = ctx.DRIVERS[d], team = ctx.TEAMS[driver.team], car = createCar({ id: 90 + side, driver, team, track, assists: {} }); car.placeOnGrid(2 + side); car.timing = {}; car.isPlayer = true; car.playerIndex = side;
    const visual = createCarVisual({ ...ctx, team, driver, isPlayer: true }), e = { car, visual }; visual.group.visible = false; scene.add(visual.group); pose(e, side); cache.set(key, e); return e;
  }
  return {
    open(pair) { two = pair; view = game.views[0]; if (!view) return; savedCar = view.car; hidden = game.cars.filter((c) => c.visual.group.visible); hidden.forEach((c) => { c.visual.group.visible = false; }); t = 0; },
    set(side, driver) { if (failed || !view) return; try { slots[side] = driver; for (const [k, e] of cache) e.visual.group.visible = slots.some((d, s) => k === d + ':' + s); entry(driver, side).visual.group.visible = true; } catch (e) { failed = true; console.info('Car preview unavailable:', e.message); } },
    tick(dt) {
      if (!view || failed) return; t += dt; const es = slots.map((d, s) => cache.get(d + ':' + s)).filter(Boolean); if (!es.length) return;
      for (const e of es) { try { e.visual.update(e.car, dt, game); } catch { failed = true; } }
      const a = es[0].car.renderPos, b = es[es.length - 1].car.renderPos, cx = (a.x + b.x) / 2, cy = a.y, cz = (a.z + b.z) / 2; view.car = es[0].car; orbit = Math.sin(t * 0.16) * 0.16;
      // camera on the sunlit seaward side, car framed right of the menu column
      view.override = (cam) => { const r = two ? 12.6 : 9.2, an = (two ? 0.5 : 0.72) + orbit, x = Math.cos(an) * r, z = Math.sin(an) * r; cam.position.set(cx + x, cy + (two ? 2.6 : 1.25), cz + z); cam.up.set(0, 1, 0); cam.fov = 36; cam.lookAt(cx, cy + 0.55, cz); const w = innerWidth, hh = innerHeight; cam.setViewOffset(w, hh, -w * (two ? 0.21 : 0.185), hh * (two ? 0.115 : -0.02), w, hh); cam.updateProjectionMatrix(); };
    },
    close() { if (view) { view.override = null; view.car = savedCar; view.camera.clearViewOffset(); view.camera.up.set(0, 1, 0); } hidden.forEach((c) => { c.visual.group.visible = true; }); hidden = []; for (const e of cache.values()) { scene.remove(e.visual.group); e.visual.dispose?.(); } cache.clear(); slots.length = 0; view = null; },
  };
}

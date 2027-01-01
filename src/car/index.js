// Halcyon GP car visual: one shared 20-bone skeleton layout, four merged skinned meshes per LOD, per-driver livery.
import * as THREE from 'three';
import { Builder, clamp } from './builder.js';
import { buildBody } from './body.js';
import { buildAero, DRS_PIVOT } from './aero.js';
import { buildWheels, HUBS } from './wheels.js';
import { buildCockpit, WHEEL_C, WHEEL_TILT, HEAD, DISPLAY, ARM } from './cockpit.js';
import { createMaterials } from './materials.js';
import { carbonTexture, panelTexture, tyreTextures, shadowTexture, createScreen, canvasTex } from './textures.js';
import { paintLivery } from './livery.js';
import { createRide } from './ride.js';

const LODS = [['hero', 1, 0, 0], ['mid', 0.42, 15, 9.5], ['far', 0.16, 55, 38]]; // name, tessellation, switch distance in m for a player's car and for a bot's
const COMPOUND = { soft: '#d8182a', medium: '#f0b90b', hard: '#e8e8e8' };
let shared = null, refs = 0;
function acquire(quality) {
  refs++; if (shared) return shared;
  const occ = new Builder(), lods = LODS.map(([, q], i) => { const b = i ? new Builder() : occ; buildBody(b, i ? q : 0.77); buildAero(b, i ? q : 0.74); buildWheels(b, q); buildCockpit(b, i ? q : 0.80); b.bakeAO(occ); const g = {}; for (const n of ['paint', 'carbon', 'misc', 'tyre']) g[n] = b.geometry(n); g.tris = b.tris(); return g; });
  const sg = new THREE.PlaneGeometry(3.2, 6.4).rotateX(-Math.PI / 2).rotateY(Math.PI); sg.translate(0, 0.014, 0.1);
  const T = quality.textures || 1024, screen = createScreen();
  shared = { lods, carbon: carbonTexture(), panel: panelTexture(Math.min(2048, T)), tyre: tyreTextures(Math.min(2048, T)), shadowTex: shadowTexture(), shadowGeo: sg, screen,
    screenGeo: new THREE.PlaneGeometry(DISPLAY.w, DISPLAY.h).rotateY(Math.PI).translate(0, DISPLAY.y, DISPLAY.z) };
  for (const g of [shared.screenGeo]) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); }
  shared.shadowMat = new THREE.MeshBasicMaterial({ map: shared.shadowTex, color: 0x000000, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
  shared.screenMat = new THREE.MeshBasicMaterial({ map: screen.texture, fog: false }); shared.screenMat.color.setScalar(1.5); return shared;
}
function release() {
  if (--refs > 0 || !shared) return; const s = shared; shared = null; refs = 0;
  for (const l of s.lods) for (const k of ['paint', 'carbon', 'misc', 'tyre']) l[k].dispose();
  for (const t of [s.carbon, s.panel, ...s.tyre, s.shadowTex, s.screen.texture, s.shadowGeo, s.screenGeo, s.shadowMat, s.screenMat]) t.dispose();
}
const REST = [[0, 0, 0], ...HUBS, ...HUBS, ...HUBS, DRS_PIVOT, WHEEL_C, HEAD, ARM.S, ARM.E, ARM.S, ARM.E].map((p, i) => (i > 17 ? [-p[0], p[1], p[2]] : p));
const V3 = (p) => new THREE.Vector3(...p), aS = V3(ARM.S), aE = V3(ARM.E), aW = V3(ARM.W), uA = aE.clone().sub(aS), fA = aW.clone().sub(aE), LA = uA.length(), LB = fA.length(), POLE = aE.clone().sub(aS).addScaledVector(aW.clone().sub(aS).normalize(), -uA.dot(aW.clone().sub(aS).normalize())).normalize(), grip = aW.clone().sub(V3(WHEEL_C)).applyAxisAngle(new THREE.Vector3(1, 0, 0), WHEEL_TILT); uA.normalize(); fA.normalize();
const pS = new THREE.Vector3(), pT = new THREE.Vector3(), pD = new THREE.Vector3(), pE = new THREE.Vector3(), pP = new THREE.Vector3(), rU = new THREE.Vector3(), rF = new THREE.Vector3();
/** Two-bone arm: shoulder on the torso, wrist on the turning wheel. Keeps both lengths, so sleeves bend at the elbow instead of stretching. */
function poseArm(bones, s, k) {
  const m = (v, o) => o.set(v.x * s, v.y, v.z); m(aS, pS); m(grip, pT).applyQuaternion(bones[14].quaternion).add(bones[14].position); pD.subVectors(pT, pS); let d = pD.length(); pD.divideScalar(d); const max = (LA + LB) * 0.985; if (d > max) { pS.addScaledVector(pD, d - max); d = max; }
  const a = (d * d + LA * LA - LB * LB) / (2 * d), h = Math.sqrt(Math.max(0, LA * LA - a * a)); m(POLE, pP).addScaledVector(pD, -m(POLE, pE).dot(pD)).normalize(); pE.copy(pS).addScaledVector(pD, a).addScaledVector(pP, h);
  bones[k].position.copy(pS); bones[k].quaternion.setFromUnitVectors(m(uA, rU), pP.subVectors(pE, pS).normalize()); bones[k + 1].position.copy(pE); bones[k + 1].quaternion.setFromUnitVectors(m(fA, rF), pP.subVectors(pT, pE).normalize());
}
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), vA = new THREE.Vector3();

export function createCarVisual({ quality, team, driver, isPlayer, renderer }) {
  const S = acquire(quality), group = new THREE.Group(); group.name = 'car:' + driver.short;
  const bones = REST.map((p) => { const b = new THREE.Bone(); b.position.set(...p); return b; }), root = bones[0], rig = new THREE.Group(), ride = createRide(); rig.add(root); for (let i = 1; i < bones.length; i++) (i < 13 ? rig : root).add(bones[i]); // wheels stand on the road, the body rides on them
  const tilt = new THREE.Quaternion().setFromAxisAngle(X, -WHEEL_TILT); bones[14].quaternion.copy(tilt); rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert())); group.add(rig);
  const T = quality.textures || 1024, max = renderer?.capabilities?.maxTextureSize || 4096, size = Math.min(max, isPlayer && T >= 2048 ? 4096 : T >= 2048 ? 2048 : T);
  const livery = canvasTex(paintLivery(team, driver, size), true, 16), suit = { voltaic: '#23262d', nordlys: '#dfe6f2', aurelia: '#b01026', kestrel: '#e6dcb8', mistral: '#f0f2f5', tanuki: '#e06a08' }[team.id] || team.colors[0], M = createMaterials(S, livery, suit, team.colors[0]), U = M.U;
  const lod = new THREE.LOD(), I = new THREE.Matrix4();
  LODS.forEach(([name, , near, bot], i) => { const g = new THREE.Group(); g.name = name; for (const k of ['paint', 'carbon', 'misc', 'tyre']) { const m = new THREE.SkinnedMesh(S.lods[i][k], M[k]); m.bind(skeleton, I); m.boundingSphere = S.lods[i][k].boundingSphere; m.boundingBox = S.lods[i][k].boundingBox; m.castShadow = k !== 'misc'; m.receiveShadow = true; m.name = `${name}:${k}`; g.add(m); } lod.addLevel(g, isPlayer ? near : bot, 0.08); });
  // long lenses must not drop detail: scale distance by field of view
  const base = lod.update; lod.update = function (cam) { const z = cam.zoom; if (cam.isPerspectiveCamera) cam.zoom = z * 0.5774 / Math.tan(cam.fov * Math.PI / 360) * (quality.name === 'low' ? 0.5 : quality.name === 'medium' ? 0.75 : quality.name === 'ultra' ? 1.6 : 1); base.call(this, cam); cam.zoom = z; };
  group.add(lod);
  const shadow = new THREE.Mesh(S.shadowGeo, S.shadowMat); shadow.renderOrder = 1; shadow.name = 'contact'; group.add(shadow);
  const screen = isPlayer ? createScreen() : null, sMat = screen ? new THREE.MeshBasicMaterial({ map: screen.texture, fog: false }) : S.screenMat; if (screen) sMat.color.setScalar(1.5);
  const dash = new THREE.Mesh(S.screenGeo, sMat); dash.name = 'dash'; bones[14].add(dash);
  const st = { heat: [0, 0, 0, 0], drs: 0, head: 0, nod: 0, sw: 0, dash: 0, dirt: 0.10, info: { gear: 1, speed: 0, rev: 0, ers: 1, drs: false, pos: 1, lap: 1, time: '', temp: 90 } };
  U.uBand.value.set(COMPOUND[driver.compound] || (driver.number % 3 ? COMPOUND.medium : COMPOUND.soft));

  function update(car, dt, game) {
    const k = (r) => 1 - Math.exp(-r * dt), t = game?.time ?? 0, W = car.wheels, UY = U.uWheelY.value, UB = U.uBlur.value;
    ride.update(car, dt, game?.track); root.position.y = ride.y; root.rotation.set(ride.pitch, 0, ride.roll); shadow.position.y = ride.ground[0] + 0.006; shadow.rotation.set(-Math.atan(ride.ground[2]), 0, Math.atan(ride.ground[1]));
    for (let i = 0; i < 4; i++) {
      const w = W[i], hub = bones[1 + i], sp = bones[5 + i], arm = bones[9 + i]; const wy = ride.wheelY[i]; vA.set(w.x, wy, w.z); hub.position.copy(vA); sp.position.copy(vA); arm.position.copy(vA);
      hub.rotation.set(0, w.steer || 0, 0); qA.setFromAxisAngle(X, w.spin || 0); sp.quaternion.copy(hub.quaternion).multiply(qA); UY.setComponent(i, wy); UB.setComponent(i, clamp((Math.abs(w.spinVel ?? car.speed / 0.36) - 16) / 44)); // a locked wheel stays sharp
      // brake temperature: heats with braking power, cools with airflow
      const front = i < 2, p = car.brake * Math.min(1, car.speed / 45) * (front ? 1 : 0.72); st.heat[i] += (p > st.heat[i] ? (p - st.heat[i]) * k(1.9) : (p - st.heat[i]) * k(0.55 + car.speed * 0.006)); U.uGlow.value[i] = clamp((st.heat[i] - 0.12) / 0.8);
    }
    st.drs += ((car.drs ? 1 : 0) - st.drs) * k(14); bones[13].rotation.x = -st.drs * 0.56; // leading edge lifts, opening the slot
    const steer = ((W[0].steer || 0) + (W[1].steer || 0)) / 2; st.sw += (clamp(steer * 3.4, -1.35, 1.35) - st.sw) * k(30); bones[14].quaternion.copy(tilt).multiply(qB.setFromAxisAngle(Z, -st.sw)); poseArm(bones, 1, 16); poseArm(bones, -1, 18);
    st.head += (clamp((car.gLat || 0) * 0.035, -0.16, 0.16) - st.head) * k(6); st.nod += (clamp((car.gLong || 0) * 0.02, -0.1, 0.09) - st.nod) * k(7); bones[15].rotation.set(-st.nod * 0.8, clamp(steer * 0.7, -0.22, 0.22), st.head);
    U.uTime.value = t; const recover = car.speed > 8 && car.throttle < 0.05 && car.brake < 0.4 || (game?.race?.phase === 'grid') || game?.weather?.rain > 0.2; U.uGlow.value[4] = recover ? (Math.sin(t * 26) > -0.1 ? 9 : 0.4) : 0.35;
    const rev = clamp(((car.rpm || 0) - 7000) / 5000); U.uRev.value = rev;
    U.uWear.value = car.tyreWear || 0; U.uDamage.value += ((car.damage || 0) - U.uDamage.value) * k(5); U.uDirt.value = clamp(0.10 + (car.lap || 0) * 0.02 + (car.damage || 0) * 0.35, 0, 0.75);
    if (car.compound && COMPOUND[car.compound] && st.comp !== car.compound) { st.comp = car.compound; U.uBand.value.set(COMPOUND[car.compound]); }
    let air = 0; for (const w of W) air += w.contact === false ? 0.25 : 0; shadow.visible = air < 0.9;
    if (screen && (st.dash -= dt) <= 0) { st.dash = 0.07; const n = st.info; n.gear = car.gear; n.speed = car.speed * 3.6; n.rev = Math.round(rev * 24) / 24; n.ers = clamp(car.ers ?? 1); n.drs = !!car.drs; n.pos = car.position || 1; n.lap = Math.max(1, car.lap || 1); n.temp = Math.round(car.tyreTemp || 90); screen.draw(n); }
  }
  function dispose() { livery.dispose(); for (const k of ['paint', 'carbon', 'misc', 'tyre']) M[k].dispose(); if (screen) { screen.texture.dispose(); sMat.dispose(); } skeleton.dispose(); group.clear(); release(); }
  return { group, update, dispose, bones, uniforms: U, lod, ride };
}

// Planar (x, z, yaw) impulse contacts: car against wall and car against car. Heights are handled by the suspension.
import { P } from './params.js';
const IM = 1 / P.mass, HW = P.halfW, HL = P.halfL;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let uid = 0;
export function addImpact(car, x, y, z, nx, ny, nz, strength, kind, other = null, speed = 0) {
  const F = car.feel; if (kind === 'scrape') F.scrape = Math.max(F.scrape, Math.min(1, strength * 2.2));
  else if (kind === 'wall' || kind === 'car') { // one blow is felt once, however many steps it takes to play out
    const fresh = car.clock - F.hitT > 0.15; if (fresh || strength > F.hitStrength * 1.3) { if (fresh) F.hits++; const dx = x - car.pos.x, dz = z - car.pos.z, s = Math.sin(car.yaw), c = Math.cos(car.yaw); F.hitStrength = strength; F.hitSpeed = speed; F.hitKind = kind; F.hitSide = clamp((dz * s - dx * c) / HW, -1, 1); F.hitFront = clamp((dx * s + dz * c) / HL, -1, 1); } F.hitT = car.clock;
  }
  const L = car.impacts; // merge with a very recent contact of the same kind close by, so scraping is one continuous source
  for (let i = L.length - 1; i >= 0; i--) { const m = L[i]; if (m.kind === kind && car.clock - m.born < 0.03 && (m.x - x) ** 2 + (m.z - z) ** 2 < 4) { if (strength > m.strength) { m.x = x; m.y = y; m.z = z; m.strength = strength; } return m; } }
  if (L.length > 11) L.shift();
  const m = { x, y, z, nx, ny, nz, strength, kind, id: ++uid, time: car.clock, born: car.clock, age: 0, other: other ? other.id : -1 };
  L.push(m); return m;
}
const SX = [1, -1, 1, -1], SZ = [1, 1, -1, -1];
export function wallContacts(car, track, dt) {
  const b = car.body, lat = car.lateral, i = car.trackIndex;
  if (Math.min(track.wallR[i] - lat, lat + track.wallL[i]) > 4.2) return;
  const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
  let push = 0, pnx = 0, pnz = 0;
  for (let k = 0; k < 4; k++) {
    const lx = SX[k] * HW, lz = SZ[k] * HL, rx = lx * cy + lz * sy, rz = -lx * sy + lz * cy;
    const p = track.project(car.pos.x + rx, car.pos.z + rz, i), j = (p.i + 1) % track.N, right = p.lateral > 0;
    const arr = right ? track.wallR : track.wallL, wall = arr[p.i] + (arr[j] - arr[p.i]) * p.f, pen = Math.abs(p.lateral) - wall;
    if (pen <= 0) continue;
    // inward normal, tilted by the wall's own taper
    const sg = right ? -1 : 1, slope = clamp((arr[j] - arr[p.i]) / 2, -0.4, 0.4), fx = track.tx[p.i], fz = track.tz[p.i];
    let nx = sg * track.rx[p.i] + fx * slope, nz = sg * track.rz[p.i] + fz * slope; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
    if (pen > push) { push = pen; pnx = nx; pnz = nz; }
    // offsets from the centre of mass
    const cx = rx - P.cgZ * sy, cz = rz - P.cgZ * cy, vx = b.vx + b.wy * cz, vz = b.vz - b.wy * cx, vn = vx * nx + vz * nz;
    if (vn >= 0) continue;
    const rn = cz * nx - cx * nz, IY = 1 / (P.Iy * 1.5), kn = IM + rn * rn * IY, e = vn < -3 ? 0.12 : 0;
    const j0 = -(1 + e) * vn / kn, tx = -nz, tz = nx, vt = vx * tx + vz * tz, rt = cz * tx - cx * tz, kt = IM + rt * rt * IY, jt = clamp(-vt / kt, -0.22 * j0, 0.22 * j0);
    b.vx += (nx * j0 + tx * jt) * IM; b.vz += (nz * j0 + tz * jt) * IM; b.wy += (rn * j0 + rt * jt) * IY;
    const hit = -vn, y = car.pos.y + 0.35, scrape = Math.min(1, Math.abs(vt) / 60) * 0.35;
    if (hit > 1.2 || Math.abs(vt) > 3) addImpact(car, car.pos.x + rx, y, car.pos.z + rz, nx, 0, nz, clamp(Math.max(hit / 18, scrape), 0.03, 1), hit > 1.6 ? 'wall' : 'scrape', null, hit);
    if (hit > 3) { car.damage = Math.min(1, car.damage + (hit - 3) * 0.007); car.lastHit = { time: car.clock, strength: hit, kind: 'wall', other: -1 }; }
    // the barrier drags along the car for as long as it touches, but lets go at walking pace so it can always be driven away from
    if (Math.abs(vt) > 3) { const d = Math.min(0.9, 5 * clamp((Math.abs(vt) - 3) / 7, 0, 1) * dt / Math.abs(vt)) * vt; b.vx -= tx * d; b.vz -= tz * d; }
  }
  if (push > 0) { b.x += pnx * push; b.z += pnz * push; car.pos.x += pnx * push; car.pos.z += pnz * push; b.wy *= 1 - 1.5 * dt; }
}
const corner = [0, 0];
const cornerOf = (c, k, s, co) => { const lx = SX[k] * HW, lz = SZ[k] * HL; corner[0] = c.pos.x + lx * co + lz * s; corner[1] = c.pos.z - lx * s + lz * co; };
export function carContacts(cars) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
    if (dx * dx + dz * dz > 34) continue;
    if (a.ghost > 0 || b.ghost > 0) { if (a.ghost > 0) a.ghost = Math.max(a.ghost, 0.1); if (b.ghost > 0) b.ghost = Math.max(b.ghost, 0.1); continue; } // stay untouchable until clear of everyone
    const sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), sb = Math.sin(b.yaw), cb = Math.cos(b.yaw);
    // separating axes: each car's side (cos, -sin) and forward (sin, cos)
    const cc = Math.abs(ca * cb + sa * sb), sc = Math.abs(sa * cb - ca * sb);
    let best = 1e9, nx = 0, nz = 0, sep = false;
    for (let ax = 0; ax < 4 && !sep; ax++) {
      const own = ax < 2, S = own ? sa : sb, C = own ? ca : cb, side = (ax & 1) === 0, ex = side ? C : S, ez = side ? -S : C;
      const d = dx * ex + dz * ez, o = Math.abs(d), reach = side ? HW + HW * cc + HL * sc : HL + HL * cc + HW * sc, pen = reach - o;
      if (pen <= 0) { sep = true; break; }
      if (pen < best - 1e-4) { best = pen; const q = d < 0 ? -1 : 1; nx = ex * q; nz = ez * q; } // from a to b
    }
    if (sep) continue;
    // contact point: mean of the corners of each box lying inside the other
    let px = 0, pz = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      cornerOf(a, k, sa, ca); let ux = corner[0] - b.pos.x, uz = corner[1] - b.pos.z; if (Math.abs(ux * cb - uz * sb) < HW + 0.03 && Math.abs(ux * sb + uz * cb) < HL + 0.03) { px += corner[0]; pz += corner[1]; n++; }
      cornerOf(b, k, sb, cb); ux = corner[0] - a.pos.x; uz = corner[1] - a.pos.z; if (Math.abs(ux * ca - uz * sa) < HW + 0.03 && Math.abs(ux * sa + uz * ca) < HL + 0.03) { px += corner[0]; pz += corner[1]; n++; }
    }
    if (n) { px /= n; pz /= n; } else { px = (a.pos.x + b.pos.x) / 2; pz = (a.pos.z + b.pos.z) / 2; }
    const A = a.body, B = b.body, rax = px - A.x, raz = pz - A.z, rbx = px - B.x, rbz = pz - B.z;
    const vx = B.vx + B.wy * rbz - A.vx - A.wy * raz, vz = B.vz - B.wy * rbx - A.vz + A.wy * rax, vn = vx * nx + vz * nz;
    const c = Math.max(0, best - 0.01) * 0.5; A.x -= nx * c; A.z -= nz * c; a.pos.x -= nx * c; a.pos.z -= nz * c; B.x += nx * c; B.z += nz * c; b.pos.x += nx * c; b.pos.z += nz * c;
    if (vn < 0) {
      // extra yaw inertia: suspension arms and tyres absorb part of the twist
      const IY = 1 / (P.Iy * 2.2), ra = raz * nx - rax * nz, rb = rbz * nx - rbx * nz, kn = 2 * IM + (ra * ra + rb * rb) * IY, jn = -(1 + (vn < -4 ? 0.12 : 0)) * vn / kn;
      const tx = -nz, tz = nx, vt = vx * tx + vz * tz, ta = raz * tx - rax * tz, tb = rbz * tx - rbx * tz, kt = 2 * IM + (ta * ta + tb * tb) * IY, jt = clamp(-vt / kt, -0.18 * jn, 0.18 * jn);
      const ix = nx * jn + tx * jt, iz = nz * jn + tz * jt;
      A.vx -= ix * IM; A.vz -= iz * IM; A.wy -= (raz * ix - rax * iz) * IY; B.vx += ix * IM; B.vz += iz * IM; B.wy += (rbz * ix - rbx * iz) * IY;
      const hit = -vn;
      if (hit > 0.35) {
        const s = clamp(hit / 14, 0.04, 1), y = (a.pos.y + b.pos.y) / 2 + 0.35;
        addImpact(a, px, y, pz, -nx, 0, -nz, s, 'car', b, hit); addImpact(b, px, y, pz, nx, 0, nz, s, 'car', a, hit);
        if (hit > 1) { a.lastHit = { time: a.clock, strength: hit, kind: 'car', other: b.id }; b.lastHit = { time: b.clock, strength: hit, kind: 'car', other: a.id }; }
        if (hit > 2) { a.damage = Math.min(1, a.damage + (hit - 2) * 0.007); b.damage = Math.min(1, b.damage + (hit - 2) * 0.007); }
      }
    }
  }
}

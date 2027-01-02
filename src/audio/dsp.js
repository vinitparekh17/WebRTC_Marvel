// Car voice DSP: turbo-hybrid V6 plus tyres, kerbs, wind and scrapes. Pure sample maths with no Web Audio types.
// This file is used twice: imported normally by the ScriptProcessor fallback and tests, and loaded as raw text into the AudioWorklet.
// Keep it self-contained: no imports, and `export` only at the start of a line.
export const PARAMS = ['rpm', 'throttle', 'gear', 'speed', 'boost', 'harvest', 'pop', 'slip', 'lock', 'road', 'wind', 'kerb', 'grass', 'gravel', 'scrape', 'floor', 'doppler', 'tone', 'stones'];
export const DEFAULTS = { rpm: 4000, gear: 1, doppler: 1, tone: 1, stones: 1 }; // tone, stones: how much of the synthesised squeal and gravel is left beneath the recordings

const TAU = Math.PI * 2;
// 90 degree V6 on three shared crankpins fires unevenly: 90/150 degrees. That puts energy on the 1.5th engine order and gives the V6 its growl.
const FIRE = [0, 90 / 720, 240 / 720, 330 / 720, 480 / 720, 570 / 720], BANK = [0, 1, 0, 1, 0, 1];
class SVF { // topology-preserving state variable filter
  constructor() { this.a = 0; this.b = 0; this.g = 0.1; this.k = 1; this.d = 1; this.lp = this.bp = this.hp = 0; }
  set(f, q, fs) { this.g = Math.tan(Math.PI * Math.min(f / fs, 0.45)); this.k = 1 / q; this.d = 1 / (1 + this.g * (this.g + this.k)); return this; }
  run(x) { const v3 = x - this.b, bp = this.d * (this.a + this.g * v3), lp = this.b + this.g * bp; this.a = 2 * bp - this.a; this.b = 2 * lp - this.b; this.bp = bp; this.lp = lp; this.hp = x - this.k * bp - lp; return bp; }
}
class Pipe { // delay with damped, inverted reflection
  constructor(sec, fs, fb, damp) { this.n = Math.max(2, Math.round(sec * fs)); this.b = new Float32Array(this.n); this.i = 0; this.fb = fb; this.d = damp; this.z = 0; }
  run(x) { const o = this.b[this.i]; this.z += (o - this.z) * this.d; this.b[this.i] = x - this.z * this.fb; if (++this.i >= this.n) this.i = 0; return o; }
}

export class CarVoiceDSP {
  constructor(fs, seed = 1) {
    this.fs = fs; this.os = fs * 2; this.r = (seed * 2654435761) >>> 0 || 1; const o = this.os;
    this.p = {}; for (const k of PARAMS) this.p[k] = DEFAULTS[k] || 0; this.s = { ...this.p }; // targets, smoothed
    this.phase = this.rnd(); this.rpm = this.p.rpm; this.gear = 0; this.cutT = 0; this.blipT = 0; this.thumpT = 1; this.popSeen = 0; this.popE = 0; this.crackE = 0; this.turbo = 0.3; this.dumpE = 0;
    this.imp = [0, 0]; this.l1 = [0, 0]; this.l2 = [0, 0];
    const v = 1 + (this.rnd() - 0.5) * 0.05; // tiny build differences between cars, so a pack does not phase together
    this.prim = [new Pipe(0.00118 * v, o, 0.42, 0.5), new Pipe(0.00131 * v, o, 0.42, 0.5)]; this.tail = [new Pipe(0.0031 * v, o, 0.46, 0.34), new Pipe(0.00318 * v, o, 0.46, 0.34)];
    const F = [[240, 1.1], [610, 1.6], [1180, 2.2], [2450, 2.2], [4300, 1.8]]; this.fm = [0, 1].map((c) => F.map(([f, q], i) => new SVF().set(f * v * (1 + (c - 0.5) * 0.03 * i), q, o))); this.fg = [1.9, 1.05, 0.72, 0.42, 0.2];
    this.dc = [0, 0]; this.dcx = [0, 0]; this.aa = [new SVF().set(17000, 0.6, o), new SVF().set(17000, 0.6, o)]; this.air = new SVF().set(3200, 0.8, o); this.ph = new Float64Array(12); this.whLp = 0;
    this.tq = [new SVF(), new SVF(), new SVF()]; this.scrub = new SVF(); this.roar = new SVF(); this.wnd = new SVF(); this.wnd2 = new SVF().set(2600, 0.7, fs); this.kb = [new SVF().set(78, 3, fs), new SVF().set(171, 4, fs), new SVF().set(430, 3, fs)]; this.gv = new SVF().set(2600, 1.1, fs); this.gv2 = new SVF().set(5200, 1.4, fs); this.gr = new SVF().set(210, 0.8, fs); this.rat = new SVF().set(1500, 2.5, fs);
    this.sc = [1130, 1870, 2960, 4210, 6350].map((f, i) => new SVF().set(f * v, 9 + i * 2, fs)); this.fl = [780, 1640, 3150].map((f) => new SVF().set(f * v, 4, fs));
    this.jit = 0; this.wob = 0; this.ks = 1; this.jit2 = 0; this.gust = 0; this.kph = 0; this.bump = 0; this.grit = 0; this.stick = 0;
  }
  rnd() { let r = this.r; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; this.r = r >>> 0; return this.r / 4294967296; }
  /** Fill engine left/right and chassis buffers with n samples. */
  process(L, R, C, n) {
    const { fs, os, p, s } = this, kf = 1 - Math.exp(-1 / (fs * 0.012)), rk = 1 - Math.exp(-1 / (fs * 0.006));
    if (p.gear !== this.gear) { if (this.gear > 0 && p.gear > this.gear) { this.cutT = 0.042; this.thumpT = -0.042; } else if (this.gear > 1 && p.gear < this.gear && p.gear > 0) this.blipT = 0.11; this.gear = p.gear; }
    if (p.pop !== this.popSeen) { if (p.pop > this.popSeen) this.popE = 1; this.popSeen = p.pop; }
    const target = p.throttle * Math.min(1, 0.35 + s.rpm / 11000); const tk = 1 - Math.exp(-n / fs / (target > this.turbo ? 0.28 : 0.6)); if (this.turbo > 0.55 && p.throttle < 0.2 && this.dumpE < 0.05) this.dumpE = 0.6; this.turbo += (Math.max(0.16, target) - this.turbo) * tk; // the MGU-H never lets the shaft stop
    const speed = p.speed; this.roar.set(140 + speed * 4, 0.7, fs); this.wnd.set(260 + speed * 9, 0.6, fs); this.scrub.set(520 + 260 * s.slip, 0.9, fs);
    const engOn = p.rpm > 200;
    for (let i = 0; i < n; i++) {
      // parameter smoothing
      s.throttle += (p.throttle - s.throttle) * kf; s.slip += (p.slip - s.slip) * kf * 0.5; s.lock += (p.lock - s.lock) * kf; s.road += (p.road - s.road) * kf; s.wind += (p.wind - s.wind) * kf * 0.3; s.kerb += (p.kerb - s.kerb) * kf; s.grass += (p.grass - s.grass) * kf; s.gravel += (p.gravel - s.gravel) * kf; s.scrape += (p.scrape - s.scrape) * kf; s.floor += (p.floor - s.floor) * kf; s.boost += (p.boost - s.boost) * kf; s.harvest += (p.harvest - s.harvest) * kf * 0.5; s.doppler += (p.doppler - s.doppler) * kf; s.speed += (p.speed - s.speed) * kf;
      this.rpm += (p.rpm - this.rpm) * rk; s.rpm = this.rpm; const rpm = this.rpm * s.doppler, white = this.rnd() * 2 - 1;
      let el = 0, er = 0;
      if (engOn) {
        if (this.cutT > 0) this.cutT -= 1 / fs; if (this.blipT > 0) this.blipT -= 1 / fs; this.thumpT += 1 / fs;
        let th = s.throttle; if (this.blipT > 0) th = Math.max(th, 0.75); const cut = this.cutT > 0 ? 0.05 : 1, revs = Math.min(1.1, this.rpm / 12000), load = Math.min(1, th * (0.55 + 0.45 * revs));
        const amp = cut * (0.34 + 0.12 * revs + 0.72 * load), over = th < 0.12 && this.rpm > 5200 ? (this.rpm - 5200) / 7000 : 0, bright = 1 - Math.exp(-TAU * (650 + 2900 * load + 1500 * revs) / os), inc = rpm * (1 + (this.wob += (white * 0.02 - this.wob) * 0.004) * 5) / 120 / os; // combustion never holds a perfectly even speed
        this.popE *= 1 - 95 / fs; this.crackE *= 1 - 260 / fs;
        for (let k = 0; k < 2; k++) { // two times oversampled exhaust
          const a = this.phase; let b = a + inc; this.imp[0] = this.imp[1] = this.n0 || 0; const c0 = this.car0 || 0, c1 = this.car1 || 0; this.imp[0] = c0; this.imp[1] = c1; this.car0 = this.car1 = 0;
          for (let c = 0; c < 6; c++) {
            const f = FIRE[c], x = f > a ? f : f + 1; if (x > a && x <= b) {
              let A = amp * (1 + (this.rnd() - 0.5) * (0.24 + 0.5 * (1 - load) * (1 - revs))) * (c === 2 ? 0.93 : 1);
              if (over > 0) { const q = this.rnd(); if (q < 0.1 + 0.12 * over) { A += 1.0 + 2.2 * this.rnd() * over; this.crackE = Math.max(this.crackE, 0.4 + 0.5 * this.rnd()); } else if (q < 0.4) A *= 0.3; }
              if (this.popE > 0.35 && this.rnd() < 0.6) A += 2.6 * this.popE;
              A *= 7 / Math.sqrt(0.4 + revs * 1.6); const u = (x - a) / inc, B = BANK[c]; this.imp[B] += A * (1 - u + 0.0) ; if (B) this.car1 += A * u; else this.car0 += A * u; // sub-sample placement: this sample and the next
            }
          }
          if (b >= 1) b -= 1; this.phase = b;
          const hiss = this.air.run(white) * (0.62 * load * (0.5 + 0.5 * revs) + 0.05 + this.crackE * 0.9 + this.popE * 1.5);
          for (let c = 0; c < 2; c++) {
            let x = this.imp[c]; this.l1[c] += (x - this.l1[c]) * bright; this.l2[c] += (this.l1[c] - this.l2[c]) * bright; const pulse = this.l2[c]; x = pulse * (1 + hiss * 1.1) + hiss * 0.06;
            const y = this.prim[c].run(x) * 0.8 + x * 0.35, z = this.tail[c].run(y + this.prim[1 - c].z * 0.18) * 0.85 + y * 0.3; let f = z * 0.24; const F = this.fm[c], G = this.fg;
            for (let j = 0; j < 5; j++) f += F[j].run(z) * G[j] * (j > 2 ? 0.55 + 0.75 * load : 1);
            const w = f * (0.62 + 0.5 * load), sat = w / Math.sqrt(1 + w * w * 0.75), dc = sat - this.dcx[c] + 0.9975 * this.dc[c]; this.dcx[c] = sat; this.dc[c] = dc; this.aa[c].run(dc); if (k) { if (c) er = this.aa[c].lp; else el = this.aa[c].lp; }
          }
        }
        // rotating machinery: turbine shaft, compressor hiss, gear train, MGU-K
        const P = this.ph, w = TAU / fs, rps = rpm / 60, tb = this.turbo; this.jit += (white - this.jit) * 0.002;
        P[0] += w * (620 + 1500 * tb) * s.doppler * (1 + this.jit * 0.35); P[1] += w * (620 + 1500 * tb) * 2.71 * s.doppler; P[2] += w * rps * 13.5; P[3] += w * rps * 27.02; P[4] += w * rps * 8.33 * (s.harvest > s.boost ? 0.98 : 1); P[5] += w * rps * 25; P[6] += w * (s.speed * 21 * s.doppler + 20);
        for (let j = 0; j < 7; j++) if (P[j] > TAU) P[j] -= TAU;
        this.dumpE *= 1 - 9 / fs; const tw = tb * tb * (0.6 + 0.4 * s.throttle), crank = Math.sin(this.phase * TAU * 2), k = Math.max(s.boost, s.harvest * 0.8);
        const whine = (Math.sin(P[0]) + 0.13 * Math.sin(P[1])) * 0.03 * tw + (Math.sin(P[2]) + 0.4 * Math.sin(P[3])) * (0.009 + 0.012 * revs) * (1 + 0.5 * crank) + (Math.sin(P[4]) * 0.6 + Math.sin(P[5]) * 0.22) * 0.05 * k * (0.4 + 0.6 * revs) + Math.sin(P[6]) * 0.012 * Math.min(1, s.speed / 40);
        this.whLp += (white - this.whLp) * 0.35; const breath = (white - this.whLp) * (0.014 * tw + 0.05 * this.dumpE * this.dumpE);
        el += whine + breath; er += whine * 0.92 - breath;
        if (this.thumpT > 0 && this.thumpT < 0.09) { const t = this.thumpT, e = Math.sin(TAU * (96 - 380 * t) * t) * Math.exp(-t * 45) * Math.min(1, t * 400) * 0.17 * s.throttle; el += e; er += e; } // drivetrain taking up the torque again
      }
      L[i] = el * 0.62; R[i] = er * 0.62;

      // ---- chassis
      const n2 = this.rnd() * 2 - 1, P = this.ph, sp = s.speed; let c = 0; this.jit2 += (n2 - this.jit2) * 0.0012; this.gust += (n2 - this.gust) * 0.00012;
      if (s.slip > 0.004 || s.lock > 0.004) {
        const q = Math.min(1, s.slip), lk = Math.min(1, s.lock), f0 = (430 + 300 * q + 420 * lk) * (1 + this.jit2 * 1.6) * s.doppler; P[7] += TAU * f0 / fs; P[8] += TAU * f0 * 1.496 * (1 - this.jit2) / fs; if (P[7] > TAU) P[7] -= TAU; if (P[8] > TAU) P[8] -= TAU;
        this.stick += (Math.abs(n2) - this.stick) * 0.01; const am = 0.45 + 1.1 * this.stick, saw = Math.sin(P[7] + 1.3 * Math.sin(P[7])) , sq = Math.sin(P[8] + 0.8 * Math.sin(P[7]));
        const loud = Math.pow(q, 1.4) * 0.5 + lk * 0.6; this.scrub.run(n2); c += this.scrub.bp * (0.55 * Math.sqrt(q) + 0.5 * lk) * am + (saw * 0.2 + sq * 0.12) * loud * am * p.tone;
      }
      if (s.road > 0.003) { this.roar.run(n2); c += this.roar.lp * s.road * 0.42; }
      if (s.wind > 0.003) { this.wnd.run(white); this.wnd2.run(n2); c += (this.wnd.bp * 0.5 + this.wnd2.bp * 0.1) * s.wind * (1 + this.gust * 18); }
      if (s.kerb > 0.004) { this.kph += sp / 0.42 / fs * s.doppler; let x = 0; if (this.kph >= this.ks) { this.kph -= this.ks; this.ks = 0.82 + 0.36 * this.rnd(); x = 9 * (0.45 + 1.1 * this.rnd() * this.rnd() + 0.25); } x *= s.kerb * 0.8; const K = this.kb; c += K[0].run(x) * 1.5 + K[1].run(x) * 0.95 + K[2].run(x) * 0.34 + this.rat.run(x * 0.5) * 0.25; }
      if (s.gravel > 0.004) { const x = this.rnd() < Math.min(0.12, 0.006 + sp * 0.0013) ? (this.rnd() * 2 - 1) * 5 : 0; c += (this.gv.run(x) * 0.6 + this.gv2.run(x) * 0.35 + this.gr.run(n2 + x * 0.6) * 0.85) * s.gravel * 0.55 * p.stones; }
      if (s.grass > 0.004) { this.bump += (n2 - this.bump) * 0.0016; this.gr.run(n2); c += (this.gr.lp * 0.8 + this.wnd2.run(white) * 0.13) * s.grass * (0.6 + Math.abs(this.bump) * 16); }
      if (s.scrape > 0.004) { this.grit += (Math.abs(white) - this.grit) * 0.03; const x = n2 * (this.grit * this.grit * 3.2); let y = 0; for (let j = 0; j < 5; j++) y += this.sc[j].run(x) * (1 - j * 0.13); c += y * s.scrape * 0.3; }
      if (s.floor > 0.004) { const x = n2 * (this.rnd() < 0.3 ? 1.6 : 0.35); c += (this.fl[0].run(x) * 0.6 + this.fl[1].run(x) * 0.5 + this.fl[2].run(x) * 0.36) * s.floor * 0.45; }
      C[i] = c / Math.sqrt(1 + c * c * 0.6);
    }
  }
}

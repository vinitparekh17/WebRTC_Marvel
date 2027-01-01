// Compact binary packets shared by the phone and the game. Pure functions, usable from Node.
// Input travels over an unreliable channel, so every press is an 8-bit running counter: a lost packet never loses a press.
export const COUNTERS = ['gearUp', 'gearDown', 'drs', 'boost', 'camera', 'pause', 'auto', 'up', 'down', 'left', 'right', 'ok', 'back', 'stream', 'laneL', 'laneR'];
// gas, easy and help say which driver aids the phone asks for; reset is the hold-to-reset button.
export const HELD = { boost: 1, look: 2, drs: 4, reset: 8, gas: 16, easy: 32, help: 64 };
export const INPUT_SIZE = 15 + COUNTERS.length, TELEMETRY_SIZE = 44, STALE_MS = 250;
const IN = 0x49, TM = 0x54;
const clamp = (v, a, b) => (v > a ? (v < b ? v : b) : a); // NaN becomes a
const unit = (v) => Math.round(clamp(v, 0, 1) * 255), newer = (a, b) => { const d = (a - b) & 0xffff; return d !== 0 && d < 0x8000; };
export { newer };

/** p: {seq, time, rtt, steer -1..1, throttle, brake 0..1, held, frames (running count of video frames shown), counts: Uint8Array(COUNTERS)} */
export function encodeInput(p, buf = new ArrayBuffer(INPUT_SIZE)) {
  const v = new DataView(buf); v.setUint8(0, IN); v.setUint8(1, p.held); v.setUint16(2, p.seq & 0xffff); v.setUint32(4, p.time >>> 0);
  v.setInt16(8, Math.round(clamp(p.steer, -1, 1) * 32767)); v.setUint8(10, Math.round(clamp(p.throttle, 0, 1) * 255)); v.setUint8(11, Math.round(clamp(p.brake, 0, 1) * 255)); v.setUint16(12, clamp(p.rtt, 0, 65535));
  v.setUint8(14, p.frames & 0xff); for (let i = 0; i < COUNTERS.length; i++) v.setUint8(15 + i, p.counts[i]);
  return buf;
}
export function decodeInput(buf, off = 0, out = { counts: new Uint8Array(COUNTERS.length) }) {
  if (buf.byteLength - off !== INPUT_SIZE) return null; const v = new DataView(buf, off); if (v.getUint8(0) !== IN) return null;
  out.held = v.getUint8(1); out.seq = v.getUint16(2); out.time = v.getUint32(4); out.steer = clamp(v.getInt16(8) / 32767, -1, 1); out.throttle = v.getUint8(10) / 255; out.brake = v.getUint8(11) / 255; out.rtt = v.getUint16(12);
  out.frames = v.getUint8(14); for (let i = 0; i < COUNTERS.length; i++) out.counts[i] = v.getUint8(15 + i);
  return out;
}
export const MODE = { menu: 0, race: 1, paused: 2, wait: 3 };
export const FLAG = { drsAvail: 1, drsOpen: 2, boost: 4, auto: 8, yellow: 16, wrongWay: 32, finished: 64, mph: 128 };
/** Second flag byte: display mode and driver help. */
export const VIEW = { individual: 1, streaming: 2, picture: 4, lift: 8, stuck: 16, damaged: 32, duo: 64 };
export function encodeTelemetry(t, buf = new ArrayBuffer(TELEMETRY_SIZE)) {
  const v = new DataView(buf); v.setUint8(0, TM); v.setUint8(1, t.mode); v.setUint16(2, t.seq & 0xffff); v.setUint32(4, t.echo >>> 0); v.setUint8(8, clamp(t.hold, 0, 255)); v.setInt8(9, t.gear); v.setUint16(10, clamp(t.speed, 0, 65535)); v.setUint8(12, clamp(t.revs, 0, 1) * 255);
  v.setUint8(13, t.position); v.setUint8(14, t.total); v.setUint8(15, t.lap); v.setUint8(16, t.laps); v.setUint8(17, t.flags); v.setUint8(18, clamp(t.ers, 0, 1) * 255); v.setUint8(19, t.lights); v.setUint8(20, unit(t.kerb)); v.setUint8(21, t.hit); v.setUint32(22, clamp(t.lastLap * 1000, 0, 4e9)); v.setInt32(26, clamp(t.gap * 1000, -2e9, 2e9)); v.setUint8(30, t.view); v.setInt8(31, t.lane);
  v.setUint8(32, unit(t.hitLevel)); v.setInt8(33, clamp(t.hitSide, -1, 1) * 127); v.setUint8(34, unit(t.scrape)); v.setUint8(35, unit(t.gravel)); v.setUint8(36, unit(t.grass)); v.setUint8(37, unit(t.lock)); v.setUint8(38, unit(t.spin)); v.setUint8(39, unit(t.slow)); v.setUint8(40, unit(t.push)); v.setUint8(41, t.shifts); v.setInt8(42, t.shiftDir); v.setUint8(43, clamp(t.cool, 0, 25) * 10);
  return buf;
}
export function decodeTelemetry(buf, off = 0, t = {}) {
  if (buf.byteLength - off !== TELEMETRY_SIZE) return null; const v = new DataView(buf, off); if (v.getUint8(0) !== TM) return null;
  t.mode = v.getUint8(1); t.seq = v.getUint16(2); t.echo = v.getUint32(4); t.hold = v.getUint8(8); t.gear = v.getInt8(9); t.speed = v.getUint16(10); t.revs = v.getUint8(12) / 255; t.position = v.getUint8(13); t.total = v.getUint8(14); t.lap = v.getUint8(15); t.laps = v.getUint8(16); t.flags = v.getUint8(17); t.ers = v.getUint8(18) / 255; t.lights = v.getUint8(19); t.kerb = v.getUint8(20) / 255; t.hit = v.getUint8(21); t.lastLap = v.getUint32(22) / 1000; t.gap = v.getInt32(26) / 1000; t.view = v.getUint8(30); t.lane = v.getInt8(31);
  t.hitLevel = v.getUint8(32) / 255; t.hitSide = v.getInt8(33) / 127; t.scrape = v.getUint8(34) / 255; t.gravel = v.getUint8(35) / 255; t.grass = v.getUint8(36) / 255; t.lock = v.getUint8(37) / 255; t.spin = v.getUint8(38) / 255; t.slow = v.getUint8(39) / 255; t.push = v.getUint8(40) / 255; t.shifts = v.getUint8(41); t.shiftDir = v.getInt8(42); t.cool = v.getUint8(43) / 10;
  return t;
}

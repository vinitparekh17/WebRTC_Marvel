// Room and signalling logic for Halcyon GP. Everything that arrives here is untrusted: sizes, shapes and rates are checked,
// and only rebuilt (never forwarded verbatim) JSON objects reach another client.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

export const LIMITS = {
  seats: 2, rooms: 64, sockets: 256, socketsPerIp: 16, payload: 16 * 1024, binary: 64, sdp: 12 * 1024, message: 1024,
  joinFailsPerIp: 10, joinFailsTotal: 120, failWindow: 60_000, hostGrace: 60_000, seatGrace: 10 * 60_000, seatSteal: 15_000,
  heartbeat: 5_000, helloTimeout: 8_000, jsonRate: 40, binaryRate: 160,
};
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 symbols without I, O, 0, 1: six of them give 30 bits
const CODE = /^[A-HJ-NP-Z2-9]{6}$/, SECRET = /^[A-Za-z0-9_-]{22}$/;
const secret = () => randomBytes(16).toString('base64url');
const same = (a, b) => typeof a === 'string' && SECRET.test(a) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const bucket = (rate, burst = rate * 2) => { let n = burst, t = Date.now(); return () => { const now = Date.now(); n = Math.min(burst, n + ((now - t) / 1000) * rate); t = now; if (n < 1) return false; n--; return true; }; };
const str = (v, max) => typeof v === 'string' && v.length <= max;

/** Rebuild a WebRTC signalling message from known fields only. Returns null when it is not one. */
export function cleanSignal(d) {
  if (!d || typeof d !== 'object') return null;
  if (d.sdp) return (d.sdp.type === 'offer' || d.sdp.type === 'answer') && str(d.sdp.sdp, LIMITS.sdp) ? { sdp: { type: d.sdp.type, sdp: d.sdp.sdp } } : null;
  if (d.ice) { const { candidate, sdpMid, sdpMLineIndex } = d.ice; if (!str(candidate, 512) || !(sdpMid == null || str(sdpMid, 16)) || !(sdpMLineIndex == null || (Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex < 8))) return null; return { ice: { candidate, sdpMid: sdpMid ?? null, sdpMLineIndex: sdpMLineIndex ?? null } }; }
  return null;
}
/** Small flat application message: short primitive values only. */
export function cleanMessage(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out = {}; let n = 0;
  for (const [k, v] of Object.entries(d)) { if (++n > 16 || !/^[a-zA-Z]{1,16}$/.test(k)) return null; if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || str(v, 120)) out[k] = v; else return null; }
  return out;
}
const qrOf = (text) => { const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, bits = Buffer.alloc(Math.ceil(m.data.length / 8)); m.data.forEach((v, i) => { if (v) bits[i >> 3] |= 128 >> (i & 7); }); return { size: m.size, bits: bits.toString('base64') }; };

export function createRooms({ padUrls, originAllowed, secure = () => false }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.payload, perMessageDeflate: false, clientTracking: true });
  const rooms = new Map(), perIp = new Map(), fails = new Map(); let failTotal = 0;
  const send = (ws, o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
  const sweep = setInterval(() => { fails.clear(); failTotal = 0; }, LIMITS.failWindow); sweep.unref?.();
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, LIMITS.heartbeat); beat.unref?.();

  const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 6; i++) c += ALPHABET[randomInt(32)]; if (!rooms.has(c)) return c; } };
  const links = (code, safe) => padUrls(code, safe).map((url) => ({ url, qr: qrOf(url) }));
  const closeRoom = (room, why) => { clearTimeout(room.timer); rooms.delete(room.code); for (const s of room.seats) if (s?.ws) { send(s.ws, { t: 'error', e: why }); s.ws.close(1000); } };
  const seatList = (room) => room.seats.map((s) => (s ? (s.ws ? 'on' : 'lost') : 'free'));

  function host(ws, m) {
    let room = m.resume && CODE.test(m.resume.code || '') ? rooms.get(m.resume.code) : null;
    if (room && !same(m.resume.secret, room.secret)) room = null;
    if (room) { clearTimeout(room.timer); if (room.host && room.host !== ws) { room.host.ctx.room = null; send(room.host, { t: 'error', e: 'replaced' }); room.host.close(1000); } }
    else {
      if (rooms.size >= LIMITS.rooms) return send(ws, { t: 'error', e: 'busy' });
      room = { code: newCode(), secret: secret(), seats: Array(LIMITS.seats).fill(null), host: null, timer: null }; rooms.set(room.code, room);
    }
    room.host = ws; ws.ctx.role = 'host'; ws.ctx.room = room;
    send(ws, { t: 'room', code: room.code, secret: room.secret, secure: secure(), pads: links(room.code), plain: links(room.code, false), seats: seatList(room) });
    room.seats.forEach((s) => send(s?.ws, { t: 'host', on: true }));
  }
  function join(ws, m) {
    const ip = ws.ctx.ip, bad = fails.get(ip) || 0;
    if (bad >= LIMITS.joinFailsPerIp || failTotal >= LIMITS.joinFailsTotal) return send(ws, { t: 'error', e: 'slow-down' });
    const code = str(m.code, 16) ? m.code.toUpperCase() : '', room = CODE.test(code) ? rooms.get(code) : null;
    if (!room) { fails.set(ip, bad + 1); failTotal++; return send(ws, { t: 'error', e: 'no-room' }); }
    const now = Date.now(); let i = room.seats.findIndex((s) => s && same(m.resume, s.secret)); const resumed = i >= 0;
    if (i < 0) i = room.seats.findIndex((s) => !s);
    if (i < 0) i = room.seats.findIndex((s) => !s.ws && now - s.lostAt > LIMITS.seatSteal);
    if (i < 0) return send(ws, { t: 'error', e: 'full' });
    if (resumed) { const old = room.seats[i]; clearTimeout(old.timer); if (old.ws && old.ws !== ws) { old.ws.ctx.room = null; send(old.ws, { t: 'error', e: 'replaced' }); old.ws.close(1000); } old.ws = ws; }
    else { if (room.seats[i]) clearTimeout(room.seats[i].timer); room.seats[i] = { secret: secret(), ws, lostAt: 0, timer: null }; }
    ws.ctx.role = 'pad'; ws.ctx.room = room; ws.ctx.seat = i;
    send(ws, { t: 'joined', seat: i, secret: room.seats[i].secret, host: !!room.host });
    send(room.host, { t: 'seat', seat: i, state: 'on', resumed });
  }
  function drop(ws) {
    const { room, role, seat } = ws.ctx; if (!room) return; ws.ctx.room = null;
    if (role === 'host' && room.host === ws) { room.host = null; room.seats.forEach((s) => send(s?.ws, { t: 'host', on: false })); room.timer = setTimeout(() => closeRoom(room, 'host-gone'), LIMITS.hostGrace); room.timer.unref?.(); }
    if (role === 'pad' && room.seats[seat]?.ws === ws) { const s = room.seats[seat]; s.ws = null; s.lostAt = Date.now(); send(room.host, { t: 'seat', seat, state: 'lost' }); s.timer = setTimeout(() => { if (room.seats[seat] === s && !s.ws) { room.seats[seat] = null; send(room.host, { t: 'seat', seat, state: 'free' }); } }, LIMITS.seatGrace); s.timer.unref?.(); }
  }
  const free = (room, seat) => { const s = room.seats[seat]; if (!s) return; clearTimeout(s.timer); room.seats[seat] = null; if (s.ws) { s.ws.ctx.room = null; send(s.ws, { t: 'error', e: 'removed' }); s.ws.close(1000); } send(room.host, { t: 'seat', seat, state: 'free' }); };

  function onJson(ws, m) {
    const c = ws.ctx, room = c.room;
    if (m.t === 'host' && !c.role) return host(ws, m);
    if (m.t === 'join' && c.role !== 'host' && !room) return join(ws, m);
    if (!room) return;
    if (m.t === 'bye' && c.role === 'pad') return free(room, c.seat);
    if (c.role === 'host') {
      if (m.seat !== 0 && m.seat !== 1) return; const to = room.seats[m.seat]?.ws;
      if (m.t === 'kick') return free(room, m.seat);
      if (m.t === 'sig') { const d = cleanSignal(m.d); if (d) send(to, { t: 'sig', d }); } else if (m.t === 'msg') { const d = cleanMessage(m.d); if (d) send(to, { t: 'msg', d }); }
    } else if (m.t === 'sig') { const d = cleanSignal(m.d); if (d) send(room.host, { t: 'sig', seat: c.seat, d }); }
    else if (m.t === 'msg') { const d = cleanMessage(m.d); if (d) send(room.host, { t: 'msg', seat: c.seat, d }); }
  }
  function onBinary(ws, b) { // relay fallback. pad -> host: [seat, ...packet]; host -> pad: [seat, ...packet] with the seat stripped
    const c = ws.ctx, room = c.room; if (!room || b.length < 2 || b.length > LIMITS.binary) return;
    if (c.role === 'pad') { if (room.host?.readyState === 1 && room.host.bufferedAmount < 65536) room.host.send(Buffer.concat([Buffer.from([c.seat]), b])); }
    else { const to = room.seats[b[0]]?.ws; if (to?.readyState === 1 && to.bufferedAmount < 65536) to.send(b.subarray(1)); }
  }
  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress || '?', json = bucket(LIMITS.jsonRate, 120), bin = bucket(LIMITS.binaryRate); let abuse = 0;
    ws.ctx = { ip, role: null, room: null, seat: -1 }; ws.alive = true; perIp.set(ip, (perIp.get(ip) || 0) + 1);
    const hello = setTimeout(() => { if (!ws.ctx.role) ws.close(1008, 'no hello'); }, LIMITS.helloTimeout); hello.unref?.();
    ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
    ws.on('close', () => { clearTimeout(hello); const n = perIp.get(ip) - 1; if (n) perIp.set(ip, n); else perIp.delete(ip); drop(ws); });
    ws.on('message', (data, isBinary) => {
      ws.alive = true;
      if (!(isBinary ? bin() : json())) { if (++abuse > 400) ws.close(1008, 'rate'); return; }
      if (isBinary) return onBinary(ws, data);
      let m; try { m = JSON.parse(data.toString('utf8')); } catch { return ws.close(1007, 'json'); }
      if (m && typeof m === 'object' && typeof m.t === 'string') onJson(ws, m);
    });
  });
  return {
    rooms, wss,
    upgrade(req, socket, head) {
      const ip = req.socket.remoteAddress || '?';
      if (!originAllowed(req) || wss.clients.size >= LIMITS.sockets || (perIp.get(ip) || 0) >= LIMITS.socketsPerIp) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    close() { clearInterval(sweep); clearInterval(beat); for (const r of [...rooms.values()]) closeRoom(r, 'host-gone'); for (const ws of wss.clients) ws.terminate(); wss.close(); },
  };
}

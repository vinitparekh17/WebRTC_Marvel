// Host side of the phone link: signalling, one RTCPeerConnection per seat, relay fallback, stale-packet safety.
import { hastenStart } from './video.js';
import { COUNTERS, INPUT_SIZE, TELEMETRY_SIZE, STALE_MS, decodeInput, encodeTelemetry, newer } from './protocol.js';

export const SEAT_COLORS = ['#ff7a3d', '#35c6d6'];
const KEY = 'hgp.room', PRESETS = ['easy', 'tilt', 'touch', 'pro'], noVideo = () => ({ sender: null, feed: null, picture: false, seen: -1, at: 0, ok: 0, sent: 0, since: 0, cool: 0, fails: 0, encode: 0, stat: null, out: null });
export function createPhones({ onPress, onChange }) {
  const seats = [0, 1].map((i) => ({ index: i, state: 'free', color: SEAT_COLORS[i], link: 'none', rtt: 0, last: -1e9, seq: -1, held: 0, steer: 0, throttle: 0, brake: 0, tilt: false, help: false, preset: '', screen: [0, 0], frames: 0, video: noVideo(), pc: null, dc: null, ice: [], base: null, packets: 0, via: { rtc: 0, relay: 0 }, buf: new ArrayBuffer(TELEMETRY_SIZE) }));
  const api = { seats, room: null, status: 'connecting', restart: connect, fresh: (s) => s.state === 'on' && performance.now() - s.last < STALE_MS, sendTelemetry, sendInfo, kick: (i) => send({ t: 'kick', seat: i }) };
  let ws = null, retry = 0, timer = 0;
  const scratch = { counts: new Uint8Array(COUNTERS.length) };
  const send = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
  const changed = () => onChange?.();

  function packet(seat, buf, off, via) {
    const p = decodeInput(buf, off, scratch); if (!p) return;
    if (seat.seq >= 0 && !newer(p.seq, seat.seq) && performance.now() - seat.last < 1000) return; // late or duplicated
    seat.seq = p.seq; seat.last = performance.now(); seat.packets++; seat.via[via]++; seat.echo = p.time; seat.echoAt = seat.last;
    seat.steer = p.steer; seat.throttle = p.throttle; seat.brake = p.brake; seat.held = p.held; seat.rtt = p.rtt; seat.frames = p.frames;
    if (seat.link !== via) { seat.link = via; changed(); }
    if (!seat.base) { seat.base = p.counts.slice(); return; } // first packet only sets the reference, so old presses are not replayed
    for (let i = 0; i < COUNTERS.length; i++) { let n = Math.min(4, (p.counts[i] - seat.base[i]) & 0xff); seat.base[i] = p.counts[i]; while (n-- > 0) onPress(seat.index, COUNTERS[i]); }
  }
  function closePeer(s) { s.dc = null; if (s.pc) { s.pc.onicecandidate = s.pc.ondatachannel = s.pc.onconnectionstatechange = null; s.pc.close(); s.pc = null; } s.ice = []; const { cool, fails } = s.video; s.video = { ...noVideo(), cool, fails }; }
  function reset(s) { closePeer(s); s.base = null; s.seq = -1; s.steer = s.throttle = s.brake = s.held = 0; s.link = 'none'; s.last = -1e9; }
  async function signal(s, d) { // the phone always offers
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      if (d.sdp?.type === 'offer') {
        closePeer(s); const pc = (s.pc = new RTCPeerConnection({ iceServers: [] })); // same network only: no third-party servers are contacted
        pc.onicecandidate = (e) => { if (e.candidate) send({ t: 'sig', seat: s.index, d: { ice: e.candidate.toJSON() } }); };
        pc.ondatachannel = (e) => { const dc = e.channel; dc.binaryType = 'arraybuffer'; s.dc = dc; dc.onmessage = (m) => { if (m.data instanceof ArrayBuffer && m.data.byteLength === INPUT_SIZE) packet(s, m.data, 0, 'rtc'); }; dc.onclose = () => { if (s.dc === dc) s.dc = null; }; };
        pc.onconnectionstatechange = () => { if (s.pc === pc && ['failed', 'closed'].includes(pc.connectionState)) closePeer(s); };
        await pc.setRemoteDescription({ type: 'offer', sdp: hastenStart(d.sdp.sdp) }); if (s.pc !== pc) return;
        const line = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video'); if (line) line.direction = 'sendonly';
        const a = await pc.createAnswer(); await pc.setLocalDescription(a); if (s.pc !== pc) return;
        if (line) s.video.sender = line.sender;
        send({ t: 'sig', seat: s.index, d: { sdp: { type: a.type, sdp: a.sdp } } });
        for (const c of s.ice.splice(0)) await pc.addIceCandidate(c);
      } else if (d.ice) { if (s.pc?.remoteDescription) await s.pc.addIceCandidate(d.ice); else if (s.ice.length < 32) s.ice.push(d.ice); }
    } catch (e) { console.info('Phone link: direct connection unavailable, using the relay.', e.message); closePeer(s); }
  }
  function setSeat(i, state) { const s = seats[i]; if (!s || s.state === state) return; const was = s.state; if (state !== 'on') reset(s); s.state = state; if (state === 'on') { s.last = performance.now(); s.base = null; s.seq = -1; } changed(); api.onSeat?.(s, state, was); }
  function onMessage(e) {
    if (e.data instanceof ArrayBuffer) { const seat = seats[new Uint8Array(e.data, 0, 1)[0]]; if (seat?.state === 'on') packet(seat, e.data, 1, 'relay'); return; }
    const m = JSON.parse(e.data);
    if (m.t === 'room') { api.room = { code: m.code, pads: m.pads, plain: m.plain || [], secure: m.secure }; api.status = 'ready'; retry = 0; try { sessionStorage.setItem(KEY, JSON.stringify({ code: m.code, secret: m.secret })); } catch { /* private mode */ } m.seats.forEach((st, i) => setSeat(i, st)); changed(); }
    else if (m.t === 'seat') { if (m.state === 'on') reset(seats[m.seat]); if (seats[m.seat].state === 'on' && m.state === 'on') seats[m.seat].state = 'lost'; setSeat(m.seat, m.state); }
    else if (m.t === 'sig') signal(seats[m.seat], m.d);
    else if (m.t === 'msg') { const s = seats[m.seat], d = m.d, px = (v) => Math.max(0, Math.min(4096, +v || 0)); if ('tilt' in d) s.tilt = !!d.tilt; if ('help' in d) s.help = !!d.help; if (PRESETS.includes(d.preset)) s.preset = d.preset; if (d.w > d.h && d.h > 100) s.screen = [px(d.w), px(d.h)]; changed(); }
    else if (m.t === 'error') { api.status = m.e === 'replaced' ? 'replaced' : 'error'; changed(); }
  }
  async function connect() {
    clearTimeout(timer); if (ws && ws.readyState < 2) return;
    try { const r = await fetch('/api/info', { cache: 'no-store' }); if (!r.headers.get('content-type')?.includes('json')) { api.status = 'unavailable'; return changed(); } } catch { return again(); }
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { let resume; try { resume = JSON.parse(sessionStorage.getItem(KEY)) || undefined; } catch { /* none */ } send({ t: 'host', resume }); };
    ws.onmessage = onMessage; ws.onclose = () => { ws = null; if (api.status === 'replaced') return; for (const s of seats) if (s.state === 'on' && !s.dc) setSeat(s.index, 'lost'); again(); };
  }
  function again() { api.status = 'offline'; changed(); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++)); }
  function sendTelemetry(s, t) {
    if (s.state !== 'on') return; t.echo = s.echo || 0; t.hold = s.echoAt ? performance.now() - s.echoAt : 0; encodeTelemetry(t, s.buf);
    if (s.dc?.readyState === 'open') { if (s.dc.bufferedAmount < 4096) s.dc.send(s.buf); }
    else if (ws?.readyState === 1 && ws.bufferedAmount < 16384) { const b = new Uint8Array(s.buf.byteLength + 1); b[0] = s.index; b.set(new Uint8Array(s.buf), 1); ws.send(b); }
  }
  function sendInfo(s, d) { if (s.state === 'on') send({ t: 'msg', seat: s.index, d }); }
  connect(); return api;
}

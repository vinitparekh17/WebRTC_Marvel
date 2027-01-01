// Phone side of the link: signalling socket, data channel (unordered, no retransmits), relay fallback, automatic resume.
import { TELEMETRY_SIZE, decodeTelemetry } from '../net/protocol.js';

/** Formats most phones decode in hardware come first, so the picture costs little delay and battery. */
function preferFast(t) {
  const all = RTCRtpReceiver.getCapabilities?.('video')?.codecs; if (!all || !t.setCodecPreferences) return;
  const rank = (c) => (/H264/i.test(c.mimeType) ? (/packetization-mode=1/.test(c.sdpFmtpLine || '') ? 0 : 1) : /VP8/i.test(c.mimeType) ? 2 : /rtx/i.test(c.mimeType) ? 3 : 9);
  const keep = all.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b)); if (keep.some((c) => rank(c) < 3)) try { t.setCodecPreferences(keep); } catch { /* keep the browser's order */ }
}
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
export function createLink({ forceRelay = false, onState, onTelemetry, onInfo, onTrack }) {
  const L = { state: 'idle', seat: -1, via: 'none', rtt: 0, hostOn: false, join, leave, sendInput, sendInfo: (d) => json({ t: 'msg', d }), code: '' };
  let ws = null, pc = null, dc = null, ice = [], retry = 0, timer = 0, lastDc = 0, lastAny = 0, lastSeq = -1, tries = 0, offeredAt = 0, stopped = false;
  const T = {};
  const json = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
  const set = (state, why = '') => { L.state = state; onState(state, why); };
  function join(code) { L.code = code; stopped = false; retry = 0; if (ws) { ws.onclose = null; ws.close(); ws = null; } closePeer(); open(); }
  function leave() { stopped = true; json({ t: 'bye' }); clearTimeout(timer); ws?.close(); closePeer(); store.set('hgp.pad', null); set('idle'); }
  function open() {
    clearTimeout(timer); set(L.seat >= 0 ? 'reconnecting' : 'connecting');
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws.binaryType = 'arraybuffer'; const me = ws;
    ws.onopen = () => { const s = store.get('hgp.pad'); json({ t: 'join', code: L.code, resume: s?.code === L.code ? s.secret : undefined }); };
    ws.onmessage = (e) => { if (e.data instanceof ArrayBuffer) telemetry(e.data, 'relay'); else handle(JSON.parse(e.data)); };
    ws.onclose = () => { if (ws !== me) return; ws = null; if (!stopped) { set(L.seat >= 0 ? 'reconnecting' : 'connecting'); timer = setTimeout(open, Math.min(4000, 300 * 2 ** retry++)); } };
  }
  function handle(m) {
    if (m.t === 'joined') { retry = 0; L.seat = m.seat; L.hostOn = m.host; store.set('hgp.pad', { code: L.code, secret: m.secret }); lastSeq = -1; tries = 0; set('on'); if (m.host) offer(); }
    else if (m.t === 'host') { L.hostOn = m.on; lastSeq = -1; tries = 0; onState(L.state, m.on ? '' : 'host-away'); if (m.on && (dc?.readyState !== 'open' || performance.now() - lastDc > 1000)) offer(); }
    else if (m.t === 'sig') signal(m.d); else if (m.t === 'msg') onInfo(m.d);
    else if (m.t === 'error') { if (m.e === 'slow-down' && L.seat >= 0) return; stopped = true; closePeer(); L.seat = -1; ws?.close(); set('error', m.e); }
  }
  function closePeer() { dc = null; if (pc) { pc.onicecandidate = pc.onconnectionstatechange = null; pc.close(); pc = null; } ice = []; if (L.via === 'rtc') L.via = 'relay'; }
  async function offer() {
    if (forceRelay || typeof RTCPeerConnection === 'undefined') { L.via = 'relay'; return; }
    closePeer(); offeredAt = performance.now(); tries++;
    try {
      const p = (pc = new RTCPeerConnection({ iceServers: [] })), c = p.createDataChannel('pad', { ordered: false, maxRetransmits: 0 }); c.binaryType = 'arraybuffer';
      c.onopen = () => { if (pc === p) { dc = c; lastDc = performance.now(); } }; c.onmessage = (e) => { if (e.data instanceof ArrayBuffer) telemetry(e.data, 'rtc'); }; c.onclose = () => { if (dc === c) dc = null; };
      const line = p.addTransceiver('video', { direction: 'recvonly' }); preferFast(line); try { line.receiver.playoutDelayHint = 0; line.receiver.jitterBufferTarget = 0; } catch { /* not supported */ }
      p.ontrack = (e) => { if (pc === p) onTrack?.(e.track); };
      p.onicecandidate = (e) => { if (e.candidate) json({ t: 'sig', d: { ice: e.candidate.toJSON() } }); };
      p.onconnectionstatechange = () => { if (pc === p && p.connectionState === 'failed') closePeer(); };
      const o = await p.createOffer(); await p.setLocalDescription(o); if (pc === p) json({ t: 'sig', d: { sdp: { type: o.type, sdp: o.sdp } } });
    } catch { closePeer(); }
  }
  async function signal(d) { try { if (d.sdp?.type === 'answer' && pc) { const p = pc; await p.setRemoteDescription(d.sdp); for (const c of ice.splice(0)) await p.addIceCandidate(c); } else if (d.ice && pc) { if (pc.remoteDescription) await pc.addIceCandidate(d.ice); else ice.push(d.ice); } } catch { closePeer(); } }
  function telemetry(buf, via) {
    if (buf.byteLength !== TELEMETRY_SIZE || !decodeTelemetry(buf, 0, T)) return; const now = performance.now(); if (via === 'rtc') lastDc = now;
    if (lastSeq >= 0 && now - lastAny < 1000) { const d = (T.seq - lastSeq) & 0xffff; if (d === 0 || d > 0x8000) return; } lastSeq = T.seq; lastAny = now; if (via === 'rtc') tries = 0;
    if (T.echo) { const r = Math.max(0, ((now >>> 0) - T.echo) - T.hold); if (r < 5000) L.rtt = L.rtt ? L.rtt * 0.85 + r * 0.15 : r; } onTelemetry(T);
  }
  function sendInput(buf) {
    const now = performance.now();
    if (dc?.readyState === 'open' && now - lastDc < 2500) { L.via = 'rtc'; if (dc.bufferedAmount < 2048) dc.send(buf); return; }
    if (L.state !== 'on' || !L.hostOn) return; L.via = 'relay';
    if (dc && now - lastDc > 2500) closePeer(); // the channel is open but silent: treat it as dead
    if (!forceRelay && !pc && tries < 6 && now - offeredAt > 4000 * tries) offer();
    if (ws?.readyState === 1 && ws.bufferedAmount < 2048) ws.send(buf);
  }
  L.saved = store.get('hgp.pad'); L.quiet = () => performance.now() - lastAny;
  L.stats = () => pc?.getStats(); L.renew = () => { if (!forceRelay && L.hostOn) offer(); };
  L.__drop = () => ws?.close(); // used by tools/e2e.mjs to simulate a network drop
  return L;
}

// Host side of the phone pictures. Each phone offers one receive-only video line when it connects, so a picture can start, stop or
// change source with replaceTrack alone: no renegotiation, no pause in the controls.
// A phone counts as having a picture only once it reports frames on its screen. A small moving test card proves that before the PC gives up a pane.
const WIDTH = { low: 854, medium: 1024, high: 1280, ultra: 1280 };
export const PICTURE = { PROVE: 450, LOST: 1200, PUSHES: 5 };
const clamp = (v, a, b) => (v > a ? (v < b ? v : b) : a), even = (v) => Math.round(v / 2) * 2;

/** Start near the working bitrate instead of ramping up from a few hundred kilobits. Only the local copy of the offer is changed. */
export function hastenStart(sdp) {
  const at = sdp.indexOf('m=video'); if (at < 0) return sdp; const head = sdp.slice(0, at), lines = sdp.slice(at).split('\r\n'), out = [], X = 'x-google-start-bitrate=6000;x-google-min-bitrate=1500';
  for (const l of lines) { const m = /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1|H265)\//i.exec(l); out.push(l); if (m && !lines.some((k) => k.startsWith(`a=fmtp:${m[1]} `))) out.push(`a=fmtp:${m[1]} ${X}`); }
  const pts = new Set(out.map((l) => /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1|H265)\//i.exec(l)?.[1]).filter(Boolean));
  return head + out.map((l) => { const m = /^a=fmtp:(\d+) /.exec(l); return m && pts.has(m[1]) && !l.includes('x-google-start') ? `${l};${X}` : l; }).join('\r\n');
}
function capture(canvas) {
  let stream = canvas.captureStream(0), track = stream.getVideoTracks()[0], push = track.requestFrame ? () => track.requestFrame() : stream.requestFrame ? () => stream.requestFrame() : null;
  if (!push) { track.stop(); stream = canvas.captureStream(60); track = stream.getVideoTracks()[0]; push = () => {}; }
  try { track.contentHint = 'motion'; } catch { /* old browser */ } return { canvas, track, push, stop: () => track.stop() };
}
export function createVideo({ phones, quality }) {
  const cap = WIDTH[quality?.name] || 1280; let card = null, cardAt = 0, n = 0, statAt = 0; const feeds = new Map(); // view -> capture
  function testCard(now) {
    if (!card) { const c = document.createElement('canvas'); c.width = 320; c.height = 148; card = capture(c); card.ctx = c.getContext('2d', { alpha: false }); cardAt = 0; }
    if (now - cardAt < 90) return; cardAt = now; n++; const g = card.ctx; g.fillStyle = '#0a1319'; g.fillRect(0, 0, 320, 148); g.fillStyle = '#35c6d6'; g.fillRect((n * 9) % 300, 70, 20, 8); card.push(); for (const s of phones.seats) if (s.video.feed === card) s.video.sent++;
  }
  const sizeFor = (s) => { const a = clamp(s.screen[0] / s.screen[1] || 2.16, 1.3, 2.4), w = Math.min(cap, s.screen[0] || cap); return [even(w), even(w / a)]; };
  function assign(s, feed) {
    const V = s.video; if (V.feed === feed) return; V.feed = feed; V.sent = 0; const snd = V.sender;
    snd?.replaceTrack(feed ? feed.track : null).catch(() => { if (V.sender === snd) V.feed = null; }); if (feed && feed !== card) tune(V);
  }
  async function tune(V) { // as sharp as the link allows, but motion always wins over detail
    const snd = V.sender; try { const p = snd.getParameters(); if (!p.encodings?.length) return; Object.assign(p.encodings[0], { maxBitrate: cap >= 1280 ? 12e6 : cap >= 1000 ? 8e6 : 5e6, maxFramerate: 60, priority: 'high', networkPriority: 'high' }); p.degradationPreference = 'maintain-framerate'; await snd.setParameters(p); } catch { /* the defaults still work */ }
  }
  /** want: Individual is selected. streamFor(seat) -> the phone view drawn for that seat's player, or null. */
  function update(want, streamFor) {
    const now = performance.now(), used = new Set();
    for (const s of phones.seats) {
      const V = s.video; if (!V.sender || s.state !== 'on') { V.picture = false; V.ok = 0; continue; }
      if (!want) { V.picture = false; V.ok = 0; assign(s, null); continue; }
      if (s.frames !== V.seen) { if (V.seen >= 0) V.at = now; V.seen = s.frames; V.sent = 0; }
      const live = s.dc?.readyState === 'open' && s.link === 'rtc' && now - s.last < PICTURE.LOST && V.at > 0 && !(V.sent >= PICTURE.PUSHES && now - V.at > PICTURE.LOST);
      if (live) { V.ok ||= now; if (!V.picture && now - V.ok > PICTURE.PROVE && now > V.cool) { V.picture = true; V.since = now; } }
      else { V.ok = 0; if (V.picture) { V.picture = false; if (now - V.since > 20000) V.fails = 0; V.cool = now + Math.min(15000, 1000 * 2 ** V.fails++); } } // each quick failure waits longer, so a weak link cannot make panes flicker
      const view = V.picture ? streamFor(s) : null; let feed = null;
      if (view) {
        const z = sizeFor(s); if (!view.size || view.size[0] !== z[0] || view.size[1] !== z[1]) view.size = z;
        if (view.canvas) { feed = feeds.get(view); if (feed && feed.canvas !== view.canvas) { feed.stop(); feed = null; } if (!feed) { feed = capture(view.canvas); feeds.set(view, feed); const f = feed; view.onFrame = () => { f.push(); for (const q of phones.seats) if (q.video.feed === f) q.video.sent++; }; } used.add(view); }
      }
      assign(s, feed || (testCard(now), card));
    }
    for (const [v, f] of feeds) if (!used.has(v)) { f.stop(); v.onFrame = null; feeds.delete(v); }
    if (want && now - statAt > 2000) { statAt = now; stats(); }
  }
  async function stats() {
    for (const s of phones.seats) { const V = s.video; if (!V.picture || !V.sender) continue; try {
      for (const r of (await V.sender.getStats()).values()) if (r.type === 'outbound-rtp') { const o = V.stat || {}, df = r.framesEncoded - (o.f || 0), dp = r.packetsSent - (o.p || 0); if (df > 0) V.encode = ((r.totalEncodeTime - (o.e || 0)) / df + (dp > 0 ? (r.totalPacketSendDelay - (o.d || 0)) / dp : 0)) * 1000 || 0; V.stat = { f: r.framesEncoded, p: r.packetsSent, e: r.totalEncodeTime, d: r.totalPacketSendDelay || 0 }; V.out = { w: r.frameWidth, h: r.frameHeight, fps: r.framesPerSecond, limit: r.qualityLimitationReason }; }
      phones.sendInfo(s, { encodeMs: Math.round(V.encode || 0) });
    } catch { /* connection closed meanwhile */ } }
  }
  return { update };
}

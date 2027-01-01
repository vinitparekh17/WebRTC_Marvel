// Development only (never imported by the game): plays the real audio director into an OfflineAudioContext in step with the
// deterministic game clock and returns base64 WAV. See shots/fx or tools for usage from a capture eval.
import { createAudio } from '../index.js';
export const FPS = 60;
export async function renderGame(game, seconds, { rate = 48000, before, each, setup } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), audio = createAudio({ track: game.track, quality: game.ctx.quality, context: ctx }); audio.unlock(); await audio.ready; await audio.recorded; for (const r of Object.values(audio.graph.rec)) r.k = 1; setup?.(audio); audio.raceStart(game); before?.(audio);
  let fault = null; for (let i = 0; i < seconds * FPS - 1; i++) ctx.suspend(i / FPS).then(() => { try { if (each) each(i / FPS, i, audio); audio.update(1 / FPS, game); } catch (e) { fault ||= e; } ctx.resume(); }); // an exception must never leave the render suspended
  const buf = await ctx.startRendering(), out = wav64(buf); audio.dispose(); if (fault) console.error('render fault', fault.stack); return { wav: out, worklet: audio.worklet };
}
export async function renderMusic(seconds, rate = 48000) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), audio = createAudio({ context: ctx }); audio.unlock(); await audio.ready; for (let t = 0; t < seconds; t += 2) ctx.suspend(t).then(() => { audio.music.fill(t + 4.2); ctx.resume(); });
  const b = await ctx.startRendering(); audio.dispose(); return wav64(b);
}
export async function renderUi(names, gap = 0.8, rate = 48000) {
  const ctx = new OfflineAudioContext(2, Math.ceil(names.length * gap * rate), rate), audio = createAudio({ context: ctx }); audio.unlock(); await audio.ready; names.forEach((n, i) => ctx.suspend(i * gap).then(() => { audio.ui(n); ctx.resume(); })); const b = await ctx.startRendering(); audio.dispose(); return wav64(b);
}
export function wav64(buf) {
  const n = buf.length, c = buf.numberOfChannels, a = new DataView(new ArrayBuffer(44 + n * c * 2)), s = (o, t) => { for (let i = 0; i < t.length; i++) a.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); a.setUint32(4, 36 + n * c * 2, true); s(8, 'WAVEfmt '); a.setUint32(16, 16, true); a.setUint16(20, 1, true); a.setUint16(22, c, true); a.setUint32(24, buf.sampleRate, true); a.setUint32(28, buf.sampleRate * c * 2, true); a.setUint16(32, c * 2, true); a.setUint16(34, 16, true); s(36, 'data'); a.setUint32(40, n * c * 2, true);
  const D = []; for (let k = 0; k < c; k++) D.push(buf.getChannelData(k)); for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) a.setInt16(44 + (i * c + k) * 2, Math.max(-1, Math.min(1, D[k][i])) * 32767, true);
  const u = new Uint8Array(a.buffer); let o = ''; for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(o);
}

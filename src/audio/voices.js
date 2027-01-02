// Car voice pool. AudioWorklet when available, ScriptProcessor otherwise (browsers hide worklets on plain-http LAN addresses).
import dspSource from './dsp.js?raw';
import workletSource from './engine.worklet.js?raw';
import { CarVoiceDSP, PARAMS } from './dsp.js';

export async function loadWorklet(ctx) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
  const url = URL.createObjectURL(new Blob([dspSource.replace(/^export /gm, '') + '\n' + workletSource], { type: 'text/javascript' }));
  try { await ctx.audioWorklet.addModule(url); return true; } catch (e) { console.info('Audio worklet unavailable, using fallback', e?.message); return false; } finally { URL.revokeObjectURL(url); }
}
/** One synthesised car: engine -> air filter -> pan -> engine bus, chassis -> pan -> effects bus, both with reverb sends. */
export function createVoice(ctx, worklet, seed, out) {
  const set = {}; let node, eng = ctx.createGain(), cha = ctx.createGain(), proc = null;
  if (worklet) {
    node = new AudioWorkletNode(ctx, 'hgp-car-voice', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: { seed } });
    node.connect(eng, 0); node.connect(cha, 1); for (const k of PARAMS) { const p = node.parameters.get(k); set[k] = (v) => { if (p.value !== v) p.value = v; }; set[k].param = p; }
  } else {
    const dsp = new CarVoiceDSP(ctx.sampleRate, seed); proc = node = ctx.createScriptProcessor(1024, 0, 3); const split = ctx.createChannelSplitter(3), merge = ctx.createChannelMerger(2); dsp.p.rpm = 0;
    node.onaudioprocess = (e) => { const b = e.outputBuffer, L = b.getChannelData(0), R = b.getChannelData(1), C = b.getChannelData(2); if (dsp.p.rpm < 1 && dsp.p.speed <= 0) { L.fill(0); R.fill(0); C.fill(0); return; } dsp.process(L, R, C, b.length); };
    node.connect(split); split.connect(merge, 0, 0); split.connect(merge, 1, 1); merge.connect(eng); split.connect(cha, 2); for (const k of PARAMS) set[k] = (v) => { dsp.p[k] = v; };
  }
  const air = ctx.createBiquadFilter(), air2 = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), pan2 = ctx.createStereoPanner(), s1 = ctx.createGain(), s2 = ctx.createGain();
  air.type = air2.type = 'lowpass'; air.Q.value = air2.Q.value = 0.4; air.frequency.value = air2.frequency.value = 14000; body.type = 'peaking'; body.frequency.value = 2300; body.Q.value = 0.7; body.gain.value = 0; eng.gain.value = cha.gain.value = 0; s1.gain.value = s2.gain.value = 0;
  eng.connect(air); air.connect(body); body.connect(pan); pan.connect(out.engine); body.connect(s1); s1.connect(out.reverb); cha.connect(air2); air2.connect(pan2); pan2.connect(out.effects); air2.connect(s2); s2.connect(out.reverb);
  const v = {
    car: null, set, eng, cha, air, body, pan, pan2, fade: 0, pop: 0, dop: 1, seen: 0, next: null, hold: 0, tyre: {},
    level(g, gc, p, cut, send, now) { const tc = 0.03; eng.gain.setTargetAtTime(g, now, tc); cha.gain.setTargetAtTime(gc, now, tc); pan.pan.setTargetAtTime(p, now, tc); pan2.pan.setTargetAtTime(p, now, tc); air.frequency.setTargetAtTime(cut, now, tc); air2.frequency.setTargetAtTime(cut, now, tc); s1.gain.setTargetAtTime(send, now, 0.12); s2.gain.setTargetAtTime(send, now, 0.12); },
    /** A recorded tyre loop that runs beside the synthesis, through the same distance, pan and reverb. */
    addLoop(name, buf, pts) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.loop = true; s.loopStart = pts[0]; s.loopEnd = pts[1]; g.gain.value = 0; s.connect(g); g.connect(cha); s.start(0, pts[0] + (seed * 0.37) % (pts[1] - pts[0])); v.tyre[name] = { s, g, tune: 0.97 + (seed % 7) * 0.01 }; },
    tyreLevel(name, gain, rate, now) { const t = v.tyre[name]; if (!t) return; t.g.gain.setTargetAtTime(gain, now, 0.03); t.s.playbackRate.setTargetAtTime(rate * t.tune, now, 0.05); },
    silence() { for (const k in v.tyre) v.tyre[k].g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); set.rpm(0); set.speed(0); for (const k of ['slip', 'lock', 'road', 'wind', 'kerb', 'grass', 'gravel', 'scrape', 'floor', 'boost', 'harvest', 'throttle', 'gear']) set[k](0); },
    dispose() { for (const k in v.tyre) { v.tyre[k].s.stop(); v.tyre[k].g.disconnect(); } if (worklet) node.port.postMessage('stop'); if (proc) proc.onaudioprocess = null; for (const n of [node, eng, cha, air, air2, body, pan, pan2, s1, s2]) n.disconnect(); },
  };
  v.silence(); return v;
}

// Appended to dsp.js (as text) inside the AudioWorkletGlobalScope.
registerProcessor('hgp-car-voice', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return PARAMS.map((name) => ({ name, defaultValue: DEFAULTS[name] || 0, minValue: -1e6, maxValue: 1e6, automationRate: 'k-rate' })); }
  constructor(o) { super(); this.dsp = new CarVoiceDSP(sampleRate, o.processorOptions?.seed || 1); this.live = true; this.mute = new Float32Array(128); this.port.onmessage = (e) => { if (e.data === 'stop') this.live = false; }; }
  process(_, outputs, params) {
    const p = this.dsp.p; for (let i = 0; i < PARAMS.length; i++) p[PARAMS[i]] = params[PARAMS[i]][0];
    const a = outputs[0], c = outputs[1][0]; if (!a[0] || !c) return this.live;
    if (p.rpm < 1 && p.speed <= 0) return this.live; // idle voice costs nothing
    this.dsp.process(a[0], a[1] || this.mute, c, a[0].length); return this.live;
  }
});

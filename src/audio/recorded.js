// Recorded layers from public/snd (see CREDITS.md): crowds, tyre squeal, gravel, gulls, shore, pine wind, cicadas, birds, slams. They arrive after
// the audio has started and fade in over the synthesis. A file that is missing or cannot be decoded simply leaves its synthesised sound alone.
const LOOPS = ['squeal', 'gravel', 'crowd', 'sea', 'pines', 'cicadas', 'birds'], SHOTS = ['cheer', 'cheer_b', 'gull_a', 'gull_b', 'gull_c', 'gull_d', 'hit_heavy', 'hit_a', 'hit_b', 'hit_c'];
// Tree cover round the circuit, 0..9 per 40 m square from (-800, -440), counted from the planted trees. North is up.
const WOODS = ['3399611211113332111212453431145226994135', '4699732233335653442113797631122213674236', '4478952245555444563113999983123421122123', '1112531354222369753116999995442332110011', '0000111363122599765227999943431122100001', '0000001474111499987325999958952222122102', '1000114663000149998544999989999995243124', '1101124420000039998553899989999999235357', '2213311100000279999554999997999999336654', '7522200010123599998446999994999999647941', '9832100132499999995235999954999999976952', '9965310124799989973243358989999999995753', '8743211344599999964234249999999999963433', '9633102674599999955565489963235567532123', '9956311232599999966898699510025433332223', '9965410000499999953588999400013211122542', '9953310100299999987755999720000011015974', '9963454542357778999977999742210133127995', '9973466655554111334433443334421144259995', '3353123333332112210000011234433344489974', '0021012221110012210000002355555555567521'];

/** Tree cover 0..1 at a world position, interpolated. */
export function woods(x, z) {
  const u = (x + 800) / 40 - 0.5, v = (z + 440) / 40 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (m, n) => +(WOODS[n]?.[m] ?? 0);
  return ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) / 9;
}
/** MP3 adds silence at both ends, so keep clear of them and blend the run-up to the loop start into its end. Returns [start, end] in seconds. */
export function joinLoop(buf) {
  const sr = buf.sampleRate, n = Math.round(1.2 * sr), a = Math.round(0.12 * sr) + n, b = buf.length - Math.round(0.12 * sr);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) { const t = (i + 1) / n * Math.PI / 2; d[b - n + i] = d[b - n + i] * Math.cos(t) + d[a - n + i] * Math.sin(t); } }
  return [a / sr, b / sr];
}
/** Seconds of leading silence, so that a slam lands on the frame of the impact. */
function onset(buf) { const d = buf.getChannelData(0); let m = 0, i = 0; for (const v of d) m = Math.max(m, Math.abs(v)); while (i < d.length && Math.abs(d[i]) < m * 0.04) i++; return Math.max(0, i / buf.sampleRate - 0.001); }

/** Fetches one file at a time behind the race and calls got(name, buffer, points) for each that works. points: loop [start, end], or a start offset. */
export async function loadRecorded(ctx, lean, got) {
  let dec = ctx; try { dec = new OfflineAudioContext(2, 1, lean ? 24000 : 32000); } catch { /* old browsers: decode at the output rate */ }
  for (const name of [...SHOTS, ...LOOPS]) try {
    const r = await fetch(`${import.meta.env?.BASE_URL ?? '/'}snd/${name}.mp3`, { priority: 'low' }); if (!r.ok || /html/.test(r.headers.get('content-type') || '')) continue;
    const data = await r.arrayBuffer(), buf = await new Promise((ok, no) => { dec.decodeAudioData(data, ok, no)?.catch?.(no); });
    got(name, buf, LOOPS.includes(name) ? joinLoop(buf) : onset(buf));
  } catch { /* keep the synthesised sound */ }
}

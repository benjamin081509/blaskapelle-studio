// Audio-Engine: Aufnahme, Wiedergabe, Metronom, Leitstimme, Mixdown
import DSP_SRC from './dsp-worker.wjs';
import REC_SRC from './recorder-worklet.wjs';
import { enhanceCore } from './enhance.js';

const blobURL = src => URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));

export const TONES = { neutral: 'Neutral', warm: 'Warm', dunkel: 'Dunkel', hell: 'Hell', schlank: 'Schlank (Klarinette)', tuba: 'Tief & rund (Tuba)' };

function toneChain(ctx, tone) {
  const f = (type, freq, gain = 0, Q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.gain.value = gain; b.Q.value = Q; return b; };
  const chain = {
    warm: () => [f('lowshelf', 220, 2), f('highshelf', 4000, -4)],
    dunkel: () => [f('lowpass', 2300, 0, 0.6)],
    hell: () => [f('highshelf', 3500, 2), f('lowshelf', 160, -1.5)],
    schlank: () => [f('highpass', 200, 0, 0.6), f('peaking', 1600, 2, 1), f('highshelf', 6000, -3)],
    tuba: () => [f('lowpass', 1100, 0, 0.6), f('lowshelf', 120, 3)],
  }[tone];
  const nodes = chain ? chain() : [];
  const input = ctx.createGain();
  let last = input;
  for (const n of nodes) { last.connect(n); last = n; }
  return { input, output: last };
}

function makeIR(sr, seconds = 2.3) {
  const len = Math.floor(sr * seconds), pre = Math.floor(sr * 0.014);
  const buf = new AudioBuffer({ length: len, sampleRate: sr, numberOfChannels: 2 });
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = pre; i < len; i++) {
      const x = i / len, k = 0.25 + 0.7 * x;
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
      d[i] = lp * Math.pow(1 - x, 3) * 2.2;
    }
  }
  return buf;
}

// Kennlinie der letzten Sicherung (Eingang vorher halbiert, also Bereich ±2): linear bis 0,8,
// darüber weich (tanh) bis höchstens 0,98 – nie hartes Übersteuern im Lautsprecher oder in der WAV.
const SOFT_CURVE = (() => {
  const n = 4097, c = new Float32Array(n), a = 0.8, m = 0.98;
  for (let i = 0; i < n; i++) {
    const v = (i / (n - 1) * 2 - 1) * 2, u = Math.abs(v);
    c[i] = Math.sign(v) * (u <= a ? u : a + (m - a) * Math.tanh((u - a) / (m - a)));
  }
  return c;
})();

const TIMBRE = {
  brass: { wave: 'sawtooth', cut: 4, q: 0.8, a: 0.035, r: 0.09, gain: 0.16 },
  bright: { wave: 'sawtooth', cut: 7, q: 1, a: 0.02, r: 0.07, gain: 0.13 },
  reed: { wave: 'square', cut: 5, q: 0.7, a: 0.025, r: 0.06, gain: 0.09 },
  horn: { wave: 'sawtooth', cut: 2.4, q: 0.6, a: 0.05, r: 0.12, gain: 0.17 },
  bass: { wave: 'sawtooth', cut: 3.2, q: 0.9, a: 0.03, r: 0.08, gain: 0.26 },
};

export function computePeaks(data, block = 256) {
  const n = Math.ceil(data.length / block), p = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    let m = 0; const e = Math.min(data.length, (b + 1) * block);
    for (let i = b * block; i < e; i++) { const v = data[i] < 0 ? -data[i] : data[i]; if (v > m) m = v; }
    p[b] = m;
  }
  return p;
}

export function encodeWav(channels, sr) {
  const n = channels[0].length, nc = channels.length, bytes = 44 + n * nc * 2;
  const buf = new ArrayBuffer(bytes), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, bytes - 8, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true);
  v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * nc * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const s = Math.max(-1, Math.min(1, channels[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}

// Tonhöhenerkennung (YIN, vereinfacht) für das Stimmgerät
export function detectPitch(x, sr) {
  const N = x.length, half = N >> 1;
  let rms = 0; for (let i = 0; i < N; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / N);
  if (rms < 0.01) return null;
  const d = new Float32Array(half);
  for (let tau = 1; tau < half; tau++) { let s = 0; for (let i = 0; i < half; i++) { const q = x[i] - x[i + tau]; s += q * q; } d[tau] = s; }
  let cum = 0; d[0] = 1;
  for (let tau = 1; tau < half; tau++) { cum += d[tau]; d[tau] = d[tau] * tau / (cum || 1); }
  const minT = Math.floor(sr / 1400), maxT = Math.min(half - 2, Math.floor(sr / 40));
  for (let tau = minT; tau < maxT; tau++) {
    if (d[tau] < 0.15 && d[tau] <= d[tau + 1]) {
      const a = d[tau - 1], b = d[tau], c = d[tau + 1], den = a - 2 * b + c;
      const t = den ? tau + 0.5 * (a - c) / den : tau;
      return { freq: sr / t, rms };
    }
  }
  return null;
}

// Zeitpunkt im Wort, an dem die Lautstärke erstmals die Hälfte erreicht (≈ Vokalbeginn)
function voiceCenter(ab) {
  const x = ab.getChannelData(0), hop = Math.max(1, Math.round(ab.sampleRate * 0.005)), env = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += x[j] * x[j]; env.push(Math.sqrt(s / hop)); }
  const mx = Math.max(...env, 1e-9), k = env.findIndex(e => e >= mx * 0.5);
  return Math.max(0, k) * hop / ab.sampleRate;
}

// iPhone/iPad (Safari): Audio-Sitzung passend setzen – „playback“ spielt auch bei
// Stummschalter über den Lautsprecher, „play-and-record“ während das Mikrofon offen ist.
function audioSession(type) {
  try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch (e) { /* ignore */ }
}
export const canChooseOutput = () => typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;

export class Engine {
  constructor() {
    this.ctx = null; this.bank = new Map(); this.proc = new Map(); this.jobs = new Map(); this.jobId = 0;
    this.live = []; this.trackNodes = new Map(); this.mic = null; this.cap = null; this.playing = false;
    this.onProgress = null; this.sinkId = ''; this.sinkError = null; this.wantFresh = false;
  }
  async ensure() {
    // Nach dem Schließen des Mikrofons einen frischen AudioContext anlegen: Android hat die
    // Ausgabe während der Aufnahme evtl. in den Telefon-Modus (Bluetooth-Headset) gelegt.
    if (this.ctx && this.wantFresh && !this.mic && !this.playing && !this.cap) {
      const old = this.ctx; this.ctx = null; this.wantFresh = false; this.workletLoaded = false;
      this.trackNodes.clear(); this.live = [];
      try { old.close(); } catch (e) { /* ignore */ }
    }
    if (!this.ctx) {
      if (!this.mic) audioSession('playback');
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.graph = this.buildGraph(this.ctx, this.ctx.destination);
      this.metro = this.ctx.createGain(); this.metro.gain.value = 0.6; this.metro.connect(this.ctx.destination);
      this.guide = this.ctx.createGain(); this.guide.gain.value = 0.8; this.guide.connect(this.ctx.destination);
      this.voice = this.ctx.createGain(); this.voice.gain.value = 0.85; this.voice.connect(this.ctx.destination);
      if (this.sinkId && typeof this.ctx.setSinkId === 'function') {
        try { await this.ctx.setSinkId(this.sinkId); this.sinkError = null; } catch (e) { this.sinkError = e; this.sinkId = ''; }
      }
    }
    if (this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch (e) { /* ignore */ } }
    return this.ctx;
  }
  // Ausgabegerät wählen ('' = Systemstandard). Wirkt sofort, falls schon ein Context läuft.
  async setSink(id) {
    this.sinkId = id || '';
    if (this.ctx && typeof this.ctx.setSinkId === 'function' && this.ctx.sinkId !== this.sinkId) await this.ctx.setSinkId(this.sinkId);
  }
  // Vom Browser gemeldete Verzögerung bis zum Lautsprecher/Kopfhörer (Sekunden)
  outputDelay() { const c = this.ctx; return c ? (c.baseLatency || 0) + (c.outputLatency || 0) : null; }
  // Kurzer Probeton (Klick + kleine Fanfare), um den Ausgang zu prüfen
  async testTone() {
    await this.ensure();
    const ctx = this.ctx, t = ctx.currentTime + 0.08;
    this.click(t, true);
    [58, 62, 65, 70].forEach((m, i) => this.synthNote(ctx, this.guide, t + 0.3 + i * 0.16, i === 3 ? 0.5 : 0.16, m, 'brass', 0.9));
    return 1.4;
  }
  get sr() { return this.ctx ? this.ctx.sampleRate : 48000; }
  // Summe: Gesamtlautstärke → automatische Reserve (viele Spuren = etwas leiser, damit es
  // nicht dröhnt) → Begrenzer nur gegen Spitzen (kein Zusammenquetschen) → Ausgleich seiner
  // eingebauten Aufholverstärkung (Chrome/Firefox heben sonst um ≈ 1,7 dB an) – so bleibt
  // selbst ein zu heißes Signal unter −1,5 dBFS.
  buildGraph(ctx, dest) {
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
    const trim = ctx.createGain(); trim.gain.value = 0.89;
    const auto = ctx.createGain();
    const mixIn = ctx.createGain(); mixIn.gain.value = 0.9;
    const revIn = ctx.createGain(); const conv = ctx.createConvolver(); conv.buffer = makeIR(ctx.sampleRate);
    const revOut = ctx.createGain(); revOut.gain.value = 0.25;
    mixIn.connect(auto); revIn.connect(conv); conv.connect(revOut); revOut.connect(auto);
    // letzte Sicherung: bis −2 dBFS völlig unverändert, darüber weich gerundet statt hart abgeschnitten
    const pre = ctx.createGain(); pre.gain.value = 0.5;
    const soft = ctx.createWaveShaper(); soft.curve = SOFT_CURVE; soft.oversample = '2x';
    auto.connect(lim); lim.connect(trim); trim.connect(pre); pre.connect(soft); soft.connect(dest);
    return { mixIn, revIn, revOut, auto };
  }
  // Gleich laut, egal wie viele Spuren: Summe wird mit 1/√n angeglichen (1 Spur ≈ +6 dB,
  // 4 Spuren ≈ ±0, 12 Spuren ≈ −4 dB). Ergebnis ≈ −18 dBFS Effektivwert – natürlich, nicht dröhnend.
  static headroom(tracks) {
    const anySolo = tracks.some(t => t.solo);
    const n = tracks.filter(t => !t.mute && (!anySolo || t.solo) && t.clips && t.clips.length).length;
    return Math.min(2.1, Math.sqrt(4.5 / Math.max(1, n)));
  }
  setMaster(v) { if (this.graph) this.graph.mixIn.gain.value = v; }
  setReverb(v) { if (this.graph) this.graph.revOut.gain.value = v; }
  setTrackLive(id, vol, pan) { const n = this.trackNodes.get(id); if (!n) return; if (vol != null) n.vol.gain.value = vol; if (pan != null && n.pan) n.pan.pan.value = pan; }

  // ---------- Audioquellen ----------
  addSource(id, data, sr) { this.bank.set(id, { data, sr, peaks: computePeaks(data) }); for (const k of [...this.proc.keys()]) if (k.startsWith(id + '|')) this.proc.delete(k); }
  hasSource(id) { return this.bank.has(id); }
  removeSource(id) { this.bank.delete(id); for (const k of [...this.proc.keys()]) if (k.startsWith(id + '|')) this.proc.delete(k); }
  variant(id, shift) {
    const src = this.bank.get(id); if (!src) return null;
    if (!shift) { if (!src.ab) { src.ab = new AudioBuffer({ length: Math.max(1, src.data.length), sampleRate: src.sr, numberOfChannels: 1 }); src.ab.copyToChannel(src.data, 0); } return { ab: src.ab, peaks: src.peaks, ready: true }; }
    const key = id + '|' + shift, v = this.proc.get(key);
    if (v && v.ab) return { ab: v.ab, peaks: v.peaks, ready: true };
    if (!v) this.startShift(id, shift);
    return { ab: null, peaks: src.peaks, ready: false, progress: v ? v.progress : 0 };
  }
  whenReady(id, shift) {
    if (!shift || !this.bank.has(id)) return Promise.resolve();
    const key = id + '|' + shift;
    if (!this.proc.has(key)) this.startShift(id, shift);
    return this.proc.get(key).promise;
  }
  startShift(id, shift) {
    const src = this.bank.get(id); if (!src) return;
    const key = id + '|' + shift;
    const entry = { ab: null, peaks: null, progress: 0 };
    entry.promise = new Promise(res => {
      if (!this.worker) { try { this.worker = new Worker(blobURL(DSP_SRC)); this.worker.onmessage = e => this.onWorker(e.data); } catch (e) { this.worker = null; } }
      const jid = ++this.jobId;
      this.jobs.set(jid, { key, res, sr: src.sr });
      if (this.worker) this.worker.postMessage({ id: jid, data: src.data.slice(), sr: src.sr, semis: shift });
      else this.onWorker({ id: jid, data: src.data.slice() });
    });
    this.proc.set(key, entry);
  }
  onWorker(m) {
    const job = this.jobs.get(m.id); if (!job) return;
    const entry = this.proc.get(job.key);
    if (m.progress != null) { if (entry) entry.progress = m.progress; if (this.onProgress) this.onProgress(job.key, m.progress); return; }
    this.jobs.delete(m.id);
    if (entry) {
      const data = m.data || new Float32Array(1);
      entry.ab = new AudioBuffer({ length: Math.max(1, data.length), sampleRate: job.sr, numberOfChannels: 1 });
      entry.ab.copyToChannel(data, 0); entry.peaks = computePeaks(data); entry.progress = 1;
    }
    if (this.onProgress) this.onProgress(job.key, 1);
    job.res();
  }

  // ---------- Klangaufbereitung (im Hintergrund, damit nichts ruckelt) ----------
  enhance(data, sr, opt = {}, onProgress) {
    if (!this.fxWorker && this.fxWorker !== false) {
      const src = `const enhanceCore = ${enhanceCore.toString()};
self.onmessage = e => {
  const m = e.data;
  try {
    const r = enhanceCore(m.data, m.sr, Object.assign({}, m.opt, { onProgress: p => self.postMessage({ id: m.id, progress: p }) }));
    self.postMessage({ id: m.id, data: r.data, stats: r.stats }, r.data ? [r.data.buffer] : []);
  } catch (err) { self.postMessage({ id: m.id, error: String(err && err.message || err) }); }
};`;
      try {
        this.fxWorker = new Worker(blobURL(src)); this.fxJobs = new Map();
        this.fxWorker.onmessage = e => {
          const m = e.data, j = this.fxJobs.get(m.id); if (!j) return;
          if (m.progress != null) { if (j.onProgress) j.onProgress(m.progress); return; }
          this.fxJobs.delete(m.id);
          if (m.error) j.rej(new Error(m.error)); else j.res({ data: m.data, stats: m.stats });
        };
        this.fxWorker.onerror = () => { for (const j of this.fxJobs.values()) j.fallback(); this.fxJobs.clear(); this.fxWorker = false; };
      } catch (e) { this.fxWorker = false; }
    }
    const local = () => new Promise(res => setTimeout(() => res(enhanceCore(data, sr, { ...opt, onProgress })), 30));
    if (!this.fxWorker) return local();
    return new Promise((res, rej) => {
      const id = ++this.jobId, copy = data.slice();
      this.fxJobs.set(id, { res, rej, onProgress, fallback: () => local().then(res, rej) });
      this.fxWorker.postMessage({ id, data: copy, sr, opt }, [copy.buffer]);
    });
  }
  analyze(data, sr, from = 0) { return enhanceCore(data, sr, { from, analyzeOnly: true }).stats; }

  // ---------- Mikrofon ----------
  async openMic(deviceId) {
    await this.ensure();
    if (this.mic && this.mic.deviceId === deviceId && this.mic.stream.active) return this.mic;
    this.closeMic();
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 } };
    if (deviceId) audio.deviceId = { exact: deviceId };
    audioSession('play-and-record');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio }); } catch (e) { audioSession('playback'); throw e; }
    const ctx = this.ctx, src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser(); analyser.fftSize = 2048; src.connect(analyser);
    let node, kind;
    try {
      if (!this.workletLoaded) { await ctx.audioWorklet.addModule(blobURL(REC_SRC)); this.workletLoaded = true; }
      node = new AudioWorkletNode(ctx, 'bk-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      kind = 'worklet';
    } catch (e) {
      node = ctx.createScriptProcessor(4096, 2, 1); kind = 'script';
      node.onaudioprocess = ev => {
        const cap = this.cap; if (!cap) return;
        const a = ev.inputBuffer.getChannelData(0), b = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : null;
        const c = new Float32Array(a.length);
        for (let i = 0; i < a.length; i++) c[i] = b ? (a[i] + b[i]) * 0.5 : a[i];
        if (cap.frame == null) cap.frame = Math.round(ev.playbackTime * ctx.sampleRate) - a.length;
        cap.chunks.push(c); this.watchOver(cap, c);
      };
    }
    const sink = ctx.createGain(); sink.gain.value = 0;
    src.connect(node); node.connect(sink); analyser.connect(sink); sink.connect(ctx.destination);
    const tr = stream.getAudioTracks()[0];
    this.mic = { stream, src, analyser, node, kind, sink, deviceId, label: tr ? tr.label : '', settings: tr && tr.getSettings ? tr.getSettings() : {} };
    if (kind === 'worklet') node.port.onmessage = e => {
      const cap = this.cap, m = e.data;
      if (m.type === 'stopped') { if (this.capDone) this.capDone(); return; }
      if (!cap) return;
      if (m.type === 'start') cap.frame = m.frame; else if (m.type === 'chunk') { cap.chunks.push(m.data); this.watchOver(cap, m.data); }
    };
    return this.mic;
  }
  closeMic() {
    if (!this.mic) return;
    this.mic.stream.getTracks().forEach(t => t.stop());
    try { this.mic.src.disconnect(); this.mic.node.disconnect(); this.mic.sink.disconnect(); this.mic.analyser.disconnect(); } catch (e) { /* ignore */ }
    this.mic = null; this.wantFresh = true;
    audioSession('playback');
  }
  // Übersteuerung beim Aufnehmen mitzählen (für die Warnung „Zu laut“)
  watchOver(cap, c) {
    let pk = 0; for (let i = 0; i < c.length; i++) { const v = c[i] < 0 ? -c[i] : c[i]; if (v > pk) pk = v; }
    if (pk > cap.peak) cap.peak = pk;
    if (pk >= 0.98) { cap.overN++; cap.overAt = performance.now(); }
  }
  startCapture() {
    if (!this.mic) throw new Error('Kein Mikrofon');
    this.cap = { chunks: [], frame: null, peak: 0, overN: 0, overAt: 0 };
    if (this.mic.kind === 'worklet') this.mic.node.port.postMessage('start');
  }
  async stopCapture() {
    const cap = this.cap; if (!cap) return null;
    if (this.mic && this.mic.kind === 'worklet') {
      await new Promise(res => { this.capDone = res; this.mic.node.port.postMessage('stop'); setTimeout(res, 800); });
      this.capDone = null;
    }
    this.cap = null;
    const n = cap.chunks.reduce((s, c) => s + c.length, 0), data = new Float32Array(n);
    let o = 0; for (const c of cap.chunks) { data.set(c, o); o += c.length; }
    return { data, frame: cap.frame == null ? 0 : cap.frame, sr: this.ctx.sampleRate, peak: cap.peak, overN: cap.overN };
  }
  level() {
    if (!this.mic) return 0;
    const a = this.mic.analyser, buf = this.lvlBuf || (this.lvlBuf = new Float32Array(a.fftSize));
    a.getFloatTimeDomainData(buf);
    let m = 0; for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > m) m = v; }
    return m;
  }
  pitch() {
    if (!this.mic) return null;
    const a = this.mic.analyser, buf = this.lvlBuf || (this.lvlBuf = new Float32Array(a.fftSize));
    a.getFloatTimeDomainData(buf);
    return detectPitch(buf, this.ctx.sampleRate);
  }
  defaultLatency() { const c = this.ctx; return c ? (c.baseLatency || 0.01) + (c.outputLatency || 0) + 0.012 : 0.04; }

  // ---------- Wiedergabe ----------
  scheduleTracks(ctx, graph, tracks, fromPos, T0, revAmt, keep) {
    const anySolo = tracks.some(t => t.solo);
    let missing = 0;
    for (const tr of tracks) {
      if (tr.mute || (anySolo && !tr.solo)) continue;
      const tc = toneChain(ctx, tr.tone);
      const vol = ctx.createGain(); vol.gain.value = tr.vol;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      tc.output.connect(vol);
      const out = pan || vol; if (pan) { pan.pan.value = tr.pan || 0; vol.connect(pan); }
      out.connect(graph.mixIn);
      const send = ctx.createGain(); send.gain.value = revAmt; out.connect(send); send.connect(graph.revIn);
      if (keep) this.trackNodes.set(tr.id, { vol, pan });
      for (const c of tr.clips) {
        const v = this.variant(c.srcId, tr.shift);
        if (!v || !v.ready) { missing++; continue; }
        if (c.start + c.dur <= fromPos) continue;
        let when = T0 + (c.start - fromPos), off = c.offset, dur = c.dur, cut = false;
        if (when < T0) { const skip = T0 - when; when = T0; off += skip; dur -= skip; cut = true; }
        if (off < 0) { when -= off; dur += off; off = 0; }
        if (dur <= 0.005) continue;
        const src = ctx.createBufferSource(); src.buffer = v.ab;
        const g = ctx.createGain(), gain = c.gain == null ? 1 : c.gain;
        const fi = Math.min(dur / 2, cut ? 0.005 : Math.max(0.005, c.fadeIn || 0)), fo = Math.min(dur / 2, Math.max(0.005, c.fadeOut || 0));
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + fi);
        g.gain.setValueAtTime(gain, when + dur - fo); g.gain.linearRampToValueAtTime(0, when + dur);
        src.connect(g); g.connect(tc.input);
        src.start(when, off, dur);
        if (keep) this.live.push(src);
      }
    }
    return missing;
  }
  play(o) {
    const ctx = this.ctx; this.stop();
    const T0 = ctx.currentTime + 0.15 + (o.preroll || 0);
    this.T0 = T0; this.fromPos = o.fromPos; this.playing = true;
    this.graph.auto.gain.value = Engine.headroom(o.tracks || []);
    const missing = this.scheduleTracks(ctx, this.graph, o.tracks || [], o.fromPos, T0, 1, true);
    this.events = (o.events || []).slice().sort((a, b) => a.t - b.t); this.evIdx = 0;
    this.timer = setInterval(() => this.pump(), 25); this.pump();
    return missing;
  }
  pump() {
    const ctx = this.ctx, horizon = ctx.currentTime + 0.3;
    while (this.evIdx < this.events.length) {
      const ev = this.events[this.evIdx], when = this.T0 + (ev.t - this.fromPos);
      if (when > horizon) break;
      this.evIdx++;
      if (when < ctx.currentTime - 0.02) continue;
      if (ev.type === 'click') this.click(when, ev.accent, ev.soft);
      else if (ev.type === 'say') this.say(when, ev.n, ev.rate);
      else this.synthNote(ctx, this.guide, when, ev.dur, ev.midi, ev.timbre, ev.vel, true);
    }
  }
  pos() { return this.playing ? this.fromPos + (this.ctx.currentTime - this.T0) - (this.ctx.outputLatency || 0) : null; }
  stop() {
    clearInterval(this.timer); this.timer = null;
    for (const n of this.live) { try { n.stop(); } catch (e) { /* ignore */ } }
    this.live = []; this.trackNodes.clear(); this.playing = false; this.lastSay = null;
  }
  click(when, accent, soft) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = accent ? 1760 : 1175;
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime((accent ? 0.55 : 0.35) * (soft ? 0.5 : 1), when + 0.002); g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
    o.connect(g); g.connect(this.metro); o.start(when); o.stop(when + 0.06); this.live.push(o);
  }
  // Gesprochene Zahlen fürs Einzählen laden (einmalig). src: { 1: base64-MP3, … }
  async loadVoice(src) {
    if (this.voiceBufs) return true;
    await this.ensure();
    const bufs = {};
    await Promise.all(Object.entries(src).map(async ([k, b64]) => {
      try {
        const bin = atob(b64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const ab = await this.ctx.decodeAudioData(u.buffer);
        bufs[k] = { ab, pc: voiceCenter(ab) };
      } catch (e) { /* ohne dieses Wort */ }
    }));
    if (Object.keys(bufs).length) this.voiceBufs = bufs;
    return !!this.voiceBufs;
  }
  // Wort so starten, dass sein Vokal (der hörbare „Schlag“) genau auf when fällt
  say(when, n, rate = 1) {
    const v = this.voiceBufs && this.voiceBufs[n]; if (!v) return;
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = v.ab; src.playbackRate.value = rate;
    const start = Math.max(ctx.currentTime, when - v.pc / rate);
    const p = this.lastSay;
    if (p && p.end > start) { p.g.gain.setValueAtTime(1, Math.max(ctx.currentTime, start - 0.025)); p.g.gain.linearRampToValueAtTime(0, start); }
    src.connect(g); g.connect(this.voice); src.start(start);
    this.lastSay = { g, end: start + v.ab.duration / rate };
    this.live.push(src);
  }
  synthNote(ctx, dest, when, dur, m, timbre = 'brass', vel = 1, keep) {
    const T = TIMBRE[timbre] || TIMBRE.brass, f = 440 * Math.pow(2, (m - 69) / 12);
    const o = ctx.createOscillator(); o.type = T.wave; o.frequency.value = f;
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.Q.value = T.q;
    const top = Math.min(16000, f * T.cut);
    flt.frequency.setValueAtTime(f * 1.3, when); flt.frequency.linearRampToValueAtTime(top, when + T.a * 1.6);
    const g = ctx.createGain(), peak = T.gain * vel;
    const end = when + Math.max(0.06, dur * 0.92);
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + T.a);
    g.gain.linearRampToValueAtTime(peak * 0.78, Math.max(when + T.a + 0.01, when + (end - when) * 0.6));
    g.gain.linearRampToValueAtTime(0, end + T.r);
    o.connect(flt); flt.connect(g); g.connect(dest); o.start(when); o.stop(end + T.r + 0.05);
    if (keep) this.live.push(o);
  }
  async renderMix({ tracks, from = 0, to, reverb = 0.25, master = 0.9, tail = 2.5 }) {
    await this.ensure();
    const sr = this.ctx.sampleRate, len = Math.max(1, Math.ceil((to - from + tail) * sr));
    for (const tr of tracks) for (const c of tr.clips) await this.whenReady(c.srcId, tr.shift);
    const oc = new OfflineAudioContext(2, len, sr);
    const g = this.buildGraph(oc, oc.destination); g.mixIn.gain.value = master; g.revOut.gain.value = reverb; g.auto.gain.value = Engine.headroom(tracks);
    this.scheduleTracks(oc, g, tracks, from, 0, 1, false);
    return oc.startRendering();
  }
  async decodeFile(arrayBuffer) {
    await this.ensure();
    const ab = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
    const n = ab.length, out = new Float32Array(n);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ab.numberOfChannels; }
    return { data: out, sr: ab.sampleRate };
  }
  // Latenzmessung: Klicks abspielen und Einsätze im Mikrofonsignal suchen
  async calibrate(n = 8, interval = 0.6) {
    await this.ensure();
    if (!this.mic) throw new Error('Kein Mikrofon');
    const ctx = this.ctx;
    this.startCapture();
    await new Promise(r => setTimeout(r, 120));
    const t0 = ctx.currentTime + 0.6, times = [];
    for (let i = 0; i < n; i++) { const t = t0 + i * interval; times.push(t); this.click(t, true); }
    await new Promise(r => setTimeout(r, (0.6 + n * interval + 0.8) * 1000));
    const cap = await this.stopCapture();
    const sr = cap.sr, x = cap.data, base = cap.frame / sr;
    const idx = t => Math.round((t - base) * sr);
    const noiseEnd = Math.max(1, Math.min(x.length, idx(t0) - Math.round(0.05 * sr)));
    let noise = 0; for (let i = 0; i < noiseEnd; i++) noise = Math.max(noise, Math.abs(x[i]));
    const delays = [];
    for (const t of times) {
      const a = Math.max(0, idx(t)), b = Math.min(x.length, idx(t + Math.min(0.55, interval - 0.05)));
      let pk = 0; for (let i = a; i < b; i++) pk = Math.max(pk, Math.abs(x[i]));
      if (pk < Math.max(0.02, noise * 2.5)) continue;
      const thr = Math.max(noise * 1.8, pk * 0.35);
      for (let i = a; i < b; i++) if (Math.abs(x[i]) > thr) { delays.push((i - a) / sr); break; }
    }
    if (delays.length < 3) return { latency: null, found: delays.length };
    delays.sort((p, q) => p - q);
    return { latency: delays[delays.length >> 1], found: delays.length };
  }
}

// Arrangeur: Harmonisierung der Melodie + Stimmen für die Blaskapelle
import { TPQ, mod, midi, pc, tr, octUp, keyAlter, rootName, meterInfo, toEvents, eventsEnd, totalTicks, measureList, fifthsOfInterval } from './music.js';

// Bereiche klingend (MIDI). iv = Transposition notiert = klingend + Intervall [Buchstaben, Halbtöne]
export const INSTR = {
  fluegelhorn: { name: 'Flügelhorn', iv: [1, 2], clef: 'treble', full: [52, 82], win: [53, 77], mel: 0, timbre: 'brass', tone: 'neutral' },
  trompete: { name: 'Trompete', iv: [1, 2], clef: 'treble', full: [52, 84], win: [55, 75], mel: 0, timbre: 'bright', tone: 'hell' },
  klarinette: { name: 'Klarinette', iv: [1, 2], clef: 'treble', full: [50, 91], win: [60, 89], mel: 12, timbre: 'reed', tone: 'schlank' },
  esklarinette: { name: 'Es-Klarinette', iv: [-2, -3], clef: 'treble', full: [55, 94], win: [67, 89], mel: 12, timbre: 'reed', tone: 'schlank' },
  tenorhorn: { name: 'Tenorhorn', iv: [8, 14], clef: 'treble', full: [40, 72], win: [46, 67], mel: -12, timbre: 'brass', tone: 'warm' },
  bariton: { name: 'Bariton', iv: [0, 0], clef: 'bass', full: [34, 70], win: [41, 62], mel: -12, timbre: 'brass', tone: 'warm' },
  horn: { name: 'Horn in F', iv: [4, 7], clef: 'treble', full: [41, 77], win: [53, 70], mel: -12, timbre: 'horn', tone: 'dunkel' },
  eshorn: { name: 'Es-Horn', iv: [5, 9], clef: 'treble', full: [43, 74], win: [51, 68], mel: -12, timbre: 'horn', tone: 'dunkel' },
  posaune: { name: 'Posaune', iv: [0, 0], clef: 'bass', full: [40, 74], win: [45, 66], mel: -12, timbre: 'brass', tone: 'warm' },
  tuba: { name: 'Tuba', iv: [0, 0], clef: 'bass', full: [28, 58], win: [31, 52], mel: -24, timbre: 'bass', tone: 'tuba' },
};

export const ROLES = {
  mel: 'Melodie', v2: '2. Stimme (Terz)', v3: '3. Stimme', gegen: 'Gegenstimme', gegen2: 'Gegenstimme, Terz darunter',
  nach1: 'Nachschlag oben', nach2: 'Nachschlag Mitte', nach3: 'Nachschlag unten',
  pad1: 'Liegende Harmonie oben', pad2: 'Liegende Harmonie Mitte', pad3: 'Liegende Harmonie unten', bass: 'Bass',
};

export const PRESETS = {
  boehmisch: { name: 'Böhmische Besetzung (13)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['klarinette', 'mel'], ['klarinette', 'v2'], ['tenorhorn', 'gegen'], ['bariton', 'gegen2'], ['trompete', 'nach1'], ['trompete', 'nach2'], ['trompete', 'nach3'], ['posaune', 'pad1'], ['posaune', 'pad2'], ['posaune', 'pad3'], ['tuba', 'bass']] },
  klein: { name: 'Kleine Besetzung (7)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['tenorhorn', 'gegen'], ['bariton', 'gegen2'], ['trompete', 'nach1'], ['trompete', 'nach2'], ['tuba', 'bass']] },
  voll: { name: 'Volle Blaskapelle (20)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['fluegelhorn', 'v3'], ['esklarinette', 'mel'], ['klarinette', 'mel'], ['klarinette', 'v2'], ['klarinette', 'v3'], ['trompete', 'mel'], ['trompete', 'v2'], ['trompete', 'v3'], ['tenorhorn', 'gegen'], ['tenorhorn', 'gegen2'], ['bariton', 'gegen'], ['horn', 'nach1'], ['horn', 'nach2'], ['horn', 'nach3'], ['posaune', 'pad1'], ['posaune', 'pad2'], ['posaune', 'pad3'], ['tuba', 'bass']] },
  choral: { name: 'Choral (5)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['tenorhorn', 'v3'], ['posaune', 'pad2'], ['tuba', 'bass']] },
};

export const STYLES = { polka: 'Polka (Nachschlag)', marsch: 'Marsch', walzer: 'Walzer', choral: 'Choral / getragen' };

const Q = { maj: [[0, 0], [2, 4], [4, 7]], min: [[0, 0], [2, 3], [4, 7]], dom7: [[0, 0], [2, 4], [4, 7], [6, 10]], dim: [[0, 0], [2, 3], [4, 6]] };
const SUFFIX = { maj: '', min: 'm', dom7: '7', dim: '°' };

export function keyCtx(fifths, mode) {
  const minor = mode === 'minor';
  let L = mod(4 * fifths, 7);
  if (minor) L = mod(L - 2, 7);
  const tonic = { s: L, a: keyAlter(L, fifths) };
  return { f: fifths, minor, tonic };
}

function mkChord(key, deg, q, id, prior, target) {
  const L = key.tonic.s + deg;
  const root = { s: L, a: keyAlter(mod(L, 7), key.f) };
  const tones = Q[q].map(([dl, ds]) => tr(root, dl, ds));
  return { id, deg: mod(deg, 7), q, prior, target, root, tones, pcs: tones.map(pc), rootPc: pc(root), sev: q === 'dom7' ? pc(tones[3]) : -1, third: pc(tones[1]) };
}

export function chordSet(key) {
  const c = (...a) => mkChord(key, ...a);
  if (!key.minor) return [
    c(0, 'maj', 'I', 0.5), c(3, 'maj', 'IV', 0.3), c(4, 'dom7', 'V7', 0.35), c(4, 'maj', 'V', 0.15), c(1, 'min', 'ii', 0), c(5, 'min', 'vi', 0),
    c(2, 'min', 'iii', -0.35), c(1, 'dom7', 'V7/V', -0.45, 'V'), c(0, 'dom7', 'V7/IV', -0.6, 'IV'), c(2, 'dom7', 'V7/vi', -0.65, 'vi'), c(5, 'dom7', 'V7/ii', -0.7, 'ii'),
  ];
  // Moll: V mit Leitton (harmonisch)
  const V7 = mkChord(key, 4, 'dom7', 'V7', 0.35), V = mkChord(key, 4, 'maj', 'V', 0.1);
  return [c(0, 'min', 'i', 0.5), c(3, 'min', 'iv', 0.25), V7, V, c(5, 'maj', 'VI', 0), c(2, 'maj', 'III', -0.1), c(6, 'maj', 'VII', -0.2), c(3, 'maj', 'IV', -0.5), c(4, 'dom7', 'V7/III', -0.6, 'III')];
}

export function chordLabel(ch, dl = 0, ds = 0) { return rootName(tr(ch.root, dl, ds)) + SUFFIX[ch.q]; }

// ---------- Harmonisierung ----------
export function segmentsFor(meter, pickup, totalT, rate) {
  const segs = [];
  if (pickup > 0) segs.push({ t0: 0, t1: pickup, pickup: true });
  let r = rate;
  if (r === 'auto') r = (meter.num === 4 && meter.den === 4) || (meter.num === 12 && meter.den === 8) ? 'half' : 'bar';
  for (let t = pickup; t < totalT; t += meter.barT) {
    if (r === 'half' && meter.beats % 2 === 0) { const h = meter.barT / 2; segs.push({ t0: t, t1: t + h, bar: true }, { t0: t + h, t1: t + meter.barT }); }
    else if (r === 'beat') { for (let b = 0; b < meter.beats; b++) segs.push({ t0: t + b * meter.beatT, t1: t + (b + 1) * meter.beatT, bar: b === 0 }); }
    else segs.push({ t0: t, t1: t + meter.barT, bar: true });
  }
  return segs;
}

function noteScore(ch, mel, seg, meter, pickup) {
  let sc = ch.prior, any = false;
  for (const e of mel) {
    if (!e.p) continue;
    const a = Math.max(e.t, seg.t0), b = Math.min(e.t + e.d, seg.t1);
    if (b <= a) continue;
    any = true;
    const pos = mod(a - pickup, meter.barT);
    const onset = a === e.t;
    let strong = !onset ? 0.5 : pos === 0 ? 1.2 : pos % meter.beatT === 0 ? 0.8 : 0.35;
    const w = strong * Math.min(b - a, 2 * TPQ) / TPQ;
    const p = pc(e.p);
    if (ch.pcs.includes(p)) sc += w * (p === ch.rootPc ? 1.05 : p === ch.sev ? 0.8 : 1);
    else sc -= w * 1.25;
  }
  if (!any) sc *= 0.5;
  return sc;
}

function transScore(a, b) {
  if (a.id === b.id) return 0.15;
  let s = 0;
  const step = mod(b.deg - a.deg, 7);
  if (step === 3) s += 0.3;
  if (step === 1) s += 0.1;
  if ((a.id === 'V' || a.id === 'V7') && b.deg === 0) s += 0.35;
  if ((a.id === 'V' || a.id === 'V7') && (b.id === 'IV' || b.id === 'iv')) s -= 0.45;
  if (a.target) s += b.id === a.target ? 0.7 : -0.9;
  return s;
}

export function harmonize(mel, segs, cands, meter, pickup, overrides = {}) {
  const n = segs.length, C = cands.length;
  const dom = cands.findIndex(c => c.id === 'V7');
  const local = segs.map((seg, i) => cands.map((ch, k) => {
    let s = noteScore(ch, mel, seg, meter, pickup);
    if (i === n - 1 && k === 0) s += 2.2;
    if (i === n - 2 && (ch.id === 'V7' || ch.id === 'V')) s += 0.5;
    if (seg.pickup && (k === 0 || k === dom)) s += 0.25;
    if (i === (segs[0].pickup ? 1 : 0) && k === 0) s += 0.5;
    if (overrides[i] != null) s = overrides[i] === ch.id ? 100 : -100;
    return s;
  }));
  const best = local.map(() => new Float64Array(C).fill(-1e9)), from = local.map(() => new Int16Array(C));
  for (let k = 0; k < C; k++) best[0][k] = local[0][k];
  for (let i = 1; i < n; i++) for (let k = 0; k < C; k++) {
    let bv = -1e9, bj = 0;
    for (let j = 0; j < C; j++) { const v = best[i - 1][j] + transScore(cands[j], cands[k]); if (v > bv) { bv = v; bj = j; } }
    best[i][k] = bv + local[i][k]; from[i][k] = bj;
  }
  const res = new Array(n);
  let k = 0; for (let j = 1; j < C; j++) if (best[n - 1][j] > best[n - 1][k]) k = j;
  for (let i = n - 1; i >= 0; i--) { res[i] = k; k = from[i][k]; }
  return res;
}

// ---------- Hilfen für Stimmen ----------
function chordAt(segs, t) {
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].t0 <= t) lo = m; else hi = m - 1; }
  return segs[lo].chord;
}
function stepPitch(p, steps, key, ch) {
  const s = p.s + steps, L = mod(s, 7);
  const ct = ch && ch.tones.find(t => mod(t.s, 7) === L);
  return { s, a: ct ? ct.a : keyAlter(L, key.f) };
}
// Akkordton direkt unter p (gleicher Buchstabe, nächste Lage darunter)
function chordTonesBelow(p, ch) {
  const m = midi(p), out = [];
  for (const t of ch.tones) {
    const L = mod(t.s, 7);
    let s = p.s - 1; while (mod(s, 7) !== L) s--;
    const q = { s, a: t.a }, iv = m - midi(q);
    if (iv > 0) out.push({ q, iv }); else out.push({ q: octUp(q, -1), iv: iv + 12 });
  }
  return out;
}
const RANK = { 3: 0, 4: 0, 5: 1, 8: 2, 9: 2, 7: 4, 6: 5, 2: 6, 10: 6 };
function lowerVoice(m, ch, key, short, avoid) {
  const third = stepPitch(m, -2, key, ch);
  if (short) return third;
  const bad = q => !!avoid && avoid.has(pc(q));
  if (ch.pcs.includes(pc(third)) && !bad(third)) return third;
  const c = chordTonesBelow(m, ch).filter(x => x.iv >= 2 && x.iv <= 10);
  const r = x => (RANK[x.iv] ?? 9) + (bad(x.q) ? 3 : 0);
  c.sort((x, y) => r(x) - r(y));
  return c.length ? c[0].q : third;
}
function isShort(e, ch, meter, pickup) {
  const onBeat = mod(e.t - pickup, meter.beatT) === 0;
  return e.d < 12 || (!onBeat && e.d <= 12 && !ch.pcs.includes(pc(e.p)));
}

function shiftEvents(ev, k) { return k ? ev.map(e => ({ ...e, p: e.p && octUp(e.p, k) })) : ev; }
function fitScore(ev, lo, hi) {
  let s = 0;
  for (const e of ev) if (e.p) { const m = midi(e.p); s += m < lo ? lo - m : m > hi ? m - hi : 0; }
  return s;
}
// Oktavlage wählen, die am besten in [lo,hi] passt
function bestOct(ev, lo, hi, prefer = 0) {
  let bk = 0, bs = 1e9;
  for (let k = -3; k <= 3; k++) {
    const s = fitScore(shiftEvents(ev, k), lo, hi) + Math.abs(k * 12 - prefer) * 0.8;
    if (s < bs) { bs = s; bk = k; }
  }
  return bk;
}
function foldInto(ev, lo, hi) {
  return ev.map(e => {
    if (!e.p) return e;
    let p = e.p;
    while (midi(p) < lo) p = octUp(p, 1);
    while (midi(p) > hi) p = octUp(p, -1);
    return { ...e, p };
  });
}
function mergeTies(ev) {
  const out = [];
  for (const e of ev) {
    const last = out[out.length - 1];
    if (last && last.p && e.p && last.merge && e.merge && last.t + last.d === e.t && midi(last.p) === midi(e.p)) { last.d += e.d; continue; }
    out.push({ ...e });
  }
  return out;
}

// Dreistimmige Akkordlagen mit kleiner Bewegung
function voicings(segs, lo, hi) {
  let prev = null; const center = (lo + hi) / 2;
  return segs.map(seg => {
    const ch = seg.chord, pool = [];
    ch.tones.forEach((t, ti) => { for (let o = 0; o < 10; o++) { const q = { s: mod(t.s, 7) + 7 * o, a: t.a }, m = midi(q); if (m >= lo && m <= hi) pool.push({ q, m, ti }); } });
    let best = null, bs = 1e9;
    for (let i = 0; i < pool.length; i++) for (let j = 0; j < pool.length; j++) for (let k = 0; k < pool.length; k++) {
      const A = pool[i], B = pool[j], C = pool[k];
      if (!(A.m > B.m && B.m > C.m)) continue;
      if (A.m - C.m > 12 || A.m - B.m < 2 || B.m - C.m < 2) continue;
      const used = [A.ti, B.ti, C.ti];
      let s = 0;
      if (!used.includes(1)) s += 10;
      if (ch.q === 'dom7' && !used.includes(3)) s += 4;
      if (!used.includes(0)) s += ch.q === 'dom7' ? 1 : 3;
      if (!used.includes(2)) s += 0.5;
      if (used.filter(x => x === 1).length > 1) s += 3;
      if (prev) s += (Math.abs(A.m - prev[0].m) + Math.abs(B.m - prev[1].m) + Math.abs(C.m - prev[2].m)) * 0.5;
      s += Math.abs((A.m + B.m + C.m) / 3 - center) * 0.2;
      if (s < bs) { bs = s; best = [A, B, C]; }
    }
    if (!best) best = prev || [pool[0], pool[0], pool[0]];
    prev = best;
    return best.map(x => x.q);
  });
}

function accompPattern(meter, style) {
  const { num, den, barT, beatT } = meter;
  if (style === 'choral') return null;
  if (num === 2 && den === 4) return { bass: [[0, 24, 'root'], [24, 24, 'fifth']], nach: [[12, 12], [36, 12]] };
  if ((num === 4 && den === 4) || (num === 2 && den === 2)) return { bass: [[0, 24, 'root'], [48, 24, 'fifth']], nach: [[24, 24], [72, 24]] };
  if (num === 3 && den === 4) return { bass: [[0, 24, 'root']], nach: [[24, 24], [48, 24]] };
  if (num === 3 && den === 8) return { bass: [[0, 12, 'root']], nach: [[12, 12], [24, 12]] };
  if (meter.compound) {
    const bass = [], nach = [];
    for (let b = 0; b < meter.beats; b++) { if (b % 2 === 0 || meter.beats === 2) bass.push([b * 36, 12, b === 0 ? 'root' : 'fifth']); nach.push([b * 36 + 12, 12], [b * 36 + 24, 12]); }
    return { bass, nach };
  }
  const bass = [[0, beatT, 'root']], nach = [];
  for (let t = beatT; t < barT; t += beatT) nach.push([t, beatT]);
  return { bass, nach };
}

// ---------- Hauptfunktion ----------
export function arrange(score, arr, fRange = [55, 79]) {
  const meter = meterInfo(score.num, score.den);
  const pickup = score.pickup || 0;
  const melW = toEvents(score.notes);
  const mel = melW.map(e => ({ ...e, p: e.p && tr(e.p, -1, -2) }));
  // gebundene Noten zusammenfassen (für Harmonie/Stimmen)
  const end = eventsEnd(mel);
  const totalT = totalTicks(end, meter, pickup);
  const fC = score.keyFifths - 2;
  const key = keyCtx(fC, score.mode);
  const cands = chordSet(key);
  const segs = segmentsFor(meter, pickup, totalT, arr.chordRate || 'auto');
  const idx = harmonize(mel, segs, cands, meter, pickup, arr.chordOverrides || {});
  segs.forEach((s, i) => { s.chord = cands[idx[i]]; s.auto = !(arr.chordOverrides || {})[i]; });
  const CH = t => chordAt(segs, t);
  const style = arr.style || 'polka';
  const measures = measureList(totalT, meter, pickup);

  // 2. und 3. Stimme (homorhythmisch)
  const v2 = [], v3 = [];
  mel.forEach((e, i) => {
    if (!e.p) { v2.push({ ...e }); v3.push({ ...e }); return; }
    const prev = mel[i - 1];
    if (prev && prev.p && prev.tie && midi(prev.p) === midi(e.p)) {
      v2.push({ ...e, p: v2[i - 1].p }); v3.push({ ...e, p: v3[i - 1].p }); return;
    }
    const ch = CH(e.t), short = isShort(e, ch, meter, pickup);
    const a = lowerVoice(e.p, ch, key, short);
    const b = lowerVoice(a, ch, key, short, new Set([pc(e.p), pc(a)]));
    v2.push({ ...e, p: a }); v3.push({ ...e, p: b });
  });

  // Gegenstimme
  const gegen = [];
  {
    let cur = null;
    const near = (ch, ref, lo, hi, prefer) => {
      let best = null, bs = 1e9;
      ch.tones.forEach((t, ti) => { for (let o = 1; o < 8; o++) { const q = { s: mod(t.s, 7) + 7 * o, a: t.a }, m = midi(q); if (m < lo || m > hi) continue; const s = Math.abs(m - ref) + (prefer.includes(ti) ? 0 : 2.5); if (s < bs) { bs = s; best = q; } } });
      return best;
    };
    const [lo, hi] = [50, 67];
    measures.forEach(([t0, t1], mi) => {
      if (t1 - t0 < meter.barT) return; // Auftakt: Pause
      const onsets = mel.filter(e => e.p && e.t >= t0 && e.t < t1 && !(mel[e.i - 1] && mel[e.i - 1].tie));
      const half = t0 + (t1 - t0) / 2;
      const busy = onsets.length >= 3 && onsets.some(e => e.t >= half);
      const ch0 = CH(t0);
      const ref = cur ? midi(cur) : 58;
      const last = mi === measures.length - 1;
      if (busy || last) {
        for (const s of segs.filter(s => s.t0 >= t0 && s.t0 < t1)) {
          const q = near(s.chord, cur ? midi(cur) : ref, lo, hi, [1, 2]);
          gegen.push({ t: s.t0, d: s.t1 - s.t0, p: q, merge: true }); cur = q;
        }
        return;
      }
      const unit = meter.compound ? 12 : meter.den === 2 ? 24 : 12;
      let runStart = meter.num === 3 && meter.den === 4 ? t0 + 24 : half;
      const q0 = near(ch0, ref, lo, hi, [1, 2]);
      gegen.push({ t: t0, d: runStart - t0, p: q0 }); cur = q0;
      const n = Math.round((t1 - runStart) / unit);
      const nextCh = CH(t1);
      const target = near(nextCh, midi(q0) + (midi(q0) > 60 ? -4 : 4), lo, hi, [0, 1, 2]);
      const dir = midi(target) >= midi(q0) ? 1 : -1;
      let run = [];
      for (let k = 0; k < n; k++) {
        const st = target.s - dir * (n - k);
        const tt = runStart + k * unit;
        run.push({ t: tt, d: unit, p: stepPitch({ s: st, a: 0 }, 0, key, CH(tt)) });
      }
      const mx = Math.max(...run.map(r => midi(r.p))), mn = Math.min(...run.map(r => midi(r.p)));
      if (mx > hi + 2) run = shiftEvents(run, -1); else if (mn < lo - 2) run = shiftEvents(run, 1);
      gegen.push(...run); cur = run[run.length - 1].p;
    });
  }
  const gegenM = mergeTies(gegen);
  const gegen2 = gegenM.map(e => {
    if (!e.p) return e;
    const ch = CH(e.t);
    const third = stepPitch(e.p, -2, key, ch), sixth = stepPitch(e.p, -5, key, ch);
    const strong = mod(e.t - pickup, meter.barT) === 0 && e.d >= TPQ;
    if (ch.pcs.includes(pc(third))) return { ...e, p: third };
    if (ch.pcs.includes(pc(sixth))) return { ...e, p: sixth };
    if (!strong) return { ...e, p: third };
    return { ...e, p: lowerVoice(e.p, ch, key, false) };
  });

  // Begleitung: Bass, Nachschlag, liegende Harmonie
  const pat = accompPattern(meter, style === 'choral' ? 'choral' : 'x');
  const lastBar = measures[measures.length - 1];
  const melLast = [...mel].reverse().find(e => e.p);
  const endDur = melLast && melLast.t === lastBar[0] ? Math.min(melLast.d, meter.barT) : meter.beatT;
  const bassEv = [], nachSlots = [], padSlots = [];
  {
    let prevBass = 40, lastChord = null;
    const bassPitch = (ch, kind, ref) => {
      const opts = [];
      const r = ch.root;
      for (let o = 1; o < 6; o++) {
        const q = { s: mod(r.s, 7) + 7 * o, a: r.a };
        if (kind === 'root') opts.push(q);
        else { const f5 = tr(q, 4, 7); opts.push(f5, tr(q, -3, -5)); }
      }
      let best = null, bs = 1e9;
      for (const q of opts) { const m = midi(q); if (m < 31 || m > 52) continue; const s = kind === 'root' ? Math.abs(m - ref) * 0.5 + Math.abs(m - 38) : Math.abs(m - ref); if (s < bs) { bs = s; best = q; } }
      return best || opts[1];
    };
    measures.forEach(([t0, t1], mi) => {
      if (t1 - t0 < meter.barT) return;
      if (mi === measures.length - 1) {
        const ch = CH(t0);
        const b = bassPitch(ch, 'root', prevBass);
        bassEv.push({ t: t0, d: endDur, p: b });
        nachSlots.push({ t: t0, d: endDur, ch }); padSlots.push({ t: t0, d: endDur, ch });
        return;
      }
      if (!pat) {
        for (const s of segs.filter(s => s.t0 >= t0 && s.t0 < t1)) {
          const b = bassPitch(s.chord, 'root', prevBass); prevBass = midi(b);
          bassEv.push({ t: s.t0, d: s.t1 - s.t0, p: b });
          nachSlots.push({ t: s.t0, d: s.t1 - s.t0, ch: s.chord, merge: true });
        }
      } else {
        pat.bass.forEach(([off, d, kind], k) => {
          const t = t0 + off, ch = CH(t);
          let kd = ch !== lastChord ? 'root' : kind;
          let b = bassPitch(ch, kd, prevBass);
          // Marsch: Durchgangston vor Akkordwechsel
          const nextT = k < pat.bass.length - 1 ? t0 + pat.bass[k + 1][0] : t1;
          const nch = CH(nextT);
          if (style === 'marsch' && kd !== 'root' && nch !== ch) {
            const nr = bassPitch(nch, 'root', midi(b));
            b = stepPitch(nr, midi(nr) > midi(b) ? -1 : 1, key, ch);
          }
          bassEv.push({ t, d, p: b }); prevBass = midi(b); lastChord = ch;
        });
        pat.nach.forEach(([off, d]) => { const t = t0 + off; nachSlots.push({ t, d, ch: CH(t) }); });
      }
      for (const s of segs.filter(s => s.t0 >= t0 && s.t0 < t1)) padSlots.push({ t: s.t0, d: s.t1 - s.t0, ch: s.chord, merge: true });
    });
  }
  const voiceCache = {};
  const accVoice = (slots, lo, hi, n) => {
    const keyC = `${lo}|${hi}|${slots === padSlots ? 'p' : 'n'}`;
    if (!voiceCache[keyC]) {
      // je Akkordwechsel eine Lage (ruhige Stimmführung)
      const uniq = []; let last = null;
      for (const s of slots) { if (s.ch !== last) uniq.push({ chord: s.ch }); last = s.ch; }
      const vs = voicings(uniq, lo, hi);
      let u = -1; last = null;
      voiceCache[keyC] = slots.map(s => { if (s.ch !== last) u++; last = s.ch; return vs[u]; });
    }
    return mergeTies(slots.map((s, i) => ({ t: s.t, d: s.d, p: voiceCache[keyC][i][n], merge: s.merge })));
  };

  // Teile erzeugen
  const counts = {}, seen = {};
  const on = arr.parts.filter(p => p.on !== false);
  on.forEach(p => counts[p.inst] = (counts[p.inst] || 0) + 1);
  const parts = on.map(pt => {
    const inst = INSTR[pt.inst];
    seen[pt.inst] = (seen[pt.inst] || 0) + 1;
    const label = inst.name + (counts[pt.inst] > 1 ? ' ' + seen[pt.inst] : '');
    let ev;
    const melodic = src => {
      if (pt.inst === 'fluegelhorn' && pt.role === 'mel') return src;
      const k = bestOct(src, inst.win[0], inst.win[1], ['mel', 'v2', 'v3'].includes(pt.role) ? inst.mel : 0);
      return foldInto(shiftEvents(src, k), inst.full[0], inst.full[1]);
    };
    const [lo, hi] = inst.win;
    const accLo = pt.role.startsWith('pad') ? lo : Math.max(lo, hi - 17);
    switch (pt.role) {
      case 'mel': ev = melodic(mel); break;
      case 'v2': ev = melodic(v2); break;
      case 'v3': ev = melodic(v3); break;
      case 'gegen': ev = melodic(gegenM); break;
      case 'gegen2': ev = melodic(gegen2); break;
      case 'bass': { const k = bestOct(bassEv, lo, hi, 0); ev = foldInto(shiftEvents(bassEv, k), inst.full[0], inst.full[1]); break; }
      default: {
        const n = +pt.role.slice(-1) - 1;
        ev = accVoice(pt.role.startsWith('pad') ? padSlots : nachSlots, accLo, hi, n);
      }
    }
    ev = ev.map(e => ({ t: e.t, d: e.d, p: e.p, tie: !!e.tie }));
    // Flügelhorn-Fassung: gleichmäßig um Oktaven verschoben
    let k = 0;
    if (!(pt.inst === 'fluegelhorn' && pt.role === 'mel')) {
      let bs = 1e9;
      for (let kk = -3; kk <= 3; kk++) {
        const w = shiftEvents(ev, kk);
        let s = fitScore(w.map(e => ({ ...e, p: e.p && tr(e.p, 1, 2) })), fRange[0], fRange[1]) * 10;
        const ms = w.filter(e => e.p).map(e => midi(e.p) + 2);
        if (ms.length) s += Math.abs(ms.reduce((a, b) => a + b, 0) / ms.length - (fRange[0] + fRange[1]) / 2) / 12;
        if (s < bs) { bs = s; k = kk; }
      }
    }
    const flg = ev.map(e => ({ ...e, p: e.p && tr(e.p, 1 + 7 * k, 2 + 12 * k) }));
    const orig = ev.map(e => ({ ...e, p: e.p && tr(e.p, inst.iv[0], inst.iv[1]) }));
    const outOfRange = flg.filter(e => e.p && (midi(e.p) < fRange[0] || midi(e.p) > fRange[1])).length;
    return {
      id: pt.id, inst: pt.inst, role: pt.role, label, concert: ev,
      flg: { events: flg, keyFifths: score.keyFifths, clef: 'treble', k, shift: -12 * k, outOfRange },
      orig: { events: orig, keyFifths: fC + fifthsOfInterval(inst.iv[0], inst.iv[1]), clef: inst.clef, iv: inst.iv },
    };
  });
  return { meter, pickup, totalT, key, cands, segs, parts, measures, mel };
}

// Akkordsymbole für eine Ansicht (transponiert)
export function chordMarks(result, dl, ds) {
  const out = []; let last = null;
  for (const s of result.segs) { const lab = chordLabel(s.chord, dl, ds); if (lab !== last || s.bar) out.push({ t: s.t0, label: lab }); last = lab; }
  return out;
}

export function newParts(presetKey) {
  return PRESETS[presetKey].parts.map(([inst, role], i) => ({ id: 'p' + Date.now().toString(36) + i, inst, role, on: true }));
}

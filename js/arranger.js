// Arrangeur: Harmonisierung der Melodie + Stimmen für die Blaskapelle
import { TPQ, mod, midi, pc, tr, octUp, keyAlter, rootName, meterInfo, toEvents, eventsEnd, totalTicks, measureList, fifthsOfInterval, DYN_LEVEL, copyMarks } from './music.js';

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
  mel: 'Melodie', v2: '2. Stimme (Terzen + eigene Bewegung)', v3: '3. Stimme', gegen: 'Gegenstimme – übernimmt Melodie in Pausen', gegen2: 'Gegenstimme, Terz darunter',
  sig1: 'Signale & Oberstimme', sig2: 'Signale 2. Stimme',
  nach1: 'Nachschlag oben', nach2: 'Nachschlag Mitte', nach3: 'Nachschlag unten',
  pad1: 'Liegende Harmonie oben', pad2: 'Liegende Harmonie Mitte', pad3: 'Liegende Harmonie unten', bass: 'Bass mit Läufen',
  given: 'Eingelesene Noten',
};

export const PRESETS = {
  boehmisch: { name: 'Böhmische Besetzung (13)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['klarinette', 'mel'], ['klarinette', 'v2'], ['tenorhorn', 'gegen'], ['bariton', 'gegen2'], ['trompete', 'sig1'], ['trompete', 'nach1'], ['trompete', 'nach2'], ['posaune', 'nach3'], ['posaune', 'pad1'], ['posaune', 'pad2'], ['tuba', 'bass']] },
  klein: { name: 'Kleine Besetzung (7)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['tenorhorn', 'gegen'], ['bariton', 'gegen2'], ['trompete', 'sig1'], ['trompete', 'nach1'], ['tuba', 'bass']] },
  voll: { name: 'Volle Blaskapelle (20)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['fluegelhorn', 'v3'], ['esklarinette', 'mel'], ['klarinette', 'mel'], ['klarinette', 'v2'], ['klarinette', 'v3'], ['trompete', 'sig1'], ['trompete', 'sig2'], ['trompete', 'nach1'], ['tenorhorn', 'gegen'], ['tenorhorn', 'gegen2'], ['bariton', 'gegen'], ['horn', 'nach1'], ['horn', 'nach2'], ['horn', 'nach3'], ['posaune', 'pad1'], ['posaune', 'pad2'], ['posaune', 'pad3'], ['tuba', 'bass']] },
  choral: { name: 'Choral (5)', parts: [['fluegelhorn', 'mel'], ['fluegelhorn', 'v2'], ['tenorhorn', 'v3'], ['posaune', 'pad2'], ['tuba', 'bass']] },
};

// Notation einer eingelesenen Stimme: Intervall „notiert = klingend + iv“ aus Instrument, Stimmung und Schlüssel
export function writtenIv(inst, transp, clef) {
  const I = INSTR[inst] || INSTR.fluegelhorn;
  const t = String(transp || '').toLowerCase();
  if (clef === 'bass' || t === 'c') return [0, 0];
  if (t === 'f') return [4, 7];
  if (t === 'es') return inst === 'esklarinette' ? [-2, -3] : I.mel <= -24 ? [12, 21] : [5, 9];
  if (t === 'b') return I.mel <= -24 ? [15, 26] : I.mel <= -12 ? [8, 14] : [1, 2];
  return I.iv;
}
export const ivLabel = iv => !iv[1] ? 'C' : iv[1] % 12 === 2 ? 'B' : iv[1] % 12 === 9 || iv[1] === -3 ? 'Es' : iv[1] === 7 ? 'F' : '';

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

// items: [{e, w, bass}] – alle Noten (aller Stimmen), die in diesem Abschnitt klingen
function noteScore(ch, items, seg, meter, pickup) {
  let sc = ch.prior, any = false;
  for (const { e, w: sw, bass } of items) {
    const a = Math.max(e.t, seg.t0), b = Math.min(e.t + e.d, seg.t1);
    any = true;
    const pos = mod(a - pickup, meter.barT);
    const onset = a === e.t;
    let strong = !onset ? 0.5 : pos === 0 ? 1.2 : pos % meter.beatT === 0 ? 0.8 : 0.35;
    const w = sw * strong * Math.min(b - a, 2 * TPQ) / TPQ;
    const p = pc(e.p);
    if (ch.pcs.includes(p)) sc += w * (p === ch.rootPc ? 1.05 : p === ch.sev ? 0.8 : 1);
    else sc -= w * 1.25;
    if (bass && onset && strong >= 0.8 && p === ch.rootPc) sc += 0.6 * sw;
  }
  if (!any) sc *= 0.5;
  return sc;
}
function segItems(streams, segs) {
  const out = segs.map(() => []);
  for (const st of streams) {
    for (const e of st.ev) {
      if (!e.p) continue;
      for (let i = 0; i < segs.length; i++) {
        if (segs[i].t1 <= e.t) continue;
        if (segs[i].t0 >= e.t + e.d) break;
        out[i].push({ e, w: st.w == null ? 1 : st.w, bass: !!st.bass });
      }
    }
  }
  return out;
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

export function harmonize(streams, segs, cands, meter, pickup, overrides = {}) {
  if (Array.isArray(streams) && streams.length && !streams[0].ev) streams = [{ ev: streams, w: 1 }];
  const n = segs.length, C = cands.length;
  const dom = cands.findIndex(c => c.id === 'V7');
  const items = segItems(streams, segs);
  const local = segs.map((seg, i) => cands.map((ch, k) => {
    let s = noteScore(ch, items[i], seg, meter, pickup);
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

// ---------- Hilfen: Ereignislisten ----------
function upperVoice(m, ch, key, short) {
  const third = stepPitch(m, 2, key, ch);
  if (short || ch.pcs.includes(pc(third))) return third;
  const mm = midi(m); let best = null, bs = 99;
  const R = { 3: 0, 4: 0, 5: 1, 8: 2, 9: 2, 7: 3, 6: 4, 2: 5 };
  for (const t of ch.tones) for (let o = 0; o < 10; o++) {
    const q = { s: mod(t.s, 7) + 7 * o, a: t.a }, iv = midi(q) - mm;
    if (iv < 2 || iv > 9) continue;
    const r = R[iv] ?? 6; if (r < bs) { bs = r; best = q; }
  }
  return best || third;
}
function nearTone(ch, ref, lo, hi, prefer = [0, 1, 2]) {
  let best = null, bs = 1e9;
  ch.tones.forEach((t, ti) => {
    for (let o = 0; o < 10; o++) {
      const q = { s: mod(t.s, 7) + 7 * o, a: t.a }, m = midi(q);
      if (m < lo || m > hi) continue;
      const s = Math.abs(m - ref) + (prefer.includes(ti) ? 0 : 2.5);
      if (s < bs) { bs = s; best = q; }
    }
  });
  if (best) return best;
  let q = { s: mod(ch.root.s, 7) + 28, a: ch.root.a };
  while (midi(q) > hi) q = octUp(q, -1);
  while (midi(q) < lo) q = octUp(q, 1);
  return q;
}
function toneIndex(p, ch) { return ch.pcs.indexOf(pc(p)); }
function fitRange(p, lo, hi) { let q = p; while (midi(q) > hi) q = octUp(q, -1); while (midi(q) < lo) q = octUp(q, 1); return q; }
function cutOut(ev, a, b) {
  const out = [];
  for (const e of ev) {
    const e1 = e.t + e.d;
    if (e1 <= a || e.t >= b) { out.push(e); continue; }
    if (e.t < a) { const h = { ...e, d: a - e.t, tie: false }; delete h.slEnd; out.push(h); }
    if (e1 > b) { const t = { t: b, d: e1 - b, p: e.p, tie: e.tie }; if (e.slEnd) t.slEnd = true; out.push(t); }
  }
  return out;
}
function overlay(ev, a, b, ins) {
  const add = ins.filter(x => x.t >= a && x.t < b).map(x => (x.t + x.d > b ? { ...x, d: b - x.t, tie: false } : x));
  return [...cutOut(ev, a, b), ...add].sort((x, y) => x.t - y.t);
}
function clip(ev, a, b) {
  return ev.filter(e => e.t < b && e.t + e.d > a).map(e => {
    let t = e.t, d = e.d; const o = { ...e };
    if (t < a) { d -= a - t; t = a; delete o.sl; delete o.dyn; delete o.hp; delete o.art; }
    if (t + d > b) { d = b - t; o.tie = false; delete o.slEnd; }
    o.t = t; o.d = d; return o;
  });
}
// Bindebögen aufräumen: jeder Bogen braucht Anfang und Ende, Pausen beenden Bögen
function fixSlurs(ev) {
  const out = ev.map(e => ({ ...e }));
  let open = -1, prevEnd = null;
  out.forEach((e, i) => {
    if (open >= 0 && (!e.p || (prevEnd != null && e.t > prevEnd))) { delete out[open].sl; open = -1; }
    if (e.sl) { if (!e.p) delete e.sl; else { if (open >= 0) delete out[open].sl; open = i; } }
    if (e.slEnd) {
      if (open >= 0 && open !== i) open = -1;
      else { delete e.slEnd; if (open === i) { delete e.sl; open = -1; } }
    }
    prevEnd = e.t + e.d;
  });
  if (open >= 0) delete out[open].sl;
  return out;
}

// eingelesene weitere Stimmen → klingende Ereignisse, am Takt der Hauptstimme ausgerichtet
function givenParts(score, pickup) {
  return (score.extra || []).filter(x => x && INSTR[x.inst] && x.notes && x.notes.some(n => n.p)).map(x => {
    const iv = x.iv || INSTR[x.inst].iv, shift = pickup - (x.pickup || 0);
    const ev = toEvents(x.notes).map(e => ({ ...e, t: e.t + shift, p: e.p && tr(e.p, -iv[0], -iv[1]) })).filter(e => e.t >= 0);
    return { ...x, ev };
  });
}

// ---------- Hauptfunktion ----------
export function arrange(score, arr, fRange = [55, 79]) {
  const meter = meterInfo(score.num, score.den);
  const { barT, beatT } = meter;
  const pickup = score.pickup || 0;
  const mel = toEvents(score.notes).map(e => ({ ...e, p: e.p && tr(e.p, -1, -2) }));
  const given = givenParts(score, pickup);
  const end = Math.max(eventsEnd(mel), ...given.map(g => eventsEnd(g.ev)), 1);
  const totalT = totalTicks(end, meter, pickup);
  const fC = score.keyFifths - 2;
  const key = keyCtx(fC, score.mode);
  const cands = chordSet(key);
  const segs = segmentsFor(meter, pickup, totalT, arr.chordRate || 'auto');
  const isBassInst = inst => INSTR[inst].mel <= -24;
  const streams = [{ ev: mel, w: 1 }, ...given.map(g => ({ ev: g.ev, w: isBassInst(g.inst) ? 0.6 : 0.8, bass: isBassInst(g.inst) }))];
  const idx = harmonize(streams, segs, cands, meter, pickup, arr.chordOverrides || {});
  segs.forEach((s, i) => { s.chord = cands[idx[i]]; s.auto = !(arr.chordOverrides || {})[i]; });
  const CH = t => chordAt(segs, Math.max(0, Math.min(t, totalT - 1)));
  const style = arr.style || 'polka';
  const measures = measureList(totalT, meter, pickup);
  const nBars = Math.max(1, Math.round((totalT - pickup) / barT));
  const barStart = b => pickup + b * barT;
  const barNo = t => (pickup && t < pickup ? 0 : Math.floor((t - pickup) / barT) + 1);
  const PREF = ['tenorhorn', 'bariton', 'trompete', 'klarinette', 'fluegelhorn', 'esklarinette', 'horn', 'eshorn', 'posaune', 'tuba'];

  // ---------- Analyse: Pausen der Melodie, Übergänge, Höhepunkte ----------
  const melEnd = eventsEnd(mel);
  const onsets = mel.filter((e, i) => e.p && !(i > 0 && mel[i - 1].p && mel[i - 1].tie && midi(mel[i - 1].p) === midi(e.p)));
  const spans = [];
  { let a = null; for (const e of mel) { if (!e.p) { if (a == null) a = e.t; } else if (a != null) { spans.push([a, e.t]); a = null; } } if (a != null) spans.push([a, melEnd]); }
  if (melEnd < totalT - beatT) spans.push([melEnd, totalT]);
  const intro = [], lead = [], fills = [];
  for (const [a, b] of spans) {
    const len = b - a;
    if (len < beatT) continue;
    if (a === 0 && len >= barT) { intro.push({ a, b }); continue; }
    if (len >= 1.5 * barT) { lead.push({ a, b }); continue; }
    if (b >= melEnd && b >= totalT - barT) continue; // Schlusspause
    fills.push({ a: Math.max(a, b - 2 * beatT), b });
  }
  for (const L of lead) {
    let best = null, bs = -1e9;
    for (const g of given) {
      const cov = g.ev.filter(e => e.p && e.t < L.b && e.t + e.d > L.a).reduce((s, e) => s + Math.min(e.t + e.d, L.b) - Math.max(e.t, L.a), 0);
      if (cov < (L.b - L.a) * 0.4) continue;
      const sc = cov - PREF.indexOf(g.inst) * barT * 0.25;
      if (sc > bs) { bs = sc; best = g; }
    }
    L.src = best;
  }
  const inList = (list, t) => list.some(s => t >= s.a && t < s.b);
  const overlaps = (list, a, b) => list.some(s => s.a < b && s.b > a);
  // ab wann steht die Melodie im Takt still (Pause oder lange Note)?
  const quietFrom = (b, loose) => {
    const t0 = barStart(b), t1 = t0 + barT;
    let last = null;
    for (const e of onsets) if (e.t >= t0 && e.t < t1) last = e;
    if (!last) return mel.some(e => e.p && e.t < t0 && e.t + e.d > t0) ? t0 + beatT : t0;
    let q = loose && last.d >= beatT ? last.t : last.t + Math.min(last.d, beatT);
    q = t0 + Math.ceil((q - t0) / beatT) * beatT;
    return q < t1 ? q : null;
  };
  const sigSlots = [], runBars = [], fillSlots = fills.slice();
  for (let b = 0; b < nBars - 1; b++) {
    const t0 = barStart(b), t1 = t0 + barT;
    if (inList(intro, t0)) { sigSlots.push({ a: t0, b: t1, kind: 'intro' }); continue; }
    const q = quietFrom(b), ql = quietFrom(b, true);
    if ((b + 1) % 8 === 0) {
      const L = lead.find(s => q != null && q >= s.a && q < s.b);
      if (q != null && t1 - q >= beatT && !L) sigSlots.push({ a: q, b: t1, kind: 'trans' });
      else if (L && !L.src && L.b <= t1 + beatT && t1 - L.a >= 2 * barT) sigSlots.push({ a: t1 - beatT, b: t1, kind: 'trans' });
      runBars.push({ b, full: true });
    } else if ((b + 1) % 4 === 0 && ql != null && t1 - ql >= beatT) {
      runBars.push({ b, full: false });
      if (!inList(lead, ql) && !overlaps(fillSlots, ql, t1)) fillSlots.push({ a: Math.max(ql, t1 - 2 * beatT), b: t1 });
    }
  }
  const fillsFinal = fillSlots.filter(f => !overlaps(sigSlots, f.a, f.b) && !inList(lead, f.a)).sort((x, y) => x.a - y.a);
  // Dynamik
  const dynMarks = [], hpMarks = [];
  const markSrc = mel.some(e => e.dyn || e.hp) ? [mel] : given.map(g => g.ev);
  for (const ev of markSrc) for (const e of ev) {
    if (e.dyn && !dynMarks.some(m => m.t === e.t)) dynMarks.push({ t: e.t, dyn: e.dyn });
    if (e.hp && !hpMarks.some(m => m.t === e.t && m.hp)) hpMarks.push({ t: e.t, hp: e.hp });
    if (e.hpEnd && !hpMarks.some(m => m.t === e.t && m.hpEnd)) hpMarks.push({ t: e.t, hpEnd: true });
  }
  dynMarks.sort((x, y) => x.t - y.t); hpMarks.sort((x, y) => x.t - y.t);
  const levelAt = t => { let d = null; for (const m of dynMarks) { if (m.t <= t) d = m.dyn; else break; } return d; };
  const climax = [];
  {
    // Höhepunkt = die lautesten Stellen (mindestens f), aber nur wenn das Stück nicht überall gleich laut ist
    const barLv = [];
    for (let b = 0; b < nBars; b++) { const lv = levelAt(barStart(b) + barT - 1); barLv.push(lv && lv !== 'fp' ? DYN_LEVEL[lv] : DYN_LEVEL.mf); }
    const maxLv = Math.max(...barLv), minLv = Math.min(...barLv);
    const useDyn = dynMarks.length && maxLv > minLv;
    const thr = Math.max(0.95, Math.min(maxLv, minLv + 0.3));
    let a = null;
    for (let b = 0; b <= nBars; b++) {
      const t0 = barStart(b);
      let hi = false;
      if (b < nBars && !inList(lead, t0) && !inList(intro, t0)) {
        if (useDyn) hi = barLv[b] >= thr - 1e-9;
        else hi = nBars >= 16 && b >= nBars - 8;
      }
      if (hi && a == null) a = t0;
      if (!hi && a != null) { climax.push({ a, b: Math.min(t0, totalT) }); a = null; }
    }
  }
  const melInSlur = [];
  { let open = false; mel.forEach((e, i) => { if (e.sl) open = true; melInSlur[i] = open || !!e.slEnd; if (e.slEnd) open = false; }); }

  // ---------- Generatoren ----------
  const TEN = [50, 67];
  const genRun = (a, b, from, target, lo, hi, unit = 12, slur = true) => {
    const n = Math.floor((b - a) / unit); if (n < 1) return [];
    const up = from < midi(target);
    let out = [];
    for (let k = 0; k < n; k++) { const t = a + k * unit; out.push({ t, d: unit, p: stepPitch(target, up ? -(n - k) : (n - k), key, CH(t)) }); }
    const rem = (b - a) - n * unit; if (rem > 0) out[out.length - 1].d += rem;
    const ms = out.map(e => midi(e.p));
    if (Math.max(...ms) > hi + 2) out = shiftEvents(out, -1); else if (Math.min(...ms) < lo - 2) out = shiftEvents(out, 1);
    if (slur && out.length > 1) { out[0].sl = true; out[out.length - 1].slEnd = true; }
    return out;
  };
  // Motive (Rhythmus + Kontur) aus der Melodie – damit die Wechselmelodie nach dem Stück klingt
  const motifs = [];
  for (let b = 0; b < nBars; b++) {
    const t0 = barStart(b), t1 = t0 + barT;
    const evs = mel.filter(e => e.t >= t0 && e.t < t1);
    if (!evs.length || !evs[0].p || evs[0].t !== t0 || evs.some(e => e.t + e.d > t1) || evs.filter(e => e.p).length < 2) continue;
    motifs.push({ t0, ev: evs.map(e => ({ ...e, dt: e.t - t0 })) });
  }
  let leadNo = 0;
  const genLead = (L, ref) => {
    const out = []; const [lo, hi] = TEN;
    let cur = ref;
    let t = L.a;
    const firstBar = Math.max(0, Math.ceil((L.a - pickup) / barT));
    const tb = Math.min(barStart(firstBar), L.b);
    if (tb > t) { const r = genRun(t, tb, cur, nearTone(CH(tb), cur, lo, hi), lo, hi); out.push(...r); if (r.length) cur = midi(r[r.length - 1].p); t = tb; }
    const bars = Math.floor((L.b - t) / barT);
    const off = (leadNo++ * 3) % Math.max(1, motifs.length);
    for (let k = 0; k < bars; k++) {
      const t0 = t + k * barT, last = k === bars - 1 && bars >= 2;
      if (last || !motifs.length) {
        const q = nearTone(CH(t0), cur, lo, hi, [0, 1]);
        out.push({ t: t0, d: last && barT >= 2 * beatT ? barT - beatT : barT, p: q, art: last ? '-' : undefined }); cur = midi(q); continue;
      }
      const mo = motifs[(k + off) % motifs.length];
      const srcCh = CH(mo.t0), dst = CH(t0);
      const first = mo.ev.find(e => e.p);
      const ti = toneIndex(first.p, srcCh);
      let prevSrc = null, prevQ = null; const bar = [];
      for (const e of mo.ev) {
        if (!e.p) { bar.push({ t: t0 + e.dt, d: e.d, p: null }); continue; }
        let q;
        if (!prevSrc) q = nearTone(dst, cur, lo, hi, ti >= 0 ? [ti] : [0, 1, 2]);
        else {
          const chT = CH(t0 + e.dt);
          q = stepPitch(prevQ, e.p.s - prevSrc.s, key, chT);
          if (mod(e.dt, beatT) === 0 && !chT.pcs.includes(pc(q))) {
            const c1 = stepPitch(q, 1, key, chT), c2 = stepPitch(q, -1, key, chT);
            q = chT.pcs.includes(pc(c1)) ? c1 : chT.pcs.includes(pc(c2)) ? c2 : q;
          }
        }
        const o = { t: t0 + e.dt, d: e.d, p: q, tie: e.tie };
        if (e.art) o.art = e.art; if (e.sl) o.sl = true; if (e.slEnd) o.slEnd = true;
        bar.push(o); prevSrc = e.p; prevQ = q;
      }
      const ms = bar.filter(x => x.p).map(x => midi(x.p));
      let sh = 0, bsc = 1e9;
      for (const o of [0, -1, 1]) {
        const v = ms.map(m => m + 12 * o);
        const c = v.reduce((s, m) => s + Math.max(0, lo - m, m - hi) * 3, 0) + Math.abs(v[0] - cur) * 0.4 + Math.abs(o) * 0.5;
        if (c < bsc) { bsc = c; sh = o; }
      }
      const fin = shiftEvents(bar, sh);
      out.push(...fin); cur = midi(fin.filter(x => x.p).pop().p);
    }
    return out;
  };
  const genFill = (F, from) => {
    const nx = onsets.find(e => e.t >= F.b);
    const target = nx ? fitRange(nx.p, TEN[0], TEN[1]) : nearTone(CH(F.b), from, TEN[0], TEN[1]);
    return genRun(F.a, F.b, from, target, TEN[0], TEN[1]);
  };
  // Trompeten-Signal: kurze Dreiklangsfanfare
  const sigRhythm = L => {
    const duple = !meter.compound;
    const R = duple ? { 24: [6, 6, 12], 48: [8, 8, 8, 24], 72: [8, 8, 8, 24, 24], 96: [8, 8, 8, 24, 48] } : { 36: [6, 6, 12, 12], 72: [12, 12, 12, 36], 108: [12, 12, 12, 36, 36] };
    if (R[L]) return R[L];
    const out = []; let rest = L;
    if (duple && rest >= 48) { out.push(8, 8, 8); rest -= 24; }
    while (rest > 48) { out.push(24); rest -= 24; }
    if (rest > 0) out.push(rest);
    return out;
  };
  const signalTop = (slot, k) => {
    const ch = CH(slot.a), rh = sigRhythm(slot.b - slot.a);
    const ladder = [];
    ch.tones.forEach(t => { for (let o = 3; o < 8; o++) { const q = { s: mod(t.s, 7) + 7 * o, a: t.a }, m = midi(q); if (m >= 57 && m <= 77) ladder.push({ q, m, ti: ch.tones.indexOf(t) }); } });
    ladder.sort((x, y) => x.m - y.m);
    if (!ladder.length) return [];
    let si = 0, bs = 1e9;
    ladder.forEach((x, i) => { if (x.ti !== 0 && x.ti !== 2) return; const s = Math.abs(x.m - 64); if (s < bs) { bs = s; si = i; } });
    const at = i => ladder[Math.max(0, Math.min(ladder.length - 1, i))].q;
    const v = k % 3, n = rh.length, out = [];
    let t = slot.a;
    rh.forEach((d, j) => {
      const lastN = j === n - 1;
      let q;
      if (v === 0) q = lastN ? at(si + 2) : at(si);
      else if (v === 1) q = at(si + Math.min(j, 3));
      else q = lastN ? at(si + 2) : at(si + 2 - Math.min(j, 2));
      const o = { t, d, p: q };
      o.art = lastN || d >= 24 ? '>' : '.';
      out.push(o); t += d;
    });
    return out;
  };

  // ---------- 2. und 3. Stimme ----------
  let v2 = [], v3 = [];
  mel.forEach((e, i) => {
    if (!e.p) { v2.push({ ...e }); v3.push({ ...e }); return; }
    const prev = mel[i - 1];
    if (prev && prev.p && prev.tie && midi(prev.p) === midi(e.p)) { v2.push({ ...e, p: v2[i - 1].p }); v3.push({ ...e, p: v3[i - 1].p }); return; }
    const ch = CH(e.t), short = isShort(e, ch, meter, pickup);
    const a = lowerVoice(e.p, ch, key, short);
    const b = lowerVoice(a, ch, key, short, new Set([pc(e.p), pc(a)]));
    v2.push({ ...e, p: a }); v3.push({ ...e, p: b });
  });
  // eigene Bewegung der 2. Stimme bei langen Melodietönen
  const nextOnset = t => onsets.find(e => e.t > t);
  mel.forEach((e, i) => {
    if (!e.p || e.tie || e.d < 2 * beatT || e.d % beatT || mod(e.t - pickup, beatT) || e.t >= barStart(nBars - 1)) return;
    const prev = mel[i - 1]; if (prev && prev.p && prev.tie) return;
    if (overlaps(fillsFinal, e.t, e.t + e.d) || overlaps(sigSlots, e.t, e.t + e.d)) return;
    const ch = CH(e.t), n = e.d / beatT;
    const below = chordTonesBelow(e.p, ch).filter(x => x.iv >= 3 && x.iv <= 12).sort((x, y) => x.iv - y.iv).map(x => x.q);
    if (below.length < 2) return;
    const nx = nextOnset(e.t);
    const target = nx ? lowerVoice(nx.p, CH(nx.t), key, false) : below[0];
    const fig = [];
    for (let k = 0; k < n; k++) {
      const tk = e.t + k * beatT;
      let q = below[k % below.length];
      if (k === n - 1 && nx && k > 0) {
        const pq = fig[fig.length - 1].p;
        q = stepPitch(target, midi(pq) > midi(target) ? 1 : -1, key, CH(tk));
        if (midi(q) >= midi(e.p) - 1 || midi(q) === midi(pq)) q = below[Math.min(1, below.length - 1)];
      }
      fig.push({ t: tk, d: beatT, p: q });
    }
    if (e.dyn) fig[0].dyn = e.dyn; if (e.hp) fig[0].hp = e.hp; if (e.hpEnd) fig[0].hpEnd = true; if (e.art) fig[0].art = e.art;
    if (!melInSlur[i]) { fig[0].sl = true; fig[fig.length - 1].slEnd = true; }
    v2 = overlay(v2, e.t, e.t + e.d, fig);
  });
  // in Wechselmelodie-Abschnitten: Haltetöne, leiser
  const padLine = (a, b, ref, lo, hi) => {
    const out = []; let cur = ref;
    for (const s of segs) { if (s.t1 <= a || s.t0 >= b) continue; const t = Math.max(a, s.t0), t2 = Math.min(b, s.t1); const q = nearTone(s.chord, cur, lo, hi, [1, 2, 0]); out.push({ t, d: t2 - t, p: q, merge: true }); cur = midi(q); }
    return mergeTies(out);
  };
  const soften = (ev, a, b) => {
    const out = ev.map(e => ({ ...e }));
    const f = out.find(e => e.p && e.t >= a && e.t < b); if (f && !f.dyn) f.dyn = 'p';
    const g = out.find(e => e.p && e.t >= b); if (g && !g.dyn) g.dyn = levelAt(b) || 'mf';
    return out;
  };
  for (const L of lead) {
    v2 = soften(overlay(v2, L.a, L.b, padLine(L.a, L.b, 64, 59, 70)), L.a, L.b);
    v3 = soften(overlay(v3, L.a, L.b, padLine(L.a, L.b, 59, 55, 66)), L.a, L.b);
  }

  // ---------- Tenorhorn: Gegenstimme, Füller, Wechselmelodie ----------
  const gegen = [];
  {
    let cur = null;
    const [lo, hi] = TEN;
    measures.forEach(([t0, t1], mi) => {
      if (t1 - t0 < barT) return;
      const ons = onsets.filter(e => e.t >= t0 && e.t < t1);
      const half = t0 + (t1 - t0) / 2;
      const busy = ons.length >= 3 && ons.some(e => e.t >= half);
      const ch0 = CH(t0), ref = cur ? midi(cur) : 58;
      if (busy || mi === measures.length - 1) {
        for (const s of segs.filter(s => s.t0 >= t0 && s.t0 < t1)) { const q = nearTone(s.chord, cur ? midi(cur) : ref, lo, hi, [1, 2]); gegen.push({ t: s.t0, d: s.t1 - s.t0, p: q, merge: true }); cur = q; }
        return;
      }
      const unit = meter.compound ? 12 : meter.den === 2 ? 24 : 12;
      const runStart = meter.num === 3 && meter.den === 4 ? t0 + 24 : half;
      const q0 = nearTone(ch0, ref, lo, hi, [1, 2]);
      gegen.push({ t: t0, d: runStart - t0, p: q0 }); cur = q0;
      const n = Math.round((t1 - runStart) / unit);
      const target = nearTone(CH(t1), midi(q0) + (midi(q0) > 60 ? -4 : 4), lo, hi, [0, 1, 2]);
      const dir = midi(target) >= midi(q0) ? 1 : -1;
      let run = [];
      for (let k = 0; k < n; k++) { const tt = runStart + k * unit; run.push({ t: tt, d: unit, p: stepPitch({ s: target.s - dir * (n - k), a: 0 }, 0, key, CH(tt)) }); }
      const mx = Math.max(...run.map(r => midi(r.p))), mn = Math.min(...run.map(r => midi(r.p)));
      if (mx > hi + 2) run = shiftEvents(run, -1); else if (mn < lo - 2) run = shiftEvents(run, 1);
      if (run.length > 1) { run[0].sl = true; run[run.length - 1].slEnd = true; }
      gegen.push(...run); cur = run[run.length - 1].p;
    });
  }
  let gegenF = mergeTies(gegen);
  const lastPitchBefore = (ev, t, dflt) => { let m = dflt; for (const e of ev) { if (e.t >= t) break; if (e.p) m = midi(e.p); } return m; };
  const leadLines = lead.map(L => {
    if (L.src) return { L, ev: clip(L.src.ev, L.a, L.b), given: true };
    const ev = genLead(L, lastPitchBefore(gegenF, L.a, 58));
    const f = ev.find(e => e.p), lv = levelAt(L.a);
    if (f && (!lv || DYN_LEVEL[lv] < DYN_LEVEL.mf)) f.dyn = 'mf';
    return { L, ev, given: false };
  });
  for (const F of fillsFinal) {
    const ll = leadLines.find(x => !x.given && x.L.a === F.b);
    const first = ll && ll.ev.find(e => e.p);
    const ins = first ? genRun(F.a, F.b, lastPitchBefore(gegenF, F.a, 58), first.p, TEN[0], TEN[1]) : genFill(F, lastPitchBefore(gegenF, F.a, 58));
    gegenF = overlay(gegenF, F.a, F.b, ins);
  }
  for (const { L, ev, given: isG } of leadLines) {
    const line = isG ? ev.map(e => (e.p ? { ...e, p: L.src.inst === 'bariton' ? upperVoice(e.p, CH(e.t), key, e.d < 12) : lowerVoice(e.p, CH(e.t), key, e.d < 12) } : e)) : ev;
    gegenF = overlay(gegenF, L.a, L.b, line);
  }
  const tenorGiven = given.find(g => g.inst === 'tenorhorn') || given.find(g => g.inst === 'bariton');
  const thirdBelow = src => src.map(e => {
    if (!e.p) return e;
    const ch = CH(e.t);
    const third = stepPitch(e.p, -2, key, ch), sixth = stepPitch(e.p, -5, key, ch);
    const strong = mod(e.t - pickup, barT) === 0 && e.d >= TPQ;
    if (ch.pcs.includes(pc(third))) return { ...e, p: third };
    if (ch.pcs.includes(pc(sixth))) return { ...e, p: sixth };
    if (!strong) return { ...e, p: third };
    return { ...e, p: lowerVoice(e.p, ch, key, false) };
  });

  // ---------- Klarinetten-Figuren unter der Wechselmelodie ----------
  const figLine = (a, b) => {
    const out = []; const unit = 12, per = meter.compound ? 3 : 2;
    for (let t = a; t + unit <= b; t += unit) {
      const ch = CH(t), k = Math.round((t - pickup) / unit);
      const tones = []; ch.tones.forEach(x => { for (let o = 3; o < 7; o++) { const q = { s: mod(x.s, 7) + 7 * o, a: x.a }, m = midi(q); if (m >= 56 && m <= 70) tones.push(q); } });
      tones.sort((x, y) => midi(x) - midi(y));
      if (!tones.length) continue;
      const pat = per === 3 ? [0, 1, 2] : [0, 1, 2, 1];
      out.push({ t, d: unit, p: tones[Math.min(tones.length - 1, pat[mod(k, pat.length)])] });
    }
    for (let i = 0; i < out.length; i++) if (mod(out[i].t - pickup, barT) === 0) out[i].sl = true;
    for (let i = 0; i < out.length; i++) if (i === out.length - 1 || mod(out[i + 1].t - pickup, barT) === 0) out[i].slEnd = true;
    return out;
  };
  let melKl = mel;
  for (const L of lead) melKl = soften(overlay(melKl, L.a, L.b, figLine(L.a, L.b)), L.a, L.b);

  // ---------- Begleitung: Bass (mit Läufen), Nachschlag, liegende Harmonie ----------
  const pat = accompPattern(meter, style === 'choral' ? 'choral' : 'x');
  const lastBar = measures[measures.length - 1];
  const melLast = [...mel].reverse().find(e => e.p);
  const endDur = melLast && melLast.t === lastBar[0] ? Math.min(melLast.d, barT) : beatT;
  let bassEv = []; const nachSlots = [], padSlots = [];
  const runInfo = [];
  {
    let prevBass = 40, lastChord = null;
    const bassPitch = (ch, kind, ref) => {
      const opts = [], r = ch.root;
      for (let o = 1; o < 6; o++) { const q = { s: mod(r.s, 7) + 7 * o, a: r.a }; if (kind === 'root') opts.push(q); else opts.push(tr(q, 4, 7), tr(q, -3, -5)); }
      let best = null, bs = 1e9;
      for (const q of opts) { const m = midi(q); if (m < 31 || m > 52) continue; const s = kind === 'root' ? Math.abs(m - ref) * 0.5 + Math.abs(m - 38) : Math.abs(m - ref); if (s < bs) { bs = s; best = q; } }
      return best || opts[1];
    };
    measures.forEach(([t0, t1], mi) => {
      if (t1 - t0 < barT) return;
      if (mi === measures.length - 1) {
        const ch = CH(t0), b = bassPitch(ch, 'root', prevBass);
        bassEv.push({ t: t0, d: endDur, p: b, art: '>' });
        nachSlots.push({ t: t0, d: endDur, ch, last: true }); padSlots.push({ t: t0, d: endDur, ch });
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
          const kd = ch !== lastChord ? 'root' : kind;
          let b = bassPitch(ch, kd, prevBass);
          const nextT = k < pat.bass.length - 1 ? t0 + pat.bass[k + 1][0] : t1;
          const nch = CH(nextT);
          if (style === 'marsch' && kd !== 'root' && nch !== ch) { const nr = bassPitch(nch, 'root', midi(b)); b = stepPitch(nr, midi(nr) > midi(b) ? -1 : 1, key, ch); }
          bassEv.push({ t, d, p: b }); prevBass = midi(b); lastChord = ch;
        });
        pat.nach.forEach(([off, d]) => { const t = t0 + off; nachSlots.push({ t, d, ch: CH(t) }); });
      }
      for (const s of segs.filter(s => s.t0 >= t0 && s.t0 < t1)) padSlots.push({ t: s.t0, d: s.t1 - s.t0, ch: s.chord, merge: true });
    });
    // Läufe an den Übergängen
    if (style !== 'choral') {
      for (const R of runBars) {
        const t0 = barStart(R.b), t1 = t0 + barT;
        let a;
        if (R.full) a = meter.compound ? t1 - beatT : barT <= 48 ? t0 : t1 - 2 * beatT;
        else a = t1 - beatT;
        const n = Math.floor((t1 - a) / 12); if (n < 2) continue;
        const cur = bassEv.filter(e => e.t <= a).pop();
        const curRoot = bassPitch(CH(a), 'root', cur ? midi(cur.p) : 40);
        let target = bassPitch(CH(t1), 'root', midi(curRoot));
        if (pc(target) === pc(curRoot)) target = octUp(target, midi(curRoot) < 40 ? 1 : -1);
        const mk = up => { const o = []; for (let k = 0; k < n; k++) o.push({ t: a + k * 12, d: 12, p: stepPitch(target, up ? -(n - k) : (n - k), key, CH(a + k * 12)) }); return o; };
        let run = mk(midi(target) > midi(curRoot));
        if (a === t0) { const alt = mk(midi(target) <= midi(curRoot)); if (Math.abs(midi(alt[0].p) - midi(curRoot)) < Math.abs(midi(run[0].p) - midi(curRoot))) run = alt; }
        const ms = run.map(e => midi(e.p));
        if (Math.max(...ms) > 55 || Math.min(...ms) < 28) continue;
        bassEv = overlay(bassEv, a, t1, run);
        runInfo.push(R.b);
      }
    }
  }
  const voiceCache = {};
  const accVoice = (slots, lo, hi, n) => {
    const keyC = `${lo}|${hi}|${slots === padSlots ? 'p' : 'n'}`;
    if (!voiceCache[keyC]) {
      const uniq = []; let last = null;
      for (const s of slots) { if (s.ch !== last) uniq.push({ chord: s.ch }); last = s.ch; }
      const vs = voicings(uniq, lo, hi);
      let u = -1; last = null;
      voiceCache[keyC] = slots.map(s => { if (s.ch !== last) u++; last = s.ch; return vs[u]; });
    }
    const short = slots === nachSlots && pat && style !== 'choral';
    return mergeTies(slots.map((s, i) => {
      const o = { t: s.t, d: s.d, p: voiceCache[keyC][i][n], merge: s.merge };
      if (s.last) o.art = '>'; else if (short && s.d <= beatT) o.art = '.';
      return o;
    }));
  };

  // ---------- Trompeten: Signale an Übergängen, Oberstimme an Höhepunkten ----------
  const trpGiven = given.find(g => g.inst === 'trompete');
  const on = arr.parts.filter(p => p.on !== false);
  const trpParts = on.filter(p => p.inst === 'trompete' && !p.given && (p.role.startsWith('sig') || p.role.startsWith('nach')));
  const trpVoice = {};
  {
    const order = [...trpParts.filter(p => p.role === 'sig1'), ...trpParts.filter(p => p.role === 'sig2'), ...trpParts.filter(p => p.role.startsWith('nach'))];
    const names = trpGiven ? ['mid', 'low', 'low'] : ['top', 'mid', 'low'];
    order.forEach((p, i) => { trpVoice[p.id] = names[Math.min(i, names.length - 1)]; });
  }
  const sigV = trpGiven ? [] : sigSlots.map((slot, k) => {
    const top = signalTop(slot, k);
    const mid = top.map(e => ({ ...e, p: lowerVoice(e.p, CH(e.t), key, false) }));
    const low = mid.map((e, j) => ({ ...e, p: lowerVoice(e.p, CH(e.t), key, false, new Set([pc(top[j].p), pc(e.p)])) }));
    return { slot, top, mid, low };
  });
  const climaxLine = (C, voice) => {
    const seg = clip(mel, C.a, C.b);
    if (voice === 'low') return clip(v2, C.a, C.b);
    if (voice !== 'top') return seg;
    return seg.map(e => {
      if (!e.p) return e;
      const q = upperVoice(e.p, CH(e.t), key, isShort(e, CH(e.t), meter, pickup));
      return midi(q) <= 77 ? { ...e, p: q } : e;
    });
  };
  const trumpetLine = (pt, base) => {
    const v = trpVoice[pt.id]; if (!v) return base;
    let ev = base;
    if (pt.role.startsWith('sig')) {
      if (trpGiven) return thirdBelow(trpGiven.ev);
      ev = [];
      for (const C of climax) ev = overlay(ev, C.a, C.b, climaxLine(C, v));
      const [t0] = lastBar;
      const fin = nachSlots.filter(s => s.last);
      if (fin.length) {
        const s = fin[0], tones = accVoice(nachSlots, 58, 74, 0).filter(e => e.t === s.t);
        const q = melLast && v === 'top' ? fitRange(melLast.p, 58, 76) : tones.length ? tones[0].p : null;
        if (q) ev = overlay(ev, t0, t0 + s.d, [{ t: t0, d: s.d, p: v === 'top' ? q : lowerVoice(q, s.ch, key, false), art: '>' }]);
      }
    }
    for (const S of sigV) ev = overlay(ev, S.slot.a, S.slot.b, S[v]);
    return ev;
  };

  // ---------- Dynamik der Hauptstimme auf alle Stimmen übertragen ----------
  const applyMarks = ev => {
    const out = ev.map(e => ({ ...e }));
    const find = (t, far) => out.find(x => x.p && x.t >= t && (far || x.t < t + barT));
    for (const m of dynMarks) { const e = find(m.t); if (e && !e.dyn) e.dyn = m.dyn; }
    let open = null;
    for (const m of hpMarks) {
      if (m.hp) { const e = find(m.t); if (e && !e.hp && !e.hpEnd) { e.hp = m.hp; open = e; } continue; }
      if (!open) continue;
      const e = find(m.t, true);
      if (!e || e === open) delete open.hp; else if (!e.hpEnd) e.hpEnd = true;
      open = null;
    }
    if (open) delete open.hp;
    // nach längerer Pause die aktuelle Lautstärke wieder angeben
    let lastEnd = -1e9;
    for (const e of out) {
      if (!e.p) continue;
      if (e.t - lastEnd >= barT && !e.dyn && !out.some(x => x.p && x.dyn && x.t > e.t && x.t < e.t + barT)) { const lv = levelAt(e.t); if (lv) e.dyn = lv; }
      lastEnd = e.t + e.d;
    }
    return out;
  };

  // ---------- Stimmen erzeugen ----------
  const counts = {}, seen = {};
  on.forEach(p => { counts[p.inst] = (counts[p.inst] || 0) + 1; });
  const parts = on.map(pt => {
    const inst = INSTR[pt.inst];
    seen[pt.inst] = (seen[pt.inst] || 0) + 1;
    const g = pt.given ? given.find(x => x.id === pt.given) : null;
    const label = inst.name + (counts[pt.inst] > 1 ? ' ' + seen[pt.inst] : '') + (g ? ' (eingelesen)' : '');
    const isMainMel = pt.inst === 'fluegelhorn' && pt.role === 'mel' && !g;
    const melodic = src => {
      if (isMainMel) return src;
      const k = bestOct(src, inst.win[0], inst.win[1], ['mel', 'v2', 'v3'].includes(pt.role) ? inst.mel : 0);
      return foldInto(shiftEvents(src, k), inst.full[0], inst.full[1]);
    };
    const [lo, hi] = inst.win;
    const accLo = pt.role.startsWith('pad') ? lo : Math.max(lo, hi - 17);
    let ev;
    if (g) ev = g.ev;
    else {
      const tenorSrc = tenorGiven && tenorGiven.id !== pt.given ? tenorGiven.ev : null;
      const withLeads = base => {
        let out = base;
        for (const { L, ev: lv, given: isG } of leadLines) if (!isG && !base.some(e => e.p && e.t < L.b && e.t + e.d > L.a)) out = overlay(out, L.a, L.b, lv);
        return out;
      };
      const fold = ev0 => foldInto(ev0, inst.full[0], inst.full[1]);
      switch (pt.role) {
        case 'mel': ev = melodic(pt.inst === 'klarinette' || pt.inst === 'esklarinette' ? melKl : mel); break;
        case 'v2': ev = melodic(v2); break;
        case 'v3': ev = melodic(v3); break;
        case 'gegen':
          if (!tenorSrc) ev = melodic(gegenF);
          else if (tenorGiven.inst === pt.inst) ev = fold(withLeads(thirdBelow(tenorSrc)));
          else ev = melodic(withLeads(tenorSrc));
          break;
        case 'gegen2': ev = fold(tenorSrc ? withLeads(thirdBelow(tenorSrc)) : thirdBelow(gegenF)); break;
        case 'sig1': case 'sig2': ev = melodic(trumpetLine(pt, [])); break;
        case 'bass': { const k = bestOct(bassEv, lo, hi, 0); ev = foldInto(shiftEvents(bassEv, k), inst.full[0], inst.full[1]); break; }
        default: {
          const n = Math.max(0, Math.min(2, +pt.role.slice(-1) - 1 || 0));
          const isPad = pt.role.startsWith('pad');
          ev = accVoice(isPad ? padSlots : nachSlots, accLo, hi, n);
          if (pt.inst === 'trompete' && trpVoice[pt.id]) ev = trumpetLine(pt, ev);
        }
      }
      if (!isMainMel) ev = applyMarks(ev);
    }
    ev = fixSlurs(ev.map(e => copyMarks(e, { t: e.t, d: e.d, p: e.p, tie: !!e.tie })));
    let k = 0;
    if (!isMainMel) {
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
    const oiv = g && g.iv ? g.iv : inst.iv, oclef = g && g.clef ? g.clef : inst.clef;
    const orig = ev.map(e => ({ ...e, p: e.p && tr(e.p, oiv[0], oiv[1]) }));
    const outOfRange = flg.filter(e => e.p && (midi(e.p) < fRange[0] || midi(e.p) > fRange[1])).length;
    return {
      id: pt.id, inst: pt.inst, role: g ? 'given' : pt.role, label, concert: ev, given: !!g,
      flg: { events: flg, keyFifths: score.keyFifths, clef: 'treble', k, shift: -12 * k, outOfRange },
      orig: { events: orig, keyFifths: fC + fifthsOfInterval(oiv[0], oiv[1]), clef: oclef, iv: oiv },
    };
  });
  const ideas = {
    lead: leadLines.map(({ L, given: isG }) => ({ from: barNo(L.a), to: barNo(L.b - 1), src: isG ? L.src.name || INSTR[L.src.inst].name : null })),
    intro: intro.map(I => ({ from: barNo(I.a), to: barNo(I.b - 1) })),
    signals: trpGiven ? [] : sigSlots.filter(s => s.kind === 'trans').map(s => barNo(s.a)),
    fills: fillsFinal.map(f => barNo(f.a)),
    runs: runInfo.map(b => b + 1),
    climax: climax.map(C => ({ from: barNo(C.a), to: barNo(C.b - 1) })),
  };
  return { meter, pickup, totalT, key, cands, segs, parts, measures, mel, ideas, given };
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

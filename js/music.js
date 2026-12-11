// Musiktheorie: Tonhöhen, Notentext (deutsche Notennamen), Takte
// Tonhöhe = { s: diatonische Stufe absolut (Oktave*7 + Buchstabe), a: Vorzeichen }  C4 (c') = {s:28,a:0}
// Dauer in Ticks: Viertel = 24

export const TPQ = 24;
export const STEP = [0, 2, 4, 5, 7, 9, 11];
const DE = ['c', 'd', 'e', 'f', 'g', 'a', 'h'];
export const EN = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];

export const mod = (n, m) => ((n % m) + m) % m;
export const midi = p => (Math.floor(p.s / 7) + 1) * 12 + STEP[mod(p.s, 7)] + p.a;
export const natMidi = s => midi({ s, a: 0 });
export const pc = p => mod(midi(p), 12);
export const letter = p => mod(p.s, 7);
export const octave = p => Math.floor(p.s / 7);
// Transponieren um Intervall (Buchstabenschritte dl, Halbtöne ds)
export const tr = (p, dl, ds) => { const s = p.s + dl; return { s, a: midi(p) + ds - natMidi(s) }; };
export const octUp = (p, k) => tr(p, 7 * k, 12 * k);

const SHARPS = [3, 0, 4, 1, 5, 2, 6];
const FLATS = [6, 2, 5, 1, 4, 0, 3];
export function keyAlter(L, fifths) {
  if (fifths > 0 && SHARPS.slice(0, fifths).includes(L)) return 1;
  if (fifths < 0 && FLATS.slice(0, -fifths).includes(L)) return -1;
  return 0;
}

// Tonhöhe aus MIDI, passend zur Tonart geschrieben
export function spellMidi(m, fifths = 0) {
  let best = null, bestSc = 1e9;
  for (let L = 0; L < 7; L++) {
    for (const oct of [Math.floor(m / 12) - 2, Math.floor(m / 12) - 1, Math.floor(m / 12)]) {
      const s = oct * 7 + L, a = m - natMidi(s);
      if (Math.abs(a) > 2) continue;
      let sc = Math.abs(a) * 2;
      if (a === keyAlter(L, fifths)) sc -= 3;
      if (a > 0 && fifths < 0) sc += 1;
      if (a < 0 && fifths >= 0) sc += 0.5;
      if (sc < bestSc) { bestSc = sc; best = { s, a }; }
    }
  }
  return best;
}

export function deName(p, withOct = true) {
  const L = letter(p), a = p.a;
  let n = DE[L];
  if (a > 0) n += 'is'.repeat(a);
  else if (a < 0) {
    if (L === 6) n = a === -1 ? 'b' : 'heses';
    else if (L === 2 || L === 5) n += 's' + 'es'.repeat(-a - 1);
    else n += 'es'.repeat(-a);
  }
  if (!withOct) return n;
  const o = octave(p);
  if (o >= 3) return n + "'".repeat(o - 3);
  return n[0].toUpperCase() + n.slice(1) + ','.repeat(Math.max(0, 2 - o));
}
export const rootName = p => { const n = deName(p, false); return n[0].toUpperCase() + n.slice(1); };

// Tonart-Namen (Dur) nach Vorzeichen
export function keyName(fifths, minor = false) {
  let L = mod(4 * fifths, 7), pcv = mod(7 * fifths, 12);
  if (minor) { L = mod(L - 2, 7); pcv = mod(pcv - 3, 12); }
  let a = pcv - STEP[L]; if (a > 6) a -= 12; if (a < -6) a += 12;
  return rootName({ s: L, a });
}
export const VF_KEYS = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', '0': 'C', '1': 'G', '2': 'D', '3': 'A', '4': 'E', '5': 'B', '6': 'F#', '7': 'C#' };

// Quintenzirkel-Abstand eines Transpositionsintervalls
export function fifthsOfInterval(dl, ds) {
  for (let f = -7; f <= 7; f++) if (mod(4 * f, 7) === mod(dl, 7) && mod(7 * f, 12) === mod(ds, 12)) return f;
  return 0;
}

// ---------- Takt ----------
export function meterInfo(num, den) {
  const barT = num * 96 / den;
  const compound = den === 8 && num % 3 === 0 && num > 3;
  const beatT = compound ? 36 : 96 / den;
  return { num, den, barT, beatT, beats: barT / beatT, compound };
}
export const secPerTick = (tempo, meter) => 60 / (tempo * meter.beatT);

// ---------- Notentext ----------
const DUR = { 1: 96, 2: 48, 4: 24, 8: 12, 16: 6, 32: 3 };
const ACC = { isis: 2, is: 1, eses: -2, ses: -2, es: -1, s: -1 };
const TOKEN = /^([a-hA-Hr])(isis|is|eses|ses|es|s)?([',]*)(\d+)?(\.{0,2})(t?)(~?)$/;

export function parseNotes(text) {
  const notes = [], errors = [];
  let lastD = 24;
  const tokens = text.replace(/%[^\n]*/g, ' ').replace(/\|/g, ' | ').replace(/~/g, '~ ').split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok === '|') { if (notes.length) notes[notes.length - 1].bar = true; continue; }
    if (tok === '~') { if (notes.length) notes[notes.length - 1].tie = true; continue; }
    const r = TOKEN.exec(tok);
    if (!r) { errors.push(`Unbekannt: „${tok}“`); continue; }
    const [, l, acc, octs, dn, dots, trip, tie] = r;
    let d = lastD;
    if (dn) {
      if (!DUR[dn]) { errors.push(`Ungültige Dauer in „${tok}“`); continue; }
      d = DUR[dn];
      if (dots.length >= 1) d += DUR[dn] / 2;
      if (dots.length >= 2) d += DUR[dn] / 4;
      if (trip) d = d * 2 / 3;
      if (d !== Math.round(d)) { errors.push(`Dauer nicht darstellbar: „${tok}“`); continue; }
      lastD = d;
    }
    let p = null;
    if (l !== 'r') {
      const low = l.toLowerCase();
      let L = DE.indexOf(low), a = 0;
      if (low === 'b') { L = 6; a = -1; }
      if (acc) a += ACC[acc];
      let o = (l === low ? 3 : 2);
      for (const c of octs) o += c === "'" ? 1 : -1;
      p = { s: o * 7 + L, a };
    } else if (octs || acc) { errors.push(`Pause mit Zusatz: „${tok}“`); }
    notes.push({ p, d, tie: !!tie && !!p });
  }
  return { notes, errors };
}

const DUR_TOK = { 96: '1', 72: '2.', 84: '2..', 48: '2', 36: '4.', 42: '4..', 24: '4', 18: '8.', 21: '8..', 12: '8', 9: '16.', 6: '16', 3: '32', 144: '1.', 64: '1t', 32: '2t', 16: '4t', 8: '8t', 4: '16t', 2: '32t' };
export function durTok(d) { return DUR_TOK[d]; }

export function notesToText(notes, meter, pickup = 0) {
  const lines = []; let line = [], t = 0, bars = 0;
  let nextBar = pickup > 0 ? pickup : meter.barT;
  for (const n of notes) {
    const parts = DUR_TOK[n.d] ? [n.d] : decompose(n.d);
    parts.forEach((d, i) => {
      const last = i === parts.length - 1;
      line.push((n.p ? deName(n.p) : 'r') + DUR_TOK[d] + ((n.p && (!last || n.tie)) ? '~' : ''));
    });
    t += n.d;
    while (t >= nextBar) {
      bars++;
      if (t === nextBar) { line.push('|'); if (bars % 4 === 0) { lines.push(line.join(' ')); line = []; } }
      nextBar += meter.barT;
    }
  }
  if (line.length) lines.push(line.join(' '));
  return lines.join('\n');
}

// Taktprüfung: Taktstriche „|“ an falscher Stelle
export function checkBars(notes, meter, pickup = 0) {
  const bad = []; let t = 0, bar = 0;
  for (const n of notes) {
    t += n.d;
    if (n.bar) {
      bar++;
      const expect = pickup > 0 ? pickup + (bar - 1) * meter.barT : bar * meter.barT;
      if (t !== expect) { bad.push(bar); t = expect; }
    }
  }
  return bad;
}

// ---------- Ereignisse / Takteinteilung ----------
export function toEvents(notes) {
  const ev = []; let t = 0;
  notes.forEach((n, i) => { ev.push({ t, d: n.d, p: n.p, tie: !!n.tie, i }); t += n.d; });
  return ev;
}
export const eventsEnd = ev => ev.reduce((m, e) => Math.max(m, e.t + e.d), 0);
export function totalTicks(end, meter, pickup) {
  if (end <= pickup) return pickup + meter.barT;
  return pickup + Math.ceil((end - pickup) / meter.barT) * meter.barT;
}
export function measureList(totalT, meter, pickup) {
  const m = []; let t = 0;
  if (pickup > 0) { m.push([0, pickup]); t = pickup; }
  for (; t < totalT; t += meter.barT) m.push([t, t + meter.barT]);
  return m;
}

const NORMAL = [96, 72, 48, 36, 24, 18, 12, 9, 6, 3];
const TRIP = [64, 32, 16, 8, 4, 2];
export function decompose(d) {
  const out = [];
  if (d % 3 !== 0) {
    for (const v of TRIP) if (v <= d && (d - v) % 3 === 0) { out.push(v); d -= v; break; }
    while (d % 3 !== 0 && d > 0) { const v = TRIP.find(x => x <= d) || d; out.push(v); d -= v; }
  }
  while (d > 0) { const v = NORMAL.find(x => x <= d) || d; out.push(v); d -= v; }
  return out;
}

// Ereignisse in Takte zerlegen; Lücken werden Pausen, Überhänge werden gebunden
export function splitMeasures(events, meter, pickup, totalT) {
  const ms = measureList(totalT, meter, pickup).map(([t0, t1]) => ({ t0, t1, items: [] }));
  const sorted = [...events].sort((a, b) => a.t - b.t);
  for (const m of ms) {
    let t = m.t0;
    const push = (p, t0, d, src, tieOut) => {
      const parts = decompose(d);
      let tt = t0;
      parts.forEach((v, k) => {
        m.items.push({ p, t: tt, d: v, i: src, tie: !!p && (k < parts.length - 1 || tieOut), trip: v % 3 !== 0 });
        tt += v;
      });
    };
    for (const e of sorted) {
      const a = Math.max(e.t, m.t0), b = Math.min(e.t + e.d, m.t1);
      if (b <= a) continue;
      if (a > t) push(null, t, a - t, -1, false);
      push(e.p, a, b - a, e.i, b < e.t + e.d || e.tie);
      t = b;
    }
    if (t < m.t1) push(null, t, m.t1 - t, -1, false);
  }
  return ms;
}

// Beispielmelodie (eigene Komposition) – Flügelhorn-Notation, C-Dur notiert (klingt B-Dur)
export const DEMO = {
  title: 'Beispiel-Polka',
  keyFifths: 0, mode: 'major', num: 2, den: 4, tempo: 112, pickup: 0,
  text: `e'8 g'8 c''8 g'8 | e'4 c'4 | f'8 g'8 h'8 d''8 | c''8 h'8 c''4 |
a'8 c''8 f''8 c''8 | g'8 c''8 e''8 c''8 | d''8 c''8 h'8 a'8 | g'4 r4 |
e''8. d''16 c''8 e''8 | d''4 h'4 | d''8. c''16 h'8 d''8 | c''4 g'4 |
a'8 c''8 f''4 | e''8 d''8 c''8 e''8 | d''8 h'8 g'8 h'8 | c''4 r4 |`
};

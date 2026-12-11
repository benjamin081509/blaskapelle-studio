// Einzählen vor der Aufnahme: taktgenau im Tempo, mit gesprochenen Zahlen („eins, zwei, …“).
// Die Zahlwörter sind kleine MP3-Dateien (erzeugt mit der freien Sprachausgabe SVOX Pico).
import c1 from '../assets/count/c1.mp3';
import c2 from '../assets/count/c2.mp3';
import c3 from '../assets/count/c3.mp3';
import c4 from '../assets/count/c4.mp3';
import c5 from '../assets/count/c5.mp3';
import c6 from '../assets/count/c6.mp3';

export const VOICE = { 1: c1, 2: c2, 3: c3, 4: c4, 5: c5, 6: c6 };

// Plan für das Einzählen. Zeiten in Sekunden auf der Zeitleiste.
//   m: Taktart (meterInfo), s: Sekunden pro Tick, pickup: Auftakt in Ticks,
//   from: Startpunkt der Aufnahme, bars: 0, 1 oder 2 Takte.
// Gezählt wird immer im Raster der Takte: Steht der Startpunkt mitten im Takt (z. B. beim
// Auftakt), zählt die Stimme bis dorthin weiter – der Auftakt kommt also auf die richtige Zählzeit.
export function planCountIn({ m, s, pickup, from, bars }) {
  if (!bars) return { start: from, dur: 0, beats: [] };
  const beat = m.beatT * s, bar = m.barT * s, pick = pickup * s;
  const bs = pick + Math.floor((from - pick) / bar + 1e-6) * bar;
  const into = from - bs;
  let start = into < 1e-4 ? from - bars * bar : bs - (bars - 1) * bar;
  const count = st0 => Math.max(0, Math.ceil((from - 1e-4 - st0) / beat - 1e-9));
  const minN = m.beats <= 2 ? 2 : 3;
  if (count(start) < minN) start -= bar;
  const beats = [];
  for (let i = 0, t = start; t < from - 1e-4; i++, t = start + i * beat) {
    const kb = Math.floor((t - pick) / bar + 1e-6);
    const inBar = Math.round((t - (pick + kb * bar)) / beat);
    beats.push({ t, bar: kb, inBar, n: null });
  }
  // Was gesprochen wird
  const b0 = beats.length ? beats[0].bar : 0;
  const twoFull = bars >= 2 && beats.length && beats[0].inBar === 0 && beats.filter(b => b.bar === b0 + 1).length === 4;
  if (m.beats <= 2) beats.forEach((b, i) => { b.n = i < 6 ? i + 1 : null; });               // 2/4, 6/8: „eins zwei drei vier“
  else if (m.beats === 4 && twoFull) {                                                       // 4/4: „eins – zwei – eins zwei drei vier“
    beats.forEach(b => { b.n = b.bar === b0 ? (b.inBar === 0 ? 1 : b.inBar === 2 ? 2 : null) : b.inBar + 1; });
  } else beats.forEach(b => { b.n = b.inBar < 6 ? b.inBar + 1 : null; });                  // 3/4: „eins zwei drei, eins zwei drei“
  return { start, dur: from - start, beats };
}

// Klicks (betonte Eins) und gesprochene Zahlen für den Plan
export function countEvents(plan, voice, beatSec) {
  const rate = Math.min(1.3, Math.max(1, 0.42 / (beatSec * 0.92)));
  const out = [];
  for (const b of plan.beats) {
    out.push({ type: 'click', t: b.t, accent: b.inBar === 0, soft: voice });
    if (voice && b.n) out.push({ type: 'say', t: b.t, n: b.n, rate });
  }
  return out;
}

// Welche Zählzeit gerade dran ist (Index im Plan, -1 = noch keine)
export function beatIndex(plan, pos) {
  let k = -1;
  for (let i = 0; i < plan.beats.length; i++) { if (plan.beats[i].t <= pos + 1e-4) k = i; else break; }
  return k;
}

// Klangaufbereitung für Bläser-Aufnahmen: klingt natürlich, übersteuert nicht, ist nicht zu laut.
// Alles steckt in EINER Funktion (ohne Zugriff auf Äußeres), damit sie per toString() auch
// in einem Web Worker laufen kann. Eingabe: Mono-Float32 (wird nicht verändert).
//
// Kette: Gleichanteil/Rumpeln weg → übersteuerte Spitzen nachbilden → sanfter Klang-Ausgleich
// → Pausen leiser (Raum, Atem, Rauschen) → behutsamer Kompressor → Lautstärke angleichen
// → Begrenzer mit Vorausschau (nichts geht über die Obergrenze).
export function enhanceCore(input, sr, opt) {
  opt = opt || {};
  const from = Math.max(0, Math.min(input.length, Math.floor(opt.from || 0)));   // ab hier wird gespielt (davor: Einzählen)
  const target = opt.target != null ? opt.target : -18;   // dBFS, Effektivwert der gespielten Stellen
  const ceil = opt.ceiling != null ? opt.ceiling : -2;     // dBFS, Obergrenze der Spitzen
  const analyzeOnly = !!opt.analyzeOnly;
  const N = input.length;
  const db = v => 20 * Math.log10(Math.max(1e-9, v));
  const lin = d => Math.pow(10, d / 20);
  const progress = typeof opt.onProgress === 'function' ? opt.onProgress : null;

  // ---------- Analyse des Originals ----------
  let peak = 0, pPos = 0, pNeg = 0;
  for (let i = from; i < N; i++) { const v = input[i]; if (v > pPos) pPos = v; else if (-v > pNeg) pNeg = -v; }
  peak = Math.max(pPos, pNeg);
  // Übersteuerung: ≥ 3 aufeinanderfolgende (fast) GLEICHE Samples an der Spitze = flach abgeschnittene
  // Welle. Natürliche Spitzen sind rund – selbst bei tiefen Tönen ändern sich Nachbar-Samples deutlich mehr.
  const runs = [];
  let clipped = 0;
  for (const [s, pk] of [[1, pPos], [-1, pNeg]]) {
    if (pk < 0.25) continue;
    const lvl = pk * 0.98, eps = pk * 5e-5;
    for (let i = from; i < N;) {
      if (input[i] * s >= lvl) {
        let j = i + 1;
        while (j < N && input[j] * s >= lvl && Math.abs(input[j] - input[j - 1]) <= eps) j++;
        if (j - i >= 3) { runs.push([i, j, s, pk * 0.995]); clipped += j - i; }
        i = j;
      } else i++;
    }
  }
  runs.sort((a, b) => a[0] - b[0]);
  const hardOver = peak >= 0.985 || runs.length >= 3;

  // Pegelverlauf in 50-ms-Blöcken (für Rauschen, Lautheit, Pausen)
  const blk = Math.max(64, Math.round(sr * 0.05)), nb = Math.max(0, Math.floor((N - from) / blk));
  const bl = new Float32Array(nb);
  for (let b = 0; b < nb; b++) {
    let s = 0; const a = from + b * blk;
    for (let i = a; i < a + blk; i++) s += input[i] * input[i];
    bl[b] = Math.sqrt(s / blk);
  }
  const sorted = Array.from(bl).sort((p, q) => p - q);
  const pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
  // Grundrauschen: leiseste Stellen – auch aus der Zeit vor dem Einsatz (Einzählen, da spielt man nicht)
  let preNoise = Infinity;
  if (from >= blk * 4) {
    const pb = []; for (let a = 0; a + blk <= from; a += blk) { let s = 0; for (let i = a; i < a + blk; i++) s += input[i] * input[i]; pb.push(Math.sqrt(s / blk)); }
    pb.sort((p, q) => p - q); preNoise = pb[Math.floor(pb.length * 0.2)];
  }
  const loud = pct(0.95), noise = Math.max(1e-6, Math.min(pct(0.1), preNoise));
  // „gespielt“ = deutlich über dem Grundrauschen; alles bis 12 dB unter den lautesten Stellen zählt immer
  let gate = Math.max(noise * 2, Math.min(Math.max(noise * 3, loud * lin(-30)), loud * lin(-12)));
  let act = 0, actN = 0;
  const measure = () => { act = 0; actN = 0; for (let b = 0; b < nb; b++) if (bl[b] > gate) { act += bl[b] * bl[b]; actN++; } };
  measure();
  // durchgehend gleich laut ohne Pause (z. B. importierte Datei): dann zählt alles nahe der lauten Stellen
  if (actN < nb * 0.1 && loud > lin(-60)) { gate = loud * lin(-12); measure(); }
  const activeRms = actN ? Math.sqrt(act / actN) : 0;

  // Bandbreite: wo hört das Spektrum auf? (Bluetooth-Headset-Modus ≈ 4–8 kHz = „Telefonklang“)
  let bw = null;
  if (sr >= 22050 && nb > 4) {
    const F = 2048, half = F >> 1, re = new Float64Array(F), im = new Float64Array(F), pw = new Float64Array(half);
    const win = new Float64Array(F); for (let i = 0; i < F; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / F);
    const fft = () => {
      for (let i = 1, j = 0; i < F; i++) { let bit = F >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let len = 2; len <= F; len <<= 1) {
        const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < F; i += len) {
          let cr = 1, ci = 0;
          for (let k = 0; k < len / 2; k++) {
            const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
            re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
            const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
          }
        }
      }
    };
    // die lautesten Blöcke nehmen (max. 32 Fenster)
    const idx = []; for (let b = 0; b < nb; b++) if (bl[b] > gate) idx.push(b);
    idx.sort((p, q) => bl[q] - bl[p]);
    let used = 0;
    for (const b of idx.slice(0, 32)) {
      const a = from + b * blk; if (a + F > N) continue;
      for (let i = 0; i < F; i++) { re[i] = input[a + i] * win[i]; im[i] = 0; }
      fft();
      for (let k = 0; k < half; k++) pw[k] += re[k] * re[k] + im[k] * im[k];
      used++;
    }
    if (used) {
      // Steile Kante suchen: natürlicher Klang fällt zu den Höhen hin sanft ab, eine
      // Telefon-Übertragung bricht dagegen schlagartig ab (z. B. bei 4 oder 8 kHz).
      const hz = sr / F, sm = new Float64Array(half), W = 6;
      for (let k = 0; k < half; k++) { let s = 0, c = 0; for (let j = Math.max(1, k - W); j <= Math.min(half - 1, k + W); j++) { s += pw[j]; c++; } sm[k] = s / c + 1e-30; }
      const bin = f => Math.max(1, Math.min(half - 1, Math.round(f / hz)));
      for (let fc = 3000; fc + 1500 < sr / 2 && fc <= 11000; fc += 200) {
        let lo = 0, c = 0; for (let k = bin(fc - 1000); k <= bin(fc - 100); k++) { lo += sm[k]; c++; }
        lo /= c;
        let hi = 0; for (let k = bin(fc + 100); k <= bin(fc + 1500); k++) if (sm[k] > hi) hi = sm[k];
        if (10 * Math.log10(lo / hi) >= 25) { bw = fc; break; }
      }
    }
  }
  const narrow = bw != null;
  const stats = {
    peakDb: db(peak), clipped, clipRuns: runs.length, hardOver, clipPct: N > from ? clipped / (N - from) : 0,
    noiseDb: db(noise), activeDb: db(activeRms), loudDb: db(loud), bw, narrow, sr, played: actN * blk / sr,
  };
  if (analyzeOnly) return { data: null, stats };

  const x = new Float32Array(input);

  // ---------- 1) übersteuerte Stellen nachbilden (kubische Interpolation über die Ränder) ----------
  for (const [a, b, s, clipLvl] of runs) {
    if (b - a > Math.round(sr * 0.004) || a < 2 || b + 2 > N) continue;
    const xs = [a - 2, a - 1, b, b + 1], ys = xs.map(i => x[i]);
    for (let i = a; i < b; i++) {
      let v = 0;
      for (let p = 0; p < 4; p++) { let l = 1; for (let q = 0; q < 4; q++) if (q !== p) l *= (i - xs[q]) / (xs[p] - xs[q]); v += ys[p] * l; }
      const m = Math.min(Math.max(Math.abs(v), clipLvl), clipLvl * 1.6);
      x[i] = s * m;
    }
  }
  if (progress) progress(0.15);

  // ---------- 2) Filter (Biquads nach RBJ) ----------
  const biquad = (type, f0, gainDb, Q) => {
    const A = Math.pow(10, gainDb / 40), w = 2 * Math.PI * f0 / sr, c = Math.cos(w), sn = Math.sin(w), al = sn / (2 * Q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else if (type === 'low') { const r = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * c + r); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - r); a0 = (A + 1) + (A - 1) * c + r; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - r; }
    else { const r = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * c + r); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - r); a0 = (A + 1) - (A - 1) * c + r; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - r; }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  };
  const run = (k) => {
    const [b0, b1, b2, a1, a2] = k; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < N; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  };
  // Rumpeln, Trittschall, Wind, Gleichanteil (Flügelhorn klingt erst ab ~150 Hz)
  run(biquad('hp', 60, 0, 0.707)); run(biquad('hp', 60, 0, 0.707));
  if (narrow) {
    // Telefon-Bandbreite: Höhen fehlen ohnehin – nur etwas Wärme dazu, nichts wegnehmen
    run(biquad('low', 260, 1.5, 0.7));
  } else {
    // nah am Schalltrichter klingt Blech schnell scharf: Präsenz und Zischeln leicht zurück
    run(biquad('low', 220, 1, 0.7));
    run(biquad('peak', 3200, -2.5, 0.9));
    run(biquad('high', 9000, -2, 0.7));
  }
  if (progress) progress(0.35);

  // Hüllkurve mit Vorausschau ohne große Zwischenspeicher: Pegel bis Sample i messen,
  // Verstärkung auf Sample i − look anwenden (die Eingabe davor ist schon fertig).
  const ahead = (atk, rel, look, gainFor) => {
    const ga = Math.exp(-1 / (sr * atk)), gr = Math.exp(-1 / (sr * rel)); let s = 0;
    for (let i = 0; i < N + look; i++) {
      if (i < N) { const v = x[i] * x[i]; s = v > s ? ga * s + (1 - ga) * v : gr * s + (1 - gr) * v; }
      const j = i - look; if (j >= 0) x[j] *= gainFor(s);
    }
  };

  // ---------- 3) Pausen etwas leiser (Rauschen, Raum, Atem) – sanft, kein hartes Gate ----------
  {
    const thr = Math.min(Math.max(noise * 3, loud * lin(-40)), loud * lin(-25)), thr2 = thr * thr, range = lin(-8);   // höchstens 8 dB leiser
    const ga = Math.exp(-1 / (sr * 0.004)), gr = Math.exp(-1 / (sr * 0.15));
    let g = 1;
    // 10 ms Vorausschau: Einsätze bleiben knackig
    ahead(0.005, 0.12, Math.round(sr * 0.01), ms => {
      const want = ms >= thr2 ? 1 : Math.max(range, ms / thr2);
      g = want > g ? ga * g + (1 - ga) * want : gr * g + (1 - gr) * want;
      return g;
    });
  }
  if (progress) progress(0.5);

  // ---------- 4) Lautstärke vorab angleichen, dann behutsamer Kompressor ----------
  const pre = activeRms > 0 ? Math.min(lin(30), Math.max(lin(-30), lin(target) / activeRms)) : 1;
  for (let i = 0; i < N; i++) x[i] *= pre;
  {
    const T = target + 4, R = 2.2, K = 10, k1 = 1 - 1 / R;   // dB; wirkt nur auf die lauten Stellen
    ahead(0.015, 0.25, Math.round(sr * 0.005), ms => {
      const o = 10 * Math.log10(ms + 1e-12) - T;
      let red = 0;
      if (o > K / 2) red = o * k1;
      else if (o > -K / 2) { const z = o + K / 2; red = k1 * z * z / (2 * K); }
      return red > 0 ? Math.pow(10, -red / 20) : 1;
    });
  }
  if (progress) progress(0.7);

  // ---------- 5) Lautheit der gespielten Stellen auf Zielwert ----------
  let a2 = 0, n2 = 0;
  for (let b = 0; b < nb; b++) {
    if (bl[b] <= gate) continue;
    const a = from + b * blk; let s = 0;
    for (let i = a; i < a + blk; i++) s += x[i] * x[i];
    a2 += s / blk; n2++;
  }
  const nowRms = n2 ? Math.sqrt(a2 / n2) : 0;
  const post = nowRms > 0 ? Math.min(lin(30) / pre, Math.min(lin(12), lin(target) / nowRms)) : 1;
  for (let i = 0; i < N; i++) x[i] *= post;
  if (progress) progress(0.8);

  // ---------- 6) Begrenzer mit 3 ms Vorausschau: keine Spitze über die Obergrenze ----------
  {
    const c = lin(ceil), L = Math.max(1, Math.round(sr * 0.003)), relC = Math.exp(-1 / (sr * 0.08)), att = 1 / L;
    // gleitendes Minimum der nötigen Absenkung über need[j .. j+L] (Ringpuffer statt großer Felder)
    const cap = L + 2, qi = new Int32Array(cap), qv = new Float32Array(cap);
    let h = 0, t = 0, g = 1, lim = 0;
    for (let i = 0; i < N + L; i++) {
      if (i < N) {
        const v = x[i] < 0 ? -x[i] : x[i], need = v > c ? c / v : 1;
        while (t > h && qv[(t - 1) % cap] >= need) t--;
        qi[t % cap] = i; qv[t % cap] = need; t++;
      }
      const j = i - L; if (j < 0) continue;
      while (qi[h % cap] < j) h++;
      const w = qv[h % cap];
      if (w < g) g = Math.max(w, g - att); else g = relC * g + (1 - relC) * w;
      if (g < 0.999) lim++;
      let y = x[j] * g;
      if (y > c) y = c; else if (y < -c) y = -c;    // Sicherheitsnetz
      x[j] = y;
    }
    stats.limited = lim / Math.max(1, N);
  }
  stats.gainDb = db(pre * post);
  let op = 0; for (let i = from; i < N; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > op) op = v; }
  stats.outPeakDb = db(op);
  if (progress) progress(1);
  return { data: x, stats };
}

// Kurzes Urteil für die Anzeige (Pegel-Prüfung und nach der Aufnahme)
export function levelVerdict(s) {
  if (!s || s.played < 0.4) return { key: 'none', title: 'Nichts gehört', text: 'Es kam kaum Signal an. Ist das richtige Mikrofon gewählt und eingeschaltet?' };
  if (s.hardOver || s.peakDb > -0.5) return { key: 'over', title: 'Zu laut – übersteuert', text: 'Die lautesten Stellen sind abgeschnitten. Das klingt kratzig und „blechern“.' };
  if (s.peakDb > -3) return { key: 'hot', title: 'Knapp an der Grenze', text: 'Noch nicht übersteuert, aber kaum Luft nach oben. Ein bisschen leiser wäre sicherer.' };
  if (s.peakDb < -30) return { key: 'quiet', title: 'Sehr leise', text: 'Die App gleicht das aus, aber das Rauschen wird dabei mit lauter.' };
  return { key: 'good', title: 'Pegel passt', text: 'Genug Abstand zur Grenze – so klingt es sauber.' };
}

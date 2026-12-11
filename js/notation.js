// Notendarstellung mit VexFlow (SVG), antippbar zum Bearbeiten
import { EN, mod, splitMeasures, VF_KEYS } from './music.js';

const DUR_VF = { 96: ['w', 0], 72: ['h', 1], 84: ['h', 2], 48: ['h', 0], 36: ['q', 1], 42: ['q', 2], 24: ['q', 0], 18: ['8', 1], 21: ['8', 2], 12: ['8', 0], 9: ['16', 1], 6: ['16', 0], 3: ['32', 0] };
const TRIP_VF = { 64: 'w', 32: 'h', 16: 'q', 8: '8', 4: '16', 2: '32' };
const ACC = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };
const SVGNS = 'http://www.w3.org/2000/svg';

export function renderStaff(host, o) {
  const VF = window.Vex && window.Vex.Flow;
  host.innerHTML = '';
  if (!VF) { host.textContent = 'Notendarstellung nicht verfügbar.'; return null; }
  const W = Math.max(280, Math.floor(o.width || host.clientWidth || 600));
  const small = W < 520;
  const measures = splitMeasures(o.events, o.meter, o.pickup, o.totalT);
  const kf = Math.max(-7, Math.min(7, o.keyFifths || 0));
  const keyName = VF_KEYS[String(kf)];
  const clef = o.clef || 'treble';
  const restKey = clef === 'bass' ? 'd/3' : 'b/4';
  const clefW = 40 + Math.abs(kf) * 11, timeW = 30;
  const unit = small ? 21 : 25;
  const minW = measures.map(m => 22 + m.items.reduce((s, it) => s + (it.p ? unit + (it.p.a ? 9 : 0) : unit - 5), 0));
  const lines = []; let cur = [], used = 0;
  const avail = W - 12;
  measures.forEach((m, i) => {
    let extra = (cur.length === 0 ? clefW : 0) + (i === 0 ? timeW : 0);
    if (cur.length && used + minW[i] > avail) { lines.push(cur); cur = []; used = 0; extra = clefW + (i === 0 ? timeW : 0); }
    cur.push({ i, w: minW[i] + extra }); used += minW[i] + extra;
  });
  if (cur.length) lines.push(cur);
  const lineH = o.chords ? 118 : 100, top = o.chords ? 22 : 8;
  const H = top + lines.length * lineH;
  const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
  renderer.resize(W, H);
  const ctx = renderer.getContext();
  const svg = host.querySelector('svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.width = '100%'; svg.style.height = 'auto';
  const geo = [];
  const rendered = []; // {vf, it, line}
  const chordQ = (o.chords || []).slice();

  lines.forEach((ln, li) => {
    const sum = ln.reduce((s, x) => s + x.w, 0);
    let f = avail / sum;
    if (li === lines.length - 1 && lines.length > 1) f = Math.min(f, 1.25);
    if (lines.length === 1) f = Math.min(f, 1.6);
    let x = 4;
    const y = top + li * lineH + (o.chords ? 10 : 0);
    ln.forEach((cell, ci) => {
      const m = measures[cell.i];
      const w = cell.w * f;
      const st = new VF.Stave(x, y, w);
      if (ci === 0) { st.addClef(clef); if (kf) st.addKeySignature(keyName); }
      if (cell.i === 0) st.addTimeSignature(`${o.meter.num}/${o.meter.den}`);
      if (cell.i === measures.length - 1) st.setEndBarType(VF.Barline.type.END);
      if (ci === 0) {
        const num = o.pickup ? cell.i : cell.i + 1;
        if (num > 0) st.setMeasure(num);
      }
      st.setContext(ctx).draw();
      const fullRest = m.items.length > 0 && m.items.every(it => !it.p && it.i < 0) && (m.t1 - m.t0) === o.meter.barT;
      let notes = [], its = [];
      if (fullRest) {
        notes = [new VF.StaveNote({ clef, keys: [restKey], duration: 'wr', align_center: true })];
        its = [{ p: null, i: -1, t: m.t0, d: m.t1 - m.t0 }];
      } else {
        m.items.forEach(it => {
          let dur, dots = 0;
          if (it.trip) dur = TRIP_VF[it.d] || 'q'; else [dur, dots] = DUR_VF[it.d] || ['q', 0];
          const key = it.p ? `${EN[mod(it.p.s, 7)]}${ACC[String(Math.max(-2, Math.min(2, it.p.a)))]}/${Math.floor(it.p.s / 7)}` : restKey;
          const n = new VF.StaveNote({ clef, keys: [key], duration: dur + 'd'.repeat(dots) + (it.p ? '' : 'r'), auto_stem: true });
          for (let k = 0; k < dots; k++) VF.Dot.buildAndAttach([n], { all: true });
          if (o.selected != null && it.i === o.selected) n.setStyle({ fillStyle: '#d1342f', strokeStyle: '#d1342f' });
          if (o.marks && it.p && o.marks(it)) n.setStyle({ fillStyle: '#b06a00', strokeStyle: '#b06a00' });
          notes.push(n); its.push(it);
        });
      }
      // Triolen
      const tuplets = [];
      for (let k = 0; k < its.length;) {
        if (!its[k].trip) { k++; continue; }
        let s = 0, j = k;
        while (j < its.length && its[j].trip) { s += its[j].d; j++; if (s === 12 || s === 24 || s === 48 || s === 96) break; }
        const grp = notes.slice(k, j);
        if (grp.length) tuplets.push(new VF.Tuplet(grp, { num_notes: 3, notes_occupied: 2 }));
        k = j;
      }
      const voice = new VF.Voice({ num_beats: Math.max(1, (m.t1 - m.t0) / 24), beat_value: 4 }).setMode(VF.Voice.Mode.SOFT);
      voice.addTickables(notes);
      try { VF.Accidental.applyAccidentals([voice], keyName); } catch (e) { /* ignore */ }
      let beams = [];
      try {
        beams = VF.Beam.generateBeams(notes.filter((n, k) => !its[k].trip), { groups: [new VF.Fraction(o.meter.compound ? 3 : o.meter.den === 2 ? 4 : 2, 8)] });
      } catch (e) { beams = []; }
      const fw = st.getNoteEndX() - st.getNoteStartX() - 8;
      new VF.Formatter().joinVoices([voice]).format([voice], Math.max(20, fw));
      voice.draw(ctx, st);
      beams.forEach(b => b.setContext(ctx).draw());
      tuplets.forEach(t => t.setContext(ctx).draw());
      const ytop = st.getYForLine(0), ybot = st.getYForLine(4);
      geo.push({ x, y: ytop - 26, w, h: ybot - ytop + 52, t0: m.t0, t1: m.t1, line: li });
      notes.forEach((n, k) => rendered.push({ vf: n, it: its[k], line: li, st }));
      // Akkordsymbole
      while (chordQ.length && chordQ[0].t < m.t1) {
        const c = chordQ.shift();
        if (c.t < m.t0) continue;
        let k = its.findIndex(it => it.t <= c.t && c.t < it.t + it.d);
        if (k < 0) k = 0;
        const a = notes[k];
        let cx = a.getAbsoluteX();
        if (its[k].t < c.t) { const nx = notes[k + 1] ? notes[k + 1].getAbsoluteX() : st.getNoteEndX(); cx += (c.t - its[k].t) / its[k].d * (nx - cx); }
        const t = document.createElementNS(SVGNS, 'text');
        t.setAttribute('x', cx); t.setAttribute('y', ytop - 30); t.setAttribute('class', 'chord-sym');
        t.textContent = c.label; svg.appendChild(t);
      }
      x += w;
    });
  });
  // Haltebögen
  for (let k = 0; k < rendered.length - 1; k++) {
    const a = rendered[k], b = rendered[k + 1];
    if (!a.it.tie || !a.it.p || !b.it.p) continue;
    try {
      if (a.line === b.line) new VF.StaveTie({ first_note: a.vf, last_note: b.vf, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
      else {
        new VF.StaveTie({ first_note: a.vf, last_note: null, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
        new VF.StaveTie({ first_note: null, last_note: b.vf, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
      }
    } catch (e) { /* ignore */ }
  }
  // Tippflächen
  if (o.onSelect) {
    rendered.forEach(r => {
      if (r.it.i < 0) return;
      const nx = r.vf.getAbsoluteX();
      const rect = document.createElementNS(SVGNS, 'rect');
      const yy = r.st.getYForLine(0) - 22;
      rect.setAttribute('x', nx - 7); rect.setAttribute('y', yy);
      rect.setAttribute('width', Math.max(22, r.vf.getWidth() + 14)); rect.setAttribute('height', r.st.getYForLine(4) - yy + 22);
      rect.setAttribute('class', 'hit' + (r.it.i === o.selected ? ' sel' : ''));
      rect.addEventListener('click', () => o.onSelect(r.it.i));
      svg.appendChild(rect);
    });
  }
  // Mitlauf-Markierung
  const cursor = document.createElementNS(SVGNS, 'rect');
  cursor.setAttribute('class', 'cursor'); cursor.setAttribute('visibility', 'hidden');
  svg.insertBefore(cursor, svg.firstChild);
  let lastM = -1;
  return {
    svg, geo,
    setCursor(tick, scrollBox) {
      const k = tick == null ? -1 : geo.findIndex(g => tick >= g.t0 && tick < g.t1);
      if (k === lastM) return;
      lastM = k;
      if (k < 0) { cursor.setAttribute('visibility', 'hidden'); return; }
      const g = geo[k];
      cursor.setAttribute('visibility', 'visible');
      cursor.setAttribute('x', g.x); cursor.setAttribute('y', g.y); cursor.setAttribute('width', g.w); cursor.setAttribute('height', g.h);
      if (scrollBox) {
        const scale = svg.getBoundingClientRect().width / W;
        const top = g.y * scale, bottom = (g.y + g.h) * scale;
        if (top < scrollBox.scrollTop || bottom > scrollBox.scrollTop + scrollBox.clientHeight) scrollBox.scrollTo({ top: Math.max(0, top - 20), behavior: 'smooth' });
      }
    },
  };
}

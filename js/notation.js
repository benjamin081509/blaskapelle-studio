// Notendarstellung mit VexFlow (SVG), antippbar zum Bearbeiten
import { EN, mod, splitMeasures, VF_KEYS } from './music.js';

const DUR_VF = { 96: ['w', 0], 72: ['h', 1], 84: ['h', 2], 48: ['h', 0], 36: ['q', 1], 42: ['q', 2], 24: ['q', 0], 18: ['8', 1], 21: ['8', 2], 12: ['8', 0], 9: ['16', 1], 6: ['16', 0], 3: ['32', 0] };
const TRIP_VF = { 64: 'w', 32: 'h', 16: 'q', 8: '8', 4: '16', 2: '32' };
const ACC = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };
const SVGNS = 'http://www.w3.org/2000/svg';
const ART_VF = { '>': 'a>', '^': 'a^', '-': 'a-', '.': 'a.' };
const svgEl = (svg, tag, attrs, text) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  svg.appendChild(e); return e;
};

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
  const hasDyn = measures.some(m => m.items.some(it => it.dyn || it.hp || it.hpEnd));
  const lineH = (o.chords ? 118 : 100) + (hasDyn ? 24 : 0), top = o.chords ? 22 : 8;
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
      // Artikulation (nach den Balken, damit die Halsrichtung feststeht)
      notes.forEach((n, k) => {
        const art = its[k].art;
        if (!art) return;
        const up = n.getStemDirection && n.getStemDirection() === 1;
        for (const c of art) {
          if (c === 'U') { n.addModifier(new VF.Articulation('a@a').setPosition(VF.Modifier.Position.ABOVE), 0); continue; }
          if (!its[k].p || !ART_VF[c]) continue;
          const pos = c === '^' ? VF.Modifier.Position.ABOVE : up ? VF.Modifier.Position.BELOW : VF.Modifier.Position.ABOVE;
          n.addModifier(new VF.Articulation(ART_VF[c]).setPosition(pos), 0);
        }
      });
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
  // Bindebögen (Phrasierung)
  const ext = r => {
    const ys = r.vf.getYs(), up = r.vf.getStemDirection() === 1;
    let topY = Math.min(...ys), botY = Math.max(...ys);
    try { const se = r.vf.getStemExtents(); if (r.it.d < 96) { if (up) topY = Math.min(topY, se.topY); else botY = Math.max(botY, se.topY); } } catch (e) { /* ohne Hals */ }
    return { up, head: up ? botY : topY, topY, botY, x: r.vf.getAbsoluteX() + 5 };
  };
  const slurSeg = (rs, x1, x2, openL, openR) => {
    const ns = rs.filter(r => r.it.p);
    if (!ns.length) return;
    const ex = ns.map(ext);
    const above = !ex.every(e => e.up);
    const dir = above ? -1 : 1;
    const y1 = openL ? (above ? Math.min(...ex.map(e => e.topY)) : Math.max(...ex.map(e => e.botY))) + dir * 8 : ex[0].head + dir * 7;
    const y2 = openR ? y1 : ex[ex.length - 1].head + dir * 7;
    const lim = above ? Math.min(...ex.map(e => e.topY)) - 6 : Math.max(...ex.map(e => e.botY)) + 6;
    const span = Math.max(8, x2 - x1), h = Math.min(12, 3 + span * 0.06);
    let cy = (y1 + y2) / 2 + dir * 2 * h;
    const need = 2 * lim - (y1 + y2) / 2;
    cy = above ? Math.min(cy, need) : Math.max(cy, need);
    const cx = (x1 + x2) / 2;
    svgEl(svg, 'path', { class: 'slur', d: `M${x1},${y1} Q${cx},${cy} ${x2},${y2} Q${cx},${cy + dir * 1.8} ${x1},${y1} Z` });
  };
  {
    let open = -1;
    rendered.forEach((r, k) => {
      if (r.it.sl && r.it.p) open = k;
      if (r.it.slEnd && open >= 0 && k > open) {
        const seg = rendered.slice(open, k + 1);
        const lines = [...new Set(seg.map(x => x.line))];
        lines.forEach((ln, j) => {
          const part = seg.filter(x => x.line === ln);
          const first = j === 0, last = j === lines.length - 1;
          const x1 = first ? ext(part[0]).x : part[0].st.getNoteStartX() - 4;
          const lastSt = part[part.length - 1].st;
          const x2 = last ? ext(part[part.length - 1]).x : lastSt.getX() + lastSt.getWidth() - 2;
          slurSeg(part, x1, x2, !first, !last);
        });
        open = -1;
      }
    });
  }
  // Dynamik und Gabeln (unter dem System)
  if (hasDyn) {
    const lineBottom = {};
    rendered.forEach(r => {
      const sb = r.st.getYForLine(4) + 28;
      let b = sb;
      if (r.it.p) { const e = ext(r); b = Math.max(sb, e.botY + 18); }
      lineBottom[r.line] = Math.max(lineBottom[r.line] || 0, b);
    });
    const dynY = ln => lineBottom[ln];
    const dynText = {};
    rendered.forEach((r, k) => {
      if (!r.it.dyn) return;
      const x = r.vf.getAbsoluteX() - 3;
      const t = svgEl(svg, 'text', { x, y: dynY(r.line), class: 'dyn' }, r.it.dyn);
      dynText[k] = { x, w: Math.max(12, r.it.dyn.length * 9), t };
    });
    let open = null;
    const drawHairpin = (a, b, kind) => {
      const segs = [];
      for (let k = a; k <= b; k++) {
        const r = rendered[k];
        if (!segs.length || segs[segs.length - 1].line !== r.line) segs.push({ line: r.line, st0: r.st, a: k, b: k, st1: r.st });
        else { segs[segs.length - 1].b = k; segs[segs.length - 1].st1 = r.st; }
      }
      const xs = segs.map((sg, j) => {
        const ra = rendered[sg.a], rb = rendered[sg.b];
        let x1 = j === 0 ? ra.vf.getAbsoluteX() + (dynText[sg.a] ? dynText[sg.a].w + 2 : 0) : ra.st.getNoteStartX() - 4;
        let x2;
        if (j === segs.length - 1) x2 = rb === ra && b !== a ? x1 + 20 : rb.vf.getAbsoluteX() - (dynText[sg.b] && b !== a ? 6 : -4);
        else x2 = sg.st1.getX() + sg.st1.getWidth() - 4;
        if (b === a && j === segs.length - 1) x2 = rb.vf.getAbsoluteX() + 24;
        if (x2 < x1 + 10) x2 = x1 + 10;
        return [x1, x2];
      });
      const total = xs.reduce((s, [x1, x2]) => s + (x2 - x1), 0) || 1;
      let acc = 0;
      segs.forEach((sg, j) => {
        const [x1, x2] = xs[j], f0 = acc / total, f1 = (acc + x2 - x1) / total; acc += x2 - x1;
        const h0 = 4.5 * (kind === '<' ? f0 : 1 - f0), h1 = 4.5 * (kind === '<' ? f1 : 1 - f1);
        const y = dynY(sg.line) - 5;
        svgEl(svg, 'path', { class: 'hairpin', d: `M${x2},${y - h1} L${x1},${y - h0} M${x1},${y + h0} L${x2},${y + h1}` });
      });
    };
    rendered.forEach((r, k) => {
      if (r.it.hpEnd && open) { drawHairpin(open.k, k, open.kind); open = null; }
      if (r.it.dyn && open && k > open.k) { drawHairpin(open.k, k, open.kind); open = null; }
      if (r.it.hp) open = { k, kind: r.it.hp };
    });
    if (open) drawHairpin(open.k, Math.min(rendered.length - 1, open.k + 1), open.kind);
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
  // Ganze Takte antippbar (z. B. Startpunkt im Studio wählen)
  if (o.onBar) geo.forEach(g => { const r = svgEl(svg, 'rect', { class: 'barhit', x: g.x, y: g.y, width: g.w, height: g.h }); r.addEventListener('click', () => o.onBar(g.t0)); });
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

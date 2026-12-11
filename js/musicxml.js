// MusicXML: Import einer Melodiestimme, Export aller Stimmen
import { mod, splitMeasures, meterInfo, tr, EN } from './music.js';

const STEPS = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const DYN_TAGS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sf', 'sfz'];
const ART_IN = { staccato: '.', staccatissimo: '.', tenuto: '-', accent: '>', 'strong-accent': '^' };
const ART_ORDER = '>^-.U';

export function partsInXml(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Keine gültige MusicXML-Datei');
  const names = {};
  doc.querySelectorAll('score-part').forEach(sp => { names[sp.getAttribute('id')] = (sp.querySelector('part-name') || {}).textContent || sp.getAttribute('id'); });
  return { doc, parts: [...doc.querySelectorAll('part')].map(p => ({ id: p.getAttribute('id'), name: names[p.getAttribute('id')] || p.getAttribute('id') })) };
}

// Liest eine Stimme. Ergebnis in Flügelhorn-Notation (B), abhängig von der Ausgangsstimmung.
export function importPart(doc, partId, sourceTransposition) {
  const part = [...doc.querySelectorAll('part')].find(p => p.getAttribute('id') === partId) || doc.querySelector('part');
  const title = ((doc.querySelector('work-title') || doc.querySelector('movement-title') || {}).textContent || '').trim();
  let div = 1, fifths = 0, mode = 'major', num = 4, den = 4, chromatic = null, tempo = null;
  const notes = []; let pickup = 0, first = true, voice1 = null;
  let pend = {};
  for (const m of part.querySelectorAll('measure')) {
    let mlen = 0;
    for (const el of m.children) {
      if (el.tagName === 'attributes') {
        const d = el.querySelector('divisions'); if (d) div = +d.textContent;
        const k = el.querySelector('key fifths'); if (k) fifths = +k.textContent;
        const mo = el.querySelector('key mode'); if (mo) mode = mo.textContent === 'minor' ? 'minor' : 'major';
        const b = el.querySelector('time beats'), bt = el.querySelector('time beat-type'); if (b && bt) { num = parseInt(b.textContent, 10); den = +bt.textContent; }
        const c = el.querySelector('transpose chromatic'); if (c) chromatic = +c.textContent;
      } else if (el.tagName === 'direction') {
        const s = el.querySelector('sound[tempo]'); if (s && !tempo) tempo = Math.round(+s.getAttribute('tempo'));
        const dy = el.querySelector('dynamics');
        if (dy) { const t = [...dy.children].map(c => c.tagName).find(t => DYN_TAGS.includes(t)); if (t) pend.dyn = t; }
        const w = el.querySelector('wedge');
        if (w) { const ty = w.getAttribute('type'); if (ty === 'crescendo') pend.hp = '<'; else if (ty === 'diminuendo') pend.hp = '>'; else if (ty === 'stop') pend.hpEnd = true; }
        const wt = [...el.querySelectorAll('words')].map(x => x.textContent.trim().toLowerCase()).join(' ');
        if (/^cresc/.test(wt)) pend.hp = '<'; else if (/^(dim|decresc)/.test(wt)) pend.hp = '>';
      } else if (el.tagName === 'note') {
        if (el.querySelector('grace') || el.querySelector('chord') || el.querySelector('cue')) continue;
        const v = (el.querySelector('voice') || {}).textContent || '1';
        if (voice1 == null) voice1 = v;
        if (v !== voice1) continue;
        const dur = Math.round(+((el.querySelector('duration') || {}).textContent || 0) * 24 / div);
        if (!dur) continue;
        let p = null;
        const pi = el.querySelector('pitch');
        if (pi) {
          const st = STEPS[pi.querySelector('step').textContent], al = Math.round(+((pi.querySelector('alter') || {}).textContent || 0)), oc = +pi.querySelector('octave').textContent;
          p = { s: oc * 7 + st, a: al };
        }
        const tie = [...el.querySelectorAll('tie')].some(t => t.getAttribute('type') === 'start');
        const n = { p, d: dur, tie: tie && !!p };
        let art = '';
        el.querySelectorAll('articulations > *').forEach(a => { if (ART_IN[a.tagName]) art += ART_IN[a.tagName]; });
        if (el.querySelector('notations fermata')) art += 'U';
        if (art) n.art = [...new Set(art)].sort((a, b) => ART_ORDER.indexOf(a) - ART_ORDER.indexOf(b)).join('');
        el.querySelectorAll('notations slur').forEach(sl => { const ty = sl.getAttribute('type'); if (ty === 'start' && p) n.sl = true; if (ty === 'stop') n.slEnd = true; });
        if (pend.dyn) n.dyn = pend.dyn; if (pend.hp) n.hp = pend.hp; if (pend.hpEnd) n.hpEnd = true;
        pend = {};
        notes.push(n);
        mlen += dur;
      }
    }
    if (first) { const full = num * 96 / den; if (m.getAttribute('implicit') === 'yes' || (mlen > 0 && mlen < full)) pickup = mlen; first = false; }
  }
  // Umrechnen in Flügelhorn-Notation (B): Intervall [Buchstaben, Halbtöne] und Vorzeichen-Änderung
  let src = sourceTransposition;
  if (src === 'auto') src = chromatic === -2 ? 'b' : chromatic === -14 ? 'tenor' : chromatic === -9 ? 'es' : chromatic === -7 ? 'f' : 'c';
  const CONV = { b: [0, 0, 0], c: [1, 2, 2], es: [-4, -7, -1], f: [-3, -5, 1], tenor: [-7, -12, 0] };
  const [dl, ds, fifthDelta] = CONV[src] || CONV.b;
  return {
    title, mode, num, den, pickup, tempo,
    keyFifths: Math.max(-7, Math.min(7, fifths + fifthDelta)),
    notes: notes.map(n => ({ ...n, p: n.p && tr(n.p, dl, ds) })),
    detected: src,
  };
}

const TYPE = { 96: ['whole', 0], 72: ['half', 1], 48: ['half', 0], 36: ['quarter', 1], 24: ['quarter', 0], 18: ['eighth', 1], 12: ['eighth', 0], 9: ['16th', 1], 6: ['16th', 0], 3: ['32nd', 0], 84: ['half', 2], 42: ['quarter', 2], 21: ['eighth', 2] };
const TTYPE = { 64: 'whole', 32: 'half', 16: 'quarter', 8: 'eighth', 4: '16th', 2: '32nd' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const ROOT_STEP = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const KIND = { maj: 'major', min: 'minor', dom7: 'dominant', dim: 'diminished' };

// parts: [{name, events, keyFifths, clef, transpose: [dl, ds] | null, chords: [{t, chord, dl, ds}]?}]
export function exportXml(title, meterNum, meterDen, pickup, totalT, tempo, parts) {
  const meter = meterInfo(meterNum, meterDen);
  let x = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1">\n<work><work-title>${esc(title || 'Arrangement')}</work-title></work>\n<identification><encoding><software>Blaskapelle Studio</software></encoding></identification>\n<part-list>\n`;
  parts.forEach((p, i) => { x += `<score-part id="P${i + 1}"><part-name>${esc(p.name)}</part-name></score-part>\n`; });
  x += '</part-list>\n';
  parts.forEach((p, pi) => {
    x += `<part id="P${pi + 1}">\n`;
    const ms = splitMeasures(p.events, meter, pickup, totalT);
    const chords = (p.chords || []).slice();
    ms.forEach((m, mi) => {
      x += `<measure number="${pickup ? mi : mi + 1}"${pickup && mi === 0 ? ' implicit="yes"' : ''}>\n`;
      if (mi === 0) {
        x += `<attributes><divisions>24</divisions><key><fifths>${p.keyFifths}</fifths></key><time><beats>${meterNum}</beats><beat-type>${meterDen}</beat-type></time>`;
        x += p.clef === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
        if (p.transpose && (p.transpose[0] || p.transpose[1])) x += `<transpose><diatonic>${-p.transpose[0]}</diatonic><chromatic>${-p.transpose[1]}</chromatic></transpose>`;
        x += '</attributes>\n';
        if (tempo && pi === 0) x += `<direction placement="above"><direction-type><metronome><beat-unit>${meter.compound ? 'quarter' : meter.den === 2 ? 'half' : meter.den === 8 ? 'eighth' : 'quarter'}</beat-unit>${meter.compound ? '<beat-unit-dot/>' : ''}<per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${Math.round(tempo * meter.beatT / 24)}"/></direction>\n`;
      }
      let prevTie = false;
      m.items.forEach(it => {
        const dirs = [];
        if (it.hpEnd) dirs.push('<wedge type="stop"/>');
        if (it.dyn) dirs.push(`<dynamics><${it.dyn}/></dynamics>`);
        if (it.hp) dirs.push(`<wedge type="${it.hp === '<' ? 'crescendo' : 'diminuendo'}"/>`);
        dirs.forEach(d => { x += `<direction placement="below"><direction-type>${d}</direction-type></direction>\n`; });
        while (chords.length && chords[0].t <= it.t) {
          const c = chords.shift();
          if (c.t < m.t0) continue;
          const r = tr(c.chord.root, c.dl, c.ds);
          x += `<harmony><root><root-step>${ROOT_STEP[mod(r.s, 7)]}</root-step>${r.a ? `<root-alter>${r.a}</root-alter>` : ''}</root><kind>${KIND[c.chord.q]}</kind></harmony>\n`;
        }
        const tieStop = prevTie && it.p;
        x += '<note>';
        if (it.p) x += `<pitch><step>${EN[mod(it.p.s, 7)].toUpperCase()}</step>${it.p.a ? `<alter>${it.p.a}</alter>` : ''}<octave>${Math.floor(it.p.s / 7)}</octave></pitch>`;
        else x += '<rest/>';
        x += `<duration>${it.d}</duration>`;
        if (tieStop) x += '<tie type="stop"/>';
        if (it.tie && it.p) x += '<tie type="start"/>';
        x += '<voice>1</voice>';
        if (it.trip) x += `<type>${TTYPE[it.d] || 'eighth'}</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>`;
        else { const [ty, dots] = TYPE[it.d] || ['quarter', 0]; x += `<type>${ty}</type>` + '<dot/>'.repeat(dots); }
        let nt = (tieStop ? '<tied type="stop"/>' : '') + (it.tie && it.p ? '<tied type="start"/>' : '');
        if (it.slEnd && it.p) nt += '<slur type="stop" number="1"/>';
        if (it.sl && it.p) nt += '<slur type="start" number="1"/>';
        const art = (it.art || '').replace('U', '');
        if (art && it.p) nt += '<articulations>' + [...art].map(c => ({ '.': '<staccato/>', '-': '<tenuto/>', '>': '<accent/>', '^': '<strong-accent type="up"/>' }[c] || '')).join('') + '</articulations>';
        if ((it.art || '').includes('U')) nt += '<fermata type="upright"/>';
        if (nt) x += `<notations>${nt}</notations>`;
        x += '</note>\n';
        prevTie = !!(it.tie && it.p);
      });
      if (mi === ms.length - 1) x += '<barline location="right"><bar-style>light-heavy</bar-style></barline>\n';
      x += '</measure>\n';
    });
    x += '</part>\n';
  });
  return x + '</score-partwise>\n';
}

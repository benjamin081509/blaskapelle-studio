// Blaskapelle Studio – Oberfläche und Ablauf
import * as M from './music.js';
import * as A from './arranger.js';
import { renderStaff } from './notation.js';
import { Engine, TONES, encodeWav, canChooseOutput } from './audio.js';
import * as S from './store.js';
import { recognize, shrinkImage } from './omr.js';
import { partsInXml, importPart, exportXml } from './musicxml.js';
import { encodePiece, decodePiece, codeKey, findCode } from './share.js';
import { VOICE, planCountIn, countEvents, beatIndex } from './countin.js';
import { levelVerdict } from './enhance.js';

// Adressen: Aufnahme-Studio (eigene Webseite, Mikrofon erlaubt) und Claude-Ansicht (Notenerkennung ohne Schlüssel)
const APP_URL = typeof __APP_URL__ !== 'undefined' ? __APP_URL__ : '';
const CLAUDE_URL = typeof __CLAUDE_URL__ !== 'undefined' ? __CLAUDE_URL__ : '';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtSec = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const dateDE = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const eng = new Engine();
let P = null;
const st = {
  view: 'noten', selNote: null, arr: null, partView: null, partMode: 'flg', selClip: null, armed: null,
  pps: 60, playhead: 0, playMode: null, playEnd: 0, rec: null, undo: [], redo: [], idb: true,
  caps: { inArtifact: false, sample: null, downloads: null }, ocrImages: [], staffs: {}, frame: 0, outs: [], calibrating: false,
  snap: S.settings.get('snap', true), metro: S.settings.get('metro', true), guideOn: S.settings.get('guide', false),
  // Aufnahme-Start: Zeit zum Bereitmachen (s), Einzählen (Takte), mit gesprochenen Zahlen
  prep: S.settings.get('prep', 3), ciBars: S.settings.get('ciBars', S.settings.get('countIn', true) ? 2 : 0), ciVoice: S.settings.get('ciVoice', true),
  lastTake: null, cpv: null, wake: null, stageKey: '', playFrom: 0, beatShown: -2,
  // Klang jeder neuen Aufnahme automatisch aufbereiten (natürlich, ohne Übersteuern)
  fx: S.settings.get('fx', true), proc: null, overAt: 0,
};
const COLORS = { fluegelhorn: '#c8962e', trompete: '#d9a91f', klarinette: '#3f7cac', esklarinette: '#5a95c9', tenorhorn: '#b5652b', bariton: '#8c4a2f', horn: '#5f8a3a', eshorn: '#6f9a48', posaune: '#a83a3a', tuba: '#5b4a8a' };
const PANS = { fluegelhorn: -0.2, trompete: 0.35, klarinette: -0.45, esklarinette: -0.55, tenorhorn: 0.15, bariton: 0.25, horn: -0.3, eshorn: -0.3, posaune: 0.45, tuba: 0 };
const ROLE_VEL = { mel: 1, v2: 0.75, v3: 0.65, gegen: 0.72, gegen2: 0.6, sig1: 0.85, sig2: 0.72, bass: 0.9, given: 0.8 };
// Auswahl beim Fotografieren: Hauptstimme oder eine weitere Stimme
const OCR_KINDS = [['main', 'Meine Hauptstimme (1. Flügelhorn)'], ['auto', 'Eine andere Stimme – Claude erkennt das Instrument'],
  ['fluegelhorn:2', '2. Flügelhorn'], ['fluegelhorn:3', '3. Flügelhorn'], ['tenorhorn:1', '1. Tenorhorn'], ['tenorhorn:2', '2. Tenorhorn'], ['bariton:1', 'Bariton'],
  ['trompete:1', '1. Trompete'], ['trompete:2', '2. Trompete'], ['trompete:3', '3. Trompete'], ['klarinette:1', '1. Klarinette'], ['klarinette:2', '2. Klarinette'], ['esklarinette:1', 'Es-Klarinette'],
  ['horn:1', 'Horn in F'], ['eshorn:1', 'Es-Horn'], ['posaune:1', '1. Posaune'], ['posaune:2', '2. Posaune'], ['tuba:1', 'Tuba / Bass']];
const TP_LABEL = { b: 'in B', c: 'in C (klingend)', es: 'in Es', f: 'in F' };
const extraName = (inst, no) => { const n = A.INSTR[inst].name; return ['bariton', 'esklarinette', 'tuba', 'horn', 'eshorn'].includes(inst) && no <= 1 ? n : `${no || 1}. ${n}`; };

const meter = () => M.meterInfo(P.score.num, P.score.den);
const spt = () => M.secPerTick(P.score.tempo, meter());
const fRange = () => S.settings.get('fRange', [55, 79]);
const scoreTotalT = () => st.arr ? st.arr.totalT : M.totalTicks(M.eventsEnd(M.toEvents(P.score.notes)), meter(), P.score.pickup);
const headW = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--headw')) || 150;

// ---------- Allgemeine UI ----------
function toast(msg, ms = 2800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms);
}
function dialog({ title, html, actions = [{ label: 'OK', value: true, primary: true }], onOpen, wide }) {
  return new Promise(res => {
    const wrap = document.createElement('div'); wrap.className = 'dlg-wrap';
    wrap.innerHTML = `<div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">${esc(title)}</h2><div class="dlg-body">${html}</div><div class="dlg-actions">${actions.map((a, i) => `<button class="btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(wrap);
    const close = v => { document.removeEventListener('keydown', onKey); wrap.remove(); res(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b && b.closest('.dlg-actions')) { const a = actions[+b.dataset.i]; close(typeof a.value === 'function' ? a.value(wrap) : a.value); }
      else if (e.target === wrap) close(null);
    });
    if (onOpen) onOpen(wrap, close);
    const f = wrap.querySelector('input,select,textarea') || wrap.querySelector('.btn.primary'); if (f) f.focus();
  });
}
const confirmDlg = (title, text, okLabel = 'OK', danger = false) => dialog({ title, html: `<p>${esc(text)}</p>`, actions: [{ label: 'Abbrechen', value: false }, { label: okLabel, value: true, primary: !danger, danger }] });

const fileName = n => n.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
  .replace(/[–—]/g, '-').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim() || 'Blaskapelle';
async function saveFile(blob, name) {
  name = fileName(name);
  if (st.caps.downloads) {
    const ext = name.split('.').pop().toLowerCase();
    const ok = ['txt', 'json', 'zip', 'mp3', 'csv', 'pdf', 'png', 'svg'];
    if (!ok.includes(ext)) { blob = await S.makeZip([{ name, data: blob }]); name = name + '.zip'; }
    try { await st.caps.downloads.save({ filename: name, data: blob }); toast('Gespeichert: ' + name); }
    catch (e) { toast(e && e.code === 'declined' ? 'Speichern abgebrochen' : 'Speichern hier nicht möglich'); }
    return;
  }
  if (st.caps.inArtifact) { toast('Speichern ist in dieser Ansicht nicht verfügbar.'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
function setSaved(t) { const e = $('#saveState'); if (e) e.textContent = t; }

// ---------- Projekt ----------
function blankProject(name) {
  return {
    v: 1, id: S.uid('pr'), name, created: Date.now(), updated: Date.now(),
    score: { title: name, composer: '', keyFifths: 0, mode: 'major', num: 4, den: 4, tempo: 100, pickup: 0, notes: [], extra: [] },
    arr: { preset: 'boehmisch', style: 'polka', chordRate: 'auto', chordOverrides: {}, parts: A.newParts('boehmisch') },
    tracks: [], sources: {}, mix: { master: 0.9, reverb: 0.25 }, ui: {},
  };
}
function demoProject() {
  const p = blankProject(M.DEMO.title);
  Object.assign(p.score, { title: M.DEMO.title, keyFifths: M.DEMO.keyFifths, mode: M.DEMO.mode, num: M.DEMO.num, den: M.DEMO.den, tempo: M.DEMO.tempo, pickup: M.DEMO.pickup, notes: M.parseNotes(M.DEMO.text).notes.map(M.cleanNote) });
  p.arr.parts = A.newParts('klein'); p.arr.preset = 'klein';
  const r = A.arrange(p.score, p.arr, fRange());
  p.tracks = r.parts.map(pt => trackForPart(pt));
  p.ui.armed = p.tracks[0] && p.tracks[0].id;
  return p;
}
function trackForPart(pt) {
  return { id: S.uid('t'), name: pt.label, color: COLORS[pt.inst] || '#7a8a80', partId: pt.id, vol: pt.role === 'mel' ? 0.9 : 0.75, pan: PANS[pt.inst] || 0, mute: false, solo: false, shift: pt.flg.shift, tone: A.INSTR[pt.inst].tone, clips: [] };
}
let saveTimer = null;
function dirty() { P.updated = Date.now(); setSaved('…'); clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow(), 700); updateHandoff(); }
// Link ins Aufnahme-Studio (nur in der Claude-Ansicht)
let hoTimer = null;
function updateHandoff() {
  if (!st.caps.inArtifact || !P || !APP_URL) return;
  clearTimeout(hoTimer);
  hoTimer = setTimeout(async () => {
    try { st.handoff = APP_URL + '#stueck=' + await encodePiece(P.score, P.arr); $('#hoOpen').href = st.handoff; } catch (e) { st.handoff = APP_URL; $('#hoOpen').href = APP_URL; }
  }, 250);
}
async function copyHandoff() {
  clearTimeout(hoTimer);
  st.handoff = APP_URL + '#stueck=' + await encodePiece(P.score, P.arr);
  try { await navigator.clipboard.writeText(st.handoff); toast('Link kopiert – im Aufnahme-Studio „Link aus Claude einfügen“ tippen'); }
  catch (e) {
    dialog({ title: 'Link kopieren', html: `<p>Markiere den Link und kopiere ihn:</p><textarea readonly rows="5" id="hoTxt">${esc(st.handoff)}</textarea>`, onOpen: w => { const t = $('#hoTxt', w); t.focus(); t.select(); } });
  }
}
// Stück aus einem Claude-Link übernehmen (im Aufnahme-Studio)
async function importPiece(code) {
  let data;
  try { data = await decodePiece(code); } catch (e) { dialog({ title: 'Link nicht lesbar', html: `<p>${esc(e.message || e)}</p><p class="muted">Bitte in Claude erneut „Im Aufnahme-Studio öffnen“ tippen.</p>` }); return false; }
  const key = codeKey(code);
  let list = [];
  try { list = st.idb ? await S.listProjects() : []; } catch (e) { list = []; }
  const ex = list.find(p => p.importKey === key);
  if (ex) { await openProject(ex); toast(`„${ex.name}“ ist schon da – geöffnet`); return true; }
  const p = blankProject(data.score.title || 'Stück');
  Object.assign(p.score, data.score); p.arr = data.arr; p.importKey = key;
  if (!p.arr.parts.length) p.arr.parts = A.newParts(p.arr.preset in A.PRESETS ? p.arr.preset : 'boehmisch');
  if (p.score.notes.some(n => n.p)) {
    try { p.tracks = A.arrange(p.score, p.arr, fRange()).parts.map(trackForPart); } catch (e) { p.tracks = []; }
  }
  p.ui.armed = p.tracks[0] && p.tracks[0].id;
  await saveNow(p); await openProject(p);
  toast(`„${p.name}“ aus Claude übernommen – bereit zum Aufnehmen`, 4500);
  return true;
}
async function pasteDialog() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
  let code = findCode(text);
  if (!code) {
    const v = await dialog({
      title: 'Link aus Claude einfügen',
      html: '<p>Tippe in Claude auf „Link kopieren“ und füge den Link hier ein:</p><textarea id="pasteTxt" rows="4" placeholder="https://…#stueck=…"></textarea>',
      actions: [{ label: 'Abbrechen', value: null }, { label: 'Übernehmen', primary: true, value: w => $('#pasteTxt', w).value }],
    });
    if (v == null) return;
    code = findCode(v);
    if (!code) { toast('Das ist kein Link aus Blaskapelle Studio'); return; }
  }
  if (await importPiece(code)) { location.hash = '#studio'; route(); }
}
async function saveNow(p = P) {
  if (!st.idb) { setSaved('Nur im Speicher – als Datei sichern'); return; }
  try { await S.putProject(p); if (p === P) setSaved('Gespeichert'); } catch (e) { setSaved('Speichern fehlgeschlagen'); }
}
function pushUndo() {
  st.undo.push(JSON.stringify({ score: P.score, arr: P.arr, tracks: P.tracks, name: P.name }));
  if (st.undo.length > 80) st.undo.shift();
  st.redo = [];
  st.lastTake = null;   // jede weitere Änderung schließt die „Aufnahme gespeichert“-Leiste
}
function restore(snap) {
  const o = JSON.parse(snap), cur = P.sources || {};
  // Audio liegt nicht im Rückgängig-Speicher: dessen Zustand (aufbereitet/Original) beibehalten
  for (const [id, s] of Object.entries(o.sources || {})) if (cur[id]) { s.fx = cur[id].fx; s.raw = cur[id].raw; s.an = cur[id].an; }
  Object.assign(P, o); st.lastTake = null; recalc(); renderView(st.view, true); dirty();
}
function undo() { if (!st.undo.length) return toast('Nichts rückgängig zu machen'); st.redo.push(JSON.stringify({ score: P.score, arr: P.arr, tracks: P.tracks, name: P.name })); restore(st.undo.pop()); }
function redo() { if (!st.redo.length) return; st.undo.push(JSON.stringify({ score: P.score, arr: P.arr, tracks: P.tracks, name: P.name })); restore(st.redo.pop()); }

function recalc() {
  try { st.arr = P.score.notes.some(n => n.p) ? A.arrange(P.score, P.arr, fRange()) : null; }
  catch (e) { console.error(e); st.arr = null; }
  if (st.arr && !st.arr.parts.find(p => p.id === st.partView)) st.partView = st.arr.parts[0] && st.arr.parts[0].id;
}

async function openProject(p) {
  stopAll();
  P = p; P.ui = P.ui || {}; P.mix = P.mix || { master: 0.9, reverb: 0.25 }; P.sources = P.sources || {};
  P.score.extra = P.score.extra || [];
  st.undo = []; st.redo = []; st.selNote = null; st.selClip = null; st.playhead = 0; st.lastTake = null;
  st.armed = P.tracks.find(t => t.id === P.ui.armed) ? P.ui.armed : null;
  $('#projName').value = P.name;
  recalc();
  renderView(st.view, true);
  S.settings.set('lastProject', P.id);
  const ids = Object.keys(P.sources).filter(id => !eng.hasSource(id));
  if (ids.length) setSaved('Lade Aufnahmen …');
  for (const id of ids) { try { const a = await S.getAudio(id); if (a) eng.addSource(id, a.data, a.sr); } catch (e) { /* ignore */ } }
  if (ids.length) { setSaved('Gespeichert'); if (st.view === 'studio') renderTimeline(); }
  for (const tr of P.tracks) for (const c of tr.clips) if (tr.shift) eng.whenReady(c.srcId, tr.shift);
  updateHandoff();
}

// ---------- Ansichten ----------
const VIEWS = ['noten', 'stimmen', 'studio', 'projekte'];
function route() {
  const inc = /^#stueck=([\w-]+)/.exec(location.hash);
  if (inc) {
    history.replaceState(null, '', location.pathname + location.search + '#studio');
    importPiece(inc[1]).then(() => route());
    return;
  }
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'noten';
  if (st.playMode && st.playMode !== 'studio' && v !== st.view) stopAll();
  if (v !== 'studio') releaseMic();
  st.view = v;
  $$('.view').forEach(e => { e.hidden = e.id !== 'v-' + v; });
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === v));
  document.body.dataset.view = v;
  renderView(v, true);
}
function renderView(v, full) {
  if (!P) return;
  if (v === 'noten') renderNoten();
  else if (v === 'stimmen') renderStimmen();
  else if (v === 'studio') renderStudio(full);
  else if (v === 'projekte') renderProjekte();
}

// ---------- Noten ----------
const KEYS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
function fillKeySelect() {
  const minor = P.score.mode === 'minor', sel = $('#nKey');
  sel.innerHTML = KEYS.map(f => `<option value="${f}">${M.keyName(f, minor)}-${minor ? 'Moll' : 'Dur'} (klingt ${M.keyName(f - 2, minor)}-${minor ? 'Moll' : 'Dur'})</option>`).join('');
  sel.value = P.score.keyFifths;
}
function fillPickupSelect() {
  const m = meter(), opts = [[0, 'kein Auftakt'], [6, '1 Sechzehntel'], [12, '1 Achtel'], [18, '3 Sechzehntel'], [24, '1 Viertel'], [36, '3 Achtel'], [48, '2 Viertel'], [60, '5 Achtel'], [72, '3 Viertel'], [96, '4 Viertel']].filter(([t]) => t < m.barT);
  $('#nPickup').innerHTML = opts.map(([t, l]) => `<option value="${t}">${l}</option>`).join('');
  $('#nPickup').value = P.score.pickup;
}
function renderNoten() {
  const s = P.score;
  $('#nTitle').value = s.title || ''; $('#nComposer').value = s.composer || '';
  $('#nMode').value = s.mode; fillKeySelect();
  $('#nTime').value = `${s.num}/${s.den}`; $('#nTempo').value = s.tempo; fillPickupSelect();
  if (document.activeElement !== $('#nText')) $('#nText').value = M.notesToText(s.notes, meter(), s.pickup);
  drawMelody(); renderEditBar(); renderOcr(); renderExtras(); renderResearch();
}
function drawMelody() {
  const ev = M.toEvents(P.score.notes), r = fRange();
  st.staffs.mel = renderStaff($('#melStaff'), {
    events: ev, meter: meter(), pickup: P.score.pickup, totalT: scoreTotalT(), clef: 'treble', keyFifths: P.score.keyFifths,
    chords: $('#nChords').checked && st.arr ? A.chordMarks(st.arr, 1, 2) : null, selected: st.selNote,
    onSelect: i => { st.selNote = i; drawMelody(); renderEditBar(); const n = P.score.notes[i]; if (n && n.p) previewNote(n.p); },
    marks: it => M.midi(it.p) < r[0] || M.midi(it.p) > r[1],
  });
  const bad = M.checkBars(M.parseNotes($('#nText').value).notes, meter(), P.score.pickup);
  $('#melInfo').textContent = P.score.notes.length ? `${P.score.notes.length} Noten · ${st.arr ? st.arr.measures.length - (P.score.pickup ? 1 : 0) : 0} Takte${P.score.pickup ? ' + Auftakt' : ''}${bad.length ? ` · Taktlänge prüfen: Takt ${bad.slice(0, 6).join(', ')}` : ''}` : 'Noch keine Noten – fotografiere deine Stimme oder tippe Noten ein.';
}
const DNAME = { 96: 'Ganze', 48: 'Halbe', 24: 'Viertel', 12: 'Achtel', 6: 'Sechzehntel', 3: 'Zweiunddreißigstel' };
function durParts(d) {
  for (const base of [96, 48, 24, 12, 6, 3]) {
    if (d === base) return { base, dots: 0, trip: false };
    if (d === base * 1.5) return { base, dots: 1, trip: false };
    if (d === base * 1.75) return { base, dots: 2, trip: false };
    if (d === base * 2 / 3) return { base, dots: 0, trip: true };
  }
  return { base: 24, dots: 0, trip: false };
}
const makeDur = (base, dots, trip) => trip ? base * 2 / 3 : base * (dots === 2 ? 1.75 : dots === 1 ? 1.5 : 1);
function renderEditBar() {
  const n = P.score.notes[st.selNote];
  $('#editBar').classList.toggle('nosel', !n);
  if (!n) { $('#selInfo').textContent = 'Note antippen zum Bearbeiten'; return; }
  const q = durParts(n.d);
  $('#selInfo').textContent = `${st.selNote + 1}. ${n.p ? M.deName(n.p) : 'Pause'} · ${q.dots ? 'punktierte ' : ''}${DNAME[q.base]}${q.trip ? ' (Triole)' : ''}${n.tie ? ' · gebunden' : ''}${markText(n)}`;
  $$('#editBar [data-ed]').filter(b => /^d\d+$/.test(b.dataset.ed)).forEach(b => b.classList.toggle('on', 96 / +b.dataset.ed.slice(1) === q.base));
  for (const c of '.->^U') $(`#editBar [data-ed="art${c}"]`).classList.toggle('on', (n.art || '').includes(c));
  $('#editBar [data-ed="sl"]').classList.toggle('on', !!n.sl);
  $('#editBar [data-ed="slEnd"]').classList.toggle('on', !!n.slEnd);
  $('#editBar [data-ed="dyn"]').classList.toggle('on', !!(n.dyn || n.hp || n.hpEnd));
  $('#editBar [data-ed="dot"]').classList.toggle('on', q.dots > 0);
  $('#editBar [data-ed="trip"]').classList.toggle('on', q.trip);
  $('#editBar [data-ed="tie"]').classList.toggle('on', !!n.tie);
  $('#editBar [data-ed="rest"]').classList.toggle('on', !n.p);
}
const ART_NAME = { '.': 'Staccato', '-': 'Tenuto', '>': 'Akzent', '^': 'Marcato', 'U': 'Fermate' };
function markText(n) {
  const t = [];
  if (n.dyn) t.push(n.dyn);
  if (n.hp) t.push(n.hp === '<' ? 'Crescendo ab hier' : 'Decrescendo ab hier');
  if (n.hpEnd) t.push('Gabel endet');
  for (const c of n.art || '') t.push(ART_NAME[c]);
  if (n.sl) t.push('Bogen beginnt');
  if (n.slEnd) t.push('Bogen endet');
  return t.length ? ' · ' + t.join(' · ') : '';
}
async function dynDialog(i) {
  const n = P.score.notes[i]; if (!n) return;
  const DY = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'fp', 'sfz'];
  await dialog({
    title: 'Lautstärke & Gabeln',
    html: `<p class="small muted">Gilt ab dieser Note (${esc(n.p ? M.deName(n.p) : 'Pause')}). Die anderen Stimmen übernehmen die Lautstärke automatisch.</p>
      <div class="dyngrid">${DY.map(d => `<button class="btn${n.dyn === d ? ' on' : ''}" data-dy="${d}"><i>${d}</i></button>`).join('')}<button class="btn ghost" data-dy="">ohne</button></div>
      <div class="dyngrid wide">
        <button class="btn${n.hp === '<' ? ' on' : ''}" data-hp="<">Crescendo beginnt &lt;</button>
        <button class="btn${n.hp === '>' ? ' on' : ''}" data-hp=">">Decrescendo beginnt &gt;</button>
        <button class="btn${n.hpEnd ? ' on' : ''}" data-hp="end">Gabel endet hier</button>
        <button class="btn ghost" data-hp="">keine Gabel</button>
      </div>`,
    actions: [{ label: 'Fertig', value: true, primary: true }],
    onOpen: (w, close) => w.querySelector('.dlg-body').addEventListener('click', e => {
      const b = e.target.closest('[data-dy],[data-hp]'); if (!b) return;
      pushUndo();
      if (b.dataset.dy != null) { if (b.dataset.dy) n.dyn = b.dataset.dy; else delete n.dyn; }
      else {
        const h = b.dataset.hp;
        if (h === '<' || h === '>') { if (n.hp === h) delete n.hp; else n.hp = h; }
        else if (h === 'end') { if (n.hpEnd) delete n.hpEnd; else n.hpEnd = true; }
        else { delete n.hp; delete n.hpEnd; }
      }
      afterScoreEdit(); close(true);
    }),
  });
}
function afterScoreEdit() {
  recalc(); $('#nText').value = M.notesToText(P.score.notes, meter(), P.score.pickup);
  drawMelody(); renderEditBar(); dirty();
}
function editNote(act) {
  const notes = P.score.notes, i = st.selNote;
  if (act === 'add') {
    pushUndo();
    const last = notes[notes.length - 1];
    notes.push({ p: last && last.p ? { ...last.p } : { s: 35, a: 0 }, d: last ? last.d : 24, tie: false });
    st.selNote = notes.length - 1; afterScoreEdit(); return;
  }
  if (i == null || !notes[i]) return;
  if (act === 'prev' || act === 'next') { st.selNote = clamp(i + (act === 'next' ? 1 : -1), 0, notes.length - 1); drawMelody(); renderEditBar(); return; }
  if (act === 'dyn') { dynDialog(i); return; }
  pushUndo();
  const n = notes[i], kf = P.score.keyFifths;
  switch (act) {
    case 'up': case 'down': if (n.p) { const s = n.p.s + (act === 'up' ? 1 : -1); n.p = { s, a: M.keyAlter(M.mod(s, 7), kf) }; } break;
    case 'sharp': if (n.p) n.p.a = Math.min(2, n.p.a + 1); break;
    case 'flat': if (n.p) n.p.a = Math.max(-2, n.p.a - 1); break;
    case 'natural': if (n.p) n.p.a = 0; break;
    case 'octup': if (n.p) n.p.s += 7; break;
    case 'octdown': if (n.p) n.p.s -= 7; break;
    case 'dot': { const q = durParts(n.d), d = makeDur(q.base, q.dots ? 0 : 1, false); if (d === Math.round(d)) n.d = d; break; }
    case 'trip': { const q = durParts(n.d); n.d = makeDur(q.base, 0, !q.trip); break; }
    case 'rest': if (n.p) { n.lp = n.p; n.p = null; n.tie = false; } else { n.p = n.lp || { s: 35, a: 0 }; delete n.lp; } break;
    case 'tie': n.tie = !n.tie && !!n.p; break;
    case 'del': notes.splice(i, 1); st.selNote = notes.length ? Math.min(i, notes.length - 1) : null; break;
    case 'ins': { const c = M.cleanNote(n); for (const k of ['dyn', 'hp', 'hpEnd', 'sl', 'slEnd']) delete c[k]; notes.splice(i + 1, 0, c); st.selNote = i + 1; break; }
    case 'sl': if (n.sl) delete n.sl; else if (n.p) n.sl = true; break;
    case 'slEnd': if (n.slEnd) delete n.slEnd; else n.slEnd = true; break;
    default: if (act.startsWith('art')) {
      const c = act[3]; let a = n.art || '';
      if (a.includes(c)) a = a.replace(c, '');
      else { a += c; if (c === '>') a = a.replace('^', ''); if (c === '^') a = a.replace('>', ''); }
      a = [...a].sort((x, y) => '>^-.U'.indexOf(x) - '>^-.U'.indexOf(y)).join('');
      if (a) n.art = a; else delete n.art;
    } else if (/^d\d+$/.test(act)) { const q = durParts(n.d), d = makeDur(96 / +act.slice(1), q.dots, q.trip); if (d === Math.round(d)) n.d = d; }
  }
  afterScoreEdit();
  if (n.p && ['up', 'down', 'sharp', 'flat', 'natural', 'octup', 'octdown', 'rest'].includes(act)) previewNote(n.p);
}
async function previewNote(p) {
  await soundReady();
  eng.synthNote(eng.ctx, eng.guide, eng.ctx.currentTime + 0.02, 0.35, M.midi(p) - 2, 'brass', 0.9);
}
let textTimer = null, textUndo = false;
function onTextInput() {
  clearTimeout(textTimer);
  textTimer = setTimeout(() => {
    const r = M.parseNotes($('#nText').value);
    const err = $('#nTextErr');
    if (r.errors.length) { err.textContent = r.errors.slice(0, 4).join(' · '); err.hidden = false; return; }
    err.hidden = true;
    if (!textUndo) { pushUndo(); textUndo = true; }
    P.score.notes = r.notes.map(M.cleanNote);
    st.selNote = null; recalc(); drawMelody(); renderEditBar(); dirty();
  }, 450);
}
async function changeKey(newF) {
  const oldF = P.score.keyFifths; if (newF === oldF) return;
  const how = P.score.notes.length ? await dialog({
    title: 'Tonart ändern', html: '<p>Was soll mit den Noten passieren?</p><p class="muted">„Vorzeichen anpassen“ korrigiert eine falsch erkannte Tonart (z.&nbsp;B. h → b). „Transponieren“ verschiebt das ganze Stück.</p>',
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Nur Vorzeichen', value: 'sig' }, { label: 'Vorzeichen anpassen', value: 'adapt' }, { label: 'Transponieren', value: 'trans', primary: true }],
  }) : 'sig';
  if (!how) { fillKeySelect(); return; }
  pushUndo();
  if (how === 'adapt') P.score.notes.forEach(n => { if (n.p) { const L = M.mod(n.p.s, 7); n.p.a += M.keyAlter(L, newF) - M.keyAlter(L, oldF); } });
  if (how === 'trans') {
    const df = newF - oldF; let ds = M.mod(7 * df, 12); if (ds > 6) ds -= 12; let dl = M.mod(4 * df, 7); if (dl > 3) dl -= 7;
    if (Math.sign(ds) !== Math.sign(dl) && ds && dl) dl += ds > 0 ? 7 : -7;
    P.score.notes.forEach(n => { if (n.p) n.p = M.tr(n.p, dl, ds); });
  }
  P.score.keyFifths = newF; P.arr.chordOverrides = {};
  afterScoreEdit(); fillKeySelect();
}

// Notenerkennung
function renderOcr() {
  const box = $('#ocrThumbs'), n = st.ocrImages.length;
  box.innerHTML = st.ocrImages.map((b, i) => `<figure><img alt="Seite ${i + 1}" src="${b.url}"><figcaption>S. ${i + 1}</figcaption>${i ? `<button class="mv" data-ocrmv="${i}" aria-label="Seite ${i + 1} nach vorne">◀</button>` : ''}<button class="x" data-ocrdel="${i}" aria-label="Bild entfernen">×</button></figure>`).join('');
  const kind = st.ocrKind || 'main';
  const ks = $('#ocrKind');
  if (!ks.options.length) ks.innerHTML = OCR_KINDS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  ks.value = kind;
  $('#ocrRun').hidden = !n;
  $('#ocrRun').textContent = n > 1 ? `${n} Seiten erkennen` : 'Noten erkennen';
  $('#ocrKindHint').textContent = !n ? '' : kind === 'main'
    ? 'Aus der Hauptstimme entwickelt die App alle anderen Stimmen.'
    : (P.score.notes.some(x => x.p) ? 'Diese Stimme wird so übernommen, wie sie dasteht. Die übrigen Stimmen passen sich daran an.' : 'Tipp: Lies zuerst die Hauptstimme (1. Flügelhorn) ein. Weitere Stimmen richten sich nach ihr.');
  const art = st.caps.inArtifact;
  $('#ocrClaude').hidden = !art; $('#ocrLink').hidden = art;
  $('#ocrHint').textContent = st.caps.sample ? 'Die Erkennung macht Claude – ohne eigenen Schlüssel.'
    : st.caps.sampleChecked ? 'Notenerkennung ist gerade nicht verfügbar – Noten bitte eintippen oder MusicXML laden.' : 'Claude-Erkennung wird vorbereitet …';
}
async function addOcrFiles(files) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try { const b = await shrinkImage(f); b.url = URL.createObjectURL(b); st.ocrImages.push(b); } catch (e) { toast(e.message); }
  }
  renderOcr();
}
const barsOf = (notes, met, pickup) => Math.round((notes.reduce((s, n) => s + n.d, 0) - pickup) / met.barT);
async function runOcr() {
  if (!st.ocrImages.length) return;
  const status = $('#ocrStatus'); status.hidden = false;
  const btn = $('#ocrRun'); btn.disabled = true;
  const kind = st.ocrKind || 'main';
  try {
    let sample = st.caps.sample;
    if (sample && sample.limits) { try { const l = await sample.limits(); if (!l.images) sample = null; } catch (e) { /* ignore */ } }
    if (!sample) throw new Error('Die Notenerkennung ist gerade nicht verfügbar.');
    const hint = kind.includes(':') ? OCR_KINDS.find(k => k[0] === kind)[1] : '';
    const r = await recognize(st.ocrImages, { sample, kind: kind === 'main' ? 'main' : 'extra', hint, onStatus: t => { status.textContent = t; } });
    status.hidden = true;
    if (kind === 'main') await acceptMain(r); else await acceptExtra(r, kind);
  } catch (e) {
    status.hidden = true;
    const msg = e && e.code === 'not_granted' ? 'Claude-Zugriff wurde nicht erlaubt.' : e && e.code === 'rate_limited' ? 'Gerade zu viele Anfragen – bitte kurz warten.' : (e && e.message) || String(e);
    dialog({ title: 'Erkennung fehlgeschlagen', html: `<p>${esc(msg)}</p>` });
  } finally { btn.disabled = false; }
}
function ocrChecks(parsed, met, pickup) {
  const bad = M.checkBars(parsed.notes, met, pickup);
  const marks = parsed.notes.filter(n => n.art || n.dyn || n.hp || n.sl).length;
  return `${parsed.errors.length ? `<p class="warn">Nicht lesbar: ${esc(parsed.errors.slice(0, 5).join(' · '))}</p>` : ''}
    ${bad.length ? `<p class="warn">Taktlänge stimmt nicht in Takt ${esc(bad.slice(0, 8).join(', '))} – bitte dort prüfen.</p>` : ''}
    <p class="muted small">${marks ? `${marks} Noten mit Ausdruckszeichen (Staccato, Bögen, Dynamik …) übernommen.` : 'Keine Ausdruckszeichen erkannt – du kannst sie unten bei der Note ergänzen.'}</p>`;
}
async function acceptMain(r) {
  const parsed = M.parseNotes(r.text);
  const met = M.meterInfo(r.num, r.den);
  const bars = barsOf(parsed.notes, met, r.pickup);
  const instTxt = r.instrument ? extraName(r.instrument, r.partNumber || 1) + (r.transposition ? ' ' + TP_LABEL[r.transposition] : '') : '';
  const ok = await dialog({
    title: 'Noten erkannt', wide: true,
    html: `<dl class="kv"><dt>Titel</dt><dd>${esc(r.title || '–')}</dd>${r.composer ? `<dt>Komponist</dt><dd>${esc(r.composer)}</dd>` : ''}${instTxt ? `<dt>Stimme</dt><dd>${esc(instTxt)}</dd>` : ''}<dt>Tonart (notiert)</dt><dd>${esc(M.keyName(r.keyFifths, r.mode === 'minor'))}-${r.mode === 'minor' ? 'Moll' : 'Dur'}</dd><dt>Takt</dt><dd>${r.num}/${r.den}${r.pickup ? ' mit Auftakt' : ''}</dd><dt>Umfang</dt><dd>${parsed.notes.length} Noten, ca. ${bars} Takte${r.pages > 1 ? ` von ${r.pages} Seiten` : ''}</dd></dl>
      ${r.instrument && !['fluegelhorn', 'trompete', 'klarinette'].includes(r.instrument) ? `<p class="warn">Das sieht nach einer ${esc(A.INSTR[r.instrument].name)}-Stimme aus. Für die Hauptstimme wähle oben „Meine Hauptstimme“ nur bei der Melodiestimme; sonst „${esc(extraName(r.instrument, r.partNumber || 1))}“.</p>` : ''}
      ${ocrChecks(parsed, met, r.pickup)}
      ${r.remarks ? `<p class="muted">Hinweis von Claude: ${esc(r.remarks)}</p>` : ''}
      <p>Die Erkennung kann Fehler enthalten. Kontrolliere die Noten danach und tippe falsche Noten zum Korrigieren an.</p>`,
    actions: [{ label: 'Verwerfen', value: false }, { label: 'Übernehmen', value: true, primary: true }],
  });
  if (!ok) return;
  pushUndo();
  Object.assign(P.score, { title: r.title || P.score.title, composer: r.composer || P.score.composer || '', keyFifths: r.keyFifths, mode: r.mode, num: r.num, den: r.den, pickup: r.pickup < met.barT ? r.pickup : 0, notes: parsed.notes.map(M.cleanNote) });
  if (r.tempo) P.score.tempo = r.tempo;
  if (r.title && (P.name === 'Neues Stück' || !P.name)) { P.name = r.title; $('#projName').value = P.name; }
  P.arr.chordOverrides = {}; st.selNote = null;
  st.ocrImages = [];
  recalc(); renderNoten(); dirty();
  if (P.score.title) $('#researchCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function acceptExtra(r, kind) {
  const parsed = M.parseNotes(r.text);
  const met = meter();
  let inst = kind.includes(':') ? kind.split(':')[0] : (r.instrument || 'tenorhorn');
  let no = kind.includes(':') ? +kind.split(':')[1] : (r.partNumber || 1);
  const tpDefault = r.transposition || (A.INSTR[inst].iv[1] === 0 ? 'c' : A.INSTR[inst].iv[1] === 7 ? 'f' : A.INSTR[inst].iv[1] === 9 || A.INSTR[inst].iv[1] === -3 ? 'es' : 'b');
  const mainConcert = P.score.keyFifths - 2;
  const bars = barsOf(parsed.notes, M.meterInfo(r.num, r.den), r.pickup);
  const mainBars = st.arr ? st.arr.measures.length - (P.score.pickup ? 1 : 0) : 0;
  const instOpts = Object.entries(A.INSTR).map(([k, v]) => `<option value="${k}"${k === inst ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
  const res = await dialog({
    title: 'Weitere Stimme erkannt', wide: true,
    html: `<div class="form">
        <label class="fld">Instrument<select id="exInst">${instOpts}</select></label>
        <label class="fld">Stimme<select id="exNo">${[1, 2, 3].map(k => `<option value="${k}"${k === no ? ' selected' : ''}>${k}.</option>`).join('')}</select></label>
        <label class="fld">Notiert<select id="exTp">${Object.entries(TP_LABEL).map(([k, l]) => `<option value="${k}"${k === tpDefault ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="fld">Schlüssel<select id="exClef"><option value="treble"${r.clef !== 'bass' ? ' selected' : ''}>Violinschlüssel</option><option value="bass"${r.clef === 'bass' ? ' selected' : ''}>Bassschlüssel</option></select></label>
      </div>
      <p class="small">${parsed.notes.length} Noten, ca. ${bars} Takte${r.pages > 1 ? ` von ${r.pages} Seiten` : ''}${mainBars ? ` · Hauptstimme: ${mainBars} Takte` : ''}</p>
      <p class="warn" id="exWarn" hidden></p>
      ${r.num !== P.score.num || r.den !== P.score.den ? `<p class="warn">Taktart ${r.num}/${r.den} weicht von der Hauptstimme (${P.score.num}/${P.score.den}) ab.</p>` : ''}
      ${mainBars && Math.abs(bars - mainBars) > 1 ? '<p class="warn">Die Taktzahl weicht ab – fehlen Seiten, oder gibt es Wiederholungen nur in einer der Stimmen?</p>' : ''}
      ${ocrChecks(parsed, M.meterInfo(r.num, r.den), r.pickup)}
      ${r.remarks ? `<p class="muted">Hinweis von Claude: ${esc(r.remarks)}</p>` : ''}`,
    onOpen: w => {
      const chk = () => {
        const iv = A.writtenIv($('#exInst', w).value, $('#exTp', w).value, $('#exClef', w).value);
        const exp = mainConcert + M.fifthsOfInterval(iv[0], iv[1]);
        const warn = $('#exWarn', w);
        warn.hidden = !P.score.notes.length || exp === r.keyFifths;
        warn.textContent = `Vorzeichen passen nicht zusammen: erkannt ${M.keyName(r.keyFifths)}-Dur-Vorzeichen, zur Hauptstimme passend wären ${M.keyName(exp)}-Dur-Vorzeichen. Prüfe Instrument und Stimmung.`;
      };
      w.addEventListener('change', chk); chk();
    },
    actions: [{ label: 'Verwerfen', value: null }, { label: 'Übernehmen', primary: true, value: w => ({ inst: $('#exInst', w).value, no: +$('#exNo', w).value, tp: $('#exTp', w).value, clef: $('#exClef', w).value }) }],
  });
  if (!res) return;
  ({ inst, no } = res);
  const iv = A.writtenIv(inst, res.tp, res.clef);
  addExtra({ inst, no, iv, clef: res.clef, keyFifths: r.keyFifths, pickup: r.pickup < met.barT ? r.pickup : 0, notes: parsed.notes.map(M.cleanNote), pages: r.pages });
  st.ocrImages = [];
  renderNoten();
}
function addExtra(o) {
  pushUndo();
  const old = P.score.extra.find(x => x.inst === o.inst && (x.no || 1) === (o.no || 1));
  const x = { id: old ? old.id : S.uid('x'), name: extraName(o.inst, o.no), ...o };
  if (old) P.score.extra[P.score.extra.indexOf(old)] = x; else P.score.extra.push(x);
  linkExtra(x);
  recalc(); dirty();
  toast(old ? `${x.name}: Noten ersetzt` : `${x.name} eingelesen – die anderen Stimmen passen sich an`, 4000);
}
// Eingelesene Stimme mit einer Stimme der Besetzung verbinden (oder neu anlegen)
function linkExtra(x) {
  const parts = P.arr.parts;
  if (parts.some(p => p.given === x.id)) return;
  const same = parts.filter(p => p.inst === x.inst);
  let pt = same[(x.no || 1) - 1];
  if (pt && pt.given) pt = same.find(p => !p.given);
  if (!pt) {
    const ROLE = { tenorhorn: 'gegen', bariton: 'gegen2', trompete: 'sig1', tuba: 'bass', fluegelhorn: 'v2', klarinette: 'mel', esklarinette: 'mel', posaune: 'pad1', horn: 'nach1', eshorn: 'nach1' };
    pt = { id: S.uid('p'), inst: x.inst, role: ROLE[x.inst] || 'pad1', on: true };
    const at = parts.map(p => p.inst).lastIndexOf(x.inst);
    parts.splice(at >= 0 ? at + 1 : parts.length, 0, pt);
  }
  pt.given = x.id; pt.on = true;
}
function removeExtra(id) {
  pushUndo();
  P.score.extra = P.score.extra.filter(x => x.id !== id);
  for (const p of P.arr.parts) if (p.given === id) delete p.given;
  recalc(); renderNoten(); dirty();
}
async function editExtraText(id) {
  const x = P.score.extra.find(e => e.id === id); if (!x) return;
  const txt = await dialog({
    title: `${x.name} als Text`, wide: true,
    html: `<p class="small muted">So notiert, wie die Stimme auf dem Blatt steht (${esc(TP_LABEL[x.iv[1] === 0 ? 'c' : x.iv[1] === 7 ? 'f' : x.iv[1] === 9 || x.iv[1] === -3 || x.iv[1] === 21 ? 'es' : 'b'])}). Gleiche Schreibweise wie bei der Hauptstimme.</p>
      <textarea id="exText" rows="10" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(M.notesToText(x.notes, meter(), x.pickup || 0))}</textarea><p class="warn small" id="exErr" hidden></p>`,
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Speichern', primary: true, value: w => $('#exText', w).value }],
  });
  if (txt == null) return;
  const r = M.parseNotes(txt);
  if (r.errors.length) { dialog({ title: 'Nicht gespeichert', html: `<p>Nicht lesbar: ${esc(r.errors.slice(0, 5).join(' · '))}</p>` }); return; }
  pushUndo(); x.notes = r.notes.map(M.cleanNote); recalc(); renderNoten(); dirty();
}
function renderExtras() {
  const list = P.score.extra || [];
  $('#extraCard').hidden = !list.length;
  $('#extraList').innerHTML = list.map(x => {
    const linked = P.arr.parts.some(p => p.given === x.id && p.on !== false);
    const bars = barsOf(x.notes, meter(), x.pickup || 0);
    return `<div class="prow xrow" data-x="${x.id}" style="--c:${COLORS[x.inst]}">
      <b class="pl">${esc(x.name)}</b>
      <span class="hint">${bars} Takte · ${x.notes.filter(n => n.p).length} Noten${linked ? '' : ' · <em>nur als Vorlage, keine eigene Stimme</em>'}</span>
      <span class="pbtns"><button class="btn sm" data-xact="view"${linked ? '' : ' disabled'}>Ansehen</button><button class="btn sm" data-xact="text">Als Text</button><button class="btn sm ghost" data-xact="del" aria-label="Eingelesene Stimme entfernen">×</button></span>
    </div>`;
  }).join('');
}
function renderResearch() {
  const t = (P.score.title || '').trim(), c = (P.score.composer || '').trim();
  const show = !!t && t !== 'Beispiel-Polka';
  $('#researchCard').hidden = !show;
  if (!show) return;
  const q = [`„${t}“`, c].filter(Boolean).join(' ');
  $('#rsNotes').href = 'https://www.google.com/search?q=' + encodeURIComponent(`"${t}" ${c} Noten Blasmusik Stimmen`.replace(/\s+/g, ' ').trim());
  $('#rsYt').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${t} ${c} Blasmusik`.replace(/\s+/g, ' ').trim());
  $('#researchText').textContent = `Suche nach ${q}: Vielleicht findest du die Stimmen beim Verlag oder in der Notenmappe deiner Kapelle, und auf YouTube hörst du, wer wann die Melodie hat. Fotografiere die anderen Stimmen dann oben unter „Was ist auf den Fotos?“ mit dem passenden Instrument.`;
}
async function importXmlFile(file) {
  try {
    let text;
    if (/\.mxl$/i.test(file.name)) {
      const z = await S.readZip(await file.arrayBuffer());
      const cont = z['META-INF/container.xml'] ? new TextDecoder().decode(z['META-INF/container.xml']) : '';
      const m = /full-path="([^"]+)"/.exec(cont);
      const key = m ? m[1] : Object.keys(z).find(k => /\.(xml|musicxml)$/i.test(k) && !k.startsWith('META-INF'));
      text = new TextDecoder().decode(z[key]);
    } else text = await file.text();
    const { doc, parts } = partsInXml(text);
    const res = await dialog({
      title: 'MusicXML öffnen',
      html: `<label class="fld">Stimme<select id="xPart">${parts.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
        <label class="fld">Laden als<select id="xAs">${OCR_KINDS.filter(k => k[0] !== 'auto').map(([v, l]) => `<option value="${v}">${esc(v === 'main' ? 'Hauptstimme (daraus entsteht alles)' : 'weitere Stimme: ' + l)}</option>`).join('')}</select></label>
        <label class="fld">Notiert für<select id="xTr"><option value="auto">automatisch erkennen</option><option value="b">B-Instrument (Flügelhorn, Trompete, Klarinette)</option><option value="c">C – klingend (Klavier, Gesang, Flöte)</option><option value="es">Es-Instrument (Es-Horn, Altsax)</option><option value="f">F-Horn</option><option value="tenor">Tenorhorn/Bariton in B (Violinschlüssel)</option></select></label>`,
      actions: [{ label: 'Abbrechen', value: null }, { label: 'Laden', primary: true, value: w => ({ part: $('#xPart', w).value, tr: $('#xTr', w).value, as: $('#xAs', w).value }) }],
    });
    if (!res) return;
    const r = importPart(doc, res.part, res.tr);
    if (res.as !== 'main') {
      // in die Notation des Instruments umrechnen (importPart liefert Flügelhorn-Notation)
      const [inst, no] = res.as.split(':'); const iv = A.INSTR[inst].iv;
      addExtra({ inst, no: +no, iv, clef: A.INSTR[inst].clef, keyFifths: Math.max(-7, Math.min(7, r.keyFifths - 2 + M.fifthsOfInterval(iv[0], iv[1]))), pickup: r.pickup, notes: r.notes.map(n => ({ ...n, p: n.p && M.tr(n.p, iv[0] - 1, iv[1] - 2) })) });
      renderNoten();
      return;
    }
    pushUndo();
    Object.assign(P.score, { title: r.title || P.score.title, keyFifths: r.keyFifths, mode: r.mode, num: r.num, den: r.den, pickup: r.pickup, notes: r.notes });
    if (r.tempo) P.score.tempo = r.tempo;
    P.arr.chordOverrides = {}; st.selNote = null; recalc(); renderNoten(); dirty();
    toast(`${r.notes.length} Noten geladen`);
  } catch (e) { dialog({ title: 'Datei nicht lesbar', html: `<p>${esc(e.message || e)}</p>` }); }
}

// ---------- Vorhören (Synthesizer) ----------
// Lautstärkeverlauf aus Dynamik und Gabeln (Faktor 1 = mf)
function levelFn(events) {
  const marks = [], ramps = []; let open = null;
  for (const e of events) {
    if (open && (e.hpEnd || e.dyn) && e.t > open.t0) { ramps.push({ ...open, t1: e.t }); open = null; }
    if (e.dyn && M.DYN_LEVEL[e.dyn]) marks.push({ t: e.t, dyn: e.dyn });
    if (e.hp) open = { t0: e.t, kind: e.hp };
  }
  if (open) ramps.push({ ...open, t1: open.t0 + meter().barT });
  const pts = [...marks.map(m => ({ t: m.t, m })), ...ramps.map(r => ({ t: r.t0, r }))].sort((a, b) => a.t - b.t || (a.m ? -1 : 1));
  return t => {
    let v = M.DYN_LEVEL.mf;
    for (const p of pts) {
      if (p.t > t) break;
      if (p.m) { const d = p.m.dyn; if (d === 'fp') v = M.DYN_LEVEL.p; else if (d !== 'sf' && d !== 'sfz') v = M.DYN_LEVEL[d]; continue; }
      const r = p.r, end = marks.find(m => m.t === r.t1 && !['sf', 'sfz', 'fp'].includes(m.dyn));
      const target = end ? M.DYN_LEVEL[end.dyn] : clamp(v * (r.kind === '<' ? 1.3 : 0.7), 0.3, 1.2);
      if (t < r.t1) return v + (target - v) * (t - r.t0) / (r.t1 - r.t0);
      v = target;
    }
    return v;
  };
}
function partNoteEvents(events, transposeSemis, timbre, vel) {
  const s = spt(), out = [], lv = levelFn(events);
  let slur = false;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.sl) slur = true;
    const legato = slur && !e.slEnd;
    if (e.slEnd) slur = false;
    if (!e.p) continue;
    const prev = events[i - 1];
    if (prev && prev.p && prev.tie && M.midi(prev.p) === M.midi(e.p) && prev.t + prev.d === e.t) { const o = out[out.length - 1]; o.len += e.d; if (!legato) o.gate = Math.min(o.gate, 1); continue; }
    const art = e.art || '';
    let g = M.DYN_LEVEL[e.dyn] && ['sf', 'sfz', 'fp'].includes(e.dyn) ? 1.3 : 1;
    if (art.includes('>')) g *= 1.25; if (art.includes('^')) g *= 1.35;
    let gate = legato ? 1.08 : 1;
    if (art.includes('.')) gate = 0.5; else if (art.includes('-')) gate = 1.06; else if (art.includes('^')) gate = 0.8;
    out.push({ type: 'note', t: e.t * s, len: e.d, gate, midi: M.midi(e.p) + transposeSemis, timbre, vel: Math.min(1.6, vel * g * lv(e.t) / M.DYN_LEVEL.mf) });
  }
  return out.map(({ len, gate, ...o }) => ({ ...o, dur: len * s * gate }));
}
function clickEvents(from, to, ciDur, metroOn) {
  const m = meter(), s = spt(), beat = m.beatT * s, bar = m.barT * s, pick = P.score.pickup * s, out = [];
  if (ciDur > 0) { const n = Math.round(ciDur / beat); for (let k = 0; k < n; k++) out.push({ type: 'click', t: from - ciDur + k * beat, accent: k === 0 }); }
  if (metroOn) {
    let k = Math.ceil((from - pick) / beat - 1e-6);
    for (let t = pick + k * beat; t < to; k++, t = pick + k * beat) {
      if (t < -1e-6) continue;
      const inBar = M.mod(Math.round((t - pick) / beat), m.beats);
      out.push({ type: 'click', t, accent: inBar === 0 && t >= pick - 1e-6 });
    }
  }
  return out;
}
async function playPreview(kind) {
  if (st.playMode) { const was = st.playMode; stopAll(); if (was === kind) return; }
  if (!st.arr && kind !== 'mel') return toast('Erst Noten eingeben');
  await soundReady();
  let events = [];
  if (kind === 'mel') events = partNoteEvents(M.toEvents(P.score.notes), -2, 'brass', 1);
  else if (kind === 'band') for (const p of st.arr.parts) events.push(...partNoteEvents(p.concert, 0, A.INSTR[p.inst].timbre, ROLE_VEL[p.role] || 0.6));
  else if (kind === 'part') {
    const p = st.arr.parts.find(x => x.id === st.partView); if (!p) return;
    events = st.partMode === 'flg' ? partNoteEvents(p.flg.events, -2, 'brass', 1) : partNoteEvents(p.concert, 0, A.INSTR[p.inst].timbre, 1);
  }
  const end = scoreTotalT() * spt();
  if (kind === 'mel' && $('#nClick').checked) events.push(...clickEvents(0, end, 0, true));
  eng.play({ tracks: [], fromPos: 0, events });
  st.playMode = kind; st.playEnd = end + 0.3;
  updatePlayButtons();
}
function updatePlayButtons() {
  const map = { mel: '#nPlay', band: '#aPlayBand', part: '#aPlayPart' };
  for (const [k, sel] of Object.entries(map)) { const b = $(sel); if (b) { b.classList.toggle('on', st.playMode === k); b.querySelector('span').textContent = st.playMode === k ? 'Stopp' : b.dataset.label; } }
  $('#tPlay').classList.toggle('on', st.playMode === 'studio');
  $('#tPlay').setAttribute('aria-label', st.playMode === 'studio' ? 'Stopp' : 'Abspielen');
  $('#tPlay').innerHTML = st.playMode === 'studio' ? '<svg><use href="#i-stop"/></svg>' : '<svg><use href="#i-play"/></svg>';
  $('#tRec').classList.toggle('on', !!st.rec);
}
function stopAll() {
  if (st.rec) { stopRecording(); return; }
  eng.stop(); st.playMode = null; st.cpv = null;
  if (!st.rec) wakeLock(false);
  for (const k in st.staffs) if (st.staffs[k]) st.staffs[k].setCursor(null);
  if ($('#tPlay')) updatePlayButtons();
}

// ---------- Stimmen ----------
const OCT_HINT = s => s === 0 ? 'wie notiert' : `Aufnahme klingt ${Math.abs(s / 12)} Okt. ${s < 0 ? 'tiefer' : 'höher'}`;
function rangeOptions(sel) {
  const out = [];
  for (let m = 50; m <= 86; m++) { const p = M.spellMidi(m, 0); out.push(`<option value="${m}"${m === sel ? ' selected' : ''}>${esc(M.deName(p))}</option>`); }
  return out.join('');
}
function renderStimmen() {
  $('#aPreset').value = P.arr.preset || 'boehmisch';
  $('#aStyle').value = P.arr.style; $('#aRate').value = P.arr.chordRate;
  const r = fRange(); $('#aLo').innerHTML = rangeOptions(r[0]); $('#aHi').innerHTML = rangeOptions(r[1]);
  renderChordRow(); renderPartList(); renderPartView();
  $('#arrIdeas').textContent = st.arr ? ideasText(st.arr) : '';
}
function ideasText(a) {
  const I = a.ideas; if (!I) return '';
  const rng = r => r.from >= r.to ? `T. ${r.from}` : `T. ${r.from}–${r.to}`;
  const lead = a.parts.find(p => p.role === 'gegen');
  const out = [];
  if (I.lead.length) out.push('Melodie-Wechsel: ' + I.lead.map(l => `${l.src || (lead ? lead.label : 'Gegenstimme')} ${rng(l)}`).join(', '));
  if (I.intro.length) out.push('Einleitung mit Signal ' + I.intro.map(rng).join(', '));
  if (I.signals.length) out.push('Trompeten-Signale T. ' + I.signals.join(', '));
  if (I.fills.length && lead) out.push(`Überleitungen ${lead.label} T. ` + I.fills.join(', '));
  if (I.runs.length && a.parts.some(p => p.role === 'bass')) out.push('Bass-Läufe T. ' + I.runs.join(', '));
  if (I.climax.length && a.parts.some(p => p.role === 'sig1')) out.push('Trompete über der Melodie ' + I.climax.map(rng).join(', '));
  return out.length ? 'Ideen im Arrangement: ' + out.join(' · ') : '';
}
function barNum(t) { const m = meter(), pk = P.score.pickup; return pk && t < pk ? 0 : Math.floor((t - pk) / m.barT) + 1; }
function renderChordRow() {
  const box = $('#chordRow');
  if (!st.arr) { box.innerHTML = '<p class="muted">Noch keine Melodie – Akkorde entstehen automatisch aus den Noten.</p>'; return; }
  box.innerHTML = st.arr.segs.map((s, i) => `<label class="chd${s.auto ? '' : ' fixed'}"><small>${s.pickup ? 'Auftakt' : s.bar ? 'Takt ' + barNum(s.t0) : '&nbsp;'}</small><select data-seg="${i}" aria-label="Akkord ${i + 1}">${st.arr.cands.map(c => `<option value="${c.id}"${c === s.chord ? ' selected' : ''}>${esc(A.chordLabel(c, 1, 2))}</option>`).join('')}</select></label>`).join('');
}
function renderPartList() {
  const instOpts = sel => Object.entries(A.INSTR).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
  const roleOpts = sel => Object.entries(A.ROLES).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
  $('#partList').innerHTML = P.arr.parts.map(pt => {
    const res = st.arr && st.arr.parts.find(x => x.id === pt.id);
    return `<div class="prow${pt.on === false ? ' off' : ''}" data-id="${pt.id}" style="--c:${COLORS[pt.inst]}">
      <input type="checkbox" data-k="on" aria-label="Stimme verwenden"${pt.on !== false ? ' checked' : ''}>
      <b class="pl">${esc(res ? res.label : A.INSTR[pt.inst].name)}</b>
      <select data-k="inst" aria-label="Instrument">${instOpts(pt.inst)}</select>
      ${pt.given ? `<span class="tag" title="Noten aus dem Foto bzw. der Datei">eingelesen</span>` : `<select data-k="role" aria-label="Aufgabe">${roleOpts(pt.role)}</select>`}
      <span class="hint">${res ? esc(OCT_HINT(res.flg.shift)) + (res.flg.outOfRange ? ` · <em>${res.flg.outOfRange} Noten außerhalb deines Umfangs</em>` : '') : ''}</span>
      <span class="pbtns"><button class="btn sm" data-pact="view"${res ? '' : ' disabled'}>Noten</button><button class="btn sm ghost" data-pact="del" aria-label="Stimme entfernen">×</button></span>
    </div>`;
  }).join('');
}
function renderPartView() {
  const chips = $('#partChips'), host = $('#partStaff'), info = $('#partInfo');
  if (!st.arr || !st.arr.parts.length) { chips.innerHTML = ''; host.innerHTML = '<p class="muted pad">Noch keine Stimmen.</p>'; info.textContent = ''; return; }
  chips.innerHTML = st.arr.parts.map(p => `<button class="chip${p.id === st.partView ? ' on' : ''}" data-part="${p.id}" style="--c:${COLORS[p.inst]}">${esc(p.label)}</button>`).join('');
  $$('#partMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === st.partMode));
  const p = st.arr.parts.find(x => x.id === st.partView) || st.arr.parts[0];
  st.partView = p.id;
  const v = st.partMode === 'flg' ? p.flg : p.orig, oiv = p.orig.iv;
  const r = fRange();
  info.innerHTML = st.partMode === 'flg'
    ? `<b>${esc(p.label)}</b> · ${esc(A.ROLES[p.role])} · für Flügelhorn in B notiert · ${esc(OCT_HINT(p.flg.shift))}${p.flg.outOfRange ? ` · <em>${p.flg.outOfRange} Noten außerhalb deines Umfangs (orange)</em>` : ''}`
    : `<b>${esc(p.label)}</b> · Originalstimme ${oiv[1] ? `in ${oiv[1] === 2 ? 'B' : oiv[1] === 14 || oiv[1] === 26 ? 'B (tiefer klingend)' : oiv[1] === 7 ? 'F' : oiv[1] === 9 || oiv[1] === -3 || oiv[1] === 21 ? 'Es' : ''}` : 'in C'} · ${p.orig.clef === 'bass' ? 'Bassschlüssel' : 'Violinschlüssel'}`;
  const iv = st.partMode === 'flg' ? [1, 2] : oiv;
  st.staffs.part = renderStaff(host, {
    events: v.events, meter: meter(), pickup: P.score.pickup, totalT: st.arr.totalT, clef: v.clef, keyFifths: v.keyFifths,
    chords: A.chordMarks(st.arr, iv[0], iv[1]),
    marks: st.partMode === 'flg' ? it => M.midi(it.p) < r[0] || M.midi(it.p) > r[1] : null,
  });
}
function applyPreset(key) {
  P.arr.preset = key; P.arr.parts = A.newParts(key);
  if (key === 'choral') P.arr.style = 'choral';
}
function exportArrangement(mode) {
  if (!st.arr) return toast('Erst Noten eingeben');
  const parts = st.arr.parts.map((p, i) => {
    const v = mode === 'flg' ? p.flg : p.orig;
    const iv = mode === 'flg' ? [1, 2] : p.orig.iv;
    return { name: mode === 'flg' ? `${p.label} (für Flügelhorn)` : p.label, events: v.events, keyFifths: v.keyFifths, clef: v.clef, transpose: mode === 'flg' ? [1 + 7 * p.flg.k, 2 + 12 * p.flg.k] : p.orig.iv, chords: i === 0 ? st.arr.segs.map(s => ({ t: s.t0, chord: s.chord, dl: iv[0], ds: iv[1] })) : null };
  });
  const xml = exportXml(P.score.title || P.name, P.score.num, P.score.den, P.score.pickup, st.arr.totalT, P.score.tempo, parts);
  saveFile(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }), `${(P.score.title || P.name).replace(/[\\/:*?"<>|]/g, '')} – ${mode === 'flg' ? 'Flügelhorn' : 'Original'}.musicxml`);
}
function syncTracksFromParts() {
  if (!st.arr) return toast('Erst Noten eingeben');
  pushUndo();
  let added = 0;
  for (const pt of st.arr.parts) {
    const tr = P.tracks.find(t => t.partId === pt.id);
    if (!tr) { P.tracks.push(trackForPart(pt)); added++; }
    else { tr.name = pt.label; if (!tr.clips.length) tr.shift = pt.flg.shift; }
  }
  if (!st.armed && P.tracks[0]) st.armed = P.ui.armed = P.tracks[0].id;
  dirty();
  toast(added ? `${added} Spuren angelegt` : 'Spuren sind aktuell');
  if (st.view === 'studio') renderStudio(); else location.hash = '#studio';
}

// ---------- Studio: Eingang, Ausgang, Latenz ----------
// Am Handy entscheidet meist das System, wohin der Ton geht. Wo der Browser es kann
// (AudioContext.setSinkId, z. B. Chrome/Edge am PC), wählt die App das Ausgabegerät direkt;
// sonst gibt man an, worüber man hört – das bestimmt Latenz-Schätzung, Messanleitung und Tipps.
const OUT_KINDS = { speaker: 'Lautsprecher (Handy/PC)', wired: 'Kopfhörer mit Kabel', bt: 'Bluetooth-Kopfhörer' };
const isBT = l => !/wired|kabel|usb/i.test(l || '') && /bluetooth|hands.?free|headset|airpods|buds|\bbt\b|a2dp|hfp/i.test(l || '');
const kindOf = l => isBT(l) ? 'bt' : /kopfh|headphone|headset|earphone|ohrh|kabel|wired|klinke|line.?out|usb/i.test(l || '') ? 'wired' : 'speaker';
function outMode() { return canChooseOutput() && st.outs.filter(o => o.id !== 'default').length > 1 ? 'dev' : 'kind'; }
function outInfo() {
  const sel = S.settings.get('outSel', '');
  if (outMode() === 'dev') {
    const want = sel.startsWith('dev:') ? sel.slice(4) : 'default';
    const d = st.outs.find(o => o.id === want) || st.outs.find(o => o.id === 'default') || st.outs[0];
    const label = d.label || 'Standard-Ausgang';
    return { mode: 'dev', value: 'dev:' + d.id, sink: d.id === 'default' ? '' : d.id, label, kind: kindOf(label), key: 'o:' + label };
  }
  const k = sel.startsWith('kind:') && OUT_KINDS[sel.slice(5)] ? sel.slice(5) : 'speaker';
  return { mode: 'kind', value: 'kind:' + k, sink: '', label: OUT_KINDS[k], kind: k, key: 'k:' + k };
}
function fillOutSelect(sel) {
  if (!sel) return;
  sel.innerHTML = outMode() === 'dev'
    ? st.outs.map((d, i) => `<option value="dev:${esc(d.id)}">${esc(d.id === 'default' ? 'Systemstandard' + (d.label ? ' – ' + d.label.replace(/^(standard|default)\s*[-–:]\s*/i, '') : '') : d.label || 'Ausgang ' + (i + 1))}</option>`).join('')
    : Object.entries(OUT_KINDS).map(([k, v]) => `<option value="kind:${k}">${esc(v)}</option>`).join('');
  sel.value = outInfo().value;
}
async function refreshDevices() {
  let all = [];
  if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) { try { all = await navigator.mediaDevices.enumerateDevices(); } catch (e) { /* ignore */ } }
  const ins = all.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
  const cur = S.settings.get('deviceId', ''), sel = $('#inDev');
  sel.innerHTML = '<option value="">Standard-Mikrofon</option>' + ins.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Mikrofon ' + (i + 1))}</option>`).join('');
  sel.value = ins.some(d => d.deviceId === cur) ? cur : '';
  const outs = all.filter((d, i) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'communications' && all.findIndex(x => x.kind === d.kind && x.deviceId === d.deviceId) === i).map(d => ({ id: d.deviceId, label: d.label }));
  if (outs.length && !outs.some(o => o.id === 'default')) outs.unshift({ id: 'default', label: '' });
  st.outs = outs;
  await applySink();
  renderMicState();
}
async function applySink() {
  const o = outInfo();
  try { await eng.setSink(o.sink); } catch (e) {
    toast('Dieser Ausgang lässt sich gerade nicht wählen – der Ton kommt aus dem Standardausgang.');
    try { await eng.setSink(''); } catch (e2) { /* ignore */ }
  }
}
async function changeOutput(v) { S.settings.set('outSel', v); await applySink(); renderMicState(); }
function btMicWarn() { const sr = eng.mic && eng.mic.settings && eng.mic.settings.sampleRate; return isBT(inName()) || (sr && sr <= 16000); }
function outHintHtml() {
  const o = outInfo(), od = eng.outputDelay(), out = [];
  if (o.mode === 'kind') out.push('Wohin der Ton geht, bestimmt das Gerät selbst (Android: oben herunterwischen → Medienausgabe). Die Auswahl hier sorgt für die passende Latenz.');
  if (o.kind === 'bt') out.push('Bluetooth-Kopfhörer klingen ca. 0,15–0,3 s verzögert. Einmal <b>Latenz messen</b> – dann liegen deine Aufnahmen trotzdem genau im Takt.');
  if (od != null && od > 0.001) out.push(`Verzögerung bis zum Ohr laut Browser: ${Math.round(od * 1000)} ms.`);
  if (btMicWarn()) out.push('<span class="warn"><b>Bluetooth-Mikrofon:</b> Beim Aufnehmen und Messen schaltet das Handy in den Telefon-Modus. Der Ton geht dann zum Mikrofon statt in Lautsprecher oder Kopfhörer, und der Klang ist auf Telefonqualität begrenzt. Besser: DJI-Empfänger per USB-C.</span>');
  return out.join(' ');
}
function renderOutput() {
  fillOutSelect($('#outDev'));
  const h = outHintHtml();
  $('#outHint').innerHTML = h;
  const dlgSel = document.querySelector('.dlg #adOut'); if (dlgSel) { fillOutSelect(dlgSel); $('.dlg #adHint').innerHTML = h; }
  const ab = $('#audioBtn'); if (ab) ab.title = 'Ton kommt aus: ' + outInfo().label;
}
// Lautsprecher-Probe; keepMic = Mikrofon offen lassen (Test unter Messbedingungen)
async function testOutput(btn, keepMic) {
  if (st.rec) return;
  if (st.playMode) stopAll();
  if (!keepMic) releaseMic();
  await eng.ensure(); await applySink();
  const d = await eng.testTone();
  if (btn) { btn.disabled = true; setTimeout(() => { btn.disabled = false; }, d * 1000); }
  renderOutput();
}
async function audioDialog() {
  refreshDevices();
  await dialog({
    title: 'Ton & Kopfhörer',
    html: `<label class="fld">Ton kommt aus<select id="adOut"></select></label>
      <p><button class="btn" type="button" id="adTest"><svg><use href="#i-play"/></svg>Ton testen</button></p>
      <p class="small" id="adHint"></p>
      <details class="tips"><summary>Kein Ton? Tipps für Handy, DJI Mic &amp; Kopfhörer</summary>${$('#audioTips').innerHTML}</details>`,
    actions: [{ label: 'Fertig', value: true, primary: true }],
    onOpen: w => {
      fillOutSelect($('#adOut', w)); $('#adHint', w).innerHTML = outHintHtml();
      $('#adOut', w).addEventListener('change', e => changeOutput(e.target.value));
      $('#adTest', w).addEventListener('click', e => testOutput(e.currentTarget));
    },
  });
}
// Mikrofon schließen, wenn gerade weder aufgenommen noch gemessen wird. Solange ein
// (Bluetooth-)Mikrofon offen ist, leiten Android & iPhone den Ton oft in den Telefon-Modus um.
function releaseMic() { if (eng.mic && !st.rec && !st.calibrating) { eng.closeMic(); renderMicState(); } }
async function soundReady() {
  releaseMic();
  await eng.ensure();
  if (P) { eng.setMaster(P.mix.master); eng.setReverb(P.mix.reverb); }
  if (eng.sinkError) { eng.sinkError = null; toast('Der gewählte Ausgang ist nicht verfügbar – der Ton kommt aus dem Standardausgang.'); }
}
// Latenz gilt immer für ein Paar aus Eingang (Mikrofon) und Ausgang (Lautsprecher/Kopfhörer)
function inName() {
  const sel = S.settings.get('deviceId', '') || 'default', names = S.settings.get('micNames', {}) || {};
  if (eng.mic && eng.mic.label) { if (names[sel] !== eng.mic.label) { names[sel] = eng.mic.label; S.settings.set('micNames', names); } return eng.mic.label; }
  return names[sel] || (sel === 'default' ? 'Standard-Mikrofon' : 'Mikrofon');
}
function latencyKey() { return 'lat:' + inName() + '>' + outInfo().key; }
function measuredLatency() { const v = S.settings.get(latencyKey(), null); return v != null ? v : S.settings.get('lat:' + inName(), null); }
function estimatedLatency() {
  let v = eng.ctx ? eng.defaultLatency() : 0.04;
  if (outInfo().kind === 'bt') v = Math.max(v, 0.2);
  if (isBT(inName())) v += 0.08;
  return v;
}
function latency() { const v = measuredLatency(); return v != null ? v : estimatedLatency(); }
function renderMicState() {
  const on = !!eng.mic, sr = on && eng.mic.settings ? eng.mic.settings.sampleRate : 0;
  $('#micBtn').textContent = on ? 'Test beenden' : 'Mikrofon testen';
  $('#micBtn').classList.toggle('on', on && !st.rec);
  $('#micBtn').disabled = !!st.rec;
  if (!on) { st.lvl = 0; $('#lvl').style.width = '0%'; $('#lvl').classList.remove('over'); $('#tuner').innerHTML = '<b>–</b> <span>Stimmgerät</span>'; }
  $('#lvlCheck').disabled = !!st.rec || !!st.calibrating;
  const lc = S.settings.get('lvl:' + inName(), null), lv = lc ? LVL_SHORT[lc.key] : null;
  $('#lvlInfo').innerHTML = lv ? `<span class="${lv[1]}">${esc(lv[0])}</span>` : 'Einmal prüfen, bevor du aufnimmst – dann klingt es sauber.';
  $('#micInfo').innerHTML = on
    ? `${esc(eng.mic.label || 'Mikrofon')}${sr ? ` · ${Math.round(sr / 1000)} kHz` : ''}${sr && sr <= 16000 ? ' · <b class="warn">Telefonqualität</b>' : ''}`
    : 'Aus – geht beim Aufnehmen von selbst an. Pegel und Stimmgerät: „Mikrofon testen“.';
  const m = measuredLatency() != null, ms = Math.round(latency() * 1000);
  $('#latVal').textContent = (m ? '' : '≈ ') + ms + ' ms';
  $('#latNote').textContent = m ? `gemessen für ${inName()} → ${outInfo().label}` : 'geschätzt – einmal messen, dann liegen die Spuren genau übereinander';
  $('.latrow').classList.toggle('todo', !m);
  $('#micSum').innerHTML = `<span>${esc(inName())}</span><span>${esc(outInfo().label)}</span><span class="${m ? '' : 'warn'}">Latenz ${m ? '' : '≈'}${ms} ms${m ? '' : ' · messen!'}</span>${lv && lv[1] === 'warn' ? `<span class="warn">${esc(lv[0])}</span>` : ''}`;
  renderOutput();
}
async function toggleMic(forceOn) {
  if (eng.mic && !forceOn) { eng.closeMic(); renderMicState(); return true; }
  if (eng.mic) return true;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('nomedia'), { name: 'NotSupported' });
    await eng.openMic(S.settings.get('deviceId', '') || undefined);
    await refreshDevices(); return true;
  } catch (e) {
    const blocked = st.caps.inArtifact || e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotSupported';
    dialog({
      title: 'Mikrofon nicht verfügbar',
      html: st.caps.inArtifact
        ? `<p>In Claude darf die Seite nicht aufs Mikrofon zugreifen. Aufgenommen wird im Aufnahme-Studio – dein Stück wird mitgenommen.</p><p><a class="btn primary" href="${esc(st.handoff || APP_URL)}" target="_blank" rel="noopener">Im Aufnahme-Studio öffnen</a></p><p class="muted">Alternativ kannst du hier Aufnahmen aus einer Rekorder-App importieren.</p>`
        : blocked ? '<p>Der Browser hat den Mikrofonzugriff verweigert. Erlaube das Mikrofon in den Seiteneinstellungen (Schloss-Symbol neben der Adresse) und versuche es erneut.</p>'
          : `<p>${esc(e.message || e.name)}</p><p>Ist das DJI Mic Mini verbunden? Mit Empfänger: Empfänger in den USB-C-Anschluss stecken. Bei Bluetooth: erst in den Bluetooth-Einstellungen koppeln. Dann hier unter „Eingang“ das Mikrofon wählen.</p>`,
    });
    return false;
  }
}
async function calibrate() {
  if (st.rec) return;
  stopAll();
  const micWasOn = !!eng.mic;
  const ok = await toggleMic(true); if (!ok) return;
  const done = () => { st.calibrating = false; if (!micWasOn) eng.closeMic(); renderMicState(); };
  const o = outInfo(), key = latencyKey(), prev = measuredLatency();
  const where = o.kind === 'speaker'
    ? '<li>Lautstärke hoch und das Mikrofon (den Sender) <b>direkt vor den Lautsprecher</b> legen, ca. 5 cm.</li>'
    : `<li>Lautstärke hoch und <b>einen ${o.kind === 'bt' ? 'Bluetooth-' : ''}Ohrhörer bzw. eine Kopfhörer-Muschel direkt ans Mikrofon</b> (den Sender) halten.</li>`;
  const go = await dialog({
    title: 'Latenz messen',
    html: `<p>Die App spielt 8 Klicks und misst, wann sie im Mikrofon ankommen. So liegen deine Aufnahmen genau im Takt – auch mit Bluetooth-Kopfhörern.</p>
      <p class="small">Gemessen wird für: <b>${esc(inName())}</b> → <b>${esc(o.label)}</b>${o.mode === 'kind' ? ' (änderbar unter „Ton kommt aus“)' : ''}</p>
      <ol>${where}<li>Kurz prüfen: <button class="btn sm" type="button" id="calTest">Ton testen</button> – hörst du Klick und Fanfare?</li><li>„Messung starten“ und ein paar Sekunden ruhig sein.</li></ol>
      <p class="muted small">Kein Ton beim Test? Dann schickt das Handy den Ton bei offenem Mikrofon woanders hin – siehe „Kein Ton? Tipps“ im Studio. Bisher: ${prev != null ? Math.round(prev * 1000) + ' ms (gemessen)' : '≈' + Math.round(latency() * 1000) + ' ms (geschätzt)'}</p>`,
    actions: [{ label: 'Abbrechen', value: false }, { label: 'Messung starten', value: true, primary: true }],
    onOpen: w => $('#calTest', w).addEventListener('click', e => testOutput(e.currentTarget, true)),
  });
  if (!go) { done(); return; }
  st.calibrating = true;
  toast('Messung läuft … bitte ruhig sein', 6000);
  let r;
  try { r = await eng.calibrate(); } catch (e) { done(); dialog({ title: 'Messung fehlgeschlagen', html: `<p>${esc(e.message || e)}</p>` }); return; }
  done();
  if (r.latency == null) {
    dialog({
      title: 'Keine Klicks gefunden',
      html: `<p>Nur ${r.found} von 8 Klicks kamen im Mikrofon an.</p><ul class="small">
        <li>Lauter stellen bzw. Lautsprecher oder Ohrhörer näher ans Mikrofon.</li>
        ${r.found === 0 ? '<li><b>Gar nichts zu hören?</b> Dann leitet das Handy den Ton bei offenem Mikrofon woanders hin – typisch, wenn das Mikrofon per Bluetooth direkt mit dem Handy verbunden ist (Telefon-Modus) oder wenn Android den Ton zum USB-Empfänger schickt. Lösungen stehen unter „Kein Ton? Tipps“.</li>' : ''}
        <li>Notfalls von Hand eintragen (Latenz-Knopf): Bluetooth-Kopfhörer ca. 200–300 ms, Kabel oder Lautsprecher ca. 30–100 ms.</li></ul>`,
    });
    return;
  }
  const ms = Math.round(r.latency * 1000);
  const take = await dialog({ title: 'Latenz gemessen', html: `<p class="big">${ms} ms</p><p class="muted">${r.found} von 8 Klicks erkannt · ${esc(inName())} → ${esc(o.label)}</p>`, actions: [{ label: 'Verwerfen', value: false }, { label: 'Übernehmen', value: true, primary: true }] });
  if (take) { S.settings.set(key, r.latency); renderMicState(); toast('Latenz gespeichert'); }
}
async function editLatency() {
  const m = measuredLatency() != null;
  const v = await dialog({
    title: 'Latenz',
    html: `<p class="small">Für <b>${esc(inName())}</b> → <b>${esc(outInfo().label)}</b> · ${m ? 'gemessen' : 'noch nicht gemessen, geschätzt'}</p>
      <label class="fld">Verzögerung in Millisekunden<input type="number" id="latIn" inputmode="numeric" min="0" max="1000" value="${Math.round(latency() * 1000)}"></label>
      <p class="muted small">Wird von jeder neuen Aufnahme abgezogen, damit sie genau zu den anderen Spuren passt. Am genauesten ist „Messen“. Richtwerte: Bluetooth-Kopfhörer 200–300 ms, Kabel oder Lautsprecher 30–100 ms.</p>`,
    actions: [{ label: 'Messen …', value: 'measure' }, { label: 'Abbrechen', value: null }, { label: 'Übernehmen', primary: true, value: w => +$('#latIn', w).value }],
  });
  if (v === 'measure') return calibrate();
  if (v != null && isFinite(v)) { S.settings.set(latencyKey(), clamp(v, 0, 1000) / 1000); renderMicState(); }
}

function renderStudio(full) {
  $('#oMetro').checked = st.metro; $('#oGuide').checked = st.guideOn; $('#oSnap').checked = st.snap;
  $('#mixRev').value = P.mix.reverb; $('#mixMaster').value = P.mix.master;
  if (full) { refreshDevices(); $('#micBox').open = S.settings.get('micOpen', window.innerWidth > 1000); }
  renderMicState(); renderRecSettings();
  renderRecParts(); renderRecNotes(); renderTimeline(); renderClipBar(); updateTransportInfo();
  renderStage(true);
}
function armedTrack() { return P.tracks.find(t => t.id === st.armed) || null; }
function partOf(tr) { return tr && tr.partId && st.arr ? st.arr.parts.find(p => p.id === tr.partId) : null; }
const barsWord = n => n === 1 ? '1 Takt' : `${n} Takte`;
// Stimmen-Auswahl über den Noten: welche Spur wird aufgenommen, welche sind schon fertig
function renderRecParts() {
  const host = $('#recParts'), prog = $('#recProgress');
  if (!P.tracks.length) {
    host.innerHTML = `<div class="rc-empty"><span class="muted small">Noch keine Spuren.</span>${st.arr ? '<button class="btn sm primary" type="button" data-rp="sync">Spuren aus Stimmen anlegen</button>' : ''}<button class="btn sm" type="button" data-rp="add">Freie Spur</button></div>`;
    prog.textContent = ''; return;
  }
  host.innerHTML = P.tracks.map(tr => {
    const on = tr.id === st.armed, done = tr.clips.length > 0;
    return `<button type="button" class="rchip${on ? ' on' : ''}${done ? ' done' : ''}" data-rp="arm" data-id="${tr.id}" style="--c:${tr.color}" aria-pressed="${on}"${st.rec ? ' disabled' : ''}>
      <span class="rc-n">${esc(tr.name)}</span><small>${done ? '<svg><use href="#i-check"/></svg>aufgenommen' : on ? 'wird aufgenommen' : 'noch leer'}</small></button>`;
  }).join('');
  const done = P.tracks.filter(t => t.clips.length).length;
  prog.innerHTML = `<b>${done}</b> von ${P.tracks.length} Stimmen aufgenommen`;
  const a = host.querySelector('.rchip.on');
  if (a) { const l = a.offsetLeft - host.offsetLeft, r = l + a.offsetWidth; if (l < host.scrollLeft || r > host.scrollLeft + host.clientWidth) host.scrollLeft = Math.max(0, l - 24); }
}
function armTrack(id) {
  if (st.rec) return;
  st.armed = P.ui.armed = id; st.lastTake = null; dirty();
  renderRecParts(); renderRecNotes(); renderTimeline(); updateTransportInfo(); renderStage(true);
}
function renderRecNotes() {
  const tr = armedTrack(), host = $('#recStaff'), cap = $('#recNotesCap');
  const part = partOf(tr);
  if (!part) {
    host.innerHTML = `<p class="muted pad">${tr ? 'Diese Spur ist mit keiner Stimme verbunden. Über den Spurnamen in der Zeitleiste (⋯) kannst du eine Stimme zuordnen.' : P.tracks.length ? 'Tippe oben auf die Stimme, die du einspielen willst.' : 'Lege zuerst Spuren an – am einfachsten „Spuren aus Stimmen anlegen“.'}</p>`;
    cap.textContent = tr ? tr.name : ''; st.staffs.rec = null; return;
  }
  cap.innerHTML = `<b>${esc(part.label)}</b> – für Flügelhorn notiert · ${esc(OCT_HINT(tr.shift))}<span class="muted"> · Takt antippen = dort starten</span>`;
  st.staffs.rec = renderStaff(host, { events: part.flg.events, meter: meter(), pickup: P.score.pickup, totalT: st.arr.totalT, clef: 'treble', keyFifths: part.flg.keyFifths, chords: A.chordMarks(st.arr, 1, 2),
    onBar: t0 => { if (!st.rec && !st.cpv) { st.lastTake = null; seek(t0 * spt()); } } });
  showStartInNotes();
}
// Startpunkt in den Noten markieren, solange nichts läuft
function showStartInNotes() { if (st.staffs.rec && !eng.playing) st.staffs.rec.setCursor(st.playhead / spt() + 1e-6, $('#recStaff')); }
function renderRecSettings() {
  $$('#recSet .seg').forEach(g => { const v = String(+st[g.dataset.set]); g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); });
  const parts = [st.prep ? `${st.prep} s bereitmachen` : 'sofort', st.ciBars ? `${barsWord(st.ciBars)} einzählen${st.ciVoice ? ' mit Stimme' : ''}` : 'ohne Einzählen'];
  if (st.metro) parts.push('Metronom'); if (st.guideOn) parts.push('Leitstimme');
  parts.push(st.fx ? 'Klang natürlich' : 'Klang original');
  $('#recSetSum').textContent = parts.join(' · ');
  $('#tempoInfo').textContent = `${P.score.num}/${P.score.den} · ♩ = ${P.score.tempo} (Tempo änderst du unter „Noten“)`;
}
function startHint() {
  const p = st.prep, c = st.ciBars;
  if (p && c) return `Nach dem Tippen hast du ${p} Sekunden Zeit, dann zählt die App ${barsWord(c)} ein.`;
  if (p) return `Nach ${p} Sekunden geht die Aufnahme los.`;
  if (c) return `Nach dem Tippen zählt die App sofort ${barsWord(c)} ein.`;
  return 'Die Aufnahme beginnt sofort nach dem Tippen.';
}
function timelineLen() {
  let end = scoreTotalT() * spt() + 4;
  for (const t of P.tracks) for (const c of t.clips) end = Math.max(end, c.start + c.dur + 4);
  return Math.max(end, 20);
}
function projectEnd() {
  let end = 0;
  for (const t of P.tracks) for (const c of t.clips) end = Math.max(end, c.start + c.dur);
  return end;
}
function renderTimeline() {
  const tl = $('#tl'), HW = headW(), len = timelineLen(), W = Math.ceil(len * st.pps);
  const m = meter(), s = spt(), barPx = m.barT * s * st.pps, beatPx = m.beatT * s * st.pps, pickPx = P.score.pickup * s * st.pps;
  const grid = `background-size:${barPx}px 100%,${beatPx >= 7 ? beatPx : barPx}px 100%;background-position:${pickPx % barPx}px 0,${pickPx % beatPx}px 0`;
  const step = Math.max(1, Math.ceil(34 / barPx));
  let ruler = '';
  const nb = Math.ceil((len - P.score.pickup * s) / (m.barT * s)) + 1;
  for (let b = 0; b < nb; b += step) ruler += `<span style="left:${pickPx + b * barPx}px">${b + 1}</span>`;
  const sl = tl.scrollLeft, stp = tl.scrollTop;
  tl.innerHTML = `<div class="tl-inner" style="width:${HW + W}px">
    <div class="tl-row ruler-row"><div class="corner">Takt</div><div class="ruler" style="width:${W}px">${ruler}</div></div>
    ${P.tracks.map(tr => `<div class="tl-row" data-track="${tr.id}" style="--c:${tr.color}">
      <div class="th${tr.id === st.armed ? ' armed' : ''}">
        <div class="th1"><button class="arm${tr.id === st.armed ? ' on' : ''}" data-ta="arm" aria-label="Für Aufnahme wählen" title="Für Aufnahme wählen"></button><button class="tname" data-ta="menu">${esc(tr.name)}</button></div>
        <div class="th2"><button class="ms${tr.mute ? ' on' : ''}" data-ta="mute" aria-label="Stumm">M</button><button class="ms${tr.solo ? ' on' : ''}" data-ta="solo" aria-label="Solo">S</button><input type="range" class="vol" data-ta="vol" min="0" max="1.5" step="0.01" value="${tr.vol}" aria-label="Lautstärke ${esc(tr.name)}"></div>
        <div class="th3">${tr.shift ? (tr.shift > 0 ? '+' : '') + tr.shift + ' HT' : 'Originallage'} · ${esc(TONES[tr.tone] || 'Neutral')}</div>
      </div>
      <div class="lane" style="width:${W}px;${grid}">${tr.clips.map(c => clipHTML(tr, c)).join('')}</div>
    </div>`).join('')}
    <div class="tl-row add-row"><div class="th add"><button class="btn sm" data-ta="add">+ Spur</button></div><div class="lane" style="width:${W}px;${grid}"></div></div>
    <div class="ph" id="ph"></div><div class="recbox" id="recbox" hidden></div>
  </div>`;
  tl.scrollLeft = sl; tl.scrollTop = stp;
  for (const tr of P.tracks) for (const c of tr.clips) drawClip(tr, c);
  positionPlayhead(st.playMode === 'studio' ? eng.pos() : st.playhead);
}
function clipHTML(tr, c) {
  const src = P.sources[c.srcId];
  return `<div class="clip${c.id === st.selClip ? ' sel' : ''}" data-clip="${c.id}" style="left:${c.start * st.pps}px;width:${Math.max(4, c.dur * st.pps)}px"><canvas></canvas><span class="cl">${esc(src ? src.name : 'Aufnahme')}</span><i class="hl"></i><i class="hr"></i></div>`;
}
function drawClip(tr, c) {
  const el = $(`.clip[data-clip="${c.id}"]`); if (!el) return;
  const cv = el.querySelector('canvas'), src = eng.bank.get(c.srcId);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.min(8000, Math.round(c.dur * st.pps * dpr))), H = Math.max(10, Math.round((el.clientHeight || 56) * dpr));
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.clearRect(0, 0, W, H);
  const lab = el.querySelector('.cl');
  if (!src) { lab.textContent = 'Audio fehlt'; return; }
  const v = eng.variant(c.srcId, tr.shift);
  const peaks = v.peaks, bps = src.sr / 256, gain = c.gain == null ? 1 : c.gain;
  g.fillStyle = v.ready ? tr.color : '#8a8f8a';
  for (let x = 0; x < W; x++) {
    const t0 = c.offset + x / W * c.dur, t1 = c.offset + (x + 1) / W * c.dur;
    const b0 = Math.floor(t0 * bps), b1 = Math.max(b0 + 1, Math.floor(t1 * bps));
    let mx = 0; for (let b = b0; b < b1 && b < peaks.length; b++) if (peaks[b] > mx) mx = peaks[b];
    const h = Math.min(H, Math.max(1, mx * gain * H * 0.95));
    g.fillRect(x, (H - h) / 2, 1, h);
  }
  const name = P.sources[c.srcId] ? P.sources[c.srcId].name : 'Aufnahme';
  lab.textContent = v.ready ? name : `${name} – Tonhöhe wird angepasst ${Math.round((v.progress || 0) * 100)} %`;
}
eng.onProgress = (key, f) => {
  if (st.view !== 'studio') return;
  const [srcId, shift] = key.split('|');
  for (const tr of P.tracks) if (String(tr.shift) === shift) for (const c of tr.clips) if (c.srcId === srcId) {
    if (f === 1) drawClip(tr, c);
    else { const el = $(`.clip[data-clip="${c.id}"] .cl`); if (el) el.textContent = `Tonhöhe wird angepasst ${Math.round(f * 100)} %`; }
  }
};
function positionPlayhead(pos) {
  const ph = $('#ph'); if (!ph) return;
  ph.style.transform = `translateX(${headW() + Math.max(0, pos || 0) * st.pps}px)`;
}
function findClip(id) { for (const tr of P.tracks) { const c = tr.clips.find(x => x.id === id); if (c) return { tr, c }; } return null; }
function snapT(t) {
  if (!st.snap) return Math.max(0, t);
  const s = spt(), beat = meter().beatT * s, pick = P.score.pickup * s;
  return Math.max(0, pick + Math.round((t - pick) / beat) * beat);
}
function renderClipBar() {
  const f = st.selClip && findClip(st.selClip), bar = $('#clipBar');
  bar.hidden = !f;
  if (!f) return;
  const src = P.sources[f.c.srcId];
  $('#cbName').textContent = `${src ? src.name : 'Aufnahme'} · ${fmtSec(f.c.start)} – ${fmtSec(f.c.start + f.c.dur)}`;
  $('#cbGain').value = f.c.gain == null ? 1 : f.c.gain;
  $('#cbFade').value = String(f.c.fadeIn || 0.01);
  const on = !!(src && src.fx), [bOn, bOff] = $$('#cbFx button');
  bOn.classList.toggle('on', on); bOff.classList.toggle('on', !on);
  bOff.disabled = on && !src.raw;
  bOff.title = bOff.disabled ? 'Das Original ist auf diesem Gerät nicht gespeichert' : 'Unbearbeitete Aufnahme';
  $('#cbFx').classList.toggle('busy', !!st.proc);
}
function updateTransportInfo() {
  const tr = armedTrack();
  $('#tInfo').innerHTML = tr ? `Aufnahme auf <b>${esc(tr.name)}</b>` : 'Keine Stimme zum Aufnehmen gewählt';
}
function countPlan(from) { return planCountIn({ m: meter(), s: spt(), pickup: P.score.pickup, from, bars: st.ciBars }); }
function posLabel(pos) {
  const m = meter(), s = spt(), pick = P.score.pickup * s, R = st.rec || st.cpv;
  if (R && pos < R.from - 1e-4) {
    if (pos < R.plan.start - 1e-4) return 'Bereit …';
    const b = R.plan.beats[beatIndex(R.plan, pos)];
    return b && b.n ? `Zählen ${b.n}` : 'Zählen';
  }
  pos = Math.max(0, pos);
  const rel = pos - pick, bar = Math.floor(rel / (m.barT * s) + 1e-9), beat = Math.floor(M.mod(rel + 1e-9, m.barT * s) / (m.beatT * s));
  return rel < -1e-9 ? 'Auftakt' : `${bar + 1} | ${beat + 1}`;
}
const barLabel = t => { const b = barNum(t / spt() + 1e-6); return b ? `Takt ${b}` : 'Auftakt'; };
function tracksForEngine(excludeId) {
  return P.tracks.filter(t => t.id !== excludeId).map(t => ({ id: t.id, vol: t.vol, pan: t.pan, mute: t.mute, solo: t.solo, shift: t.shift, tone: t.tone, clips: t.clips }));
}
function guideEvents(tr) {
  if (!st.guideOn || !tr || !tr.partId || !st.arr) return [];
  const p = st.arr.parts.find(x => x.id === tr.partId);
  return p ? partNoteEvents(p.flg.events, -2, 'brass', 0.7) : [];
}
// Bildschirm beim Aufnehmen anlassen (Handy liegt auf dem Notenständer)
async function wakeLock(on) {
  st.wantWake = on;
  try {
    if (on && !st.wake && navigator.wakeLock && !document.hidden) {
      const w = await navigator.wakeLock.request('screen');
      if (!st.wantWake || st.wake) { w.release(); return; }
      st.wake = w; w.addEventListener('release', () => { if (st.wake === w) st.wake = null; });
    } else if (!on && st.wake) { const w = st.wake; st.wake = null; await w.release(); }
  } catch (e) { /* nicht unterstützt oder abgelehnt */ }
}

// ---------- Klang: Pegel, Aufbereitung, Tipps ----------
// Pegelanzeige in dB: −48 dB = leer, 0 dB = voll (Zielbereich −20 … −6 dB ist im Hintergrund markiert)
const meterPct = v => clamp((20 * Math.log10(Math.max(1e-6, v)) + 48) / 48, 0, 1) * 100;
// Balken setzen: Farbverlauf immer über die ganze Skala (grün … gelb ab −6 dB … rot ab −3 dB)
function setMeter(el, v, over) {
  if (!el) return;
  const pc = meterPct(v);
  el.style.width = pc + '%'; el.style.backgroundSize = (pc > 0.5 ? 10000 / pc : 100) + '% 100%';
  el.classList.toggle('over', !!over);
}
const LVL_SHORT = { good: ['Pegel passt', 'ok'], hot: ['Pegel knapp an der Grenze', 'warn'], over: ['Zu laut – übersteuert', 'warn'], quiet: ['Pegel sehr leise', ''], narrow: ['Telefonqualität (Bluetooth)', 'warn'], none: ['Kein Signal gehört', 'warn'] };
const dropAudio = id => { S.deleteAudio(id).catch(() => {}); S.deleteAudio('raw:' + id).catch(() => {}); };
// Kurzfassung der Analyse, die bei der Aufnahme gespeichert wird
function anOf(s) {
  if (!s) return null;
  return { peak: Math.round(s.peakDb * 10) / 10, over: !!s.hardOver, bw: s.narrow ? s.bw : null, quiet: s.played >= 0.4 && s.peakDb < -30, gain: s.gainDb != null ? Math.round(s.gainDb * 10) / 10 : null };
}
function qualityNote(q, fx) {
  const tip = '<button type="button" class="link" data-st="tips">Tipps</button>';
  if (q && q.over) return `<small class="st-q warn">Zu laut aufgenommen${fx ? ' – repariert' : ''}. ${tip}</small>`;
  if (q && q.bw) return `<small class="st-q warn">Klingt nach Telefon (Bluetooth). ${tip}</small>`;
  if (q && q.quiet) return `<small class="st-q">Leise aufgenommen${fx ? ' – angeglichen' : ''}.</small>`;
  return fx ? '<small class="st-q ok">Klang natürlich aufbereitet</small>' : '';
}
// Ab welcher Stelle der Aufnahme gespielt wird (davor: Einzählen) – für die Analyse
function srcFrom(id, sr) { let m = Infinity; for (const t of P.tracks) for (const c of t.clips) if (c.srcId === id) m = Math.min(m, c.offset); return Math.round((m === Infinity ? 0 : m) * sr); }
// Aufnahme umschalten: natürlich aufbereitet ↔ Original
async function setSourceFx(id, on) {
  const s = P.sources[id], cur = eng.bank.get(id);
  if (!s || !cur || st.proc || st.rec) return;
  let raw = null;
  if (s.raw) { try { raw = await S.getAudio('raw:' + id); } catch (e) { raw = null; } }
  if (!on) {
    if (!raw) { toast('Das Original dieser Aufnahme ist auf diesem Gerät nicht gespeichert.'); return; }
    eng.addSource(id, raw.data, raw.sr);
    try { await S.putAudio(id, raw.data, raw.sr); } catch (e) { /* ignore */ }
    s.fx = null; s.an = anOf(eng.analyze(raw.data, raw.sr, srcFrom(id, raw.sr)));
  } else {
    if (!raw) {
      if (s.fx) return;
      raw = { data: cur.data, sr: cur.sr };
      try { await S.putAudio('raw:' + id, raw.data, raw.sr); s.raw = true; } catch (e) { s.raw = false; }
    }
    st.proc = { p: 0 }; renderClipBar(); toast('Klang wird aufbereitet …', 6000);
    let r = null;
    try { r = await eng.enhance(raw.data, raw.sr, { from: srcFrom(id, raw.sr) }); } catch (e) { r = null; }
    st.proc = null;
    if (!r) { renderClipBar(); toast('Aufbereitung hat nicht geklappt'); return; }
    eng.addSource(id, r.data, raw.sr);
    try { await S.putAudio(id, r.data, raw.sr); } catch (e) { /* ignore */ }
    s.fx = 'nat'; s.an = anOf(r.stats);
  }
  for (const t of P.tracks) if (t.shift && t.clips.some(c => c.srcId === id)) eng.whenReady(id, t.shift);
  dirty(); renderTimeline(); renderClipBar();
  toast(on ? 'Klang aufbereitet – zum Vergleich „Original“ antippen' : 'Original wiederhergestellt');
}
function tipsHtml(kind) {
  const dist = '<li><b>Mehr Abstand:</b> Das Mikrofon nicht direkt vor den Schalltrichter, sondern etwa 50 cm bis 1 m entfernt und etwas seitlich. Ein Flügelhorn ist direkt davor viel lauter, als ein Ansteck-Mikrofon für Sprache verträgt.</li>';
  const gain = '<li><b>Verstärkung am DJI-Empfänger herunterdrehen</b> (Rad auf −6 oder −12 dB). Über Bluetooth direkt am Handy gibt es dieses Rad nicht – dann hilft nur Abstand.</li>';
  const lim = '<li>Falls deine DJI-Mimo-App beim Mikrofon einen <b>automatischen Begrenzer</b> (Auto-Limiting) anbietet: einschalten. Er fängt plötzliche Spitzen ab.</li>';
  const bt = '<li><b>Für Musik den DJI-Empfänger nehmen:</b> Direkt per Bluetooth am Handy überträgt das Mikrofon nur in Telefonqualität – die Höhen fehlen, es klingt „wie aus dem Toaster“. Den Empfänger in den USB-C-Anschluss stecken und oben unter „Mikrofon (Eingang)“ auswählen.</li>';
  const nc = '<li><b>Rauschunterdrückung am Sender ausschalten.</b> Sie ist für Sprache gemacht und verfälscht Instrumente (dumpf, „wie unter Wasser“). Laut DJI-Anleitung schaltet einmal kurz Drücken der Ein-/Aus-Taste am Sender sie ein und aus.</li>';
  const room = '<li><b>Raum:</b> Nicht in Bad oder Flur spielen. Ein Zimmer mit Vorhängen, Sofa oder Teppich klingt wärmer. Den Hall setzt die App später dazu.</li>';
  const ears = '<li><b>Zum Anhören Kopfhörer:</b> Der kleine Handy-Lautsprecher klingt immer etwas blechern – auch bei einer guten Aufnahme.</li>';
  const quiet = '<li>Etwas näher ran oder die Verstärkung am Empfänger auf 0 bzw. +6 dB stellen.</li>';
  const list = kind === 'over' || kind === 'hot' ? [dist, gain, lim, nc] : kind === 'narrow' ? [bt, nc, dist] : kind === 'quiet' ? [quiet, nc] : [dist, gain, bt, nc, room, ears];
  return `<ul class="tips-list">${list.join('')}</ul>`;
}
function levelTipsDialog(q) {
  const kind = q ? (q.over ? 'over' : q.bw ? 'narrow' : q.quiet ? 'quiet' : null) : null;
  const t = { over: 'Übersteuert – was hilft', narrow: 'Telefonklang – was hilft', quiet: 'Zu leise – was hilft' }[kind] || 'Schöner Klang mit dem DJI Mic';
  const extra = kind ? '' : '<p class="small">Die App bereitet jede Aufnahme automatisch auf: übersteuerte Spitzen werden nachgebildet, Rumpeln und scharfe Höhen sanft gemildert, die Lautstärke angeglichen. Am meisten bringt aber eine saubere Aufnahme:</p>';
  return dialog({ title: t, html: extra + tipsHtml(kind) + '<p class="muted small">Zum Prüfen: „Mikrofon &amp; Ton“ → „Pegel prüfen“.</p>' });
}
// Pegel prüfen: 6 Sekunden die lauteste Stelle spielen, dann Urteil + Tipps
async function levelCheck() {
  if (st.rec || st.proc || st.calibrating) return;
  stopAll();
  const SEC = 6;
  const go = await dialog({
    title: 'Pegel prüfen',
    html: `<p>So siehst du, ob dein Flügelhorn sauber ankommt – ohne Übersteuern.</p>
      <ol><li>Mikrofon so anstecken bzw. hinlegen, wie du gleich aufnimmst.</li><li>„Start“ tippen und <b>die lauteste Stelle</b> deines Stücks spielen – so laut wie im Konzert, etwa ${SEC} Sekunden.</li></ol>`,
    actions: [{ label: 'Abbrechen', value: false }, { label: 'Start', value: true, primary: true }],
  });
  if (!go) return;
  const micWasOn = !!eng.mic;
  if (!await toggleMic(true)) return;
  st.calibrating = true; renderMicState();
  eng.startCapture();
  const played = await dialog({
    title: 'Jetzt spielen – so laut wie im Konzert',
    html: `<div class="meter lc-meter" aria-hidden="true"><div id="lcLvl"></div></div>
      <div class="lc-scale small muted"><span>leise</span><span style="left:73%">gut</span><span style="right:0">zu laut</span></div>
      <p class="lc-left"><b id="lcLeft">${SEC}</b> Sekunden</p>`,
    actions: [{ label: 'Abbrechen', value: false }],
    onOpen: (w, close) => {
      const t0 = performance.now(); let pk = 0, overT = -1e9;
      const tick = () => {
        if (!w.isConnected) return;
        const el = performance.now() - t0, lv = eng.level(); pk = Math.max(lv, pk * 0.9);
        if (lv > 0.97) overT = el;
        setMeter($('#lcLvl', w), pk, el - overT < 1200);
        $('#lcLeft', w).textContent = String(Math.max(0, Math.ceil(SEC - el / 1000)));
        if (el >= SEC * 1000) close(true); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  });
  const cap = await eng.stopCapture();
  st.calibrating = false;
  if (!micWasOn) eng.closeMic();
  if (!played || !cap) { renderMicState(); return; }
  const s = eng.analyze(cap.data, cap.sr, Math.round(cap.sr * 0.3)), v = levelVerdict(s);
  const key = v.key === 'none' || v.key === 'over' ? v.key : s.narrow ? 'narrow' : v.key;
  S.settings.set('lvl:' + inName(), { key, peak: Math.round(s.peakDb * 10) / 10, bw: s.narrow ? s.bw : null, t: Date.now() });
  renderMicState();
  const cls = { good: 'ok', quiet: '', hot: 'warn', over: 'bad', none: 'bad' }[v.key];
  const facts = v.key === 'none' ? '' : `<ul class="small lc-facts">
      <li>Lauteste Stelle: <b>${s.peakDb >= -0.1 ? '0 dB – am Anschlag' : s.peakDb.toFixed(1).replace('.', ',').replace('-', '−') + ' dB'}</b> <span class="muted">(Grenze 0 dB · ideal etwa −12 bis −6 dB)</span></li>
      <li>Übertragung: ${s.narrow ? `<b class="warn">nur bis ca. ${(s.bw / 1000).toFixed(0)} kHz – Telefonqualität</b>` : '<b>volle Bandbreite</b>'}</li></ul>`;
  const tipKind = v.key === 'over' || v.key === 'hot' ? 'over' : s.narrow ? 'narrow' : v.key === 'quiet' ? 'quiet' : v.key === 'none' ? 'x' : null;
  const again = await dialog({
    title: 'Ergebnis der Pegel-Prüfung',
    html: `<div class="lc-res ${cls}"><b>${esc(v.title)}</b><span>${esc(v.text)}</span></div>${facts}
      ${s.narrow && v.key !== 'none' ? `<div class="lc-res warn"><b>Klingt nach Telefon</b><span>Das Mikrofon kommt nur in Telefonqualität an – typisch für Bluetooth direkt am Handy.</span></div>` : ''}
      ${tipKind && tipKind !== 'x' ? tipsHtml(tipKind) : ''}`,
    actions: [{ label: 'Nochmal prüfen', value: true }, { label: 'Fertig', value: false, primary: true }],
  });
  if (again) levelCheck();
}

// ---------- Aufnahme-Bühne: bereit → bereitmachen → einzählen → Aufnahme → gespeichert ----------
function takeValid() { const t = st.lastTake; return !!t && P.tracks.some(tr => tr.id === t.trackId && tr.clips.some(c => c.id === t.clipId)); }
function nextTrack(fromId) {
  const i = P.tracks.findIndex(t => t.id === fromId);
  return [...P.tracks.slice(i + 1), ...P.tracks.slice(0, Math.max(0, i))].find(t => !t.clips.length) || null;
}
function stageState() {
  if (st.proc && st.proc.stage) return 'proc';
  const R = st.rec || st.cpv;
  if (R) {
    const pos = eng.pos();
    if (pos == null) return 'count';
    if (pos < R.plan.start - 1e-4) return R.prep > 0 ? 'prep' : R.plan.beats.length ? 'count' : 'rec';
    return pos < R.from - 1e-4 || !st.rec ? 'count' : 'rec';
  }
  if (st.playMode === 'studio') return 'play';
  if (st.lastTake && takeValid()) return 'review';
  return 'idle';
}
const ic = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
function stageHTML(state, tr) {
  if (state === 'idle') return `
    <div class="st-top"><span id="stStart"></span><span class="st-tempo">${P.score.num}/${P.score.den} · ♩ = ${P.score.tempo}</span></div>
    <div class="st-btns">
      <button type="button" class="sbtn" data-st="home" aria-label="Startpunkt an den Anfang setzen" title="An den Anfang">${ic('home')}</button>
      <button type="button" class="bigrec" data-st="rec"><span class="br-dot"></span><span class="br-t"><b>Aufnehmen</b><small>${tr ? esc(tr.name) : 'erst Stimme wählen'}</small></span></button>
      <button type="button" class="sbtn" data-st="play" aria-label="Alle Spuren ab dem Startpunkt anhören" title="Anhören">${ic('play')}</button>
    </div>
    <p class="st-hint">${esc(startHint())}</p>`;
  if (state === 'prep') return `
    <div class="st-prep">
      <div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rbg" cx="60" cy="60" r="52"/><circle class="rfg" id="stRing" cx="60" cy="60" r="52" pathLength="100"/></svg><b id="stNum"></b></div>
      <div class="st-msg"><b>Mach dich bereit</b><span>Instrument ansetzen – ${st.ciBars ? `gleich zählt die App ${barsWord(st.ciBars)} ein.` : 'gleich geht die Aufnahme los.'}</span></div>
    </div>
    <div class="st-act"><button type="button" class="btn light" data-st="cancel">Abbrechen</button></div>`;
  if (state === 'count') {
    const R = st.rec || st.cpv;
    return `
    <div class="st-count">
      <span class="st-lab">${st.cpv ? 'Probe – so wird eingezählt' : 'Einzählen'}</span>
      <b class="cnum" id="stNum"></b>
      <div class="cdots" id="stDots">${R.plan.beats.map((b, i) => `${i && b.inBar === 0 ? '<span class="bl"></span>' : ''}<i class="${b.inBar === 0 ? 'acc' : ''}"></i>`).join('')}</div>
    </div>
    <div class="st-act"><button type="button" class="btn light" data-st="cancel">${st.cpv ? 'Stopp' : 'Abbrechen'}</button></div>`;
  }
  if (state === 'rec') return `
    <div class="st-run"><span class="recdot"></span><b>Aufnahme läuft</b><span class="st-pos" id="stPos"></span><span class="st-time" id="stTime"></span></div>
    <div class="st-lvl"><div class="meter st-meter" aria-hidden="true"><div id="lvl2"></div></div><span class="st-warn" id="stWarn" hidden>Zu laut! Etwas mehr Abstand</span></div>
    <div class="st-act"><button type="button" class="bigstop" data-st="stop">${ic('stop')}<span>Stopp &amp; speichern</span></button></div>`;
  if (state === 'proc') return `
    <div class="st-prep st-proc"><span class="spin" aria-hidden="true"></span><div class="st-msg"><b>Klang wird aufbereitet …</b><span>Spitzen abfangen, Rumpeln und Schärfe mildern, Lautstärke angleichen</span></div></div>
    <div class="meter st-meter" aria-hidden="true"><div id="stProc"></div></div>`;
  if (state === 'play') return `
    <div class="st-run play">${ic('play')}<b>Wiedergabe</b><span class="st-pos" id="stPos"></span><span class="st-time" id="stTime"></span></div>
    <div class="st-act"><button type="button" class="bigstop alt" data-st="stop">${ic('stop')}<span>Stopp</span></button></div>`;
  const t = st.lastTake, ttr = P.tracks.find(x => x.id === t.trackId), nx = nextTrack(t.trackId);
  return `
    <div class="st-ok"><span class="okc">${ic('check')}</span><div><b>Aufnahme ${t.n} gespeichert</b><small>${esc(ttr ? ttr.name : '')} · ab ${esc(barLabel(t.from))} · ${fmtSec(t.dur)}</small>${qualityNote(t.q, t.fx)}</div></div>
    <div class="st-review">
      <button type="button" class="btn" data-st="listen">${ic('play')}Anhören</button>
      <button type="button" class="btn" data-st="retake">${ic('again')}Nochmal</button>
      ${nx ? `<button type="button" class="btn primary" data-st="next">${ic('next')}<span>Weiter: ${esc(nx.name)}</span></button>` : `<button type="button" class="btn primary" data-st="all">${ic('play')}Alles anhören</button>`}
    </div>
    <button type="button" class="link st-close" data-st="done">Behalten und Leiste schließen</button>`;
}
function renderStage(force) {
  const el = $('#stage'); if (!el || !P) return;
  const state = stageState(), tr = armedTrack();
  const key = [state, tr ? tr.id + tr.name : '', state === 'review' ? st.lastTake.clipId : '', st.prep, st.ciBars, st.ciVoice, P.score.tempo].join('|');
  if (!force && key === st.stageKey) return;
  st.stageKey = key; st.beatShown = -2;
  el.dataset.state = state;
  el.innerHTML = stageHTML(state, tr);
  $('#recCard').classList.toggle('busy', ['prep', 'count', 'rec'].includes(state) && !!st.rec);
  updateStage();
}
const setText = (sel, t) => { const e = $(sel); if (e && e.textContent !== t) e.textContent = t; };
function updateStage() {
  const el = $('#stage'); if (!el) return;
  const state = el.dataset.state, R = st.rec || st.cpv;
  const pos = eng.playing ? eng.pos() : st.playhead;
  if (state === 'idle') { setText('#stStart', `Start: ${barLabel(st.playhead)}`); return; }
  if (state === 'prep' && R) {
    const left = R.plan.start - pos, frac = clamp(left / Math.max(0.1, R.prep), 0, 1);
    setText('#stNum', String(Math.max(1, Math.ceil(left - 0.05))));
    const ring = $('#stRing'); if (ring) ring.style.strokeDashoffset = String(100 - frac * 100);
  } else if (state === 'count' && R) {
    const k = beatIndex(R.plan, pos);
    if (k === st.beatShown) return;
    st.beatShown = k;
    let n = null; for (let i = k; i >= 0; i--) if (R.plan.beats[i].n) { n = R.plan.beats[i].n; break; }
    const num = $('#stNum');
    if (num) { num.textContent = k < 0 ? '' : String(n || ''); num.classList.remove('hit'); void num.offsetWidth; if (k >= 0 && R.plan.beats[k].n) num.classList.add('hit'); }
    $$('#stDots i').forEach((d, i) => { d.classList.toggle('on', i === k); d.classList.toggle('past', i < k); });
  } else if (state === 'rec' && R) {
    const p = Math.max(pos, R.from);
    setText('#stPos', posLabel(p)); setText('#stTime', fmtSec(p - R.from));
    const w = $('#stWarn'), over = performance.now() - Math.max(st.overAt || 0, eng.cap ? eng.cap.overAt : 0) < 1800;
    if (w && w.hidden === over) w.hidden = !over;
  } else if (state === 'proc' && st.proc) {
    const b = $('#stProc'); if (b) b.style.width = Math.round(st.proc.p * 100) + '%';
  } else if (state === 'play') {
    setText('#stPos', posLabel(Math.max(0, pos))); setText('#stTime', fmtSec(pos));
  }
}
function stageAction(a) {
  const t = st.lastTake;
  if (a === 'rec') startRecording();
  else if (a === 'home') { st.lastTake = null; seek(0); }
  else if (a === 'play') studioPlay();
  else if (a === 'cancel') { if (st.rec) cancelRecording(); else stopAll(); }
  else if (a === 'stop') { if (st.rec) stopRecording(); else { const back = st.playFrom; stopAll(); seek(back); } }
  else if (a === 'listen' && t) { seek(t.from); studioPlay(); }
  else if (a === 'retake') retake();
  else if (a === 'next' && t) {
    const nx = nextTrack(t.trackId);
    st.lastTake = null;
    if (nx) { st.armed = P.ui.armed = nx.id; dirty(); toast(`Jetzt: ${nx.name} – drück „Aufnehmen“, wenn du bereit bist`); }
    seek(t.from); renderStudio();
  } else if (a === 'all') { st.lastTake = null; seek(0); studioPlay(); }
  else if (a === 'done') { st.lastTake = null; renderStage(true); }
  else if (a === 'tips' && t) levelTipsDialog(t.q);
}
async function studioPlay() {
  if (st.playMode === 'studio') { stopAll(); return; }
  stopAll();
  await soundReady();
  const end = Math.max(projectEnd(), scoreTotalT() * spt());
  if (st.playhead >= end - 0.05) seek(0);
  const from = st.playhead;
  const events = [...clickEvents(from, end, 0, st.metro), ...guideEvents(armedTrack()).filter(e => e.t + e.dur > from)];
  const missing = eng.play({ tracks: tracksForEngine(), fromPos: from, events });
  if (missing) toast('Einige Spuren werden noch bearbeitet und fehlen beim Abspielen.');
  st.playMode = 'studio'; st.playEnd = end + 0.5; st.playFrom = from; updatePlayButtons();
  renderStage(true);
}
// Einzählen zur Probe anhören (ohne Aufnahme)
async function countPreview() {
  if (st.rec) return;
  if (st.cpv) { stopAll(); return; }
  if (!st.ciBars) { toast('Einzählen ist ausgeschaltet – wähle „1 Takt“ oder „2 Takte“.'); return; }
  stopAll(); await soundReady();
  const voice = st.ciVoice && await eng.loadVoice(VOICE);
  const from = st.playhead, plan = countPlan(from);
  eng.play({ tracks: [], fromPos: from, preroll: plan.dur, events: countEvents(plan, voice, meter().beatT * spt()) });
  st.cpv = { from, plan, prep: 0 }; st.playMode = 'cpv'; st.playEnd = from + 0.25;
  renderStage(true);
}
async function startRecording() {
  if (st.rec) { stopRecording(); return; }
  if (st.proc) return;
  let tr = armedTrack();
  if (!tr) {
    if (P.tracks.length) {
      toast('Tippe zuerst oben auf die Stimme, die du einspielst.');
      const h = $('#recParts'); h.classList.remove('nudge'); void h.offsetWidth; h.classList.add('nudge'); return;
    }
    tr = addTrack('Flügelhorn'); st.armed = P.ui.armed = tr.id; renderStudio();
  }
  stopAll();
  st.lastTake = null;
  const micWasOn = !!eng.mic;
  wakeLock(true);
  const ok = await toggleMic(true); if (!ok) { wakeLock(false); return; }
  await eng.ensure();
  eng.setMaster(P.mix.master); eng.setReverb(P.mix.reverb);
  const voice = !!st.ciBars && st.ciVoice && await eng.loadVoice(VOICE);
  const m = meter(), s = spt(), from = st.playhead, plan = countPlan(from), prep = st.prep;
  const end = Math.max(projectEnd(), scoreTotalT() * s) + 600;
  const events = [...countEvents(plan, voice, m.beatT * s), ...clickEvents(from, end, 0, st.metro), ...guideEvents(tr).filter(e => e.t + e.dur > from)];
  eng.startCapture();
  eng.play({ tracks: tracksForEngine(tr.id), fromPos: from, preroll: prep + plan.dur, events });
  st.rec = { trackId: tr.id, from, T0: eng.T0, lat: latency(), micWasOn, plan, prep };
  st.playMode = 'studio'; st.playEnd = Infinity;
  $('#recbox').hidden = false;
  updatePlayButtons(); renderRecParts(); renderMicState(); renderStage(true);
  if (st.view === 'studio') {
    const r = $('#recCard').getBoundingClientRect(), top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toph')) || 60;
    if (r.top < top - 4 || r.top > window.innerHeight * 0.35) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - top - 8), behavior: 'smooth' });
  }
}
// Stopp: vor dem Einsatz = abbrechen, danach = speichern
function stopRecording() {
  if (!st.rec) return;
  const pos = eng.pos();
  if (pos == null || pos < st.rec.from + 0.05) cancelRecording(); else finishRecording();
}
async function endCapture(rec) {
  eng.stop(); st.playMode = null;
  const cap = await eng.stopCapture();
  if (!rec.micWasOn) eng.closeMic();
  $('#recbox').hidden = true;
  wakeLock(false);
  if (st.staffs.rec) st.staffs.rec.setCursor(null);
  updatePlayButtons(); renderMicState();
  return cap;
}
async function cancelRecording() {
  const rec = st.rec; if (!rec) return; st.rec = null;
  await endCapture(rec);
  seek(rec.from); renderRecParts(); renderStage(true);
  toast('Abgebrochen – nichts aufgenommen');
}
async function finishRecording() {
  try { await saveTake(); } finally { if (st.proc && st.proc.stage) { st.proc = null; renderStage(true); } }
}
async function saveTake() {
  const rec = st.rec; st.rec = null;
  const cap = await endCapture(rec);
  const back = () => { seek(rec.from); renderRecParts(); renderStage(true); };
  if (!cap || cap.data.length < cap.sr * 0.3) { toast('Aufnahme zu kurz'); back(); return; }
  const tr = P.tracks.find(t => t.id === rec.trackId); if (!tr) { back(); return; }
  const tl0 = rec.from + (cap.frame / cap.sr - rec.lat - rec.T0);
  const start = Math.max(rec.from, tl0), offset = start - tl0, dur = cap.data.length / cap.sr - offset;
  if (dur < 0.25) { toast('Aufnahme zu kurz'); back(); return; }
  const srcId = S.uid('a'), n = Object.values(P.sources).filter(x => x.track === tr.id).length + 1;
  // Klang aufbereiten: Spitzen abfangen, Rumpeln/Schärfe mildern, Lautstärke angleichen.
  // Das Original wird daneben gespeichert („Klang: Original“ in der Ausschnitt-Leiste).
  const from = Math.round(offset * cap.sr);
  let data = cap.data, stats = null, fx = null;
  if (st.fx) {
    st.proc = { p: 0, stage: true }; renderStage(true);
    try { const r = await eng.enhance(cap.data, cap.sr, { from }, p => { if (st.proc) st.proc.p = p; }); data = r.data; stats = r.stats; fx = 'nat'; } catch (e) { console.warn('Aufbereitung', e); }
  }
  if (!stats) { try { stats = eng.analyze(cap.data, cap.sr, from); } catch (e) { stats = null; } }
  const an = anOf(stats);
  P.sources[srcId] = { name: `${tr.name} – Aufnahme ${n}`, dur: data.length / cap.sr, sr: cap.sr, created: Date.now(), track: tr.id, fx, raw: !!fx, an };
  eng.addSource(srcId, data, cap.sr);
  try {
    await S.putAudio(srcId, data, cap.sr);
    if (fx) await S.putAudio('raw:' + srcId, cap.data, cap.sr).catch(() => { P.sources[srcId].raw = false; });
  } catch (e) { toast('Aufnahme nur im Speicher – Projekt als Datei sichern!'); }
  pushUndo();
  const before = tr.clips.map(c => ({ ...c }));
  trimOverlaps(tr, start, start + dur);
  const clip = { id: S.uid('c'), srcId, start, offset, dur, gain: 1, fadeIn: 0.01, fadeOut: 0.02 };
  tr.clips.push(clip); st.selClip = null;
  st.lastTake = { trackId: tr.id, clipId: clip.id, srcId, from: rec.from, before, n, dur, undoLen: st.undo.length, q: an, fx };
  st.proc = null;
  if (an && (an.over || an.bw)) S.settings.set('lvl:' + inName(), { key: an.over ? 'over' : 'narrow', peak: an.peak, bw: an.bw, t: Date.now() });
  dirty(); renderTimeline(); renderClipBar();
  if (tr.shift) eng.whenReady(srcId, tr.shift);
  back();
}
// „Nochmal“: letzte Aufnahme verwerfen (vorherige Ausschnitte zurück) und gleich neu aufnehmen
function retake() {
  const t = st.lastTake; if (!t || !takeValid()) return;
  const tr = P.tracks.find(x => x.id === t.trackId);
  tr.clips = t.before.map(c => ({ ...c }));
  if (st.undo.length === t.undoLen) st.undo.pop();
  delete P.sources[t.srcId]; eng.removeSource(t.srcId); dropAudio(t.srcId);
  st.lastTake = null; st.selClip = null; st.armed = P.ui.armed = tr.id;
  dirty(); renderTimeline(); renderClipBar(); renderRecParts();
  seek(t.from);
  startRecording();
}
function trimOverlaps(tr, a, b) {
  const out = [];
  for (const c of tr.clips) {
    const ce = c.start + c.dur;
    if (ce <= a || c.start >= b) { out.push(c); continue; }
    if (c.start < a) out.push({ ...c, dur: a - c.start });
    if (ce > b) { const cut = b - c.start; out.push({ ...c, id: S.uid('c'), start: b, offset: c.offset + cut, dur: ce - b }); }
  }
  tr.clips = out;
}
function addTrack(name, partId) {
  const pt = partId && st.arr ? st.arr.parts.find(p => p.id === partId) : null;
  const tr = pt ? trackForPart(pt) : { id: S.uid('t'), name: name || `Spur ${P.tracks.length + 1}`, color: '#7a8a80', partId: null, vol: 0.8, pan: 0, mute: false, solo: false, shift: 0, tone: 'neutral', clips: [] };
  P.tracks.push(tr); dirty();
  return tr;
}
async function trackMenu(tr) {
  const partOpts = '<option value="">– keine –</option>' + (st.arr ? st.arr.parts.map(p => `<option value="${p.id}"${p.id === tr.partId ? ' selected' : ''}>${esc(p.label)} (${esc(A.ROLES[p.role])})</option>`).join('') : '');
  const shifts = [[-24, '2 Oktaven tiefer (Tuba)'], [-12, '1 Oktave tiefer (Tenorhorn, Posaune …)'], [-7, 'Quinte tiefer'], [-5, 'Quarte tiefer'], [0, 'Originallage'], [5, 'Quarte höher'], [7, 'Quinte höher'], [12, '1 Oktave höher (Klarinette)']];
  if (!shifts.some(([v]) => v === tr.shift)) shifts.push([tr.shift, `${tr.shift} Halbtöne`]);
  const res = await dialog({
    title: 'Spur bearbeiten',
    html: `<label class="fld">Name<input id="tmName" value="${esc(tr.name)}" maxlength="60"></label>
      <label class="fld">Stimme (Noten beim Aufnehmen)<select id="tmPart">${partOpts}</select></label>
      <label class="fld">Tonhöhe der Aufnahme<select id="tmShift">${shifts.map(([v, l]) => `<option value="${v}"${v === tr.shift ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="fld">Klang<select id="tmTone">${Object.entries(TONES).map(([k, v]) => `<option value="${k}"${k === tr.tone ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label class="fld">Panorama (links – rechts)<input type="range" id="tmPan" min="-1" max="1" step="0.05" value="${tr.pan}"></label>`,
    actions: [{ label: 'Spur löschen', value: 'del', danger: true }, { label: 'Abbrechen', value: null }, { label: 'Übernehmen', primary: true, value: w => ({ name: $('#tmName', w).value.trim() || tr.name, part: $('#tmPart', w).value || null, shift: +$('#tmShift', w).value, tone: $('#tmTone', w).value, pan: +$('#tmPan', w).value }) }],
    onOpen: w => $('#tmPart', w).addEventListener('change', e => {
      const p = st.arr && st.arr.parts.find(x => x.id === e.target.value);
      if (p) { $('#tmShift', w).value = String(p.flg.shift); if (![...$('#tmShift', w).options].some(o => o.value === String(p.flg.shift))) $('#tmShift', w).insertAdjacentHTML('beforeend', `<option value="${p.flg.shift}" selected>${p.flg.shift} HT</option>`); $('#tmTone', w).value = A.INSTR[p.inst].tone; $('#tmName', w).value = p.label; }
    }),
  });
  if (!res) return;
  if (res === 'del') {
    if (tr.clips.length && !await confirmDlg('Spur löschen?', `„${tr.name}“ mit ${tr.clips.length} Ausschnitt(en) löschen? Die Aufnahmen bleiben im Aufnahmen-Pool.`, 'Löschen', true)) return;
    pushUndo(); P.tracks = P.tracks.filter(t => t !== tr); if (st.armed === tr.id) st.armed = P.ui.armed = null;
  } else {
    pushUndo();
    const p = res.part && st.arr ? st.arr.parts.find(x => x.id === res.part) : null;
    Object.assign(tr, { name: res.name, partId: res.part, shift: res.shift, tone: res.tone, pan: res.pan });
    if (p) tr.color = COLORS[p.inst];
    for (const c of tr.clips) if (tr.shift) eng.whenReady(c.srcId, tr.shift);
  }
  dirty(); renderStudio();
}
async function importAudio(files) {
  let tr = armedTrack() || (st.selClip && findClip(st.selClip) ? findClip(st.selClip).tr : null);
  if (!tr) tr = addTrack('Import');
  for (const f of files) {
    try {
      const { data, sr } = await eng.decodeFile(await f.arrayBuffer());
      const srcId = S.uid('a');
      P.sources[srcId] = { name: f.name.replace(/\.[^.]+$/, ''), dur: data.length / sr, sr, created: Date.now(), track: tr.id };
      eng.addSource(srcId, data, sr);
      try { await S.putAudio(srcId, data, sr); } catch (e) { /* ignore */ }
      pushUndo();
      tr.clips.push({ id: S.uid('c'), srcId, start: st.playhead, offset: 0, dur: data.length / sr, gain: 1, fadeIn: 0.01, fadeOut: 0.02 });
      if (tr.shift) eng.whenReady(srcId, tr.shift);
    } catch (e) { toast(`„${f.name}“ konnte nicht gelesen werden`); }
  }
  dirty(); renderTimeline();
}
async function poolDialog() {
  const ids = Object.keys(P.sources);
  const used = id => P.tracks.reduce((n, t) => n + t.clips.filter(c => c.srcId === id).length, 0);
  const html = ids.length ? `<div class="pool">${ids.map(id => { const s = P.sources[id]; return `<div class="pi" data-src="${id}"><div><b>${esc(s.name)}</b><small>${fmtSec(s.dur)} · ${used(id)}× verwendet · ${dateDE(s.created)}${s.fx ? ' · Klang aufbereitet' : ''}</small></div><span><button class="btn sm" data-pool="play">Anhören</button><button class="btn sm" data-pool="ins">Einfügen</button><button class="btn sm ghost" data-pool="del" aria-label="Löschen">×</button></span></div>`; }).join('')}</div><p class="muted">„Einfügen“ setzt die Aufnahme an der Abspielposition auf die Aufnahmespur.</p>` : '<p class="muted">Noch keine Aufnahmen.</p>';
  await dialog({
    title: 'Aufnahmen-Pool', html, wide: true, actions: [{ label: 'Schließen', value: true, primary: true }],
    onOpen: (w, close) => w.addEventListener('click', async e => {
      const b = e.target.closest('[data-pool]'); if (!b) return;
      const id = b.closest('[data-src]').dataset.src, s = P.sources[id];
      if (b.dataset.pool === 'play') {
        stopAll(); await soundReady();
        eng.play({ tracks: [{ id: 'pv', vol: 1, pan: 0, shift: 0, tone: 'neutral', clips: [{ srcId: id, start: 0, offset: 0, dur: s.dur }] }], fromPos: 0 });
        st.playMode = 'pool'; st.playEnd = s.dur;
      } else if (b.dataset.pool === 'ins') {
        let tr = armedTrack(); if (!tr) tr = addTrack('Spur');
        pushUndo(); tr.clips.push({ id: S.uid('c'), srcId: id, start: st.playhead, offset: 0, dur: s.dur, gain: 1, fadeIn: 0.01, fadeOut: 0.02 });
        if (tr.shift) eng.whenReady(id, tr.shift);
        dirty(); renderTimeline(); toast('Eingefügt auf ' + tr.name);
      } else if (b.dataset.pool === 'del') {
        const u = used(id);
        if (u && !await confirmDlg('Aufnahme löschen?', `Die Aufnahme wird ${u}× verwendet. Alle Ausschnitte davon werden entfernt.`, 'Löschen', true)) return;
        pushUndo();
        P.tracks.forEach(t => { t.clips = t.clips.filter(c => c.srcId !== id); });
        delete P.sources[id]; eng.removeSource(id); dropAudio(id);
        dirty(); renderTimeline(); close(true); poolDialog();
      }
    }),
  });
  if (st.playMode === 'pool') stopAll();
}
function clipAction(act) {
  const f = st.selClip && findClip(st.selClip); if (!f) return;
  const { tr, c } = f;
  if (act === 'split') {
    const t = st.playhead;
    if (t <= c.start + 0.02 || t >= c.start + c.dur - 0.02) return toast('Abspielposition liegt nicht im Ausschnitt');
    pushUndo();
    const cut = t - c.start;
    tr.clips.push({ ...c, id: S.uid('c'), start: t, offset: c.offset + cut, dur: c.dur - cut });
    c.dur = cut;
  } else if (act === 'dup') {
    pushUndo();
    const n = { ...c, id: S.uid('c'), start: c.start + c.dur };
    trimOverlaps(tr, n.start, n.start + n.dur); tr.clips.push(n); st.selClip = n.id;
  } else if (act === 'del') {
    pushUndo(); tr.clips = tr.clips.filter(x => x !== c); st.selClip = null;
  } else if (act === 'nudgeL' || act === 'nudgeR') {
    pushUndo(); c.start = Math.max(0, c.start + (act === 'nudgeR' ? 0.01 : -0.01));
  } else if (act === 'copyTo') { copyClipTo(tr, c); return; }
  dirty(); renderTimeline(); renderClipBar();
}
async function copyClipTo(tr, c) {
  const opts = P.tracks.map(t => `<option value="${t.id}"${t === tr ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  const res = await dialog({
    title: 'Ausschnitt kopieren', html: `<label class="fld">Auf Spur<select id="cpT">${opts}</select></label><label class="fld">Ab Takt<input id="cpBar" type="number" inputmode="numeric" min="1" value="${barNum(c.start / spt()) || 1}"></label><p class="muted">Praktisch für Wiederholungen: gleiche Stelle später noch einmal verwenden.</p>`,
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Kopieren', primary: true, value: w => ({ t: $('#cpT', w).value, bar: +$('#cpBar', w).value }) }],
  });
  if (!res) return;
  const dest = P.tracks.find(t => t.id === res.t); if (!dest) return;
  const s = spt(), m = meter();
  const barStart = P.score.pickup * s + Math.max(0, res.bar - 1) * m.barT * s;
  const inBar = c.start - (P.score.pickup * s + Math.max(0, barNum(c.start / s) - 1) * m.barT * s);
  pushUndo();
  const n = { ...c, id: S.uid('c'), start: Math.max(0, barStart + (barNum(c.start / s) ? inBar : 0)) };
  trimOverlaps(dest, n.start, n.start + n.dur); dest.clips.push(n);
  if (dest.shift) eng.whenReady(n.srcId, dest.shift);
  st.selClip = n.id; dirty(); renderTimeline(); renderClipBar();
}

// Zeitleiste: Ziehen, Trimmen, Positionieren
let drag = null;
function bindTimeline() {
  const tl = $('#tl');
  tl.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const clipEl = e.target.closest('.clip');
    if (clipEl) {
      const f = findClip(clipEl.dataset.clip); if (!f) return;
      if (st.selClip !== f.c.id) { st.selClip = f.c.id; $$('.clip.sel').forEach(x => x.classList.remove('sel')); clipEl.classList.add('sel'); renderClipBar(); }
      drag = { kind: e.target.classList.contains('hl') ? 'l' : e.target.classList.contains('hr') ? 'r' : 'move', ...f, x0: e.clientX, y0: e.clientY, orig: { ...f.c }, moved: false, el: clipEl, target: f.tr.id };
      clipEl.setPointerCapture(e.pointerId); e.preventDefault(); return;
    }
    const ruler = e.target.closest('.ruler');
    const lane = e.target.closest('.lane');
    if (ruler || lane) {
      const rect = (ruler || lane).getBoundingClientRect();
      const t = (e.clientX - rect.left) / st.pps;
      if (lane && st.selClip) { st.selClip = null; $$('.clip.sel').forEach(x => x.classList.remove('sel')); renderClipBar(); }
      if (!st.rec) seek(snapT(t));
      if (ruler) { drag = { kind: 'seek', rect }; ruler.setPointerCapture(e.pointerId); }
    }
  });
  tl.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.kind === 'seek') { if (!st.rec) seek(snapT((e.clientX - drag.rect.left) / st.pps)); return; }
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < 5 && Math.abs(e.clientY - drag.y0) < 5) return;
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    const dx = (e.clientX - drag.x0) / st.pps, c = drag.c, o = drag.orig;
    if (drag.kind === 'move') {
      c.start = snapT(o.start + dx);
      const row = $$('#tl .tl-row[data-track]').find(r => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY < b.bottom; });
      if (row) { drag.target = row.dataset.track; $$('#tl .tl-row').forEach(r => r.classList.toggle('droptarget', r === row && row.dataset.track !== drag.tr.id)); }
    } else if (drag.kind === 'l') {
      const ns = clamp(snapT(o.start + dx), o.start - o.offset, o.start + o.dur - 0.05), d = ns - o.start;
      c.start = ns; c.offset = o.offset + d; c.dur = o.dur - d;
    } else {
      const src = eng.bank.get(c.srcId), srcDur = src ? src.data.length / src.sr : o.offset + o.dur;
      const ne = clamp(snapT(o.start + o.dur + dx), o.start + 0.05, o.start - o.offset + srcDur);
      c.dur = ne - o.start;
    }
    drag.el.style.left = c.start * st.pps + 'px'; drag.el.style.width = Math.max(4, c.dur * st.pps) + 'px';
    if (drag.kind !== 'move' && !drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) { drawClip(drag.tr, drag.c); drag.raf = 0; } });
  });
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'seek') return;
    if (d.moved) {
      if (d.kind === 'move' && d.target !== d.tr.id) {
        const dest = P.tracks.find(t => t.id === d.target);
        if (dest) { d.tr.clips = d.tr.clips.filter(x => x !== d.c); dest.clips.push(d.c); if (dest.shift) eng.whenReady(d.c.srcId, dest.shift); }
      }
      dirty(); renderTimeline(); renderClipBar();
    }
  };
  tl.addEventListener('pointerup', end); tl.addEventListener('pointercancel', end);
  tl.addEventListener('click', e => {
    const b = e.target.closest('[data-ta]'); if (!b) return;
    const row = b.closest('[data-track]'), tr = row && P.tracks.find(t => t.id === row.dataset.track);
    const a = b.dataset.ta;
    if (a === 'add') { pushUndo(); const t = addTrack(); if (!st.armed) st.armed = P.ui.armed = t.id; renderStudio(); return; }
    if (!tr) return;
    if (a === 'arm') { st.armed = P.ui.armed = st.armed === tr.id ? null : tr.id; dirty(); renderStudio(); }
    else if (a === 'mute' || a === 'solo') { tr[a] = !tr[a]; b.classList.toggle('on', tr[a]); dirty(); if (st.playMode === 'studio') { stopAll(); studioPlay(); } }
    else if (a === 'menu') trackMenu(tr);
  });
  tl.addEventListener('input', e => {
    if (e.target.dataset.ta !== 'vol') return;
    const tr = P.tracks.find(t => t.id === e.target.closest('[data-track]').dataset.track);
    tr.vol = +e.target.value; eng.setTrackLive(tr.id, tr.vol); dirty();
  });
}
function seek(t) {
  st.playhead = Math.max(0, t);
  if (st.playMode === 'studio') { stopAll(); studioPlay(); }
  positionPlayhead(st.playhead);
  $('#tTime').textContent = posLabel(st.playhead); $('#tSec').textContent = fmtSec(st.playhead);
  showStartInNotes();
}
async function exportMix(stems) {
  if (!P.tracks.some(t => t.clips.length)) return toast('Noch keine Aufnahmen');
  const end = projectEnd();
  toast(stems ? 'Einzelspuren werden erstellt …' : 'Mix wird erstellt …', 8000);
  try {
    const name = (P.name || 'Mix').replace(/[\\/:*?"<>|]/g, '');
    if (!stems) {
      const buf = await eng.renderMix({ tracks: tracksForEngine(), to: end, reverb: P.mix.reverb, master: P.mix.master });
      await saveFile(encodeWav([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate), name + '.wav');
    } else {
      const files = [];
      for (const t of P.tracks) {
        if (!t.clips.length) continue;
        const buf = await eng.renderMix({ tracks: [{ ...tracksForEngine().find(x => x.id === t.id), mute: false, solo: false, pan: 0 }], to: end, reverb: 0, master: 0.9, tail: 0.3 });
        files.push({ name: `${t.name.replace(/[\\/:*?"<>|]/g, '')}.wav`, data: encodeWav([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate) });
      }
      await saveFile(await S.makeZip(files), name + ' – Einzelspuren.zip');
    }
  } catch (e) { dialog({ title: 'Export fehlgeschlagen', html: `<p>${esc(e.message || e)}</p>` }); }
}

// ---------- Projekte ----------
async function renderProjekte() {
  let list = [];
  try { list = st.idb ? await S.listProjects() : [P]; } catch (e) { list = [P]; }
  $('#projList').innerHTML = list.map(p => `<div class="prj${p.id === P.id ? ' cur' : ''}" data-pid="${p.id}">
    <div><b>${esc(p.name)}</b><small>${dateDE(p.updated || p.created)} · ${(p.tracks || []).length} Spuren · ${Object.keys(p.sources || {}).length} Aufnahmen</small></div>
    <span>${p.id === P.id ? '<em>geöffnet</em>' : '<button class="btn sm" data-pj="open">Öffnen</button>'}<button class="btn sm" data-pj="export">Sichern</button><button class="btn sm ghost" data-pj="del" aria-label="Projekt löschen">×</button></span></div>`).join('');
  $('#artHelp').hidden = !st.caps.inArtifact; $('#appHelp').hidden = st.caps.inArtifact;
  const r = fRange(); $('#sLo').innerHTML = rangeOptions(r[0]); $('#sHi').innerHTML = rangeOptions(r[1]);
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { $('#storeInfo').textContent = `Belegt: ${(e.usage / 1048576).toFixed(0)} MB von ca. ${(e.quota / 1048576 / 1024).toFixed(1)} GB`; }).catch(() => {});
}
async function exportProject(p) {
  const files = [{ name: 'project.json', data: JSON.stringify(p) }];
  for (const id of Object.keys(p.sources || {})) {
    let a = eng.bank.get(id);
    if (!a) { try { a = await S.getAudio(id); } catch (e) { a = null; } }
    if (a) files.push({ name: `audio/${id}.wav`, data: encodeWav([a.data], a.sr) });
  }
  await saveFile(await S.makeZip(files), `${(p.name || 'Projekt').replace(/[\\/:*?"<>|]/g, '')}.blaskapelle.zip`);
}
async function importProject(file) {
  try {
    const z = await S.readZip(await file.arrayBuffer());
    if (!z['project.json']) throw new Error('Keine Projektdatei von Blaskapelle Studio');
    const p = JSON.parse(new TextDecoder().decode(z['project.json']));
    const map = {};
    for (const id of Object.keys(p.sources || {})) {
      const w = z[`audio/${id}.wav`]; if (!w) continue;
      const a = S.parseWav(w); if (!a) continue;
      const nid = S.uid('a'); map[id] = nid;
      eng.addSource(nid, a.data, a.sr);
      try { await S.putAudio(nid, a.data, a.sr); } catch (e) { /* ignore */ }
    }
    p.sources = Object.fromEntries(Object.entries(p.sources || {}).filter(([id]) => map[id]).map(([id, s]) => [map[id], { ...s, raw: false }]));
    p.tracks.forEach(t => { t.clips = t.clips.filter(c => map[c.srcId]).map(c => ({ ...c, srcId: map[c.srcId] })); });
    p.id = S.uid('pr'); p.updated = Date.now();
    await saveNow(p); await openProject(p);
    toast('Projekt geladen'); location.hash = '#studio';
  } catch (e) { dialog({ title: 'Projekt nicht lesbar', html: `<p>${esc(e.message || e)}</p>` }); }
}

// ---------- Hauptschleife ----------
function loop() {
  requestAnimationFrame(loop);
  st.frame++;
  if (eng.playing) {
    const pos = eng.pos();
    if (st.playMode === 'studio') {
      const R = st.rec, shown = R ? Math.max(pos, R.from) : Math.max(0, pos);
      if (!R || pos >= R.from) st.playhead = Math.max(0, pos);
      positionPlayhead(shown);
      if (st.frame % 3 === 0) { $('#tTime').textContent = posLabel(pos); $('#tSec').textContent = fmtSec(shown); }
      const tl = $('#tl');
      if (tl && st.view === 'studio') {
        const x = headW() + shown * st.pps;
        if (x > tl.scrollLeft + tl.clientWidth - 40) tl.scrollLeft = x - headW() - 60;
        if (R) {
          const rb = $('#recbox'), row = $(`#tl .tl-row[data-track="${R.trackId}"]`);
          if (rb && row) { rb.style.top = row.offsetTop + 'px'; rb.style.height = row.offsetHeight + 'px'; rb.style.left = headW() + R.from * st.pps + 'px'; rb.style.width = Math.max(0, pos - R.from) * st.pps + 'px'; }
        }
      }
      if (st.staffs.rec) st.staffs.rec.setCursor(shown / spt() + 1e-6, $('#recStaff'));
      if (!R && pos > st.playEnd) { const back = st.playFrom; stopAll(); seek(back); }
    } else if (st.playMode === 'cpv') {
      if (pos > st.playEnd) stopAll();
    } else if (st.playMode) {
      const tick = pos / spt();
      const sf = st.playMode === 'mel' ? st.staffs.mel : st.playMode === 'pool' ? null : st.staffs.part;
      if (sf) sf.setCursor(pos >= 0 ? tick : null, null);
      if (pos > st.playEnd) stopAll();
    }
  }
  if (st.view === 'studio' && P) { renderStage(); updateStage(); }
  if (st.view === 'studio' && eng.mic && st.frame % 2 === 0) {
    const raw = eng.level(); st.lvl = Math.max(raw, (st.lvl || 0) * 0.86);
    if (raw > 0.97) st.overAt = performance.now();
    const over = performance.now() - st.overAt < 1500;
    for (const el of [$('#lvl'), $('#lvl2')]) setMeter(el, st.lvl, over);
    if (st.frame % 6 === 0) {
      const p = eng.pitch(), tu = $('#tuner');
      if (p) {
        const mm = 69 + 12 * Math.log2(p.freq / 440) + 2, n = Math.round(mm), cents = Math.round((mm - n) * 100);
        tu.innerHTML = `<b>${esc(M.deName(M.spellMidi(n, P.score.keyFifths)))}</b> <span class="${Math.abs(cents) <= 8 ? 'ok' : ''}">${cents > 0 ? '+' : ''}${cents} ct</span>`;
      } else if (st.frame % 30 === 0) tu.innerHTML = '<b>–</b> <span>Stimmgerät</span>';
    }
  }
}

// ---------- Verdrahtung ----------
function bind() {
  window.addEventListener('hashchange', route);
  $('#aPreset').innerHTML = Object.entries(A.PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
  $('#aStyle').innerHTML = Object.entries(A.STYLES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const setTop = () => document.documentElement.style.setProperty('--toph', $('header.top').offsetHeight + 'px');
  setTop(); window.addEventListener('resize', setTop);
  $('#projName').addEventListener('change', e => { P.name = e.target.value.trim() || 'Unbenannt'; dirty(); });
  // Noten
  $('#nTitle').addEventListener('change', e => { P.score.title = e.target.value; renderResearch(); dirty(); });
  $('#nComposer').addEventListener('change', e => { P.score.composer = e.target.value.trim(); renderResearch(); dirty(); });
  $('#ocrKind').addEventListener('change', e => { st.ocrKind = e.target.value; renderOcr(); });
  $('#extraList').addEventListener('click', e => {
    const b = e.target.closest('[data-xact]'); if (!b) return;
    const id = b.closest('[data-x]').dataset.x;
    if (b.dataset.xact === 'del') confirmDlg('Eingelesene Stimme entfernen?', 'Die Stimme wird danach wieder automatisch erzeugt.', 'Entfernen', true).then(ok => ok && removeExtra(id));
    else if (b.dataset.xact === 'text') editExtraText(id);
    else { const pt = P.arr.parts.find(p => p.given === id); if (pt) { st.partView = pt.id; location.hash = '#stimmen'; setTimeout(() => $('#partView').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); } }
  });
  $('#nKey').addEventListener('change', e => changeKey(+e.target.value));
  $('#nMode').addEventListener('change', e => { pushUndo(); P.score.mode = e.target.value; P.arr.chordOverrides = {}; fillKeySelect(); afterScoreEdit(); });
  $('#nTime').addEventListener('change', e => { pushUndo(); const [a, b] = e.target.value.split('/').map(Number); P.score.num = a; P.score.den = b; if (P.score.pickup >= meter().barT) P.score.pickup = 0; P.arr.chordOverrides = {}; fillPickupSelect(); afterScoreEdit(); });
  $('#nTempo').addEventListener('change', e => { P.score.tempo = clamp(+e.target.value || 100, 30, 260); e.target.value = P.score.tempo; dirty(); });
  $('#nPickup').addEventListener('change', e => { pushUndo(); P.score.pickup = +e.target.value; P.arr.chordOverrides = {}; afterScoreEdit(); });
  $('#nChords').addEventListener('change', drawMelody);
  $('#nText').addEventListener('input', onTextInput);
  $('#nText').addEventListener('focus', () => { textUndo = false; });
  $('#editBar').addEventListener('click', e => { const b = e.target.closest('[data-ed]'); if (b) editNote(b.dataset.ed); });
  $('#nPlay').addEventListener('click', () => playPreview('mel'));
  for (const id of ['#ocrFile', '#ocrCam']) $(id).addEventListener('change', e => { addOcrFiles([...e.target.files]); e.target.value = ''; });
  $('#ocrThumbs').addEventListener('click', e => {
    const d = e.target.closest('[data-ocrdel]'), m = e.target.closest('[data-ocrmv]');
    if (d) st.ocrImages.splice(+d.dataset.ocrdel, 1);
    else if (m) { const i = +m.dataset.ocrmv; [st.ocrImages[i - 1], st.ocrImages[i]] = [st.ocrImages[i], st.ocrImages[i - 1]]; }
    else return;
    renderOcr();
  });
  $('#ocrRun').addEventListener('click', runOcr);
  $('#xmlFile').addEventListener('change', e => { if (e.target.files[0]) importXmlFile(e.target.files[0]); e.target.value = ''; });
  $('#nHelp').addEventListener('click', () => dialog({ title: 'Noten eintippen', wide: true, html: $('#helpText').innerHTML }));
  // Stimmen
  $('#aPreset').addEventListener('change', async e => {
    const ok = await confirmDlg('Besetzung wechseln?', `Die Stimmenliste wird durch „${A.PRESETS[e.target.value].name}“ ersetzt. Vorhandene Studio-Spuren bleiben erhalten.`, 'Wechseln');
    if (!ok) { e.target.value = P.arr.preset; return; }
    pushUndo(); applyPreset(e.target.value); recalc(); renderStimmen(); dirty();
  });
  $('#aStyle').addEventListener('change', e => { pushUndo(); P.arr.style = e.target.value; recalc(); renderStimmen(); dirty(); });
  $('#aRate').addEventListener('change', e => { pushUndo(); P.arr.chordRate = e.target.value; P.arr.chordOverrides = {}; recalc(); renderStimmen(); dirty(); });
  const rangeChange = (lo, hi) => { if (hi - lo < 12) return toast('Bitte mindestens eine Oktave Umfang wählen'); S.settings.set('fRange', [lo, hi]); recalc(); renderView(st.view); };
  $('#aLo').addEventListener('change', e => rangeChange(+e.target.value, fRange()[1]));
  $('#aHi').addEventListener('change', e => rangeChange(fRange()[0], +e.target.value));
  $('#sLo').addEventListener('change', e => rangeChange(+e.target.value, fRange()[1]));
  $('#sHi').addEventListener('change', e => rangeChange(fRange()[0], +e.target.value));
  $('#chordRow').addEventListener('change', e => { const s = e.target.dataset.seg; if (s == null) return; pushUndo(); P.arr.chordOverrides = { ...(P.arr.chordOverrides || {}), [s]: e.target.value }; recalc(); renderStimmen(); dirty(); });
  $('#chordAuto').addEventListener('click', () => { pushUndo(); P.arr.chordOverrides = {}; recalc(); renderStimmen(); dirty(); });
  $('#partList').addEventListener('change', e => {
    const row = e.target.closest('[data-id]'), pt = P.arr.parts.find(p => p.id === row.dataset.id), k = e.target.dataset.k;
    pushUndo();
    if (k === 'on') pt.on = e.target.checked; else pt[k] = e.target.value;
    if (k === 'inst' && pt.given) delete pt.given;
    recalc(); renderStimmen(); dirty();
  });
  $('#partList').addEventListener('click', e => {
    const b = e.target.closest('[data-pact]'); if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.pact === 'view') { st.partView = id; renderPartView(); $('#partView').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else { pushUndo(); P.arr.parts = P.arr.parts.filter(p => p.id !== id); recalc(); renderStimmen(); dirty(); }
  });
  $('#partAdd').addEventListener('click', () => { pushUndo(); P.arr.parts.push({ id: S.uid('p'), inst: 'posaune', role: 'pad1', on: true }); recalc(); renderStimmen(); dirty(); });
  $('#partChips').addEventListener('click', e => { const b = e.target.closest('[data-part]'); if (b) { st.partView = b.dataset.part; if (st.playMode === 'part') stopAll(); renderPartView(); } });
  $('#partMode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) { st.partMode = b.dataset.mode; renderPartView(); } });
  $('#aPlayBand').addEventListener('click', () => playPreview('band'));
  $('#aPlayPart').addEventListener('click', () => playPreview('part'));
  $('#aTracks').addEventListener('click', syncTracksFromParts);
  $('#aXmlOrig').addEventListener('click', () => exportArrangement('orig'));
  $('#aXmlFlg').addEventListener('click', () => exportArrangement('flg'));
  // Studio
  bindTimeline();
  $('#inDev').addEventListener('change', async e => { S.settings.set('deviceId', e.target.value); if (eng.mic) { eng.closeMic(); await toggleMic(true); } renderMicState(); });
  $('#micBtn').addEventListener('click', () => toggleMic());
  $('#latBtn').addEventListener('click', editLatency);
  $('#latMeasure').addEventListener('click', calibrate);
  $('#micBox').addEventListener('toggle', e => S.settings.set('micOpen', e.currentTarget.open));
  $('#stage').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) stageAction(b.dataset.st); });
  $('#recParts').addEventListener('click', e => {
    const b = e.target.closest('[data-rp]'); if (!b || st.rec) return;
    if (b.dataset.rp === 'arm') armTrack(b.dataset.id);
    else if (b.dataset.rp === 'sync') syncTracksFromParts();
    else if (b.dataset.rp === 'add') { pushUndo(); const t = addTrack('Flügelhorn'); st.armed = P.ui.armed = t.id; renderStudio(); }
  });
  $('#recSet').addEventListener('click', e => {
    const b = e.target.closest('.seg button'); if (!b) return;
    const k = b.closest('.seg').dataset.set;
    st[k] = k === 'ciVoice' || k === 'fx' ? b.dataset.v === '1' : +b.dataset.v; S.settings.set(k, st[k]);
    renderRecSettings(); renderStage(true);
  });
  $('#ciTest').addEventListener('click', countPreview);
  $('#outDev').addEventListener('change', e => changeOutput(e.target.value));
  $('#outTest').addEventListener('click', e => testOutput(e.currentTarget));
  $('#audioBtn').addEventListener('click', audioDialog);
  $('#tipsStudio').innerHTML = $('#audioTips').innerHTML;
  if (navigator.mediaDevices && 'ondevicechange' in navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', refreshDevices);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseMic(); else if (st.rec) wakeLock(true); });
  const opt = (id, key, prop) => $(id).addEventListener('change', e => { st[prop] = e.target.checked; S.settings.set(key, st[prop]); renderRecSettings(); });
  opt('#oMetro', 'metro', 'metro'); opt('#oGuide', 'guide', 'guideOn'); opt('#oSnap', 'snap', 'snap');
  $('#zoomIn').addEventListener('click', () => { st.pps = Math.min(400, st.pps * 1.5); renderTimeline(); });
  $('#zoomOut').addEventListener('click', () => { st.pps = Math.max(8, st.pps / 1.5); renderTimeline(); });
  $('#clipBar').addEventListener('click', e => { const b = e.target.closest('[data-cb]'); if (b && b.tagName === 'BUTTON') clipAction(b.dataset.cb); });
  $('#cbGain').addEventListener('change', e => { const f = findClip(st.selClip); if (!f) return; pushUndo(); f.c.gain = +e.target.value; dirty(); drawClip(f.tr, f.c); });
  $('#cbFade').addEventListener('change', e => { const f = findClip(st.selClip); if (!f) return; pushUndo(); f.c.fadeIn = f.c.fadeOut = +e.target.value; dirty(); });
  $('#cbFx').addEventListener('click', e => { const b = e.target.closest('button'), f = findClip(st.selClip); if (b && f && !b.classList.contains('on')) setSourceFx(f.c.srcId, b.dataset.fx === '1'); });
  $('#lvlCheck').addEventListener('click', levelCheck);
  $('#lvlTips').addEventListener('click', () => levelTipsDialog(null));
  $('#sTracks').addEventListener('click', syncTracksFromParts);
  $('#sImport').addEventListener('change', e => { importAudio([...e.target.files]); e.target.value = ''; });
  $('#sPool').addEventListener('click', poolDialog);
  $('#sUndo').addEventListener('click', undo); $('#sRedo').addEventListener('click', redo);
  $('#mixRev').addEventListener('input', e => { P.mix.reverb = +e.target.value; eng.setReverb(P.mix.reverb); dirty(); });
  $('#mixMaster').addEventListener('input', e => { P.mix.master = +e.target.value; eng.setMaster(P.mix.master); dirty(); });
  $('#sMix').addEventListener('click', () => exportMix(false));
  $('#sStems').addEventListener('click', () => exportMix(true));
  $('#tHome').addEventListener('click', () => seek(0));
  $('#tPlay').addEventListener('click', studioPlay);
  $('#tRec').addEventListener('click', startRecording);
  // Projekte
  $('#pNew').addEventListener('click', async () => {
    const name = await dialog({ title: 'Neues Projekt', html: '<label class="fld">Name des Stücks<input id="npName" maxlength="60" placeholder="z. B. Böhmischer Traum"></label>', actions: [{ label: 'Abbrechen', value: null }, { label: 'Anlegen', primary: true, value: w => $('#npName', w).value.trim() || 'Neues Stück' }] });
    if (!name) return;
    const p = blankProject(name); await saveNow(p); await openProject(p); location.hash = '#noten';
  });
  $('#pDemo').addEventListener('click', async () => { const p = demoProject(); await saveNow(p); await openProject(p); location.hash = '#stimmen'; });
  $('#pImport').addEventListener('change', e => { if (e.target.files[0]) importProject(e.target.files[0]); e.target.value = ''; });
  $('#projList').addEventListener('click', async e => {
    const b = e.target.closest('[data-pj]'); if (!b) return;
    const id = b.closest('[data-pid]').dataset.pid;
    const p = id === P.id ? P : await S.getProject(id);
    if (!p) return;
    if (b.dataset.pj === 'open') { await openProject(p); location.hash = '#noten'; }
    else if (b.dataset.pj === 'export') exportProject(p);
    else if (b.dataset.pj === 'del') {
      if (!await confirmDlg('Projekt löschen?', `„${p.name}“ und alle Aufnahmen darin werden von diesem Gerät gelöscht.`, 'Löschen', true)) return;
      for (const sid of Object.keys(p.sources || {})) { dropAudio(sid); eng.removeSource(sid); }
      await S.deleteProjectRow(id);
      if (id === P.id) { const rest = await S.listProjects(); await openProject(rest[0] || demoProject()); if (!rest[0]) saveNow(); }
      renderProjekte();
    }
  });
  // Übergabe Claude ↔ Aufnahme-Studio
  $('#claudeLink').href = CLAUDE_URL ? CLAUDE_URL + '#noten' : '#noten';
  $('#hoOpen').href = APP_URL || '#';
  $('#hoCopy').addEventListener('click', copyHandoff);
  $('#pasteBtn').addEventListener('click', pasteDialog);
  // App installieren (Chrome/Edge/Android)
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
  window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('App installiert'); });
  $('#installBtn').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try { await installEvt.userChoice; } catch (e) { /* ignore */ }
    installEvt = null; $('#installBtn').hidden = true;
  });
  $('#persistBtn').addEventListener('click', async () => {
    if (navigator.storage && navigator.storage.persist) { const ok = await navigator.storage.persist(); toast(ok ? 'Speicher ist jetzt dauerhaft' : 'Browser hat dauerhaften Speicher abgelehnt'); }
  });
  // Tastatur
  document.addEventListener('keydown', e => {
    if (e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('.dlg-wrap')) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (st.view === 'studio') {
      if (k === ' ') { e.preventDefault(); st.rec ? stopRecording() : studioPlay(); }
      else if (k === 'r' || k === 'R') startRecording();
      else if (k === 'Escape' && st.rec && eng.pos() < st.rec.from) cancelRecording();
      else if ((k === 'Delete' || k === 'Backspace') && st.selClip) clipAction('del');
      else if (k === 'Home') seek(0);
    } else if (st.view === 'noten') {
      const map = { ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'up', ArrowDown: 'down', Delete: 'del', Backspace: 'del', '.': 'dot', '+': 'add' };
      if (map[k]) { e.preventDefault(); editNote(map[k]); }
      else if (k === ' ') { e.preventDefault(); playPreview('mel'); }
    }
  });
  let rw = window.innerWidth;
  window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - rw) < 30) return; rw = window.innerWidth; clearTimeout(bind.rt); bind.rt = setTimeout(() => renderView(st.view), 200); });
}

function initCaps() {
  const tryIt = () => {
    if (st.caps.inArtifact || !window.claude || typeof window.claude.use !== 'function') return false;
    st.caps.inArtifact = true;
    document.body.classList.add('in-claude');
    window.claude.use('sample').then(s => { st.caps.sample = s; }).catch(() => {}).finally(() => { st.caps.sampleChecked = true; if (st.view === 'noten') renderOcr(); });
    window.claude.use('downloads').then(d => { st.caps.downloads = d; }).catch(() => {});
    $('#handoff').hidden = !APP_URL;
    if (P) { renderView(st.view); updateHandoff(); }
    return true;
  };
  if (!tryIt()) for (const ms of [0, 300, 1500, 4000]) setTimeout(tryIt, ms);
}

async function boot() {
  initCaps();
  bind();
  let projects = [];
  try { projects = await S.listProjects(); } catch (e) { st.idb = false; }
  const incoming = /^#stueck=/.test(location.hash);
  const last = S.settings.get('lastProject', null);
  let p = projects.find(x => x.id === last) || projects[0];
  if (!p && !incoming) { p = demoProject(); await saveNow(p); }
  await openProject(p || blankProject('Neues Stück'));
  route();
  refreshDevices();
  requestAnimationFrame(loop);
  if (!st.caps.inArtifact && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();

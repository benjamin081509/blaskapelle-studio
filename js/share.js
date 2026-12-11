// Stück zwischen Claude-Ansicht und Aufnahme-App weitergeben (als Link)
import { meterInfo, notesToText, parseNotes, cleanNote } from './music.js';

const b64u = u8 => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = s => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
};
const pipe = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());

const flat = t => t.replace(/\s+/g, ' ').trim();
export async function encodePiece(score, arr) {
  const met = meterInfo(score.num, score.den);
  const o = {
    v: 2, t: score.title || '', c: score.composer || '', k: score.keyFifths, m: score.mode === 'minor' ? 1 : 0, n: score.num, d: score.den, b: score.tempo, p: score.pickup || 0,
    x: flat(notesToText(score.notes, met, score.pickup || 0)),
    e: (score.extra || []).map(x => ({ id: x.id, i: x.inst, no: x.no || 0, nm: x.name || '', iv: x.iv, c: x.clef, k: x.keyFifths, p: x.pickup || 0, x: flat(notesToText(x.notes, met, x.pickup || 0)) })),
    a: { pr: arr.preset, st: arr.style, cr: arr.chordRate, co: arr.chordOverrides || {}, pa: arr.parts.map(p => p.given ? [p.inst, p.role, p.on === false ? 0 : 1, p.given] : [p.inst, p.role, p.on === false ? 0 : 1]) },
  };
  const raw = new TextEncoder().encode(JSON.stringify(o));
  if (typeof CompressionStream === 'function') {
    try { return 'z' + b64u(await pipe(raw, new CompressionStream('deflate'))); } catch (e) { /* unkomprimiert */ }
  }
  return 'j' + b64u(raw);
}

export async function decodePiece(code) {
  code = String(code || '').trim();
  let raw;
  if (code[0] === 'z') {
    if (typeof DecompressionStream !== 'function') throw new Error('Dieser Browser ist zu alt zum Übernehmen. Bitte aktualisieren.');
    raw = await pipe(unb64u(code.slice(1)), new DecompressionStream('deflate'));
  } else if (code[0] === 'j') raw = unb64u(code.slice(1));
  else throw new Error('Unbekannter Code');
  const o = JSON.parse(new TextDecoder().decode(raw));
  const parsed = parseNotes(o.x || '');
  if (parsed.errors.length) throw new Error('Noten im Link sind beschädigt.');
  const extra = (o.e || []).map(x => {
    const pn = parseNotes(x.x || '');
    return pn.errors.length ? null : { id: x.id, inst: x.i, no: x.no || 0, name: x.nm || '', iv: x.iv, clef: x.c || 'treble', keyFifths: x.k | 0, pickup: x.p || 0, notes: pn.notes.map(cleanNote) };
  }).filter(Boolean);
  const ids = new Set(extra.map(x => x.id));
  return {
    score: { title: o.t || 'Stück', composer: o.c || '', keyFifths: o.k | 0, mode: o.m ? 'minor' : 'major', num: o.n || 4, den: o.d || 4, tempo: o.b || 100, pickup: o.p || 0, notes: parsed.notes.map(cleanNote), extra },
    arr: {
      preset: o.a.pr || 'boehmisch', style: o.a.st || 'polka', chordRate: o.a.cr || 'auto', chordOverrides: o.a.co || {},
      parts: (o.a.pa || []).map(([inst, role, on, given], i) => {
        const pt = { id: 'p' + Date.now().toString(36) + i, inst, role, on: !!on };
        if (given && ids.has(given)) pt.given = given;
        return pt;
      }),
    },
  };
}

// Kurzer Fingerabdruck, damit derselbe Link nicht zweimal ein Projekt anlegt
export function codeKey(code) {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) { h ^= code.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + code.length.toString(36);
}

// Code aus eingefügtem Text (ganzer Link oder nur Code) holen
export function findCode(text) {
  const m = /stueck=([zj][\w-]+)/.exec(text || '') || /^\s*([zj][\w-]{8,})\s*$/.exec(text || '');
  return m ? m[1] : null;
}

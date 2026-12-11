// Speicher: IndexedDB für Projekte und Audio, ZIP für Projektdateien
const DB = 'blaskapelle-studio', VER = 1;
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('Kein IndexedDB')); return; }
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' }); if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out; const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
export const listProjects = () => tx('projects', 'readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => (y.updated || 0) - (x.updated || 0)));
export const getProject = id => tx('projects', 'readonly', s => s.get(id));
export const putProject = p => tx('projects', 'readwrite', s => s.put(JSON.parse(JSON.stringify(p))));
export const deleteProjectRow = id => tx('projects', 'readwrite', s => s.delete(id));

export function f32ToI16(x) { const o = new Int16Array(x.length); for (let i = 0; i < x.length; i++) { const s = Math.max(-1, Math.min(1, x[i])); o[i] = s < 0 ? s * 0x8000 : s * 0x7fff; } return o; }
export function i16ToF32(x) { const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] / (x[i] < 0 ? 0x8000 : 0x7fff); return o; }
export const putAudio = (id, data, sr) => tx('audio', 'readwrite', s => s.put({ id, sr, pcm: f32ToI16(data).buffer }));
export const getAudio = id => tx('audio', 'readonly', s => s.get(id)).then(r => r ? { data: i16ToF32(new Int16Array(r.pcm)), sr: r.sr } : null);
export const deleteAudio = id => tx('audio', 'readwrite', s => s.delete(id));

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- Einstellungen ----------
export const settings = {
  get(k, d) { try { const v = localStorage.getItem('bk.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bk.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
};

// ---------- ZIP (ohne Kompression) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export async function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const f of files) {
    const data = f.data instanceof Uint8Array ? f.data : f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : enc.encode(f.data);
    const name = enc.encode(f.name), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((s, a) => s + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
export async function readZip(buf) {
  const u8 = new Uint8Array(buf), v = new DataView(buf), out = {};
  let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Keine ZIP-Datei');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const lnl = v.getUint16(lo + 26, true), lxl = v.getUint16(lo + 28, true);
    let data = u8.subarray(lo + 30 + lnl + lxl, lo + 30 + lnl + lxl + csz);
    if (method === 8) {
      if (!('DecompressionStream' in window)) throw new Error('Komprimierte ZIP-Datei wird nicht unterstützt');
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    out[name] = data;
    p += 46 + nl + xl + cl;
  }
  return out;
}
export function parseWav(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 12, sr = 48000, nc = 1, bits = 16, data = null;
  while (p + 8 <= u8.length) {
    const id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]), sz = v.getUint32(p + 4, true);
    if (id === 'fmt ') { nc = v.getUint16(p + 10, true); sr = v.getUint32(p + 12, true); bits = v.getUint16(p + 22, true); }
    if (id === 'data') { data = { o: p + 8, n: sz }; break; }
    p += 8 + sz + (sz & 1);
  }
  if (!data || bits !== 16) return null;
  const frames = Math.floor(data.n / (2 * nc)), out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { let s = 0; for (let c = 0; c < nc; c++) s += v.getInt16(data.o + (i * nc + c) * 2, true); out[i] = s / nc / 32768; }
  return { data: out, sr };
}

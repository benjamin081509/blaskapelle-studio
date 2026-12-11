// Notenerkennung aus Fotos mit Claude
// Läuft in der Claude-Ansicht über die Seitenfunktion „sample“ – kein API-Schlüssel nötig.
// Mehrere Seiten werden einzeln gelesen (zuverlässiger) und danach zusammengefügt.

export const INSTR_KEYS = ['fluegelhorn', 'trompete', 'klarinette', 'esklarinette', 'tenorhorn', 'bariton', 'horn', 'eshorn', 'posaune', 'tuba'];

const FORMAT = `Format für "notes" (deutsche Notennamen, absolute Tonhöhen, wie notiert – NICHT transponieren):
- Tonnamen: c d e f g a h, erhöht mit -is (cis, fis, gis …), erniedrigt mit -es (des, es, ges, as, b für h-Erniedrigung).
- Wende Generalvorzeichen und Versetzungszeichen an: in einer Tonart mit b-Vorzeichen schreibe also „b“ statt „h“.
- Oktaven: c' = eingestrichenes c (im Violinschlüssel auf der ersten Hilfslinie unten), c'' = zweigestrichen, c = kleines c, C = großes C, C, = Kontra-C. Im Bassschlüssel liegt das kleine c im 2. Zwischenraum von oben.
- Dauer direkt dahinter: 1 Ganze, 2 Halbe, 4 Viertel, 8 Achtel, 16 Sechzehntel, 32; Punkt anhängen für punktiert (4.), „t“ für Triole (8t).
- Pause: r mit Dauer (r4, r8). Haltebogen zwischen gleichen Tönen: ~ direkt nach der Note (g'2~ g'8).
- Artikulation direkt hinter die Dauer: -. Staccato (Punkt), -- Tenuto (Strich), -> Akzent (>), -^ Marcato (Dach), -U Fermate. Beispiel: c''8-. oder g'4->
- Bindebögen/Phrasierungsbögen über verschiedene Töne: ( vor die erste Note, ) hinter die letzte, mit Leerzeichen getrennt: ( e'8 f'8 g'4 )
- Dynamik als eigenes Zeichen VOR der Note, unter der sie steht: \\pp \\p \\mp \\mf \\f \\ff \\fp \\sfz. Crescendo-Gabel oder „cresc.“: \\< vor die Note, wo sie beginnt; Decrescendo/„dim.“: \\>; wo die Gabel endet: \\! vor die nächste Note.
- Taktstriche als „|“. Jeder Takt muss genau die volle Länge haben (Auftakt nur am Anfang des Stücks).
- Mehrtaktpausen ausschreiben: eine Pause von 4 Takten im 2/4-Takt = r2 | r2 | r2 | r2 |
- Wiederholungen (Wiederholungszeichen, Volten, D.C., D.S., Coda) nicht ausschreiben, sondern Takte in der gedruckten Reihenfolge einmal notieren und in "remarks" erwähnen.
Beispiel: "\\mf e'8-. g'8-. c''8-. g'8-. | ( e'4 c'4 ) | \\< f'8. g'16 h'8 d''8 | \\! \\f c''2-> |"`;

function buildPrompt({ kind, hint, page, pages, ctx }) {
  const who = kind === 'main'
    ? 'Laut Nutzer ist das die Hauptstimme des Stücks (meist 1. Flügelhorn in B).'
    : hint ? `Laut Nutzer ist das die Stimme: ${hint}. Prüfe trotzdem, was oben links/rechts auf dem Blatt steht.` : 'Es ist eine einzelne Stimme eines Blasmusikstücks. Erkenne am Blattkopf, für welches Instrument und welche Stimme (1., 2., 3.).';
  const cont = page > 1 && ctx ? ` Bekannt von Seite 1: Titel „${ctx.title || '?'}“, ${ctx.time}, ${ctx.keyFifths} Vorzeichen. Setze die Noten nahtlos fort; auf dieser Seite gibt es keinen Auftakt (pickupQuarters = 0). Lass Titel, Tonart und Takt wie auf Seite 1, wenn sie hier nicht neu angegeben sind.` : '';
  const pg = pages > 1 ? `\nDas ist Seite ${page} von ${pages}.${cont}` : '';
  return `Du bist Experte für Notenerkennung (Optical Music Recognition) und Blasmusik.
${who}${pg}
Lies die Noten Takt für Takt genau ab – mit allen Zeichen über und unter den Noten (Artikulation, Bögen, Dynamik, Crescendo/Decrescendo). Stehen mehrere Systeme übereinander (Partitur), lies nur die oberste bzw. die gewünschte Stimme.

Gib NUR ein JSON-Objekt zurück, ohne Erklärtext davor oder danach:
{
  "title": "Titel des Stücks oder leer",
  "composer": "Komponist und/oder Bearbeiter, wie auf dem Blatt, oder leer",
  "instrument": eines von ${INSTR_KEYS.map(k => '"' + k + '"').join(', ')} oder "andere",
  "partNumber": 1, 2, 3 oder null (z. B. „2. Flügelhorn“ = 2),
  "transposition": "B", "Es", "F" oder "C" (Stimmung der Stimme, wie auf dem Blatt; Bassschlüssel-Stimmen meist "C"),
  "clef": "treble" oder "bass",
  "keyFifths": Zahl der Vorzeichen (Kreuze positiv, Bs negativ), so wie notiert,
  "mode": "major" oder "minor",
  "time": "z. B. 2/4, 3/4, 4/4, 2/2, 6/8",
  "tempo": Zahl (Viertel/Schläge pro Minute) oder null,
  "pickupQuarters": Länge des Auftakts in Vierteln (0 wenn keiner, z. B. 0.5 für ein Achtel),
  "notes": "die Noten im Format unten",
  "remarks": "kurze Hinweise auf Deutsch: Wiederholungen, Volten, D.C./D.S., Tempowechsel, unsichere Stellen"
}

${FORMAT}`;
}

function extractJson(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Die Antwort enthielt keine Noten.');
  return JSON.parse(text.slice(a, b + 1));
}

export async function shrinkImage(file, maxSide = 1900) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bild konnte nicht gelesen werden')); i.src = url; });
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
  } finally { URL.revokeObjectURL(url); }
}

function normalize(j) {
  const [num, den] = String(j.time || '4/4').split('/').map(Number);
  const inst = INSTR_KEYS.includes(j.instrument) ? j.instrument : null;
  const tp = String(j.transposition || '').toLowerCase();
  return {
    title: String(j.title || '').trim(),
    composer: String(j.composer || '').trim(),
    instrument: inst,
    partNumber: [1, 2, 3, 4].includes(+j.partNumber) ? +j.partNumber : null,
    transposition: ['b', 'es', 'f', 'c'].includes(tp) ? tp : '',
    clef: j.clef === 'bass' ? 'bass' : 'treble',
    keyFifths: Math.max(-7, Math.min(7, Math.round(+j.keyFifths || 0))),
    mode: j.mode === 'minor' ? 'minor' : 'major',
    time: `${num > 0 ? num : 4}/${[2, 4, 8].includes(den) ? den : 4}`,
    num: num > 0 ? num : 4, den: [2, 4, 8].includes(den) ? den : 4,
    tempo: +j.tempo > 20 ? Math.round(+j.tempo) : null,
    pickup: Math.max(0, Math.round((+j.pickupQuarters || 0) * 24)),
    text: String(j.notes || '').trim(),
    remarks: String(j.remarks || '').trim(),
  };
}

// images: Bilder in Seitenreihenfolge · kind: 'main' (Hauptstimme) oder 'extra' · hint: z. B. „1. Tenorhorn“
export async function recognize(images, { sample, onStatus, kind = 'main', hint = '' }) {
  if (!sample) throw new Error('Die Notenerkennung funktioniert nur, wenn die App in Claude geöffnet ist.');
  const pages = images.length, res = [];
  let ctx = null;
  for (let i = 0; i < pages; i++) {
    const pre = pages > 1 ? `Seite ${i + 1} von ${pages}: ` : '';
    onStatus && onStatus(pre + 'Claude liest die Noten …');
    const prompt = buildPrompt({ kind, hint, page: i + 1, pages, ctx });
    const r = await sample(prompt, { images: [images[i]], modelTier: 'complex', onText: () => onStatus && onStatus(pre + 'Claude schreibt die Noten auf …') });
    const n = normalize(extractJson(r.text));
    if (!ctx) ctx = { title: n.title, time: n.time, keyFifths: n.keyFifths };
    res.push(n);
  }
  const first = res[0];
  const pick = (k, dflt) => { const x = res.find(r => r[k]); return x ? x[k] : dflt; };
  const text = res.map(r => r.text.replace(/\|\s*$/, '').trim()).filter(Boolean).join(' |\n') + ' |';
  const remarks = res.map((r, i) => r.remarks ? (pages > 1 ? `S. ${i + 1}: ` : '') + r.remarks : '').filter(Boolean).join(' · ');
  return {
    ...first,
    title: pick('title', ''), composer: pick('composer', ''), instrument: pick('instrument', null), partNumber: pick('partNumber', null),
    transposition: pick('transposition', ''), tempo: pick('tempo', null),
    text, remarks, pages,
  };
}

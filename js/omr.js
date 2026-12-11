// Notenerkennung aus Fotos mit Claude
// Läuft in der Claude-Ansicht über die Seitenfunktion „sample“ – kein API-Schlüssel nötig.

export const PROMPT = `Du bist Experte für Notenerkennung (Optical Music Recognition) und Blasmusik.
Auf den Bildern ist eine Notenstimme (meist Flügelhorn in B oder eine Melodiestimme). Lies die Noten der obersten Notenzeile bzw. der Melodiestimme Takt für Takt genau ab.

Gib NUR ein JSON-Objekt zurück, ohne Erklärtext davor oder danach:
{
  "title": "Titel des Stücks oder leer",
  "keyFifths": Zahl der Vorzeichen (Kreuze positiv, Bs negativ), so wie notiert,
  "mode": "major" oder "minor",
  "time": "z. B. 2/4, 3/4, 4/4, 2/2, 6/8",
  "tempo": Zahl (Viertel/Schläge pro Minute) oder null,
  "pickupQuarters": Länge des Auftakts in Vierteln (0 wenn keiner, z. B. 0.5 für ein Achtel),
  "notes": "die Noten im Format unten",
  "remarks": "kurze Hinweise auf Deutsch: Wiederholungen, Volten, D.C./D.S., unsichere Stellen"
}

Format für "notes" (deutsche Notennamen, absolute Tonhöhen, wie notiert – NICHT transponieren):
- Tonnamen: c d e f g a h, erhöht mit -is (cis, fis, gis …), erniedrigt mit -es (des, es, ges, as, b für h-Erniedrigung).
- Wende Generalvorzeichen und Versetzungszeichen an: in einer Tonart mit b-Vorzeichen schreibe also „b“ statt „h“.
- Oktaven: c' = eingestrichenes c (Mitte, Zwischenraum unter der ersten Hilfslinie unten im Violinschlüssel), c'' = zweigestrichen, c = kleines c, C = großes C.
- Dauer direkt dahinter: 1 Ganze, 2 Halbe, 4 Viertel, 8 Achtel, 16 Sechzehntel, 32; Punkt anhängen für punktiert (4.), „t“ für Triole (8t).
- Pause: r mit Dauer (r4, r8). Haltebogen: ~ direkt nach der Note (g'2~ g'8).
- Taktstriche als „|“. Jeder Takt muss genau die volle Länge haben (Auftakt nur am Anfang).
- Wiederholungen nicht ausschreiben, sondern Takte in der gedruckten Reihenfolge einmal notieren und in "remarks" erwähnen.
- Bei mehreren Bildern: Seiten in der Reihenfolge der Bilder.
Beispiel: "e'8 g'8 c''8 g'8 | e'4 c'4 | f'8. g'16 h'8 d''8 | c''2 |"`;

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

export async function recognize(images, { sample, onStatus }) {
  if (!sample) throw new Error('Die Notenerkennung funktioniert nur, wenn die App in Claude geöffnet ist.');
  onStatus && onStatus('Claude liest die Noten …');
  const r = await sample(PROMPT, { images, modelTier: 'complex', onText: () => onStatus && onStatus('Claude schreibt die Noten auf …') });
  const text = r.text;
  const j = extractJson(text);
  const [num, den] = String(j.time || '4/4').split('/').map(Number);
  return {
    title: String(j.title || ''),
    keyFifths: Math.max(-7, Math.min(7, Math.round(+j.keyFifths || 0))),
    mode: j.mode === 'minor' ? 'minor' : 'major',
    num: num > 0 ? num : 4, den: [2, 4, 8].includes(den) ? den : 4,
    tempo: +j.tempo > 20 ? Math.round(+j.tempo) : null,
    pickup: Math.max(0, Math.round((+j.pickupQuarters || 0) * 24)),
    text: String(j.notes || ''),
    remarks: String(j.remarks || ''),
  };
}

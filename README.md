# Blaskapelle Studio

Eine ganze Blaskapelle allein mit dem Flügelhorn einspielen:

1. **Noten** – Flügelhorn-1-Stimme fotografieren (Erkennung durch Claude, ohne eigenen API-Schlüssel), eintippen oder als MusicXML laden.
2. **Stimmen** – die App harmonisiert die Melodie und schreibt 2./3. Stimme, Gegenstimmen, Nachschlag, liegende Harmonie und Bass für Flügelhorn, Klarinette, Es-Klarinette, Trompete, Tenorhorn, Bariton, Horn, Posaune und Tuba. Jede Stimme gibt es im Original und „für Flügelhorn“ notiert.
3. **Studio** – Spur wählen, mit Vorzähler, Metronom und mitlaufenden Noten aufnehmen. Tenorhorn-/Posaunen-/Tubaspuren werden automatisch eine bzw. zwei Oktaven tiefer gesetzt, Klarinetten höher.
4. **Zusammenfügen** – Ausschnitte verschieben, kürzen, teilen, kopieren, mischen; Export als WAV, Einzelspuren (ZIP), MusicXML und Projektdatei.

## Zwei Wege, eine App

| | Claude-Ansicht | Aufnahme-Studio |
|---|---|---|
| Adresse | claude.ai (Artefakt) | https://benjamin081509.github.io/blaskapelle-studio/ |
| Noten fotografieren und erkennen | ja (ohne Schlüssel) | über den Knopf „Noten in Claude erkennen“ |
| Stimmen, Vorhören, Mischen | ja | ja |
| Mit dem Mikrofon aufnehmen | nein (von Claude gesperrt) | ja |

In der Claude-Ansicht bringt **„Im Aufnahme-Studio öffnen“** das Stück samt Stimmen per Link ins Aufnahme-Studio. Falls der Link in einem anderen Browser landet: dort „Link kopieren“ und im Aufnahme-Studio „Link aus Claude einfügen“.

Das Aufnahme-Studio lässt sich als App installieren (Android/PC: Menü → „App installieren“, iPhone: Teilen → „Zum Home-Bildschirm“) und funktioniert danach auch offline.

## DJI Mic Mini

- Beste Qualität: Empfänger per USB-C an Handy/PC stecken und in der App unter „Eingang“ wählen.
- Bluetooth: erst im System koppeln. Bluetooth-Mikrofone laufen meist im Headset-Modus (Mono, geringere Qualität, mehr Verzögerung).
- Nach jedem Gerätewechsel im Studio **Latenz messen**, damit die Spuren genau übereinanderliegen.
- Kopfhörer benutzen, sonst nimmt das Mikrofon die anderen Spuren mit auf.

## Ton & Kopfhörer

- **„Ton kommt aus“** (Studio und Lautsprecher-Knopf oben rechts): Wo der Browser es kann (z. B. Chrome/Edge am PC), wählt die App das Ausgabegerät direkt. Am Handy bestimmt meist das System den Ausgang (Android: Schnelleinstellungen → Medienausgabe); dort gibst du an, worüber du hörst (Lautsprecher, Kabel- oder Bluetooth-Kopfhörer).
- Die **Latenz wird pro Kombination aus Mikrofon und Ausgang** gespeichert. Ungemessene Werte sind geschätzt (≈). Bluetooth-Kopfhörer sind ca. 0,15–0,3 s verzögert – nach der Messung (Ohrhörer direkt ans Mikrofon halten) liegen die Aufnahmen trotzdem genau im Takt.
- Das **Mikrofon ist nur beim Aufnehmen und Messen offen**. Solange ein (Bluetooth-)Mikrofon offen ist, schalten Handys oft in den Telefon-Modus und schicken den Ton zum Mikrofon statt in Lautsprecher oder Kopfhörer.

## Entwickeln

```
npm install
npm run build      # erzeugt docs/ (wird von GitHub Pages ausgeliefert)
```

Quellcode in `js/` (Musiklogik `music.js`, Arrangeur `arranger.js`, Notensatz `notation.js`, Audio `audio.js` + Worker, Speicher `store.js`, Erkennung `omr.js`, Übergabe-Link `share.js`, MusicXML `musicxml.js`, Oberfläche `main.js`), Gestaltung in `css/app.css`.

Enthält VexFlow (MIT), siehe `docs/LICENSES.txt`.

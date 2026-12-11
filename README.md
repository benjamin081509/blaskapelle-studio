# Blaskapelle Studio

Eine ganze Blaskapelle allein mit dem Flügelhorn einspielen:

1. **Noten** – Flügelhorn-1-Stimme fotografieren (auch mehrere Seiten; Erkennung durch Claude, ohne eigenen API-Schlüssel), eintippen oder als MusicXML laden. Staccato, Tenuto, Akzente, Fermaten, Bindebögen, Dynamik (pp … ff, fp, sfz) und Crescendo/Decrescendo werden mit erkannt, angezeigt, abgespielt und lassen sich bearbeiten.
2. **Weitere Stimmen einlesen** – z. B. 1. Tenorhorn oder 1. Trompete aus der Notenmappe fotografieren („Was ist auf den Fotos?“). Diese Stimmen werden genau übernommen, die übrigen richten sich danach (Harmonie, Melodie-Wechsel, Terzen dazu).
3. **Stimmen** – die App harmonisiert die Melodie und schreibt die übrigen Stimmen für Flügelhorn, Klarinette, Es-Klarinette, Trompete, Tenorhorn, Bariton, Horn, Posaune und Tuba – wie in einer echten Böhmischen Besetzung:
   - Pausiert das Flügelhorn, übernimmt das **Tenorhorn die Melodie** (aus Motiven des Stücks), das Bariton spielt die Terz/Sexte darunter; in kurzen Pausen spielt das Tenorhorn Überleitungen.
   - Die **Trompete** spielt **Signale an den Übergängen** (alle 8 Takte, Ende eines Teils) und im lauten Schlussteil die Melodie eine Terz höher.
   - Das **2. Flügelhorn** spielt Terzen, bewegt sich aber selbstständig, wenn die Melodie lange Töne hat.
   - Die **Tuba** spielt **Läufe in den nächsten Grundton** an Übergängen (alle 4 bzw. 8 Takte).
   - Dynamik und Gabeln der Hauptstimme gelten für alle Stimmen; Nachschläge sind kurz (staccato).
   Jede Stimme gibt es im Original und „für Flügelhorn“ notiert.
4. **Studio** – Spur wählen, mit Vorzähler, Metronom und mitlaufenden Noten aufnehmen. Tenorhorn-/Posaunen-/Tubaspuren werden automatisch eine bzw. zwei Oktaven tiefer gesetzt, Klarinetten höher.
5. **Zusammenfügen** – Ausschnitte verschieben, kürzen, teilen, kopieren, mischen; Export als WAV, Einzelspuren (ZIP), MusicXML und Projektdatei.

## Zwei Wege, eine App

| | Claude-Ansicht | Aufnahme-Studio |
|---|---|---|
| Adresse | claude.ai (Artefakt) | https://benjamin081509.github.io/blaskapelle-studio/ |
| Noten fotografieren und erkennen | ja (ohne Schlüssel) | über den Knopf „Noten in Claude erkennen“ |
| Stimmen, Vorhören, Mischen | ja | ja |
| Mit dem Mikrofon aufnehmen | nein (von Claude gesperrt) | ja |

In der Claude-Ansicht bringt **„Im Aufnahme-Studio öffnen“** das Stück samt Stimmen per Link ins Aufnahme-Studio. Falls der Link in einem anderen Browser landet: dort „Link kopieren“ und im Aufnahme-Studio „Link aus Claude einfügen“.

Das Aufnahme-Studio lässt sich als App installieren (Android/PC: Menü → „App installieren“, iPhone: Teilen → „Zum Home-Bildschirm“) und funktioniert danach auch offline.

## Noten im Internet?

Die App selbst kann nicht im Internet suchen und keine Aufnahmen (YouTube) anhören. Nach dem Erkennen eines Stücks zeigt sie deshalb Such-Links (Noten, YouTube) mit Titel und Komponist. Verlagsnoten sind meist urheberrechtlich geschützt – am zuverlässigsten ist es, die übrigen Stimmen aus der Notenmappe der Kapelle zu fotografieren und als „weitere Stimme“ einzulesen.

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

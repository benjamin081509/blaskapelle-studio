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
4. **Studio** – Stimme antippen, „Aufnehmen“ drücken, Instrument nehmen: Die App gibt dir ein paar Sekunden zum Bereitmachen und zählt dann im Tempo ein – mit Stimme („eins, zwei, drei, vier“) und Klick, taktgenau auch bei Auftakten. Während der Aufnahme laufen die Noten mit. Danach „Anhören“, „Nochmal“ oder „Weiter“ zur nächsten Stimme. Tenorhorn-/Posaunen-/Tubaspuren werden automatisch eine bzw. zwei Oktaven tiefer gesetzt, Klarinetten höher.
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
- **Bluetooth direkt am Handy klingt nach Telefon:** Laut Tests überträgt das Mic Mini dann nur mit etwa 16 kHz Abtastrate statt 48 kHz über den Empfänger – die Höhen fehlen. Für Musik den Empfänger nehmen. Die App erkennt diesen Telefonklang und weist darauf hin.
- **Rauschunterdrückung am Sender ausschalten** (laut DJI-Anleitung: Ein-/Aus-Taste am Sender einmal kurz drücken). Sie ist für Sprache gemacht und verfälscht Instrumente.
- **Verstärkung** am Empfänger-Rad (−12 bis +12 dB) bei lautem Spiel herunterdrehen.

## Schöner Klang statt Übersteuern

Ein Flügelhorn ist direkt vor dem Schalltrichter viel lauter, als ein Ansteck-Mikrofon für Sprache verträgt. Deshalb:

- **Pegel prüfen** (Studio → Mikrofon & Ton): 6 Sekunden die lauteste Stelle spielen. Die App sagt, ob der Pegel passt, zu laut (übersteuert) oder zu leise ist und ob nur Telefonqualität ankommt – mit passenden Tipps.
- **Warnung beim Aufnehmen:** Wird es zu laut, erscheint „Zu laut! Etwas mehr Abstand“. Die Pegelanzeige zeigt dB mit markiertem Zielbereich (grün = gut, rot = Grenze).
- **Automatische Klangaufbereitung** jeder Aufnahme (abschaltbar unter „ändern“ → „Klang der Aufnahme“): Rumpeln weg, abgeschnittene (übersteuerte) Wellenspitzen werden nachgebildet, scharfe Präsenz und Zischeln sanft gemildert, Pausen etwas leiser, ein behutsamer Kompressor, Lautstärke auf etwa −18 dBFS angeglichen, ein Begrenzer fängt die Spitzen ab. Das **Original bleibt gespeichert**: Ausschnitt antippen → „Klang aufbereitet / Original“ zum Vergleichen. Dort lassen sich auch ältere oder importierte Aufnahmen aufbereiten.
- **Wiedergabe und Mix:** Die Summe wird je nach Spurenzahl angeglichen (viele Spuren dröhnen nicht), ein sanfter Begrenzer und eine weiche letzte Sicherung verhindern hartes Übersteuern – auch im WAV-Export.
- Was die App nicht reparieren kann: stark übersteuerte Aufnahmen, Telefonklang und die verfälschende Rauschunterdrückung. Am meisten bringt eine saubere Aufnahme.

## Aufnehmen

- **Startpunkt:** Takt in den Noten antippen (oder auf das Lineal der Zeitleiste). Nach einer Aufnahme springt der Startpunkt wieder an ihren Anfang – so spielst du die nächste Stimme an derselben Stelle ein.
- **Einzählen** (unter den Noten, „ändern“): Zeit zum Bereitmachen (keine, 3, 5 oder 10 s), Einzählen über 1 oder 2 Takte, mit Stimme + Klick oder nur Klick. „Einzählen probehören“ spielt es vor. Im 4/4-Takt mit 2 Takten wird klassisch „eins – zwei – eins zwei drei vier“ gezählt, im 2/4-Takt „eins zwei drei vier“, im 3/4-Takt „eins zwei drei, eins zwei drei“. Bei einem Auftakt zählt die App bis zum Einsatz weiter.
- **Abbrechen** vor dem Einsatz verwirft alles, **Stopp** danach speichert die Aufnahme. „Nochmal“ verwirft die letzte Aufnahme und startet neu.
- Tastatur am PC: **R** = Aufnehmen/Stopp, **Leertaste** = Abspielen/Stopp, **Esc** = Einzählen abbrechen.
- Der Bildschirm bleibt während der Aufnahme an (wo der Browser das unterstützt).

## Ton & Kopfhörer

- **„Ton kommt aus“** (Studio und Lautsprecher-Knopf oben rechts): Wo der Browser es kann (z. B. Chrome/Edge am PC), wählt die App das Ausgabegerät direkt. Am Handy bestimmt meist das System den Ausgang (Android: Schnelleinstellungen → Medienausgabe); dort gibst du an, worüber du hörst (Lautsprecher, Kabel- oder Bluetooth-Kopfhörer).
- Die **Latenz wird pro Kombination aus Mikrofon und Ausgang** gespeichert. Ungemessene Werte sind geschätzt (≈). Bluetooth-Kopfhörer sind ca. 0,15–0,3 s verzögert – nach der Messung (Ohrhörer direkt ans Mikrofon halten) liegen die Aufnahmen trotzdem genau im Takt.
- Das **Mikrofon ist nur beim Aufnehmen und Messen offen**. Solange ein (Bluetooth-)Mikrofon offen ist, schalten Handys oft in den Telefon-Modus und schicken den Ton zum Mikrofon statt in Lautsprecher oder Kopfhörer.

## Entwickeln

```
npm install
npm run build      # erzeugt docs/ (wird von GitHub Pages ausgeliefert)
```

Quellcode in `js/` (Musiklogik `music.js`, Arrangeur `arranger.js`, Notensatz `notation.js`, Audio `audio.js` + Worker, Speicher `store.js`, Erkennung `omr.js`, Übergabe-Link `share.js`, MusicXML `musicxml.js`, Einzählen `countin.js`, Klangaufbereitung `enhance.js` (läuft in einem Worker), Oberfläche `main.js`), Gestaltung in `css/app.css`.

Die Zählwörter in `assets/count/` (eins bis sechs) sind mit der freien Sprachausgabe SVOX Pico (`pico2wave -l de-DE`) erzeugt und als kleine MP3s eingebettet.

Enthält VexFlow (MIT), siehe `docs/LICENSES.txt`.

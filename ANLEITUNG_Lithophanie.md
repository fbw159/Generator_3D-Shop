# Lithophanie – Fotos als Lithophanie für den Bambu Lab P1S

![Lampe im Durchlicht](bilder/lithophanie/lampe.png)

Macht aus einem Foto eine Lithophanie für den 3D-Druck – flach, gebogen oder als Zylinder-Lampe – und konstruiert die passende Halterung gleich mit. Die 3D-Vorschau zeigt das Ergebnis im Durchlicht (Licht an) oder als weißes Relief (Licht aus). Heraus kommt eine Projektdatei für Bambu Studio (P1S, 0,4-mm-Düse) mit allen Druckeinstellungen, dazu STL-Dateien.

## Starten

Startseite des Generator 3D-Shop öffnen (online: https://fbw159.github.io/Generator_3D-Shop/, siehe [README](README.md)) und *Lithophanie erstellen* wählen, oder eine heruntergeladene `lithophanie.html` direkt doppelklicken. Die Seite läuft im Browser (Chrome, Edge oder Firefox) und braucht nach dem Laden kein Internet. Fotos werden nur auf dem Rechner verarbeitet, nichts wird hochgeladen. Oben in der Kopfzeile geht es zur Stadtkarte; das Zeichen links führt zurück zur Startseite.

Erscheint statt der 3D-Vorschau der Hinweis „kein WebGL“, ist im Browser meist die Hardwarebeschleunigung ausgeschaltet. Foto, Ausschnitt, Maße und alle Dateien für den Druck funktionieren trotzdem.

Formen und Halterungen sind dieselben wie im früheren Lithophanie-Generator. Seit Version 2.0 (15.12.2026) hat die Seite dasselbe Design wie die Kundenversion: links die Vorschau, rechts die Leiste mit den Schritten, unten in der Leiste die Knöpfe zum Speichern. Seit Version 2.1 enthält die Projektdatei alle Druckeinstellungen für den P1S (siehe „Druckeinstellungen“) – in Bambu Studio muss nichts mehr angepasst werden.


## Kundenaufträge öffnen

Aufträge aus der [Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion) kommen als `Auftrag_<Nummer>.zip`. Oben rechts in der Kopfzeile **„Auftrag öffnen“** wählen (oder auf der Startseite den Kasten „Kundenauftrag öffnen“, oder die Datei ins Fenster ziehen) – ein Lithophanie-Auftrag öffnet automatisch die Lithophanie, ein Stadtkarten-Auftrag die Stadtkarte. Ein gelber Kasten oben in der Leiste zeigt Auftragsnummer, Eingang und den Wunsch der Kundin oder des Kunden. In der Kundenversion lässt sich nur die Farbe der Halterung wählen; alles andere (Dicken, Rahmen, Helligkeit …) kann hier nach Wunsch angepasst werden. Danach alles wie gewohnt ändern, erzeugen und herunterladen; beim Speichern bleiben die Kundenangaben erhalten. Lithophanie-Aufträge enthalten das Foto.

## So geht's

Rechts liegen die Einstellungen in fünf aufklappbaren Bereichen – **1 Foto**, **2 Form und Größe**, **3 Halterung und Licht**, dazu unter *Weitere Einstellungen* **Dicke und Druck** und **Auftrag**. Ein Klick auf die Überschrift klappt einen Bereich auf oder zu; eingeklappt zeigt die Überschrift das Wichtigste (z. B. „Leuchtsockel · 2 Teelichter · Marineblau“). Welche Bereiche offen sind, merkt sich die Seite. Auch „Maße und Gewicht“ unten links in der Vorschau lässt sich auf eine Zeile einklappen.

1. **Foto laden** – Feld „Foto laden“ über dem Bildausschnitt, oder das Foto ins Fenster ziehen. Soll nur ein Teil zu sehen sein, mit der Maus einen Rahmen über das Foto ziehen (siehe „Ausschnitt“). Hell wird dünn (leuchtet), dunkel wird dick.
2. **Bild anpassen** – dunkle Fotos hellt der Generator von selbst auf, der Regler „Aufhellen“ ändert die Stärke (siehe „Dunkle Fotos“). Dazu Helligkeit, Kontrast, Mitteltöne, Schärfen, Glätten. „Tonwerte automatisch“ spreizt den Graubereich.
3. **Form wählen** – Flach (Rechteck, runde Ecken, Rundbogen, Oval, Kreis, Herz), Gebogen oder Lampe. Breite und Höhe in mm; „Höhe ans Bild anpassen“ übernimmt das Seitenverhältnis des Fotos.
4. **Halterung wählen** – passt sich an Größe und Form an (siehe unten). Bei Halterungen mit Licht lässt sich die Zahl der Teelichter wählen: Auto, 1, 2, 3 oder 4. Farbe der Halterung aus unserer Standardpalette (seit 3.0.3: Marineblau, Schwarz, Weiß, Braun, Beige, Eisblau, Grau, Rot, Grün – alle Bambu PLA Matte, nur Farben, die wir auf Vorrat haben; Bestelllinks in `Allgemein/Filamente_Standardpalette.xlsx`). Ältere Einstellungen und Aufträge mit den früheren PLA-Basic-Farben bekommen beim Öffnen die passende Palettenfarbe (Türkis → Eisblau, Holzbraun → Braun, Sand → Beige; Gelb aus 3.0 bis 3.0.2 → Beige).
5. **Vorschau prüfen** – „Licht“ schaltet zwischen Durchlicht und Relief. Mit Teelicht zeigt sie, wo viel und wo wenig Licht ankommt (siehe „Licht und Vorschau“). „Druckplatten“ zeigt, wie die Teile auf dem P1S liegen. Hinweise (z. B. zu groß für die Platte) erscheinen unten links.
6. **Speichern** – unten in der Leiste: „Projekt für Bambu Studio“ (`.3mf`), „STL-Dateien“ (`.zip`) oder „In Ordner speichern“ (Chrome/Edge): legt einen Auftragsordner mit Projektdatei, STL, Vorschaubild, Einstellungen und einer Anleitung an. „Einstellungen sichern“ speichert alles samt Foto – für Nachbestellungen.

![Oberfläche](bilder/lithophanie/oberflaeche_flach.png)

### Fotos: Formate und Seitenverhältnisse

- **Dateien:** JPG, PNG, WebP, GIF, BMP, AVIF und SVG. Die Drehung aus der Kamera (EXIF) wird beachtet – Hochformat-Fotos vom Handy stehen richtig. Durchsichtige Stellen zählen als Weiß (dünn).
- **Nicht möglich** sind HEIC (iPhone), TIFF, RAW-Dateien der Kamera und PDF. Dafür erscheint ein Hinweis, wie man das Foto umwandelt; das bisherige Bild bleibt stehen.
- **Größe:** Sehr große Fotos (getestet bis 8000 × 6000 Pixel) werden zum Rechnen auf 2000 Pixel verkleinert. Hat ein Foto für die gewählte Größe zu wenig Pixel, erscheint ein Hinweis mit der empfohlenen Mindestbreite.
- **Seitenverhältnis:** Beim Laden passt sich die Höhe so an, dass das ganze Foto zu sehen ist (die Breite bleibt). Bei sehr hohen Fotos würde die Lithophanie dafür höher als 230 mm – dann wird sie stattdessen schmaler. Herz und Kreis haben eine feste Form, dort wählt man den Ausschnitt mit dem Rahmen. Auf der Lampe steht das Foto mehrmals ringsum (siehe „Lampe“). Wird viel vom Foto abgeschnitten, sagt ein Hinweis wie viel und was hilft.
- Unter dem Dateinamen stehen Pixelmaße und Format (z. B. „4032 × 3024 Pixel · Querformat 4:3“).

### Ausschnitt

- **Aufziehen:** Mit der Maus oder dem Finger einen Rahmen über das Foto ziehen. Beim Ziehen steht darin, wie groß die Lithophanie dadurch wird. Das Modell rechnet erst nach dem Loslassen neu.
- **Anpassen:** Den Rahmen an Ecken und Kanten anfassen oder innen verschieben. Wer am Bildrand ansetzt, zieht gerade nach innen die Kante, schräg einen neuen Rahmen. Mausrad, zwei Finger und der Regler „Zoom“ gehen weiterhin.
- **Größe:** Bei Rechteck, Rundbogen, Oval und Bogen ist das Seitenverhältnis frei: Die Breite bleibt, die Höhe folgt dem Rahmen (höchstens 230 mm, sonst wird das Bild schmaler). Herz, Kreis, Lampe und Bilderrahmen haben eine feste Form, dort behält der Rahmen sein Verhältnis.
- **Zurück:** „Ausschnitt zurücksetzen“ zeigt wieder das ganze Foto, in der Kundenversion heißt der Knopf „Ganzes Foto“.

### Dunkle Fotos

Ein dunkles Foto würde fast überall dick und ließe kaum Licht durch. Deshalb hebt der Generator bei jedem neu geladenen Foto die Mitteltöne an, bis das Bild im Mittel knapp 1,9 mm dick ist. Die Einzelheiten in den Schatten bleiben dabei kräftig, Gesichter glatt. Fotos, die hell genug sind, bleiben unverändert.

- **Gemessen wird nur, was am Ende zu sehen ist:** Ausschnitt und Umriss. Beim Verschieben des Ausschnitts wird erst nach dem Loslassen neu gemessen.
- **Regler „Aufhellen“:** 100 % ist die Vorgabe, 0 % schaltet es aus, bis 150 % wird das Bild noch heller. „Vorher / Nachher“ zeigt den Unterschied. Gedruckt wird immer „Nachher“.
- **„Dicke im Bild“** unter „Maße und Gewicht“ nennt die mittlere Dicke und wie viel vom Bild fast ganz dunkel ist.
- **Das Testbild** bleibt immer unverändert, damit wird die Dicke eingestellt.
- **Ältere Aufträge und Einstellungsdateien** ergeben dasselbe Modell wie früher, ohne Aufhellen. Wer dort am Regler zieht, schaltet es ein.
- **Kundenversion:** geschieht von selbst. War ein Foto recht dunkel, sagt es ein kurzer Satz unter dem Bild und die Zusammenfassung des Auftrags.
- **Nachstellen nach einem Testdruck:** `LIFT` oben im Abschnitt „Dunkle Fotos aufhellen“ in `quellcode/lithophanie/src/core/image.js` (Zielhelligkeit, stärkste Anhebung, Kraft der Einzelheiten).

## Formen und Halterungen

| Form | Varianten | Halterungen |
|---|---|---|
| Flach | Rechteck, Rechteck mit runden Ecken, Rundbogen, Oval, Kreis, Herz | Standfuß · Leuchtsockel für LED-Teelichter · Bilderrahmen für LED-Platten (nur Rechteck) · ohne (auf Wunsch mit Öse als Fensterbild) |
| Gebogen | Bogenwinkel 30–300° | Bogenfuß mit LED-Teelicht · Bogenfuß · ohne |
| Lampe | Zylinder, Foto 1–4× ringsum, Steg zwischen den Bildern | Lampensockel mit LED-Teelicht und weißem Deckel · ohne |

![Herz mit Leuchtsockel](bilder/lithophanie/herz_leuchtsockel.png)

**So wächst die Halterung mit:**

- **Schlitz** = Rahmendicke + 0,45 mm Spiel (wie beim Namensschild), Länge = Steckkante + 0,6 mm, Tiefe 5–9 mm je nach Höhe. Die Lithophanie bekommt unten eine Steckzone in genau dieser Tiefe, damit der Rahmen über der Halterung sichtbar bleibt.
- **Standfuß:** Länge = Steckkante + 12 mm (mindestens 55 % der Bildbreite), Tiefe 30–70 mm (25 % der Höhe + 15 mm).
- **Leuchtsockel:** Schlitz vorn, dahinter das Teelicht (LED, bis Ø 40 mm) auf einer Säule. Die Flamme steht auf halber Bildhöhe, 40 % der Bildhöhe hinter dem Bild (24 bis 65 mm), und die Schale ist um 45° zum Bild geneigt, siehe „Licht und Vorschau“. Ein Teelicht je etwa 80 mm Bildbreite, höchstens drei, nie enger als Schalendurchmesser + 8 mm: Ein Rechteck bekommt bis 125 mm Breite eines, bis 205 mm zwei, darüber drei. Bei 157 mm Bildhöhe ist der Sockel rund 11 cm tief und 9 cm hoch, hinter dem Schlitz nur 3 mm dick. Er kippt erst, wenn man ihn um mehr als 30° neigt. Zum Ein- und Ausschalten das Teelicht am Gehäuse greifen und herausheben, es schaut 1 cm aus der Schale.
- **Teelicht flach im Sockel (bis Version 3.7):** Unter „Teelicht steht“ lässt sich auf den alten Sockel umstellen: Mulden 24 mm hinter dem Bild, darunter ein Drückloch Ø 14 mm zum Herausschieben. Ältere Aufträge und Einstellungsdateien behalten ihn. Er ist flacher, das Bild wird aber oben fast schwarz, sobald es höher als etwa 10 cm ist.
- **Teelichter selbst wählen:** Unter „Halterung und Licht“ steht die Zahl der Teelichter auf „Auto“ (Regeln oben und unten). Mit 1–4 legt man sie fest. Beim Leuchtsockel werden sie gleichmäßig hinter dem Bild verteilt; reicht die Bildbreite nicht, stehen sie im Mindestabstand nebeneinander und der Sockel wird breiter als das Bild – ein Hinweis nennt dann die Länge. Bei Bogen und Lampe sind Anzahlen, die nicht hineinpassen, ausgegraut (der Grund steht beim Darüberfahren). Wird eine gewählte Anzahl später durch eine Größenänderung unmöglich, setzt der Generator so viele ein wie passen und sagt das.
- **Bogenfuß mit Teelicht:** Auch hier steht das Teelicht auf einer geneigten Säule, die Flamme auf halber Bildhöhe und im Mittelpunkt des Bogens, höchstens 65 mm vom Bild. So ist sie überall fast gleich weit weg. Mehrere Säulen (eine je etwa 90 mm Bogenlänge, höchstens drei) stehen nebeneinander, zusammen höchstens gut 2 cm breiter als der Bogen. Passt keine hinein, entsteht der Fuß ohne Teelicht, und ein Hinweis sagt das. Mit „flach im Sockel“ stehen die Teelichter wie früher in Mulden auf einem Kreis innerhalb des Bogens.
- **Lampensockel:** Ringnut für die Unterkante, 4 mm Wand, Mulde mit Drückloch. Automatisch ein Teelicht in der Mitte; mehrere stehen im Kreis, so nah an der Mitte wie der Steg erlaubt. Mit Standardwerten passen eines ab Ø 53 mm, zwei ab Ø 102 mm, drei ab Ø 110 mm und vier ab Ø 122 mm Außendurchmesser. Passt keines, hat der Sockel keine Mulde, und ein Hinweis sagt das. Der Deckel steht im Abschnitt „Lampe“.
- **„NUR LED“ (seit 3.12)** steht vertieft im Boden jeder Schale und Mulde, damit niemand eine Kerze hineinstellt. Füße ohne Licht tragen es hinter dem Bild, von hinten zu lesen. Die Buchstaben sind 0,8 mm tief, im dünnen Boden der alten Mulden 0,6 mm; das Teelicht steht gerade wie bisher. Das kostet je Halterung 2 bis 3 Minuten und höchstens 0,3 g. Unter „Halterung und Licht“ lässt es sich abwählen. Ältere Aufträge und Einstellungsdateien bleiben ohne, dort bei Bedarf das Häkchen setzen. Der Bilderrahmen hat keinen Platz für eine Kerze und braucht es nicht.
- Herz, Oval und Kreis sind unten gerade abgeschnitten – so stehen sie sicher im Schlitz und auf der Druckplatte. Beim Herz und beim Kreis ändern sich Breite und Höhe gemeinsam.

![Drei Teelichter im breiten Bogen, von hinten](bilder/lithophanie/teelichter.png)

Alle Halterungen werden ohne Stützen gedruckt (Öffnungen oben, Überhang höchstens 45°). Es gibt bewusst keine eingebaute Elektrik – nur Platz für LED-Teelichter oder LED-Platten.

### Lampe

Von einem Zylinder sieht man von vorn nur etwa ein Drittel gut. Seit Version 3.10 steht das Foto deshalb mehrmals ringsum, und die Höhe richtet sich nach Foto und Durchmesser. So ist das Motiv von vorn ganz zu sehen, und vom Foto wird nichts abgeschnitten. In der Kundenversion gibt es sie mit Ø 8, 10 und 12 cm. Soll sie dort zum Start fehlen, `LAMPE_ZEIGEN` in `quellcode/kunde/lithophanie.js` auf `false` setzen.

| Foto | Bilder ringsum | Höhe bei Ø 80 mm | bei Ø 100 mm | bei Ø 120 mm |
|---|---|---|---|---|
| Panorama, breiter als 2,4 : 1 | 1 | 81 mm (3 : 1) | 102 mm | 123 mm |
| quer 3 : 2 | 2 | 81 mm | 102 mm | 123 mm |
| quer 4 : 3 | 2 | 91 mm | 114 mm | 138 mm |
| quadratisch | 3 | 81 mm | 102 mm | 123 mm |
| hoch 3 : 4 | 3 | 107 mm | 134 mm | 162 mm |
| hoch 2 : 3 | 4 | 91 mm | 114 mm | 138 mm |

- **Zahl der Bilder:** Unter „Bild ringsum“ steht „automatisch“, 1 bis 4 lassen sich auch von Hand wählen.
- **Höhe:** höchstens das 1,35-Fache des Durchmessers, also 108 mm bei Ø 80 mm, 135 mm bei Ø 100 mm und 162 mm bei Ø 120 mm. Dann kommen oben noch rund 45 % des hellsten Lichts an. Beim 1,6-Fachen wären es 35 %, beim Doppelten 24 %. Ändert man den Durchmesser, passt sich die Höhe von selbst an. Von Hand geht mehr, ein Hinweis sagt dann, was oben ankommt.
- **Weißer Deckel:** Er wirft das Licht zurück, das sonst oben hinausgeht. Ohne ihn kommt oben nur halb so viel an. Außerdem schaut niemand von oben ins Teelicht. Er liegt lose auf der Oberkante, der Rand greift 4 mm außen herum. Gedruckt wird er umgedreht auf einer eigenen Platte, aus demselben weißen PLA Basic wie das Bild und ganz voll, damit sich im Licht kein Füllmuster abzeichnet. Unter „Oben“ gibt es weiterhin den offenen Kopfring (bis 3.9) oder nichts.
- **Steg zwischen den Bildern:** Er trennt die Bilder, und im hinteren liegt die Drucknaht. Bei zwei und vier Bildern steht die Lampe in der Vorschau so gedreht, dass vorn die Mitte eines Bildes ist.
- **Ein- und Ausschalten:** Den Zylinder am Bild anfassen und aus dem Sockel heben.
- **„Teelicht erhöht“ am besten bei 0 lassen:** Oben wird es damit heller, unten aber dunkel, weil das Gehäuse des Teelichts Schatten wirft. Bei Ø 100 × 134 mm und 20 mm mehr Höhe kommen oben 53 statt 45 % an, ganz unten nur noch 20 %.
- **Ältere Aufträge und Einstellungsdateien** bleiben, wie sie waren: einmal ringsum, bis 160 mm hoch, mit offenem Kopfring.
- **Nach dem Testdruck anpassen:** `LAMP` (wie viel Licht Wand und Deckel zurückwerfen, `src/core/light.js`), `LID` (Maße des Deckels, `holders.js`), `LAMP_RATIO` (größte Höhe, `model.js`).

### Bilderrahmen für LED-Platten

Für flache, rechteckige Bilder. Hinter der Lithophanie liegen Leuchtplatten von Bambu („Lithophane LED Backlight Board Kit“). Das Licht ist heller und gleichmäßiger als mit Teelichtern, deshalb passt der Rahmen auch zu großen Bildern. **Verkauft wird er ohne LED.** In der Kundenversion gibt es ihn in denselben drei Größen, mit Fuß und Aufhänger. Soll er dort zum Start fehlen, `RAHMEN_ZEIGEN` in `quellcode/kunde/lithophanie.js` auf `false` setzen.

| Lithophanie mit 2 mm Rand | Leuchtplatten | Rahmen außen, 33 mm tief |
|---|---|---|
| 106 × 156 mm | 2 (KC009) | 111 × 161 mm |
| 156 × 156 mm | 3 (KC010, eine bleibt übrig) | 161 × 161 mm |
| 156 × 207 mm | 4 (KC010) | 161 × 212 mm |

Alle Größen gibt es hoch und quer. Beim Laden richtet sich die Lage nach dem Foto.

![Bilderrahmen im Licht](bilder/lithophanie/bilderrahmen.png)

![Teile des Bilderrahmens: Rückwand, Leuchtplatten, Lichtkasten, Lithophanie, Vorderrahmen, unten der Fuß](bilder/lithophanie/bilderrahmen_teile.png)

- **Teile:** Vorderrahmen, weißer Lichtkasten, Rückwand und Fuß, zusammen drei Druckplatten neben der Lithophanie. Alles steckt und rastet ohne Kleber, gedruckt wird ohne Stützen.
- **Zusammensetzen:** Vorderrahmen mit der Vorderseite nach unten legen, Lithophanie hinein (Relief zur Blende), Lichtkasten darauf, Leuchtplatten mit den LEDs nach unten auf die Auflagen, Kabel in die Aussparung am Rand, Rückwand eindrücken. Die ausführliche Fassung steht in der README jedes Auftragsordners.
- **Hinstellen oder aufhängen:** Der Rahmen steht in der Rinne des Fußes. Zum Aufhängen hat die Rückwand zwei Schlüssellöcher, eines für hoch und eines für quer (Schraube bis 4 mm, Kopf bis 8,5 mm). Eine Haube hält die Schraube von den Platten fern. Auch das Kabel kommt in beiden Lagen unten heraus.
- **Wärme:** Bambus ähnliche CMYK-Leuchtplatte wird bis 70 °C warm, PLA wird ab 55 bis 60 °C weich. Deshalb liegen die Platten nur an den Enden auf wenigen kleinen Flächen auf (zusammen weniger als 1 % ihrer Fläche) und haben rundum Luft. Die Rückwand hat Fenster und sitzt 3 mm zurück, die Seitenwände haben hinten Aussparungen. So zieht auch an der Wand Luft durch.
- **LED-Platten einmessen:** Größe und Abstand der LEDs sind bekannt, Dicke, Stecker und Lichtfarbe nicht. Nach dem Kauf unter „LED-Platten einmessen“ die Dicke und den Platz für die Stecker eintragen, der Rahmen wird entsprechend tiefer. Die LEDs sollen mindestens 12 mm vom Bild entfernt sein, so weit liegen sie auseinander. In der Mitte schwankt die Helligkeit dann rechnerisch um weniger als 3 %, zum Rand hin wird es dunkler (Ecken etwa ein Drittel).
- **Nach dem Testdruck anpassen:** Luft, Rastnasen und Wandstärken stehen in `BOX`, die Maße der Platten in `LED` (`src/core/rahmen.js`).

### Licht und Vorschau

Wie viel Licht an einer Stelle ankommt, hängt vom Abstand zur Flamme ab (doppelt so weit weg heißt ein Viertel), vom Winkel und vom Teelicht selbst: Sein Gehäuse wirft nach unten einen Schatten. Eine Rechnung dafür (`src/core/light.js`) nutzen Halterung, Lichtausgleich, Hinweise und Vorschau gemeinsam.

- **Warum die Säule geneigt ist:** Aufrecht auf halber Höhe bliebe das untere Bilddrittel im Schatten des Gehäuses. Um 45° geneigt bekommt das ganze Bild Licht, und die Säule lässt sich noch ohne Stützen drucken.
- **Was das bringt:** So viel vom hellsten Licht kommt oben in der Mitte an.

| Bild | Teelichter | im Sockel (bis 3.7) | auf der Säule | Säule, dunkelste Ecke |
|---|---|---|---|---|
| Flach 100 × 100 mm | 1 | 3 % | 25 % | 13 % |
| Flach 130 × 130 mm | 2 | 2 % | 33 % | 23 % |
| Flach 130 × 171 mm | 2 | 1 % | 31 % | 23 % |
| Flach 170 × 225 mm | 2 | 1 % | 22 % | 14 % |
| Gebogen 160 × 160 mm | 2 | 4 % | 30 % | 25 % |

- **Lichtausgleich:** Was an Unterschied bleibt, gleicht die Dicke zur Hälfte aus. Wo wenig Licht ankommt, wird das Bild bis etwa 0,3 mm dünner, nahe an der Flamme entsprechend dicker. „Dicke hell“ und „Dicke dunkel“ bleiben die Grenzen. Ohne Teelicht, beim Testbild und bei älteren Aufträgen ist der Ausgleich aus.
- **Von Hand:** Unter „Licht einstellen“ lassen sich Höhe, Abstand, Neigung und Lichtausgleich ändern. Darüber steht, wie viel Licht oben und in der dunkelsten Ecke ankommt.
- **Über 16 cm Bildhöhe** sind Teelichter oben schwach, ein Hinweis sagt das. Für die Lampe gilt eine eigene Grenze, siehe „Lampe“.
- **In der geschlossenen Lampe** werfen Wand, Deckel und Sockel das Licht viele Male hin und her. Das rechnet `lampGlow` in derselben Datei.
- **Die Vorschau** zeigt ein schwach beleuchtetes Bild auch dunkel, weil sich die Helligkeit auf einen festen Wert bezieht. Sie ist gerechnet und nicht gemessen. Die Startwerte für Teelicht, Streulicht und Helligkeit stehen in `TEALIGHT`, `LIGHT` und `LAMP` (`src/core/light.js`), nach einem Testdruck lassen sie sich dort anpassen.

## Druckeinstellungen (stehen schon in der Projektdatei)

In Bambu Studio muss nichts angepasst werden: Projektdatei mit **Datei → Projekt öffnen** laden (nicht „Importieren“ – dann fehlen die Einstellungen), slicen, drucken.

| | Platte 1: Lithophanie | Platte 2: Halterung |
|---|---|---|
| Filament | weißes PLA Basic (Jade White) – lässt mehr Licht durch als Matte | PLA Matte in der gewählten Farbe (seit 3.0), Deckel der Lampe weißes PLA Basic (Platte 3) |
| Lage | stehend | wie konstruiert (Deckel und Kopfring der Lampe umgedreht) |
| Schichthöhe | 0,12 mm | 0,20 mm |
| Innenaufbau | nur Wände (Arachne): so viele Linien, dass alles Wand ist – beim 4-mm-Rahmen 5 je Seite; 100 % Füllung (Rectilinear) füllt Reste; Mindestbreite einer Bahn 75 %, Übergangswinkel 35° | 2 Wände, 15 % Füllung; Säulensockel und Bilderrahmen 10 %; Deckel der Lampe 3 Wände und ganz voll |
| Tempo | Außenwand 60, Innenwand 150, Füllung 180 mm/s | Standard-Tempo (Außenwand 200, Innenwand 300 mm/s) |
| Mit der Höhe | flach und gebogen: ab 10 cm langsamer, ab 20 cm höchstens 45 mm/s und 1.000 mm/s² (Bambu „Slow down by height“); die Lampe nicht | – |
| Sonstiges | Naht hinten; Rand (Brim) 5 mm, bei flachen Bildern über 150 mm und beim Herz ohne Halterung 8 mm | keine Stützen |

Grundlage: Drucker „Bambu Lab P1S 0.4 nozzle“, Prozess „0.12mm High Quality @BBL X1C“ (Bambus Qualitätsprofil für P1S und X1C: Beschleunigung 4.000 mm/s², Außenwand 2.000 mm/s²), Textured PEI Plate. Alles andere sind Objekt-Einstellungen, die nur für ihr Teil gelten. Der Reinigungsturm ist aus (jede Platte nur eine Farbe). Die Projektdatei braucht Bambu Studio ab 2.2 – ältere Fassungen kennen „Slow down by height“ noch nicht.

- **Warum stehend:** Dann bestimmt die Schichthöhe die Bildauflösung, nicht die 0,4-mm-Düse.
- **Warum nur Wände:** Ein Füllmuster kann sich im Durchlicht abzeichnen; Wandlinien folgen dem Umriss. Für einen Vergleich lässt sich unter „Dicke und Druck → Innenaufbau“ auf „2 Wände + 100 % Füllung“ umstellen (nur in der internen Fassung).
- **Warum andere Werte für die Wandlinien:** Wo die Dicke um eine halbe Bahn wechselt, also an jeder Bildkante, lässt der Slicer mit Bambus Vorgaben (85 % und 10°) kleine Löcher in der Mitte der Wand. Sie sind der wahrscheinlichste Grund für die Fehlstellen auf der Rückseite. Im Slicer von Bambu Studio 2.9.2 gezählt sind es mit den neuen Werten 0,7 bis 0,9 statt 8 bis 9 je Schicht, und der Druck ist 6 bis 10 % schneller fertig. Ob die Fehlstellen damit weg sind, zeigt der Testdruck. Reicht es nicht, als Nächstes die Außenwand langsamer drucken (30 bis 40 statt 60 mm/s) und den Überhang auf 45° begrenzen. Stützen gehören nicht an die Bildfläche.
- **Diese zwei Werte nicht frei weiterdrehen:** Mit größerem Winkel oder schmaleren Bahnen rechnet der Slicer Bahnen unter 0 mm Breite aus und bricht mit „negative spacing“ ab (60 % ab etwa 45°, 50 % ab 35°). Sie stehen in `WALL_LINES` (`src/core/model.js`), `test_druck.mjs` prüft den Abstand zum Abbruch.
- **Warum langsamer mit der Höhe:** Eine hohe, dünne Platte schwingt umso leichter, je höher sie schon ist – und während der Drucker in Höhe z arbeitet, ist sie genau z hoch. Deshalb drucken auch hohe Bilder unten im vollen Tempo.
- **Beim Drucken:** Bei langen Drucken den oberen Glasdeckel abnehmen oder die Tür öffnen – staut sich die Wärme im Gehäuse, kann PLA die Düse verstopfen.
- **Wo im Programm:** `quellcode/lithophanie/src/core/model.js` (`lithoPrint`, `WALL_LINES`, `HOLDER_SETTINGS`, `SLOWDOWN`) und `export3mf.js` (Prozess, Version). Die Werte stehen auch in der README jedes Auftragsordners und unter „Maße und Gewicht“ (Zeile „Druck“).

**Überhänge:** Beim stehenden Druck würde der Rahmen oben bis zu 3 mm frei überstehen, ebenso dunkle Bildkanten über hellen Flächen. Der Generator begrenzt diese Stellen auf 60° (je 0,12-mm-Schicht höchstens 0,21 mm Versatz – gut die Hälfte einer Bahnbreite); umstellbar auf 45° oder aus. Dunkle Kanten werden dabei unten ein bis zwei Millimeter weich.

## Erster Probedruck

1. Auf „Testbild“ klicken (Graustufenkeil in 11 Stufen, Verlauf, feine Linien), Form Flach/Rechteck, 100 mm breit, Standfuß, speichern und drucken.
2. Im Durchlicht ansehen: Sind die hellsten Stufen nicht weiß genug, „Dicke hell“ verringern (z. B. 0,6 mm); fehlen dunkle Stufen, „Dicke dunkel“ erhöhen (z. B. 3,2 mm). Die Werte gelten dann für euer Filament.
3. Passung prüfen: Die Steckkante soll sich ohne Kraft in den Schlitz schieben lassen. Zu stramm → „Spiel im Schlitz“ (unter Halterung → Passung) erhöhen.

## Was geprüft wurde

- **Geometrie:** 47 Kombinationen aus Form, Umriss und Halterung (auch Sonderfälle wie ohne Rahmen, Bogen über 200°, kleine Lampe mit Podest), jeweils bei 0,15 / 0,2 / 0,25 / 0,3 / 0,35 / 0,4 mm Raster: geschlossene, richtig orientierte Netze ohne entartete Dreiecke, als Körper von Manifold akzeptiert.
- **Passung:** Lithophanie in der Halterung, Deckel und Kopfring auf dem Zylinder als Zusammenbau gerechnet: Durchdringung 0, Seitenspalt 0,225 mm wie vorgesehen.
- **Überhänge:** Relief höchstens 60°, Umrisse höchstens 45°. Einzige Ausnahme: die Spitze der Tropfen-Öse, eine Rasterzelle breit.
- **Projektdateien:** mit dem Prüfprogramm `quellcode/stadtkarte/tests/pylib/lib/verify3mf.py` gegen die System-Presets aus dem Bambu-Studio-Quellcode geprüft, zusätzlich mit lib3mf eingelesen – auch die direkt im Browser erzeugten Dateien. Seit 2.1 prüft es auch jede Objekt-Einstellung wie Bambu Studio: pro Objekt erlaubt, gültiger Wert, je Düsenvariante ein Wert (`bambu_optionen.json`, gelesen aus `PrintConfig.hpp/.cpp` von Bambu Studio 2.8.2; alle genutzten Einstellungen gibt es ab 2.2.0.85). `lithophanie/tests/pruefe_projekte.py` zeigt dazu die wirksamen Werte je Objekt, `lithophanie/tests/test_druck.mjs` prüft Wände, Rand und Verlangsamung für alle Formen.
- **Testschnitt** mit PrusaSlicer 2.7.2 und eurem P1S-Prüfprofil (0,12 mm, 100 %, Rand 5 mm), noch mit den Einstellungen vor 2.1. Alle Teile schneiden fehlerfrei. Richtwerte (mit den neuen Einstellungen dauern Lithophanien länger – die echten Zeiten zeigt Bambu Studio beim Slicen):

| Teil | Zeit | Material |
|---|---|---|
| Flach 120 × 92 mm | 1 h 48 min | 30 g |
| Standfuß dazu | 25 min | 20 g |
| Herz 110 × 102 mm | 1 h 37 min | 23 g |
| Leuchtsockel dazu | 19 min | 13 g |
| Oval mit Öse 80 × 111 mm | 1 h 35 min | 18 g |
| Bogen 150 mm, 120° | 2 h 39 min | 44 g |
| Bogenfuß mit Teelicht | 36 min | 26 g |
| Herz 200 × 154 mm | 4 h 22 min | 63 g |
| Leuchtsockel mit 2 Teelichtern dazu | 41 min | 30 g |
| Kreis Ø 110 mm | 1 h 51 min | 25 g |
| Bogen 240 mm, 120° | 5 h 33 min | 78 g |
| Bogenfuß mit 3 Teelichtern dazu | 1 h 16 min | 55 g |
| Leuchtsockel mit 2 Teelichtern (Bild 120 mm) | 39 min | 28 g |
| Lampensockel Ø 158 mm, 3 Teelichter, 20 mm erhöht | 2 h 22 min | 119 g |

  PrusaSlicer meldet bei den flachen und gebogenen Teilen „Low bed adhesion“ – typisch für dünne, stehende Teile; dafür ist der Rand eingestellt. Vor dem Überhang-Begrenzer meldete er zusätzlich überhängende Kanten und lange Brücken, die sind jetzt weg.
- **Slicer von Bambu Studio 2.9.2** (aus dem Quellcode gebaut, ohne Oberfläche): Lithophanien und alle neuen Halterungen schneiden fehlerfrei. Zeiten samt Vorbereitung des Druckers:

| Teil | Zeit | Material |
|---|---|---|
| Rundbogen 120 × 148 mm | 4 h 44 min | 46 g |
| Bogen 120 mm, 120°, 117 mm hoch | 3 h 54 min | 41 g |
| Leuchtsockel mit Säule, Bild 100 × 100 mm | 1 h 03 min | 34 g |
| Leuchtsockel mit Säule, Bild 120 × 157 mm | 1 h 28 min | 49 g |
| Leuchtsockel mit 2 Säulen, Bild 130 × 171 mm | 2 h 13 min | 81 g |
| Bogenfuß mit Säule, Bogen 120 mm | 1 h 13 min | 41 g |
| Bogenfuß mit 2 Säulen, Bogen 160 mm | 1 h 56 min | 71 g |
| Bilderrahmen Klein: Lichtkasten, Vorderrahmen, Rückwand, Fuß | 44 min, 57 min, 1 h, 27 min | 123 g |
| Bilderrahmen Quadratisch | 52 min, 1 h 05 min, 1 h 22 min, 35 min | 158 g |
| Bilderrahmen Groß | 59 min, 1 h 15 min, 1 h 43 min, 35 min | 180 g |

- **Lampen mit Deckel (3.10)** mit PrusaSlicer 2.7.2 und den Werten der Projektdatei, Testfoto einer Katze. An zwei Teilen verglichen liegen diese Zeiten höchstens 5 % neben denen von Bambu Studio:

| Lampe | Lithophanie | Sockel | Deckel | zusammen |
|---|---|---|---|---|
| Ø 80 × 81 mm, quer, 2× ringsum | 5 h 19 min, 58 g | 35 min, 24 g | 20 min, 20 g | 6 h 15 min, 103 g |
| Ø 80 × 107 mm, hoch, 3× | 7 h 40 min, 71 g | 37 min, 26 g | 20 min, 20 g | 8 h 37 min, 117 g |
| Ø 100 × 102 mm, quer, 2× | 7 h 42 min, 88 g | 50 min, 37 g | 29 min, 30 g | 9 h 01 min, 155 g |
| Ø 100 × 134 mm, hoch, 3× | 11 h 03 min, 108 g | 52 min, 40 g | 29 min, 30 g | 12 h 25 min, 177 g |
| Ø 120 × 162 mm, hoch, 3× | 14 h 59 min, 152 g | 1 h 13 min, 58 g | 40 min, 42 g | 16 h 52 min, 252 g |

- **Teelichter:** Anzahl und Lage rechnerisch für 13.500 flache Kombinationen (alle Umrisse, Breiten 30–250 mm, verschiedene Höhen, Rahmen und Muldengrößen), 19.488 Bögen und 1.920 Lampen geprüft – Abstand der Mulden untereinander, Steg zum Schlitz, Lage hinter dem Bild bzw. in der Wölbung. Dazu 3.080 Kombinationen mit fest gewählter Anzahl (1–4) für flach, Bogen und Lampe – entweder genau so viele oder weniger mit Hinweis, und die Auswahl in der Oberfläche sagt dasselbe wie der Bau. Räumlich 29 Fälle: ein Teelicht-Körper Ø 40 × 17 mm in jeder Mulde berührt weder Halterung noch Lithophanie noch das Nachbar-Teelicht.
- **Säule und Licht:** 25 Größen und Formen mit 1 bis 4 Teelichtern: geschlossener Körper, kein Überhang über 45°, das Teelicht passt hinein und berührt nichts, der Sockel passt auf die Platte und kippt erst über 30°. Bis 17 cm Bildhöhe kommen oben mindestens 20 % des hellsten Lichts an. In der Vorschau ist dasselbe Bild mit dem alten Sockel oben fast schwarz und mit der Säule gleichmäßig hell.
- **„NUR LED“:** 123 Halterungen, darunter alle Größen der Kundenversion und Grenzfälle wie sehr kleine Bilder, enge Bögen und kleine Mulden: Weggenommen sind genau die sechs Buchstaben, darunter bleiben mindestens 1,4 mm Boden. Außenmaße, Passung und Platz fürs Teelicht sind gleich, kein Überhang über 45° (`tests/test_nurled.mjs`). Sieben Halterungen sind zusätzlich mit dem Slicer von Bambu Studio 2.9.2 gerechnet: In den Druckbahnen ist die Schrift sauber zu lesen, auch in der geneigten Schale, und der Boden darunter ist geschlossen. Gedruckt ist sie noch nicht.
- **Lampe:** acht Fotoformate mit vier Durchmessern: Das ganze Foto ist zu sehen, die Höhe bleibt unter der Grenze, oben kommen mindestens 40 % des hellsten Lichts an. Der Deckel sitzt mit 0,2 mm Luft je Seite, stößt an kein Teelicht und hat keinen Überhang über 45°. Das Licht in der geschlossenen Lampe ist an sechs Größen mit einer Simulation verglichen (24 Millionen Lichtstrahlen je Fall): oben höchstens 3, unten höchstens 10 Prozentpunkte daneben. Alles gerechnet, noch nicht gedruckt.
- **Bilderrahmen:** alle Größen hoch und quer, dazu fünf Fälle mit anderen LED-Maßen: Teile geschlossen, Luft wie vorgesehen (Lithophanie 0,4 mm, Lichtkasten 0,2 mm je Seite), nichts steckt ineinander, die Rückwand rastet und hält, die Platten liegen auf und werden gehalten, keine Überhänge über 45° (nur die Hauben der Aufhänger sind 10 mm überbrückt). Alles gerechnet, noch nicht gedruckt.
- **Aufhellen:** an den Bildern der ersten Testdrucke und an unterbelichteten Vergleichsfotos geprüft. Dunkle Fotos liegen danach im Mittel bei 1,86 mm, helle bleiben Punkt für Punkt gleich.
- **Ausschnitt:** 80.000 zufällige Zugbewegungen an allen Griffen gerechnet (der Rahmen bleibt im Foto, die Gegenseite steht fest, feste Formen behalten ihr Verhältnis), dazu mit Maus und Finger in Chrome aufgezogen, angefasst und verschoben.
- **Alte Aufträge:** zufällige Einstellungen ohne die neuen Felder ergeben mit dem alten und dem neuen Rechenkern Zahl für Zahl dasselbe Netz. Für später stehen 22 Fälle mit Kennzahlen in `tests/alte_auftraege.json`, acht davon aus 3.8 bis 3.11.
- **Zufallstest:** über 2.000 zufällige Einstellungen, auch weit außerhalb der Eingabefelder (wie aus einer beschädigten Einstellungsdatei) – alle bauen sich, alle Teile sind geschlossen und gültig, mehrere Teile liegen nur dann auf einer Platte, wenn sie zusammen darauf passen.
- **Oberfläche** in Chrome durchgeklickt: alle Formen, Licht an/aus, Druckplatten, Export, Ordner speichern, Einstellungen sichern und laden, schmales Fenster (Handy) – ohne Fehlermeldungen.
- **Fotos:** 20 Testdateien über den Knopf am Bild geladen – alle Formate, Handy-Foto mit EXIF-Drehung, 40 × 30 bis 8000 × 6000 Pixel, Seitenverhältnis 1:5 bis 5:1, dazu kaputte und nicht unterstützte Dateien. Maße, Formatangabe und Hinweise stimmen, keine Fehler in der Konsole.
- **Bedienung:** aufklappbare Bereiche mit Kurzinfo (Zustand bleibt nach dem Neuladen), Teelicht-Auswahl bei Leuchtsockel, Bogen und Lampe samt gesperrten Anzahlen und Hinweisen, einklappbare Maße.
- **Eingaben:** leeres Zahlenfeld (alter Wert bleibt), zu große Zahl (wird auf das Feldmaximum begrenzt), Einstellungsdatei mit unsinnigen Werten (wird bereinigt, fremde Bild-Adressen werden nicht geladen).
- **Ohne WebGL** (Hardwarebeschleunigung aus): Die Seite arbeitet ohne 3D-Bild weiter, alle Dateien entstehen; die Projektdatei hat dann keine Vorschaubilder und besteht trotzdem beide Prüfprogramme.
- **Als Seite in claude.ai:** startet im echten Viewer, das Foto wird geladen und die Lithophanie samt Halterung dort berechnet. Die 3D-Ansicht konnte in dieser Prüfung nicht angezeigt werden (die Testumgebung hat kein WebGL).
- **Online unter Windows** (23.12.2026, Version 3.8): beide Fassungen geöffnet. Vorschau, Leuchtsockel mit Säule, das Aufhellen eines dunklen Fotos und das Häkchen für die Bildrechte gehen, die Seiten sind Byte für Byte der geprüfte Bau.

## Was nicht geprüft wurde

- Das Öffnen in der Oberfläche von Bambu Studio und ein echter Druck: Helligkeitsverlauf, Haftung beim stehenden Druck, Passungen, Wirkung des Teelichts. Ob „nur Wände“ im Durchlicht besser aussieht als „2 Wände + Füllung“, zeigt erst der Vergleich zweier Testbilder.
- Die Durchlicht-Vorschau ist eine Simulation mit Richtwerten (Lichtdurchgang nach Beer-Lambert). Wie hell es wirklich wird, hängt von Filament, Teelicht und Dicke ab – deshalb der Probedruck. Schatten des Teelichts, Streulicht und Lichtausgleich sind gerechnet, nicht gemessen.
- Der Bilderrahmen mit echten Leuchtplatten: Dicke und Stecker der Platten sind geschätzt, die Wärme im Rahmen ist nicht gemessen.
- Firefox, Safari und echte Handys (getestet mit Chrome, die Handygrößen sind dort nachgestellt).
- Das Herunterladen aus der claude.ai-Seite – getestet nur mit einer nachgebildeten Schnittstelle.

## Tipps

- Hohe flache Lithophanien (über ~150 mm) können beim Drucken schwingen: Rand auf 8–10 mm vergrößern, Außenwand langsamer (z. B. 100 mm/s), bei Bedarf Klebestift.
- Große Lampen haben viele Dreiecke (bis ~1 Mio.). Die Projektdatei ist dann 10–15 MB groß – für Bambu Studio kein Problem.
- „Druckauflösung“ 0,2 mm reicht; feiner bringt bei der 0,4-mm-Düse kaum etwas, macht die Dateien aber groß.

## Hinweise für den Verkauf

- **Nur LED-Teelichter, keine echten Kerzen.** PLA wird ab etwa 55–60 °C weich und ist brennbar. Der Hinweis „NUR LED“ ist in die Halterung eingeprägt; ohne Halterung und bei Aufträgen von vor 3.12 gehört er auf einen festen Aufkleber. Ohne Teelichter und Batterien verkaufen, den Bilderrahmen ohne Leuchtplatten, Kabel und Netzteil (Wissensspeicher 03, Elektro).
- **Kundenfotos:** In der Kundenversion geht ein Auftrag erst raus, wenn „Ich habe die Rechte an diesem Foto“ angehakt ist. Die Bestätigung steht mit Datum in `auftrag.json` und `LIESMICH.txt`, beim Öffnen des Auftrags nennt sie der Kasten „Kundenauftrag“. Kommt ein Foto auf anderem Weg, die Rechte selbst bestätigen lassen (Wissensspeicher 04). Fotos und Auftragsdateien nach Abschluss löschen. Keine Marken, Figuren oder fremden Logos als Motiv.
- Lithophanien aus Kundenfotos sind personalisierte Ware – in der Regel vom Widerrufsrecht ausgenommen (Wissensspeicher 03).
- Das mitgelieferte Beispielmotiv (Leuchtturm) ist eine eigene Zeichnung des Generators und frei verwendbar.

## Für Änderungen

Der Quellcode liegt in `quellcode/lithophanie/`, gebaut wird gemeinsam mit der Stadtkarte (siehe [README](README.md)): im Ordner `quellcode` einmal `npm install`, dann `node build.mjs` – das schreibt `lithophanie.html` neu. Tests (im Ordner `quellcode`):

```
node lithophanie/tests/test_geometry.mjs 0.3     # alle Formen x Halterungen, Netz- und Passprobe
node lithophanie/tests/test_lights.mjs --table   # Anzahl und Lage der Teelichter im Sockel, räumliche Probe
node lithophanie/tests/test_licht.mjs --table    # Säule, Licht, Lichtausgleich und Vorschau
node lithophanie/tests/test_lampe.mjs --table    # Lampe: Fotoformate, Höhe, Deckel, Licht
node lithophanie/tests/test_rahmen.mjs           # Bilderrahmen: Passung, Rasten, Auflagen, Druckplatten, Licht
node lithophanie/tests/test_ausschnitt.mjs       # Ausschnitt aufziehen
node lithophanie/tests/test_fuzz.mjs 300         # zufällige Einstellungen, auch unsinnige
node lithophanie/tests/test_aufhellen.mjs        # dunkle Fotos aufhellen
node lithophanie/tests/test_alte_auftraege.mjs   # alte Aufträge ergeben dasselbe Modell
node lithophanie/tests/test_export.mjs out 0.3   # Projektdateien und STL schreiben
python3 lithophanie/tests/testbilder.py testbilder
python3 lithophanie/tests/browser_test_fotos.py ../lithophanie.html testbilder
python3 lithophanie/tests/browser_test_bedienung.py ../lithophanie.html
python3 lithophanie/tests/browser_test_aufhellen.py ../lithophanie.html ../../3D-Shop_Kundenversion/lithophanie.html
python3 lithophanie/tests/browser_test_licht.py ../lithophanie.html ../../3D-Shop_Kundenversion/lithophanie.html
python3 lithophanie/tests/browser_test_rahmen.py ../lithophanie.html ../../3D-Shop_Kundenversion/lithophanie.html
python3 lithophanie/tests/browser_test_lampe.py ../lithophanie.html ../../3D-Shop_Kundenversion/lithophanie.html
python3 lithophanie/tests/browser_test_ausschnitt.py ../lithophanie.html ../../3D-Shop_Kundenversion/lithophanie.html   # auch das Häkchen für die Bildrechte
python3 lithophanie/tests/readme_bilder.py ../lithophanie.html ../bilder/lithophanie
```

| Datei | Inhalt |
|---|---|
| `src/core/image.js` | Graustufen, dunkle Fotos aufhellen, Anpassungen, Ausschnitt |
| `src/core/shapes.js` | Umrisse als Abstandsfunktionen (Herz, Oval, Rundbogen …) |
| `src/core/mesh_flat.js`, `mesh_wrap.js` | geschlossene Netze für flach bzw. gebogen/Zylinder |
| `src/core/model.js` | Einstellungen, Dickenfeld mit Überhang-Begrenzung, Zusammenbau |
| `src/core/holders.js` | Halterungen (mit Manifold), Anzahl und Lage der Teelichter |
| `src/core/light.js` | wie viel Licht wo ankommt, Lichtausgleich |
| `src/core/rahmen.js` | Bilderrahmen für LED-Platten, Licht der Platten |
| `src/core/export3mf.js` | Bambu-Projektdatei – Übertragung von `lib/b3mf.py` |
| `src/ui/…` | Oberfläche, 3D-Vorschau (three.js), Durchlicht-Simulation |

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

Fremdsoftware und Schriften stehen mit ihren Lizenzen in `LIZENZEN.txt`.

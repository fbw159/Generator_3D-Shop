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

1. **Foto laden** – Feld „Foto laden“ über dem Bildausschnitt, oder das Foto ins Fenster ziehen. Im Bildausschnitt mit der Maus verschieben, mit dem Mausrad zoomen. Hell wird dünn (leuchtet), dunkel wird dick.
2. **Bild anpassen** – Helligkeit, Kontrast, Mitteltöne, Schärfen, Glätten. „Tonwerte automatisch“ spreizt den Graubereich.
3. **Form wählen** – Flach (Rechteck, runde Ecken, Rundbogen, Oval, Kreis, Herz), Gebogen oder Lampe. Breite und Höhe in mm; „Höhe ans Bild anpassen“ übernimmt das Seitenverhältnis des Fotos.
4. **Halterung wählen** – passt sich an Größe und Form an (siehe unten). Bei Halterungen mit Licht lässt sich die Zahl der Teelichter wählen: Auto, 1, 2, 3 oder 4. Farbe der Halterung aus unserer Standardpalette (seit 3.0.3: Marineblau, Schwarz, Weiß, Braun, Beige, Eisblau, Grau, Rot, Grün – alle Bambu PLA Matte, nur Farben, die wir auf Vorrat haben; Bestelllinks in `Allgemein/Filamente_Standardpalette.xlsx`). Ältere Einstellungen und Aufträge mit den früheren PLA-Basic-Farben bekommen beim Öffnen die passende Palettenfarbe (Türkis → Eisblau, Holzbraun → Braun, Sand → Beige; Gelb aus 3.0 bis 3.0.2 → Beige).
5. **Vorschau prüfen** – „Licht“ schaltet zwischen Durchlicht und Relief. Mit Teelicht sieht man den echten Helligkeitsverlauf. „Druckplatten“ zeigt, wie die Teile auf dem P1S liegen. Hinweise (z. B. zu groß für die Platte) erscheinen unten links.
6. **Speichern** – unten in der Leiste: „Projekt für Bambu Studio“ (`.3mf`), „STL-Dateien“ (`.zip`) oder „In Ordner speichern“ (Chrome/Edge): legt einen Auftragsordner mit Projektdatei, STL, Vorschaubild, Einstellungen und einer Anleitung an. „Einstellungen sichern“ speichert alles samt Foto – für Nachbestellungen.

![Oberfläche](bilder/lithophanie/oberflaeche_flach.png)

### Fotos: Formate und Seitenverhältnisse

- **Dateien:** JPG, PNG, WebP, GIF, BMP, AVIF und SVG. Die Drehung aus der Kamera (EXIF) wird beachtet – Hochformat-Fotos vom Handy stehen richtig. Durchsichtige Stellen zählen als Weiß (dünn).
- **Nicht möglich** sind HEIC (iPhone), TIFF, RAW-Dateien der Kamera und PDF. Dafür erscheint ein Hinweis, wie man das Foto umwandelt; das bisherige Bild bleibt stehen.
- **Größe:** Sehr große Fotos (getestet bis 8000 × 6000 Pixel) werden zum Rechnen auf 2000 Pixel verkleinert. Hat ein Foto für die gewählte Größe zu wenig Pixel, erscheint ein Hinweis mit der empfohlenen Mindestbreite.
- **Seitenverhältnis:** Beim Laden passt sich die Höhe so an, dass das ganze Foto zu sehen ist (die Breite bleibt). Bei sehr hohen Fotos würde die Lithophanie dafür höher als 230 mm – dann wird sie stattdessen schmaler. Herz und Kreis haben eine feste Form, die Lampe wird höchstens 160 mm hoch vorgeschlagen; dort wählt man den Ausschnitt durch Ziehen. Wird viel vom Foto abgeschnitten, sagt ein Hinweis wie viel und was hilft.
- Unter dem Dateinamen stehen Pixelmaße und Format (z. B. „4032 × 3024 Pixel · Querformat 4:3“).

## Formen und Halterungen

| Form | Varianten | Halterungen |
|---|---|---|
| Flach | Rechteck, Rechteck mit runden Ecken, Rundbogen, Oval, Kreis, Herz | Standfuß · Leuchtsockel für LED-Teelichter · ohne (auf Wunsch mit Öse als Fensterbild) |
| Gebogen | Bogenwinkel 30–300° | Bogenfuß mit LED-Teelicht · Bogenfuß · ohne |
| Lampe | Zylinder, Bild 1–4× ringsum, Steg an der Naht | Lampensockel mit LED-Teelicht (optional erhöht) + Kopfring · ohne |

![Herz mit Leuchtsockel](bilder/lithophanie/herz_leuchtsockel.png)

**So wächst die Halterung mit:**

- **Schlitz** = Rahmendicke + 0,45 mm Spiel (wie beim Namensschild), Länge = Steckkante + 0,6 mm, Tiefe 5–9 mm je nach Höhe. Die Lithophanie bekommt unten eine Steckzone in genau dieser Tiefe, damit der Rahmen über der Halterung sichtbar bleibt.
- **Standfuß:** Länge = Steckkante + 12 mm (mindestens 55 % der Bildbreite), Tiefe 30–70 mm (25 % der Höhe + 15 mm).
- **Leuchtsockel:** Schlitz vorn, dahinter Mulden für LED-Teelichter bis Ø 40 mm, unter jeder Mulde ein Drückloch Ø 14 mm zum Herausschieben. Die Zahl richtet sich nach der Bildbreite im unteren Drittel des Bildes: ein Teelicht je etwa 80 mm, höchstens drei, gleichmäßig verteilt und nie enger als Muldendurchmesser + 8 mm. Ein Rechteck bekommt bis 125 mm Breite eines, bis 205 mm zwei, darüber drei; das Herz (unten schmaler) bis 170 mm eines, darüber zwei. Der Sockel wird so lang, dass jede Mulde ringsum mindestens 5 mm Wand hat; der Rand vor dem Schlitz wächst mit der Höhe (5–15 mm), damit hohe Bilder nicht nach vorn kippen.
- **Teelichter selbst wählen:** Unter „Halterung und Licht“ steht die Zahl der Teelichter auf „Auto“ (Regeln oben und unten). Mit 1–4 legt man sie fest. Beim Leuchtsockel werden sie gleichmäßig unter dem Bild verteilt; reicht die Bildbreite nicht, stehen sie im Mindestabstand nebeneinander und der Sockel wird breiter als das Bild – ein Hinweis nennt dann die Länge. Bei Bogen und Lampe sind Anzahlen, die nicht hineinpassen, ausgegraut (der Grund steht beim Darüberfahren). Wird eine gewählte Anzahl später durch eine Größenänderung unmöglich, setzt der Generator so viele ein wie passen und sagt das.
- **Bogenfuß mit Teelicht:** Die Teelichter stehen in der Wölbung auf einem Kreis, gleichmäßig über den Bogen verteilt (eines je etwa 80 mm Bogenlänge, höchstens drei) und mit mindestens 3 mm Steg zum Schlitz. Ab 180° Bogenwinkel sitzt ein einzelnes Teelicht im Mittelpunkt des Bogens. Ist der Bogen zu eng für ein Teelicht, entsteht der Fuß ohne Mulde, und ein Hinweis nennt die nötige Breite (z. B. bei 240° ab etwa 100 mm).
- **Lampensockel:** Ringnut für die Unterkante, 4 mm Wand, Mulde mit Drückloch; „Teelicht erhöht“ setzt die Teelichter auf eine Säule (gleichmäßigeres Licht in hohen Lampen). Automatisch ein Teelicht in der Mitte; mehrere stehen im Kreis, so nah an der Mitte wie der Steg erlaubt. Mit Standardwerten passen eines ab Ø 53 mm, zwei ab Ø 102 mm, drei ab Ø 110 mm und vier ab Ø 122 mm Außendurchmesser. Passt keines, hat der Sockel keine Mulde, und ein Hinweis sagt das.
- **Druckplatten:** Lampensockel und Kopfring liegen nebeneinander auf Platte 2, solange beide darauf passen. Bei großen Lampen (ab etwa Ø 115 mm) bekommt der Kopfring eine eigene Platte 3.
- **Kopfring:** 4 mm tiefe Nut über der Oberkante, oben offen; wird umgedreht gedruckt.
- Herz, Oval und Kreis sind unten gerade abgeschnitten – so stehen sie sicher im Schlitz und auf der Druckplatte. Beim Herz und beim Kreis ändern sich Breite und Höhe gemeinsam.

![Drei Teelichter im breiten Bogen, von hinten](bilder/lithophanie/teelichter.png)

Alle Halterungen werden ohne Stützen gedruckt (Öffnungen oben, Fasen ≤ 45°). Es gibt bewusst keine eingebaute Elektrik – nur Mulden für LED-Teelichter.

## Druckeinstellungen (stehen schon in der Projektdatei)

In Bambu Studio muss nichts angepasst werden: Projektdatei mit **Datei → Projekt öffnen** laden (nicht „Importieren“ – dann fehlen die Einstellungen), slicen, drucken.

| | Platte 1: Lithophanie | Platte 2: Halterung |
|---|---|---|
| Filament | weißes PLA Basic (Jade White) – lässt mehr Licht durch als Matte | PLA Matte in der gewählten Farbe (seit 3.0) |
| Lage | stehend | wie konstruiert (Kopfring umgedreht) |
| Schichthöhe | 0,12 mm | 0,20 mm |
| Innenaufbau | nur Wände (Arachne): so viele Linien, dass alles Wand ist – beim 4-mm-Rahmen 5 je Seite; 100 % Füllung (Rectilinear) füllt Reste | Standard (2 Wände, 15 % Füllung) |
| Tempo | Außenwand 60, Innenwand 150, Füllung 180 mm/s | Standard-Tempo (Außenwand 200, Innenwand 300 mm/s) |
| Mit der Höhe | flach und gebogen: ab 10 cm langsamer, ab 20 cm höchstens 45 mm/s und 1.000 mm/s² (Bambu „Slow down by height“); die Lampe nicht | – |
| Sonstiges | Naht hinten; Rand (Brim) 5 mm, bei flachen Bildern über 150 mm und beim Herz ohne Halterung 8 mm | keine Stützen |

Grundlage: Drucker „Bambu Lab P1S 0.4 nozzle“, Prozess „0.12mm High Quality @BBL X1C“ (Bambus Qualitätsprofil für P1S und X1C: Beschleunigung 4.000 mm/s², Außenwand 2.000 mm/s²), Textured PEI Plate. Alles andere sind Objekt-Einstellungen, die nur für ihr Teil gelten. Der Reinigungsturm ist aus (jede Platte nur eine Farbe). Die Projektdatei braucht Bambu Studio ab 2.2 – ältere Fassungen kennen „Slow down by height“ noch nicht.

- **Warum stehend:** Dann bestimmt die Schichthöhe die Bildauflösung, nicht die 0,4-mm-Düse.
- **Warum nur Wände:** Ein Füllmuster kann sich im Durchlicht abzeichnen; Wandlinien folgen dem Umriss. Für einen Vergleich lässt sich unter „Dicke und Druck → Innenaufbau“ auf „2 Wände + 100 % Füllung“ umstellen (nur in der internen Fassung).
- **Warum langsamer mit der Höhe:** Eine hohe, dünne Platte schwingt umso leichter, je höher sie schon ist – und während der Drucker in Höhe z arbeitet, ist sie genau z hoch. Deshalb drucken auch hohe Bilder unten im vollen Tempo.
- **Beim Drucken:** Bei langen Drucken den oberen Glasdeckel abnehmen oder die Tür öffnen – staut sich die Wärme im Gehäuse, kann PLA die Düse verstopfen.
- **Wo im Programm:** `quellcode/lithophanie/src/core/model.js` (`lithoPrint`, `HOLDER_SETTINGS`, `SLOWDOWN`) und `export3mf.js` (Prozess, Version). Die Werte stehen auch in der README jedes Auftragsordners und unter „Maße und Gewicht“ (Zeile „Druck“).

**Überhänge:** Beim stehenden Druck würde der Rahmen oben bis zu 3 mm frei überstehen, ebenso dunkle Bildkanten über hellen Flächen. Der Generator begrenzt diese Stellen auf 60° (je 0,12-mm-Schicht höchstens 0,21 mm Versatz – gut die Hälfte einer Bahnbreite); umstellbar auf 45° oder aus. Dunkle Kanten werden dabei unten ein bis zwei Millimeter weich.

## Erster Probedruck

1. Auf „Testbild“ klicken (Graustufenkeil in 11 Stufen, Verlauf, feine Linien), Form Flach/Rechteck, 100 mm breit, Standfuß, speichern und drucken.
2. Im Durchlicht ansehen: Sind die hellsten Stufen nicht weiß genug, „Dicke hell“ verringern (z. B. 0,6 mm); fehlen dunkle Stufen, „Dicke dunkel“ erhöhen (z. B. 3,2 mm). Die Werte gelten dann für euer Filament.
3. Passung prüfen: Die Steckkante soll sich ohne Kraft in den Schlitz schieben lassen. Zu stramm → „Spiel im Schlitz“ (unter Halterung → Passung) erhöhen.

## Was geprüft wurde

- **Geometrie:** 33 Kombinationen aus Form, Umriss und Halterung (auch Sonderfälle wie ohne Rahmen, Bogen über 200°, kleine Lampe mit Podest), jeweils bei 0,15 / 0,2 / 0,25 / 0,3 / 0,35 / 0,4 mm Raster: geschlossene, richtig orientierte Netze ohne entartete Dreiecke, als Körper von Manifold akzeptiert.
- **Passung:** Lithophanie in der Halterung und Kopfring auf dem Zylinder als Zusammenbau gerechnet: Durchdringung 0, Seitenspalt 0,225 mm wie vorgesehen.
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
| Lampe Ø 90 × 132 mm | 5 h 59 min | 96 g |
| Lampensockel + Kopfring | 1 h 02 min | 43 g |
| Herz 200 × 154 mm | 4 h 22 min | 63 g |
| Leuchtsockel mit 2 Teelichtern dazu | 41 min | 30 g |
| Kreis Ø 110 mm | 1 h 51 min | 25 g |
| Bogen 240 mm, 120° | 5 h 33 min | 78 g |
| Bogenfuß mit 3 Teelichtern dazu | 1 h 16 min | 55 g |
| Leuchtsockel mit 2 Teelichtern (Bild 120 mm) | 39 min | 28 g |
| Lampensockel Ø 158 mm, 3 Teelichter, 20 mm erhöht | 2 h 22 min | 119 g |
| Kopfring Ø 155 mm (eigene Platte) | 26 min | 18 g |

  PrusaSlicer meldet bei den flachen und gebogenen Teilen „Low bed adhesion“ – typisch für dünne, stehende Teile; dafür ist der Rand eingestellt. Vor dem Überhang-Begrenzer meldete er zusätzlich überhängende Kanten und lange Brücken, die sind jetzt weg.
- **Teelichter:** Anzahl und Lage rechnerisch für 13.500 flache Kombinationen (alle Umrisse, Breiten 30–250 mm, verschiedene Höhen, Rahmen und Muldengrößen), 19.488 Bögen und 1.920 Lampen geprüft – Abstand der Mulden untereinander, Steg zum Schlitz, Lage hinter dem Bild bzw. in der Wölbung. Dazu 3.080 Kombinationen mit fest gewählter Anzahl (1–4) für flach, Bogen und Lampe – entweder genau so viele oder weniger mit Hinweis, und die Auswahl in der Oberfläche sagt dasselbe wie der Bau. Räumlich 29 Fälle: ein Teelicht-Körper Ø 40 × 16 mm in jeder Mulde berührt weder Halterung noch Lithophanie noch das Nachbar-Teelicht.
- **Zufallstest:** über 2.000 zufällige Einstellungen, auch weit außerhalb der Eingabefelder (wie aus einer beschädigten Einstellungsdatei) – alle bauen sich, alle Teile sind geschlossen und gültig, mehrere Teile liegen nur dann auf einer Platte, wenn sie zusammen darauf passen.
- **Oberfläche** in Chrome durchgeklickt: alle Formen, Licht an/aus, Druckplatten, Export, Ordner speichern, Einstellungen sichern und laden, schmales Fenster (Handy) – ohne Fehlermeldungen.
- **Fotos:** 20 Testdateien über den Knopf am Bild geladen – alle Formate, Handy-Foto mit EXIF-Drehung, 40 × 30 bis 8000 × 6000 Pixel, Seitenverhältnis 1:5 bis 5:1, dazu kaputte und nicht unterstützte Dateien. Maße, Formatangabe und Hinweise stimmen, keine Fehler in der Konsole.
- **Bedienung:** aufklappbare Bereiche mit Kurzinfo (Zustand bleibt nach dem Neuladen), Teelicht-Auswahl bei Leuchtsockel, Bogen und Lampe samt gesperrten Anzahlen und Hinweisen, einklappbare Maße.
- **Eingaben:** leeres Zahlenfeld (alter Wert bleibt), zu große Zahl (wird auf das Feldmaximum begrenzt), Einstellungsdatei mit unsinnigen Werten (wird bereinigt, fremde Bild-Adressen werden nicht geladen).
- **Ohne WebGL** (Hardwarebeschleunigung aus): Die Seite arbeitet ohne 3D-Bild weiter, alle Dateien entstehen; die Projektdatei hat dann keine Vorschaubilder und besteht trotzdem beide Prüfprogramme.
- **Als Seite in claude.ai:** startet im echten Viewer, das Foto wird geladen und die Lithophanie samt Halterung dort berechnet. Die 3D-Ansicht konnte in dieser Prüfung nicht angezeigt werden (die Testumgebung hat kein WebGL).

## Was nicht geprüft wurde

- Öffnen und Slicen in Bambu Studio selbst, und ein echter Druck: Helligkeitsverlauf, Haftung beim stehenden Druck, Passungen, Wirkung des Teelichts. Ob „nur Wände“ im Durchlicht besser aussieht als „2 Wände + Füllung“, zeigt erst der Vergleich zweier Testbilder.
- Die Durchlicht-Vorschau ist eine Simulation mit Richtwerten (Lichtdurchgang nach Beer-Lambert). Wie hell es wirklich wird, hängt von Filament, Teelicht und Dicke ab – deshalb der Probedruck.
- Der Generator unter Windows (getestet mit Chrome unter Linux).
- Das Herunterladen aus der claude.ai-Seite – getestet nur mit einer nachgebildeten Schnittstelle.

## Tipps

- Hohe flache Lithophanien (über ~150 mm) können beim Drucken schwingen: Rand auf 8–10 mm vergrößern, Außenwand langsamer (z. B. 100 mm/s), bei Bedarf Klebestift.
- Große Lampen haben viele Dreiecke (bis ~1 Mio.). Die Projektdatei ist dann 10–15 MB groß – für Bambu Studio kein Problem.
- „Druckauflösung“ 0,2 mm reicht; feiner bringt bei der 0,4-mm-Düse kaum etwas, macht die Dateien aber groß.

## Hinweise für den Verkauf

- **Nur LED-Teelichter, keine echten Kerzen.** PLA wird ab etwa 55–60 °C weich und ist brennbar. Ohne Teelichter und Batterien verkaufen (Wissensspeicher 03, Elektro).
- **Kundenfotos:** Rechte am Bild bestätigen lassen (Wissensspeicher 04), Fotos und Auftragsdateien nach Abschluss löschen. Keine Marken, Figuren oder fremden Logos als Motiv.
- Lithophanien aus Kundenfotos sind personalisierte Ware – in der Regel vom Widerrufsrecht ausgenommen (Wissensspeicher 03).
- Das mitgelieferte Beispielmotiv (Leuchtturm) ist eine eigene Zeichnung des Generators und frei verwendbar.

## Für Änderungen

Der Quellcode liegt in `quellcode/lithophanie/`, gebaut wird gemeinsam mit der Stadtkarte (siehe [README](README.md)): im Ordner `quellcode` einmal `npm install`, dann `node build.mjs` – das schreibt `lithophanie.html` neu. Tests (im Ordner `quellcode`):

```
node lithophanie/tests/test_geometry.mjs 0.3     # alle Formen x Halterungen, Netz- und Passprobe
node lithophanie/tests/test_lights.mjs --table   # Anzahl und Lage der Teelichter, räumliche Probe
node lithophanie/tests/test_fuzz.mjs 300         # zufällige Einstellungen, auch unsinnige
node lithophanie/tests/test_export.mjs out 0.3   # Projektdateien und STL schreiben
python3 lithophanie/tests/testbilder.py testbilder
python3 lithophanie/tests/browser_test_fotos.py ../lithophanie.html testbilder
python3 lithophanie/tests/browser_test_bedienung.py ../lithophanie.html
python3 lithophanie/tests/readme_bilder.py ../lithophanie.html ../bilder/lithophanie
```

| Datei | Inhalt |
|---|---|
| `src/core/image.js` | Graustufen, Anpassungen, Ausschnitt |
| `src/core/shapes.js` | Umrisse als Abstandsfunktionen (Herz, Oval, Rundbogen …) |
| `src/core/mesh_flat.js`, `mesh_wrap.js` | geschlossene Netze für flach bzw. gebogen/Zylinder |
| `src/core/model.js` | Einstellungen, Dickenfeld mit Überhang-Begrenzung, Zusammenbau |
| `src/core/holders.js` | Halterungen (mit Manifold), Anzahl und Lage der Teelichter |
| `src/core/export3mf.js` | Bambu-Projektdatei – Übertragung von `lib/b3mf.py` |
| `src/ui/…` | Oberfläche, 3D-Vorschau (three.js), Durchlicht-Simulation |

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

Fremdsoftware und Schriften stehen mit ihren Lizenzen in `LIZENZEN.txt`.

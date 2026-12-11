# Generator 3D-Shop – Lithophanien und 3D-Stadtkarten für den Bambu Lab P1S

<p><img src="bilder/startseite.png" width="70%" alt="Startseite: Auswahl zwischen Lithophanie und Stadtkarte"></p>

Ein Programm für beide Produkte des 3D-Druckservice Rostock. Auf der Startseite wählt man, was entstehen soll:

- **[Lithophanie](ANLEITUNG_Lithophanie.md)** – aus einem Foto eine Lithophanie (flach, gebogen oder als Lampe) samt passender Halterung. Wie bisher.
- **[Stadtkarte](ANLEITUNG_Stadtkarte.md)** – 3D-Stadtkarte eines frei wählbaren Ortes mit Rahmen, Beschriftung und Markierung. Wie bisher, und jetzt **wahlweise mit Laserscan**: amtliche 3D-Gebäude mit echten Dachformen und genaues Gelände, wo es diese Daten gibt (Deutschland, Schweiz, Niederlande, Frankreich; Gelände auch Spanien, Tschechien, USA, Japan). Überall sonst entsteht die Karte wie bisher aus OpenStreetMap.

Beide liefern eine Projektdatei für Bambu Studio (P1S, Filamente und Platten vorbelegt) und STL-Dateien. Alles läuft im Browser; nichts muss installiert werden.

**Version 1.0 · Stand 11.12.2026** (Lithophanie unverändert übernommen, Stadtkarte 2.0 mit Laserscan)

---

## Starten

| Weg | So geht's | Hinweis |
|---|---|---|
| **Online** | **https://fbw159.github.io/Generator_3D-Shop/** öffnen | nichts installieren, ideal zum Weitergeben. Voraussetzung: GitHub Pages ist für dieses Repository eingeschaltet (Settings → Pages → Branch `main`, Ordner `/ (root)`). |
| **Auf dem PC** | Doppelklick auf **`Generator starten.bat`** | startet einen kleinen Webserver nur für diesen Rechner und öffnet die Startseite. Das schwarze Fenster offen lassen, schließen beendet das Programm. |
| **Notlösung** | `index.html` direkt öffnen | Lithophanie läuft vollständig; bei der Stadtkarte bleibt die OpenStreetMap-Hintergrundkarte leer (dann zeigt sie die Karte von basemap.de, nur Deutschland). |

Die Lithophanie braucht kein Internet, Fotos bleiben auf dem Rechner. Die Stadtkarte lädt Karten- und Laserscan-Daten live und braucht Internet. Getestet mit Chrome.

---

## Stadtkarte mit Laserscan – das Wichtigste

<p><img src="bilder/stadtkarte/laserscan_rostock_campus.png" width="49%" alt="Campus Südstadt Rostock mit amtlichen 3D-Gebäuden und Gelände"> <img src="bilder/stadtkarte/laserscan_zuerich.png" width="49%" alt="Zürich Altstadt mit swissBUILDINGS3D"></p>

- Schalter **Laserscan-Daten verwenden** in Schritt 6 (Standard: an). Darunter steht für den gewählten Ausschnitt, welche amtlichen Daten es dort gibt.
- **Gebäude:** echte Dachformen und gemessene Höhen statt Schätzung; Gebäude, die im amtlichen Modell fehlen, kommen aus OpenStreetMap. Gilt bis etwa 1:11.000; bei größeren Ausschnitten (Häuserblöcke) wie bisher aus OpenStreetMap.
- **Gelände:** Laserscan-Raster von 0,5 bis 5 m statt der freien Höhendaten (etwa 30 m).
- **Ohne Daten oder Schalter aus:** genau wie bisher.
- **Bäume** aus dem Laserscan sind bewusst (noch) nicht dabei.
- **Quellenvermerk** der amtlichen Daten wird wie der OpenStreetMap-Vermerk in die Rückseite geprägt und gehört auch ins Angebot.

| Land | 3D-Gebäude | Gelände |
|---|---|---|
| Deutschland | LoD2 (basemap.de) | DGM5 (basemap.de) |
| Schweiz | swissBUILDINGS3D (swisstopo) | swissALTI3D (swisstopo) |
| Niederlande | 3D BAG (TU Delft) | AHN |
| Frankreich | BD TOPO, gemessene Höhe, flaches Dach (IGN) | RGE ALTI (IGN) |
| Spanien, Tschechien, USA, Japan | OpenStreetMap | MDT05, DMR 5G, 3DEP, GSI |

Alles Weitere: [ANLEITUNG_Stadtkarte.md](ANLEITUNG_Stadtkarte.md) · Dienste, Lizenzen und Vermerke: [DATENQUELLEN.md](DATENQUELLEN.md).

---

## Ordner

```
Generator_3D-Shop/
├── index.html                  Startseite (Auswahl Lithophanie / Stadtkarte)
├── lithophanie.html            Lithophanie-Generator (eine Datei, läuft offline)
├── stadtkarte.html             Stadtkarten-Generator mit Laserscan (eine Datei)
├── Generator starten.bat       Start unter Windows (mit server.ps1)
├── server.ps1
├── README.md                   diese Übersicht
├── ANLEITUNG_Lithophanie.md    Bedienung, Formen, Halterungen, Druck
├── ANLEITUNG_Stadtkarte.md     Bedienung, Laserscan, Bauformen, Druck, Recht
├── DATENQUELLEN.md             alle Datendienste mit Lizenz und Quellenvermerk
├── LIZENZEN.txt                Lizenzen der eingebetteten Bibliotheken und Schriften
├── Liste_naechste_Version.md   Wünsche für die nächste Version
├── bilder/                     Bilder der Anleitungen
└── quellcode/                  Quellcode (JavaScript) und Tests
    ├── build.mjs               baut die drei HTML-Dateien
    ├── start/                  Startseite, Rücksprung-Knopf, Startskript
    ├── lithophanie/            src/ und tests/
    └── stadtkarte/             src/ (core: Rechenkern, ui: Oberfläche, worker) und tests/
```

Die drei HTML-Dateien enthalten jeweils alles (Programm, Rechenkern als WebAssembly, Schriften, Dekoder); sie werden aus `quellcode/` gebaut und sind deshalb mit im Repository.

## Bauen und prüfen

```
cd quellcode
npm install                                       # einmalig
node build.mjs                                    # schreibt index.html, lithophanie.html, stadtkarte.html neu
npm test                                          # Stadtkarten-Varianten, Laserscan-Tests, Lithophanie-Geometrie

node stadtkarte/tests/test_laserscan.mjs          # Laserscan: Koordinaten, GeoTIFF, Dächer, echte Kacheln, Modell
node stadtkarte/tests/build_variants.mjs          # 15 Testkarten ohne Laserscan
node build.mjs /tmp/site && python3 stadtkarte/tests/e2e_laserscan.py /tmp/site   # Browser-Test mit Laserscan
python3 stadtkarte/tests/e2e.py /tmp/site         # Browser-Test wie bisher (Laserscan-Dienste nicht erreichbar)
node stadtkarte/tests/browser/build_ldt.mjs       # Testbündel, um echte Dienste im Browser zu prüfen
node lithophanie/tests/test_geometry.mjs 0.3      # Lithophanie: alle Formen und Halterungen
```

Die Browser-Tests brauchen Playwright und Chrome und bilden das Netz nach (keine echten Abrufe). Die Laserscan-Tests arbeiten mit echten, mitgelieferten basemap.de-Kacheln vom Campus Südstadt Rostock.

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

## Woher es kommt

Zusammengeführt aus dem [Lithophanie-Generator](https://github.com/fbw159/lithophanie-generator) und dem [Stadtkarten-Generator](https://github.com/fbw159/stadtkarten-generator) (beide bleiben unverändert bestehen) sowie dem Laserscan-Experiment „Campus AUF Rostock“ vom 11.12.2026. Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettete Fremdsoftware und Schriften: [LIZENZEN.txt](LIZENZEN.txt).

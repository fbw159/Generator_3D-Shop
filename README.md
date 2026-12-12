# Generator 3D-Shop – Lithophanien und 3D-Stadtkarten für den Bambu Lab P1S

<p><img src="bilder/startseite.png" width="70%" alt="Startseite: Auswahl zwischen Lithophanie und Stadtkarte"></p>

Ein Programm für beide Produkte des 3D-Druckservice Rostock. Auf der Startseite wählt man, was entstehen soll:

- **[Lithophanie](ANLEITUNG_Lithophanie.md)** – aus einem Foto eine Lithophanie (flach, gebogen oder als Lampe) samt passender Halterung. Wie bisher.
- **[Stadtkarte](ANLEITUNG_Stadtkarte.md)** – 3D-Stadtkarte eines frei wählbaren Ortes mit Rahmen, Beschriftung und Markierung. Wie bisher, und jetzt **wahlweise mit Laserscan**: amtliche 3D-Gebäude mit echten Dachformen und genaues Gelände, wo es diese Daten gibt (Deutschland, Schweiz, Niederlande, Frankreich; Gelände auch Spanien, Tschechien, USA, Japan). Überall sonst entsteht die Karte wie bisher aus OpenStreetMap.

Beide liefern eine Projektdatei für Bambu Studio (P1S, Filamente und Platten vorbelegt) und STL-Dateien. Alles läuft im Browser; nichts muss installiert werden.

**Version 1.1.1 · Stand 12.12.2026** – Korrekturen bei „Abbrechen“, „Auftrag öffnen“ und „Auftrag speichern“ der Stadtkarte (Einzelheiten in [Liste_naechste_Version.md](Liste_naechste_Version.md)). Seit 1.1: **„Auftrag öffnen“** für Kundenaufträge und die eigene **[Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion)** (Lithophanie unverändert, Stadtkarte 2.0 mit Laserscan)

---

## Starten

| Weg | So geht's | Hinweis |
|---|---|---|
| **Online** | **https://fbw159.github.io/Generator_3D-Shop/** öffnen | nichts installieren, ideal zum Weitergeben. Voraussetzung: GitHub Pages ist für dieses Repository eingeschaltet (Settings → Pages → Branch `main`, Ordner `/ (root)`). |
| **Auf dem PC** | Doppelklick auf **`Generator starten.bat`** | startet einen kleinen Webserver nur für diesen Rechner und öffnet die Startseite. Das schwarze Fenster offen lassen, schließen beendet das Programm. |
| **Notlösung** | `index.html` direkt öffnen | Lithophanie läuft vollständig; bei der Stadtkarte bleibt die OpenStreetMap-Hintergrundkarte leer (dann zeigt sie die Karte von basemap.de, nur Deutschland). |

Die Lithophanie braucht kein Internet, Fotos bleiben auf dem Rechner. Die Stadtkarte lädt Karten- und Laserscan-Daten live und braucht Internet. Getestet mit Chrome.

---

## Kundenversion und Kundenaufträge (neu in 1.1)

<p><img src="bilder/kundenauftrag.png" width="70%" alt="Kundenauftrag in der Stadtkarte geöffnet: gelber Kasten mit Auftragsnummer und Wunsch"></p>

Für Kundinnen und Kunden gibt es eine eigene, schlichte Fassung: **[3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion)** (online unter https://fbw159.github.io/3D-Shop_Kundenversion/, sobald dort GitHub Pages an ist). Sie bietet nur das Nötigste – bei der Stadtkarte Ort, Form und Größe, Beschriftung, Farben und Markierung, bei der Lithophanie Foto, Form, Größe, Halterung und Anzahl der Teelichter. Danach kommt eine **3D-Ansicht** des fertigen Modells (drehen, zoomen, nicht herunterladbar) mit Zusammenfassung und Feld für Wünsche; erst dort gibt es **„Auftrag abschicken“**. Das lädt im Testbetrieb die Datei `Auftrag_<Nummer>.zip` herunter: druckfertige 3MF, `auftrag.json` mit allen Einstellungen und Daten, `vorschau.png` und `LIESMICH.txt` mit dem Wunsch.

**Auftrag öffnen** – auf der Startseite im Kasten „Kundenauftrag öffnen“ (auch per Ziehen und Ablegen) oder oben links in beiden Werkzeugen:

- nimmt die ZIP aus der Kundenversion, „Alles (.zip)“ beider Werkzeuge und die gespeicherten JSON-Dateien („Auftrag speichern“, „Einstellungen sichern“);
- erkennt Stadtkarte oder Lithophanie und öffnet den passenden Generator mit allen Einstellungen (Stadtkarten mit Karten- und Laserscan-Daten, also ohne neuen Abruf; Lithophanien mit Foto);
- zeigt oben in der Seitenleiste einen gelben Kasten mit Auftragsnummer, Eingang und dem **Wunsch** der Kundin oder des Kunden;
- danach lässt sich alles wie gewohnt ändern; beim Speichern bleiben die Kundenangaben im Auftrag.

Die Kundenversion wird aus demselben Quellcode gebaut (`quellcode/kunde`, siehe unten) – Rechenkern, Vorschau, Datenabruf und Auftragsdatei sind dieselben wie hier.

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
    ├── build.mjs               baut die interne Fassung und die Kundenversion
    ├── start/                  Startseite (mit „Auftrag öffnen“), Kopf-Knöpfe, Startskript
    ├── gemeinsam/              Auftrag öffnen: ZIP/JSON lesen, Übergabe an den passenden Generator
    ├── lithophanie/            src/ (core, ui; werkzeug.js gemeinsam mit der Kundenversion) und tests/
    ├── stadtkarte/             src/ (core: Rechenkern, ui: Oberfläche – engine.js und vorlagen.js gemeinsam mit der Kundenversion, worker) und tests/
    └── kunde/                  Kundenversion: Oberfläche (Startseite, Stadtkarte mit „Sucher“, Lithophanie), Auftragspaket, Tests, Dateien fürs Repository
```

Die drei HTML-Dateien enthalten jeweils alles (Programm, Rechenkern als WebAssembly, Schriften, Dekoder); sie werden aus `quellcode/` gebaut und sind deshalb mit im Repository. Die Kundenversion landet im Nachbarordner `3D-Shop_Kundenversion/` (eigenes Repository).

## Bauen und prüfen

```
cd quellcode
npm install                                       # einmalig
node build.mjs                                    # interne Fassung neu (index.html, lithophanie.html, stadtkarte.html)
                                                  # und die Kundenversion in ../../3D-Shop_Kundenversion, falls vorhanden
node build.mjs --kunde /tmp/kunde                 # nur die Kundenversion, in einen anderen Ordner
npm test                                          # Stadtkarten-Varianten, Laserscan-Tests, Lithophanie-Geometrie

node build.mjs /tmp/intern && python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern   # Kundenversion: gestalten, abschicken, hier öffnen

node stadtkarte/tests/test_laserscan.mjs          # Laserscan: Koordinaten, GeoTIFF, Dächer, echte Kacheln, Modell
node stadtkarte/tests/build_variants.mjs          # 15 Testkarten ohne Laserscan
node build.mjs /tmp/site && python3 stadtkarte/tests/e2e_laserscan.py /tmp/site   # Browser-Test mit Laserscan
python3 stadtkarte/tests/e2e.py /tmp/site         # Browser-Test wie bisher (Laserscan-Dienste nicht erreichbar)
python3 stadtkarte/tests/e2e_modell_auftrag.py /tmp/site   # Abbrechen, Auftrag öffnen/speichern, Downloads
node stadtkarte/tests/browser/build_ldt.mjs       # Testbündel, um echte Dienste im Browser zu prüfen
node lithophanie/tests/test_geometry.mjs 0.3      # Lithophanie: alle Formen und Halterungen
```

Die Browser-Tests brauchen Playwright und Chrome und bilden das Netz nach (keine echten Abrufe). Die Laserscan-Tests arbeiten mit echten, mitgelieferten basemap.de-Kacheln vom Campus Südstadt Rostock.

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

## Woher es kommt

Zusammengeführt aus dem [Lithophanie-Generator](https://github.com/fbw159/lithophanie-generator) und dem [Stadtkarten-Generator](https://github.com/fbw159/stadtkarten-generator) (beide bleiben unverändert bestehen) sowie dem Laserscan-Experiment „Campus AUF Rostock“ vom 11.12.2026. Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettete Fremdsoftware und Schriften: [LIZENZEN.txt](LIZENZEN.txt).

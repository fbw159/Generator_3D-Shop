# Generator 3D-Shop – interne Fassung (Lithophanien und 3D-Stadtkarten für den Bambu Lab P1S)

<p><img src="bilder/startseite.png" width="70%" alt="Startseite der internen Fassung: Kundenauftrag öffnen, Lithophanie oder Stadtkarte"></p>

Das Programm des 3D-Druckservice Rostock für uns: alle Einstellungen, Druckdateien und das Bearbeiten von Kundenaufträgen. Auf der Startseite wählt man, was entstehen soll:

- **[Lithophanie](ANLEITUNG_Lithophanie.md)** – aus einem Foto eine Lithophanie (flach, gebogen oder als Lampe) samt passender Halterung.
- **[Stadtkarte](ANLEITUNG_Stadtkarte.md)** – 3D-Stadtkarte eines frei wählbaren Ortes mit Rahmen, Beschriftung und Markierung, **wahlweise mit Laserscan**: amtliche 3D-Gebäude mit echten Dachformen und genaues Gelände, wo es diese Daten gibt (Deutschland, Schweiz, Niederlande, Frankreich; Gelände auch Spanien, Tschechien, USA, Japan). Standardfarben: **Weiß, Marineblau, Schwarz, Grün** (Bambu PLA Matte, Standardpalette).

Beide liefern eine Projektdatei für Bambu Studio (P1S, Filamente, Platten und alle Druckeinstellungen vorbelegt – in Bambu Studio nichts anpassen) und STL-Dateien. Alles läuft im Browser; nichts muss installiert werden.

**Version 3.0.3 · Stand 21.12.2026** – interne Fassung und Kundenversion tragen dieselbe Nummer und bleiben auf demselben Stand: Jede Änderung der Kundenversion kommt auch hier an. Neu in 3.0.3: Die Halterung der Lithophanie gibt es nur noch in Farben, die wir auf Vorrat haben – neun statt zehn, Gelb (Lemon Yellow) ist nicht mehr dabei (Liste: `Allgemein/Filamente_Standardpalette.xlsx` im Projektordner); gespeicherte Einstellungen und Aufträge mit Gelb bekommen beim Öffnen Beige. Neu in 3.0.2: Mit Standfüßen bzw. Ständer zeigt die 3D-Ansicht der Stadtkarte (intern: 3D-Vorschau *Produkt*) die Karte so, wie sie dann steht – auf ihren Füßen bzw. im Ständer, in deren Farbe; das Vorschaubild ebenso. Karte, Füße und Projektdateien sind unverändert, die Druckplatten-Ansicht auch. Neu in 3.0.1: Material, Spülabfall und Reinigungsturm der Stadtkarte rechnen mit der Dichte der gewählten Filamente (PLA Matte 1,32 g/cm³, PLA Basic 1,26 g/cm³, Werte aus den Bambu-Profilen) – mit dem Standard PLA Matte zeigt der Generator also etwa 5 % mehr Gramm als in 3.0; Geometrie, Farbwechsel, Druckzeit und Projektdateien sind unverändert. Neu in 3.0: Alle Farben kommen aus der Standardpalette des 3D-Druckservice (Bambu PLA Matte; Liste mit Bestelllinks `Allgemein/Filamente_Standardpalette.xlsx` im Projektordner). Stadtkarte: Standard Weiß, Marineblau (Wasser, statt Blau #0086D6), Schwarz, Grün (Grass Green), Profil PLA Matte; Standfüße bzw. Ständer in beiden Fassungen wahlweise weiß oder schwarz; alle Vorlagen aus der Palette; gespeicherte Stände und Aufträge mit den alten Standardfarben bekommen die neuen. Lithophanie: zehn Halterungsfarben aus der Palette in PLA Matte, die Lithophanie selbst bleibt PLA Basic Jade White. Neu in 2.9.3: Standfüße und Ständer der Stadtkarte passen – die Nut ist 0,6 mm breiter als der Rahmen dick ist (vorher 0,3 mm: zwei gedruckte Karten gingen nicht in ihre Füße), und die vordere Nutwand endet 1 mm unter der Karte, damit hohe Häuser am unteren Rand nicht auf ihr aufsitzen. Karte und Rahmen sind unverändert. Neu in 2.9.2: Die Markierung (Pin, Herz, Stern, Punkt) ist nie niedriger als die Gebäude direkt daneben – was sie berührt oder höchstens 2 mm daneben steht, überragt sie um 1 mm; vorher stand ein Pin auf einem hohen Haus wie in einem Loch. Neu in 2.9.1: Der Reinigungsturm steht mindestens 15 mm vom Plattenrand – näher lässt Bambu Studio ihn nicht stehen, bis 2.9 sprang er beim Verschieben in die Karte. Beim Kreis und Sechseck kommt er in eine freie Ecke, beim 21-cm-Quadrat ist er schmal und ohne Rippen (Rippenwand aus, 22 mm breit), damit er neben die Karte passt; so hat jetzt auch PLA Matte bei 21 cm einen Turm. Neu in 2.9: Der Reinigungsturm passt jetzt bei allen Größen der Kundenversion mit auf die Platte und ist in der Projektdatei an; seine Größe rechnet der Generator wie Bambu Studio 2.9. Ort und Überschrift folgen immer der gewählten Adresse, auch nach dem Neuladen der Seite, nach dem Verschieben der Karte in einen anderen Ort und bei Koordinaten; was man selbst eintippt, bleibt. Die Kundenversion zeigt beim Laden nur noch „Kartendaten laden …“ (ausgelastete Kartenserver meldet sie weiter). Neu in 2.8.1: Das Wunschfeld der Kundenversion nennt als Beispiel nur noch „Den Pin bitte genau auf unser Haus“ – kein Farbwunsch mehr, die Farben sind fest. Neu in 2.8: Im Loch des Pin-Kopfs ragt nichts mehr aus der Karte – keine Gebäude (auch keine amtlichen 3D-Gebäude), keine Straßen, kein Grün; man sieht dort nur den Untergrund (Land, im Wasser das Wasser). Neu in 2.7: Fuß- und Radwege sind in beiden Fassungen Standard (hier in Schritt 6 abschaltbar), gezeichnet aber nur bis Maßstab 1:8.000 – bei größeren Ausschnitten entfallen sie von selbst, mit ihnen Parkplatzgassen und Grundstückszufahrten; die Kundenversion sagt unter dem Regler, bis zu welcher Breite sie dabei sind. Neu in 2.6: In der Kundenversion heißt die dritte Markierung „Pin“ statt „Punkt“ – wie hier (intern gibt es weiter Herz, Stern, Punkt und Pin). Neu in 2.5: Die Projektdatei der Stadtkarte enthält die Druckeinstellungen (Prozess „0.20mm Standard“, für alle Teile 0,20 mm und Wandgenerator Arachne); `LIESMICH.txt` von Kundenaufträgen und „Alles (.zip)“ haben einen Abschnitt „Drucken“, der auch sagt, wenn der Reinigungsturm nicht neben die Karte passt; Gelände ist jetzt auch hier Standard (abschaltbar). Kundenversion 2.4: Stadtkarte immer mit Gelände (Höhenrelief, Laserscan-Höhen wo vorhanden). Kundenversion 2.3: Haken „Größeren Ausschnitt erlauben“ (bis 5 km, Häuser als Blöcke) und verständliche Meldungen, wenn der Arbeitsspeicher eines Geräts nicht reicht. Version 2.2: alle Dachflächen der amtlichen 3D-Gebäude mit genauer Neigung (keine Fehler mehr an Eckhäusern), schneller; Kundenversion mit größtem Ausschnitt je nach Größe (Maßstab höchstens 1:10.000). Version 2.1: die Lithophanie-Projektdatei enthält alle Druckeinstellungen für den P1S (Bambus Prozess „0.12mm High Quality“, nur Wände, Rand, langsamer mit der Höhe; Halterung 0,20 mm im Standard-Tempo) – in Bambu Studio muss nichts mehr angepasst werden. Seit 2.0: gleiches Design wie die Kundenversion (Kopfzeile mit beiden Generatoren und „Auftrag öffnen“, links die Bühne, rechts die Schritte), Standardfarben der Stadtkarte Weiß, Blau, Schwarz und Grün, Aufträge auch per Ziehen und Ablegen, eine zentrale Liste der Generatoren für weitere Generatoren (siehe unten). Einzelheiten in [Liste_naechste_Version.md](Liste_naechste_Version.md).

**Die drei GitHub-Projekte des 3D-Druckservice:**

| Projekt | Was | Online |
|---|---|---|
| **Generator_3D-Shop** (dieses) | interne Fassung **und der gesamte Quellcode** (auch der Kundenversion) | https://fbw159.github.io/Generator_3D-Shop/ |
| [3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion) | Kundenversion – wird aus diesem Quellcode gebaut | https://fbw159.github.io/3D-Shop_Kundenversion/ |
| Shop-Website | eigener Shop, bindet die Kundenversion ein | folgt später |

---

## Starten

| Weg | So geht's | Hinweis |
|---|---|---|
| **Online** (der normale Weg) | **https://fbw159.github.io/Generator_3D-Shop/** öffnen | nichts installieren, läuft auf jedem Rechner mit aktuellem Browser (GitHub Pages: Branch `main`, Ordner `/ (root)`). |
| **Ohne Internetseite** | Repository herunterladen (Code → Download ZIP), dann **`Generator starten.bat`** doppelklicken | startet einen kleinen Webserver nur für diesen Rechner und öffnet die Startseite. Das schwarze Fenster offen lassen, schließen beendet das Programm. |
| **Notlösung** | `index.html` direkt öffnen | Lithophanie läuft vollständig; bei der Stadtkarte bleibt die OpenStreetMap-Hintergrundkarte leer (dann zeigt sie die Karte von basemap.de, nur Deutschland). |

Die Lithophanie braucht kein Internet, Fotos bleiben auf dem Rechner. Die Stadtkarte lädt Karten- und Laserscan-Daten live und braucht Internet. Getestet mit Chrome.

---

## Kundenversion und Kundenaufträge

<p><img src="bilder/kundenauftrag.png" width="70%" alt="Kundenauftrag in der Stadtkarte geöffnet: gelber Kasten mit Auftragsnummer und Wunsch"></p>

Für Kundinnen und Kunden gibt es eine eigene, schlichte Fassung im gleichen Design: **[3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion)** (online unter https://fbw159.github.io/3D-Shop_Kundenversion/, auch auf dem Handy). Sie bietet nur das Nötigste – bei der Stadtkarte Ort, Form und Größe, Beschriftung und Markierung (**keine Farbauswahl**: immer Weiß, Marineblau, Schwarz, Grün – nur die Standfüße weiß oder schwarz), bei der Lithophanie Foto, Form, Größe, Halterung samt **Farbe der Halterung** und Anzahl der Teelichter. Danach kommt eine **3D-Ansicht** des fertigen Modells (drehen, zoomen, nicht herunterladbar) mit Zusammenfassung und Feld für Wünsche; erst dort gibt es **„Auftrag abschicken“**. Das lädt im Testbetrieb die Datei `Auftrag_<Nummer>.zip` herunter: druckfertige 3MF, `auftrag.json` mit allen Einstellungen und Daten, `vorschau.png` und `LIESMICH.txt` mit dem Wunsch.

**Auftrag öffnen** – auf der Startseite im Kasten „Kundenauftrag öffnen“, oben rechts in der Kopfzeile jeder Seite oder einfach die Datei ins Fenster ziehen:

- nimmt die ZIP aus der Kundenversion, „Alles (.zip)“ beider Werkzeuge und die gespeicherten JSON-Dateien („Auftrag speichern“, „Einstellungen sichern“);
- erkennt Stadtkarte oder Lithophanie und öffnet den passenden Generator mit allen Einstellungen (Stadtkarten mit Karten- und Laserscan-Daten, also ohne neuen Abruf; Lithophanien mit Foto);
- zeigt oben in der Leiste einen gelben Kasten mit Auftragsnummer, Eingang und dem **Wunsch** der Kundin oder des Kunden (z. B. „Schrift lieber in Gold“);
- danach lässt sich alles wie gewohnt ändern – auch Farben und alles, was die Kundenversion nicht anbietet; beim Speichern bleiben die Kundenangaben im Auftrag.

Die Kundenversion wird aus demselben Quellcode gebaut (`quellcode/kunde`, siehe unten) – Rechenkern, Vorschau, Datenabruf und Auftragsdatei sind dieselben wie hier.

---

## Stadtkarte mit Laserscan – das Wichtigste

<p><img src="bilder/stadtkarte/laserscan_rostock_campus.png" width="49%" alt="Campus Südstadt Rostock mit amtlichen 3D-Gebäuden und Gelände"> <img src="bilder/stadtkarte/laserscan_zuerich.png" width="49%" alt="Zürich Altstadt mit swissBUILDINGS3D"></p>

- Schalter **Laserscan-Daten verwenden** in Schritt 6 *Karteninhalt* (Standard: an). Darunter steht für den gewählten Ausschnitt, welche amtlichen Daten es dort gibt.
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
├── index.html                  Startseite (Kundenauftrag öffnen, Lithophanie, Stadtkarte)
├── lithophanie.html            Lithophanie (eine Datei, läuft offline)
├── stadtkarte.html             Stadtkarte mit Laserscan (eine Datei)
├── Generator starten.bat       Start unter Windows ohne Internetseite (mit server.ps1)
├── server.ps1
├── README.md                   diese Übersicht
├── ANLEITUNG_Lithophanie.md    Bedienung, Formen, Halterungen, Druck
├── ANLEITUNG_Stadtkarte.md     Bedienung, Laserscan, Bauformen, Farben, Druck, Recht
├── DATENQUELLEN.md             alle Datendienste mit Lizenz und Quellenvermerk
├── LIZENZEN.txt                Lizenzen der eingebetteten Bibliotheken und Schriften
├── Liste_naechste_Version.md   Wünsche für die nächste Version
├── bilder/                     Bilder der Anleitungen
└── quellcode/                  Quellcode beider Fassungen (JavaScript) und Tests
    ├── build.mjs               baut die interne Fassung und die Kundenversion
    ├── gemeinsam/              für beide Fassungen: produkte.js (Liste der Generatoren), design.css (Gestaltung),
    │                           intern.css (Ergänzungen intern), auftragsdatei.js (Auftrag öffnen, Übergabe)
    ├── start/                  Startseite der internen Fassung, Startskript
    ├── lithophanie/            src/ (core: Rechenkern, ui: interne Oberfläche; werkzeug.js auch für die Kundenversion) und tests/
    ├── stadtkarte/             src/ (core: Rechenkern, ui: interne Oberfläche – engine.js und vorlagen.js auch für die Kundenversion, worker) und tests/
    └── kunde/                  Kundenversion: Startseite, je Generator eine Oberfläche (Stadtkarte mit „Sucher“), Auftragspaket, Tests, Dateien fürs Repository
```

Die HTML-Dateien enthalten jeweils alles (Programm, Rechenkern als WebAssembly, Schriften, Dekoder); sie werden aus `quellcode/` gebaut und sind deshalb mit im Repository. Die Kundenversion wird in ihr eigenes Repository gebaut.

**Ein Design für beide Fassungen:** `quellcode/gemeinsam/design.css` bestimmt Farben (Marineblau aus dem eigenen Filament), Schriften (Archivo Black, Fira Sans), Kopfzeile, Knöpfe, Auswahlkacheln, Bühne und Leiste, Handy-Ansicht. Die interne Fassung lädt zusätzlich `intern.css` (aufklappbare Schritte, kleine Eingabefelder, Prüfbericht). Was hier geändert wird, ändert beide Fassungen.

## Neuen Generator hinzufügen

Die Liste `quellcode/gemeinsam/produkte.js` bestimmt für beide Fassungen die Kacheln der Startseiten, die Navigation in der Kopfzeile, das Kürzel der Auftragsnummer und welcher Generator eine Auftragsdatei öffnet. So kommt ein weiterer Generator (z. B. der Topografie-Generator) dazu:

1. Rechenkern und interne Oberfläche in `quellcode/<id>/` anlegen (Aufbau wie `stadtkarte/` oder `lithophanie/`, Vorlage mit den Platzhaltern `<!--__KOPF__-->`, `/*__FONTS__*/`, `/*__DESIGN_CSS__*/`, `/*__INTERN_CSS__*/`), Kundenoberfläche als `quellcode/kunde/<id>.html` und `.js` (Bausteine aus `kunde/auftrag.js`: Auftragsnummer, Auftragspaket, Bestätigung).
2. In `produkte.js` einen Eintrag ergänzen: `id`, `name`, `datei`, `kuerzel` (für die Auftragsnummer), `app` (Kennung in der Auftragsdatei), `erkennen`, Texte und Bild für beide Startseiten.
3. In `build.mjs` unter `BAU.<id>` angeben, wie die interne Seite und die Kundenseite gebaut werden.
4. `node build.mjs …` – Startseiten, Kopfzeilen und „Auftrag öffnen“ kennen den neuen Generator dann automatisch.

## Bauen und prüfen

```
cd quellcode
npm install                                       # einmalig
node build.mjs ..                                 # interne Fassung (index.html, lithophanie.html, stadtkarte.html) hierher
node build.mjs --kunde ../../3D-Shop_Kundenversion   # Kundenversion in ihr Repository (Ordnername anpassen)
npm test                                          # Stadtkarten-Varianten, Reinigungsturm, Laserscan-Tests, Dächer, Wege, Markierung, Lithophanie-Geometrie und -Druckeinstellungen

node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern   # Kundenversion am Rechner und auf dem Handy (Touch), abschicken, hier öffnen
python3 kunde/tests/ort_e2e.py /tmp/kunde /tmp/intern     # Ort und Überschrift (Suche, Neuladen, Verschieben, Koordinaten), Ladeanzeige

node stadtkarte/tests/test_laserscan.mjs          # Laserscan: Koordinaten, GeoTIFF, Dächer, echte Kacheln, Modell
node stadtkarte/tests/test_daecher.mjs            # Dächer an Eckhäusern: 2.900 Dachflächen, Höhe gegen die Ebenen
node stadtkarte/tests/test_turm.mjs               # Reinigungsturm wie Bambu Studio 2.9: Größe, 15 mm vom Rand, Platz für alle Größen der Kundenversion
node stadtkarte/tests/test_pin.mjs                # Markierung: nichts im Loch des Pin-Kopfs, mindestens 1 mm über den Gebäuden daneben
node stadtkarte/tests/build_variants.mjs          # 15 Testkarten ohne Laserscan
python3 stadtkarte/tests/e2e_laserscan.py /tmp/intern   # Browser-Test mit Laserscan
python3 stadtkarte/tests/e2e.py /tmp/intern       # Browser-Test ohne erreichbare Laserscan-Dienste
python3 stadtkarte/tests/e2e_modell_auftrag.py /tmp/intern   # Abbrechen, Auftrag öffnen/speichern, Downloads
node stadtkarte/tests/browser/build_ldt.mjs       # Testbündel, um echte Dienste im Browser zu prüfen
node lithophanie/tests/test_geometry.mjs 0.3      # Lithophanie: alle Formen und Halterungen
node lithophanie/tests/test_druck.mjs             # Lithophanie: Druckeinstellungen (Wände, Rand, langsamer mit der Höhe, Halterung)
node lithophanie/tests/test_export.mjs /tmp/litho 0.4 \
  && python3 lithophanie/tests/pruefe_projekte.py /tmp/litho <BambuStudio>/resources/profiles/BBL
                                                  # Projektdateien wie Bambu Studio prüfen, wirksame Werte je Objekt
python3 -m lib.bambu_optionen v02.08.02.61        # (in stadtkarte/tests/pylib) Liste der Objekt-Einstellungen aus dem Bambu-Studio-Quellcode erneuern
```

Die Browser-Tests brauchen Playwright und Chrome und bilden das Netz nach (keine echten Abrufe). Die Laserscan-Tests arbeiten mit echten, mitgelieferten basemap.de-Kacheln vom Campus Südstadt Rostock.

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll – Claude baut, testet und pusht beide Repositories.

## Woher es kommt

Zusammengeführt aus dem früheren Lithophanie-Generator und dem früheren Stadtkarten-Generator (eigene Repositories bis 15.12.2026, jetzt vollständig hier enthalten) sowie dem Laserscan-Experiment „Campus AUF Rostock“ vom 11.12.2026. Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettete Fremdsoftware und Schriften: [LIZENZEN.txt](LIZENZEN.txt).

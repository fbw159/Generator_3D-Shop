# 3D-Shop – Kundenversion

Die Seiten, auf denen Kundinnen und Kunden des 3D-Druckservice Rostock ihr Stück selbst gestalten: eine **Lithophanie** aus einem eigenen Foto oder eine **3D-Stadtkarte** ihres Lieblingsortes. Die Bedienung ist bewusst schlicht – nur das Nötigste. Alles Weitere schreiben Kund:innen als Wunsch in das Kommentarfeld.

**Online:** https://fbw159.github.io/3D-Shop_Kundenversion/ – sobald GitHub Pages eingeschaltet ist (Settings → Pages → Branch `main`, Ordner `/ (root)`).

**Version 1.0 · Stand 11.12.2026 · Testbetrieb** (Aufträge werden noch nicht übertragen, sondern heruntergeladen)

<p><img src="bilder/startseite.png" width="49%" alt="Startseite der Kundenversion"> <img src="bilder/lithophanie.png" width="49%" alt="Lithophanie gestalten: Vorschau mit Licht von hinten"></p>
<p><img src="bilder/stadtkarte.png" width="49%" alt="Stadtkarte gestalten: die Karte unter dem Rahmen verschieben, Beschriftung und Farben sieht man sofort"> <img src="bilder/stadtkarte_3d.png" width="49%" alt="3D-Vorschau der Stadtkarte"></p>
<p><img src="bilder/fertig.png" width="49%" alt="Bestätigung nach „Auftrag abschicken“ mit Auftragsnummer und Zusammenfassung"> <img src="bilder/handy.png" width="24%" alt="Lithophanie auf dem Handy"></p>

Die Bildschirmfotos stammen aus dem automatischen Test (Kartenkacheln und Kartendaten dort nachgebildet).

---

## Was Kund:innen wählen

| Schritt | Lithophanie | 3D-Stadtkarte |
|---|---|---|
| 1 | Foto laden, Ausschnitt verschieben, zoomen, drehen | Ort suchen; die Karte unter dem Rahmen verschieben und zoomen – was im Rahmen liegt, wird gedruckt |
| 2 | Form: flach (Rechteck, runde Ecken, Rundbogen, Oval, Kreis, Herz), gebogen oder Lampe | Form: Quadrat, Rechteck, Kreis, Sechseck · Größe 15, 18 oder 21 cm (Rechteck und Sechseck groß 23 cm) · aufhängen oder hinstellen |
| 3 | Größe: klein, mittel, groß (Höhe passend zum Foto) | Beschriftung oben und unten (auch Koordinaten), drei Schriften |
| 4 | Halterung (Standfuß, Leuchtsockel für LED-Teelichter, Bogenfuß, Lampensockel oder ohne) und ihre Farbe | Farben: sechs Vorlagen |
| 5 | Wünsche | Markierung: Herz, Stern oder Punkt, auf der Karte verschiebbar |
| 6 | – | Wünsche |

Alles andere bleibt auf den Standardwerten des Generators (Dicken, Rahmenbreite, Karteninhalte, Gelände, Rückseite …). Amtliche 3D-Gebäude und Geländedaten (Laserscan) werden automatisch genutzt, wo es sie gibt. Die 3D-Vorschau der Stadtkarte entsteht auf Knopfdruck, die der Lithophanie sofort – mit Licht von hinten.

## „Auftrag abschicken“ (Testbetrieb)

Noch wird nichts übertragen. Der Browser lädt stattdessen **`Auftrag_<Nummer>.zip`** herunter – genau das, was später beim Druckservice ankommen soll:

| Datei | Inhalt |
|---|---|
| `<Nummer>_….3mf` | druckfertiges Projekt für Bambu Studio (P1S, Filamente und Platten vorbelegt) |
| `auftrag.json` | alle Einstellungen und Daten (Stadtkarte mit Karten- und Laserscan-Daten, Lithophanie mit Foto) und die Kundenangaben |
| `vorschau.png` | Ansicht des Produkts |
| `LIESMICH.txt` | Zusammenfassung mit dem Wunsch der Kundin oder des Kunden und den Quellenangaben |

Auftragsnummern: `SK-JJMMTT-XXXX` für Stadtkarten, `LI-JJMMTT-XXXX` für Lithophanien.

**Weiterbearbeiten:** Im internen [Generator 3D-Shop](https://github.com/fbw159/Generator_3D-Shop) auf der Startseite oder oben links **„Auftrag öffnen“** wählen und die ZIP-Datei (oder `auftrag.json`) laden. Der passende Generator öffnet sich mit allen Einstellungen, der Wunsch steht in einem gelben Kasten oben in der Seitenleiste. Stadtkarten entstehen dort ohne neuen Datenabruf; alle Einstellungen lassen sich ändern.

## Dateien

```
3D-Shop_Kundenversion/
├── index.html         Startseite (Lithophanie oder Stadtkarte)
├── lithophanie.html   Lithophanie gestalten (eine Datei, läuft ohne Internet)
├── stadtkarte.html    3D-Stadtkarte gestalten (eine Datei, lädt Kartendaten aus dem Internet)
├── LIZENZEN.txt       Lizenzen der eingebetteten Bibliotheken und Schriften
├── README.md
└── bilder/            Bildschirmfotos für diese Übersicht
```

Die Seiten werden gebaut, nicht von Hand bearbeitet. Der Quellcode liegt im Repository [Generator_3D-Shop](https://github.com/fbw159/Generator_3D-Shop), Ordner `quellcode/kunde` (Oberfläche). Rechenkern, 3D-Vorschau, Datenabruf und Auftragsdatei teilen sich Kundenversion und interne Fassung – Verbesserungen dort kommen beim nächsten Bauen automatisch auch hier an.

```
cd Generator_3D-Shop/quellcode
npm install                                    # einmalig
node build.mjs                                 # interne Fassung + Kundenversion (nach ../../3D-Shop_Kundenversion)
node build.mjs --kunde /tmp/kunde              # nur die Kundenversion, in einen anderen Ordner
python3 kunde/tests/kunde_e2e.py /tmp/kunde    # Browser-Test: gestalten, abschicken, im internen Generator öffnen
```

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

## Vor dem echten Start

- Auftrag übertragen statt herunterladen (z. B. Warenkorb des Shops, E-Mail oder eigener Server) und Preise anzeigen.
- Impressum, Datenschutzerklärung (das Foto wird übertragen; Kartendienste wie OpenStreetMap, Nominatim, Overpass und basemap.de sehen die IP-Adresse), AGB und Widerrufsbelehrung (Ausnahme für personalisierte Stücke, siehe Wissensspeicher Dokument 03).
- Nutzungsregeln der öffentlichen Kartendienste beachten: OSM-Kacheln, Nominatim und Overpass sind für geringe Last gedacht. Bei vielen Besuchen einen eigenen oder kommerziellen Dienst einbinden.
- Quellenangaben gehören ins Angebot und auf den Beileger – sie stehen in `LIESMICH.txt` jedes Auftrags.

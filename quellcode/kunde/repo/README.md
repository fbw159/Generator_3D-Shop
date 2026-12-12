# 3D-Shop – Kundenversion

Die Seiten, auf denen Kundinnen und Kunden des 3D-Druckservice Rostock ihr Stück selbst gestalten: eine **Lithophanie** aus einem eigenen Foto oder eine **3D-Stadtkarte** ihres Lieblingsortes. Die Bedienung ist bewusst schlicht – nur das Nötigste. Alles Weitere schreiben Kund:innen als Wunsch in das Kommentarfeld.

**Online:** https://fbw159.github.io/3D-Shop_Kundenversion/ – sobald GitHub Pages eingeschaltet ist (Settings → Pages → Branch `main`, Ordner `/ (root)`).

**Version 1.1.1 · Stand 12.12.2026 · Testbetrieb** (Aufträge werden noch nicht übertragen, sondern heruntergeladen) – seit 1.1: 3D-Ansicht vor dem Abschicken, Anzahl der Teelichter wählbar

<p><img src="bilder/startseite.png" width="49%" alt="Startseite der Kundenversion"> <img src="bilder/stadtkarte.png" width="49%" alt="Stadtkarte gestalten: die Karte unter dem Rahmen verschieben, Beschriftung und Farben sieht man sofort"></p>
<p><img src="bilder/stadtkarte_3d.png" width="49%" alt="3D-Ansicht der Stadtkarte mit Zusammenfassung, Wunschfeld und „Auftrag abschicken“"> <img src="bilder/lithophanie_3d.png" width="49%" alt="3D-Ansicht der Lithophanie im Licht: Herz auf dem Leuchtsockel mit drei Teelichtern"></p>
<p><img src="bilder/lithophanie.png" width="49%" alt="Lithophanie gestalten: Foto, Form, Größe, Halterung"> <img src="bilder/fertig.png" width="49%" alt="Bestätigung nach „Auftrag abschicken“ mit Auftragsnummer und Zusammenfassung"></p>
<p><img src="bilder/handy.png" width="24%" alt="3D-Ansicht der Stadtkarte auf dem Handy"></p>

Die Bildschirmfotos stammen aus dem automatischen Test (Kartenkacheln und Kartendaten dort nachgebildet).

---

## Ablauf

1. **Gestalten** – nur das Nötigste:

   | | Lithophanie | 3D-Stadtkarte |
   |---|---|---|
   | 1 | Foto laden, Ausschnitt verschieben, zoomen, drehen | Ort suchen; die Karte unter dem Rahmen verschieben und zoomen – was im Rahmen liegt, wird gedruckt |
   | 2 | Form: flach (Rechteck, runde Ecken, Rundbogen, Oval, Kreis, Herz), gebogen oder Lampe | Form: Quadrat, Rechteck, Kreis, Sechseck · Größe 15, 18 oder 21 cm (Rechteck und Sechseck groß 23 cm) · aufhängen oder hinstellen |
   | 3 | Größe: klein, mittel, groß (Höhe passend zum Foto) | Beschriftung oben und unten (auch Koordinaten), drei Schriften |
   | 4 | Halterung (Standfuß, Leuchtsockel, Bogenfuß, Lampensockel oder ohne) und ihre Farbe; bei Halterungen mit Licht die Anzahl der LED-Teelichter (1 bis 4) | Farben: sechs Vorlagen |
   | 5 | – | Markierung: Herz, Stern oder Punkt, auf der Karte verschiebbar |

   **Teelichter:** Vorgewählt ist die Empfehlung des Generators für Form und Größe. Was nicht passt, ist gesperrt und nennt den Grund (z. B. „Für 2 Teelichter ist die Lampe zu schmal (ab Ø 102 mm).“). Beim flachen Leuchtsockel sind mehr Teelichter möglich als unter das Bild passen – der Sockel wird dann länger, die Seite sagt wie lang. Passt die gewählte Anzahl nach einer Änderung der Größe nicht mehr, gilt wieder die Empfehlung (mit Hinweis).

   Alles andere bleibt auf den Standardwerten des Generators (Dicken, Rahmenbreite, Karteninhalte, Gelände, Rückseite …). Amtliche 3D-Gebäude und Geländedaten (Laserscan) werden automatisch genutzt, wo es sie gibt.
2. **Weiter zur 3D-Ansicht** – das fertige Modell der gewählten Einstellungen als 3D-Ansicht: drehen (ziehen), zoomen (Mausrad, zwei Finger oder Knöpfe + und −), Ansicht zurücksetzen, bei der Lithophanie Licht an und aus. Daneben die Zusammenfassung und das Feld für Wünsche. Herunterladen lässt sich das Modell nicht.
3. **Auftrag abschicken** – den Knopf gibt es erst in der 3D-Ansicht. Wer zurück zur Gestaltung geht und etwas ändert, sieht vor dem Abschicken zuerst das neue Modell.

## „Auftrag abschicken“ (Testbetrieb)

Noch wird nichts übertragen. Der Browser lädt stattdessen **`Auftrag_<Nummer>.zip`** herunter – genau das, was später beim Druckservice ankommen soll (die Druckdatei entsteht erst in diesem Moment):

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
node build.mjs /tmp/intern                     # interne Fassung für den Test
python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern   # Browser-Test: gestalten, 3D-Ansicht, abschicken, im internen Generator öffnen
```

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll.

## Versionen

- **1.1.1** (12.12.2026): Abschicken rechnet neu, falls das Modell nach einem Abbruch nicht mehr im Speicher ist; Zusammenfassung der Lithophanie in der 3D-Ansicht immer aktuell; Hinweis zum Foto angepasst (es wird mit dem Auftrag übertragen).
- **1.1** (11.12.2026): Vor dem Abschicken kommt die 3D-Ansicht des fertigen Modells (drehen, zoomen, nicht herunterladbar); „Auftrag abschicken“ gibt es erst dort. Bei der Lithophanie lässt sich die Anzahl der Teelichter wählen. Auf dem Handy passt die Stadtkarte in der 3D-Ansicht ganz ins Bild.
- **1.0** (11.12.2026): erste Fassung.

## Vor dem echten Start

- Auftrag übertragen statt herunterladen (z. B. Warenkorb des Shops, E-Mail oder eigener Server) und Preise anzeigen.
- Impressum, Datenschutzerklärung (das Foto wird übertragen; Kartendienste wie OpenStreetMap, Nominatim, Overpass und basemap.de sehen die IP-Adresse), AGB und Widerrufsbelehrung (Ausnahme für personalisierte Stücke, siehe Wissensspeicher Dokument 03).
- Nutzungsregeln der öffentlichen Kartendienste beachten: OSM-Kacheln, Nominatim und Overpass sind für geringe Last gedacht. Bei vielen Besuchen einen eigenen oder kommerziellen Dienst einbinden.
- Quellenangaben gehören ins Angebot und auf den Beileger – sie stehen in `LIESMICH.txt` jedes Auftrags.

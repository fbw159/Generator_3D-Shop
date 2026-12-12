# Liste für die nächste Version

Wünsche und Änderungen für die nächste Überarbeitung des Generator 3D-Shop (übernommen aus dem Stadtkarten-Generator). Erledigte Punkte wandern mit Datum nach unten.

## Offen

1. **Ausschnitt und Markierung gemeinsam verschieben** (gewünscht am 11.12.2026)
   - Heute: Die Markierung (Herz, Stern, Punkt, Pin) liegt auf der Karte genau über dem Griff des Ausschnitts (⊕). Beim Ziehen erwischt man entweder den Ausschnitt oder die Markierung. Zieht man die Markierung, bleibt der Ausschnitt stehen, und die Markierung sitzt danach an einem festen Punkt neben der Mitte.
   - Gewünscht: Ziehen verschiebt immer Ausschnitt und Markierung zusammen; die Markierung bleibt in der Kartenmitte.
   - Erst wenn man ausdrücklich wählt, dass die Markierung nicht in der Kartenmitte liegen soll (etwa ein Schalter „Markierung frei platzieren“ in Schritt 5), lässt sie sich einzeln ziehen. „Auf Kartenmitte“ schaltet das wieder zurück.
   - Ansatz: In `quellcode/stadtkarte/src/ui/mapview.js` die Markierung nur dann ziehbar machen, wenn sie frei platziert werden darf; sonst verschiebt Ziehen an der Markierung den Ausschnitt. In `quellcode/stadtkarte/src/ui/main.js` den Schalter in Schritt 5 ergänzen; „Auf Suchergebnis“ schaltet ihn ein.
   - Die Kundenversion löst das schon anders (11.12.2026): Der Rahmen steht fest, die Karte wird darunter verschoben und gezoomt, die Markierung wandert in der Mitte mit, bis man sie selbst zieht (`quellcode/kunde/sucher.js`). Das ließe sich als Ansicht für die interne Fassung übernehmen.

2. **Bäume aus dem Laserscan** (zurückgestellt am 11.12.2026: sah im Experiment seltsam aus)
   - Im Experiment „Campus AUF“ entstanden Bäume aus Oberflächen- minus Geländemodell. Erst wieder aufnehmen, wenn eine Darstellung gefunden ist, die im Druck gut wirkt (z. B. nur große Baumgruppen, eigene Farbe).

3. **Weitere Länder für den Laserscan** (Stand 11.12.2026)
   - England (EA LIDAR DTM) und Norwegen (Kartverket DTM): Die Dienste geben die Daten nicht für Abrufe aus dem Browser frei (CORS). Möglich wäre ein kleiner eigener Zwischenserver – dann aber mit Betrieb und Kosten.
   - Spanien: Kanaren fehlen (andere Projektion, Coverage `Elevacion4083_5`).
   - Japan: PLATEAU bietet 3D-Gebäude für rund 200 Städte als 3D Tiles; je Stadt eine eigene Adresse, bräuchte einen Katalog.

4. **Kundenversion: vom Testbetrieb zum echten Shop** (Stand 11.12.2026)
   - „Auftrag abschicken“ überträgt den Auftrag (Warenkorb im Shop, E-Mail oder eigener Server) statt ihn herunterzuladen; Preise anzeigen.
   - Impressum, Datenschutzerklärung (Foto, Kartendienste), AGB und Widerrufsbelehrung (Ausnahme für personalisierte Stücke) verlinken.
   - Last auf den öffentlichen Kartendiensten (OSM-Kacheln, Nominatim, Overpass) im Blick behalten; bei vielen Besuchen eigenen oder kommerziellen Dienst nutzen.
   - Größen der Kundenversion: „Groß“ ist bei Quadrat und Kreis 21 cm, weil darüber der Reinigungsturm nicht mehr neben die Karte passt. Größere Karten nur einfarbig/zweifarbig oder intern.

## Erledigt

- **12.12.2026:** Version 1.1.1 (Prüfung beider Generatoren und der Kundenversion):
  - Stadtkarte: Nach „Abbrechen“ während der Berechnung blieben die Downloads aktiv und brachen mit „Cannot read properties of null“ ab. Jetzt sind sie gesperrt; bricht man während des Kartenabrufs ab, bleibt das vorige Modell nutzbar.
  - Stadtkarte: „Auftrag öffnen“ nach einem erzeugten Modell ließ das alte Modell samt Downloads stehen, und „Auftrag speichern“ sicherte dessen Einstellungen mit den Kundenangaben des neuen Auftrags. Jetzt wird das alte Modell verworfen; „Auftrag speichern“ sichert immer die aktuellen Einstellungen, „Alles (.zip)“ die des erzeugten Modells.
  - Kundenversion: Abschicken prüft, ob das Modell noch im Rechenprozess liegt (sonst wird neu gerechnet); die Zusammenfassung der Lithophanie wird nachgezogen, wenn das Modell beim Wechsel in die 3D-Ansicht noch nicht fertig war; Hinweis zum Foto stimmt jetzt auch für abgeschickte Aufträge.
  - Texte: Startseite „sechs Umrisse“ (statt fünf), Hinweis auf „Generator starten.bat“ in der Stadtkarte, doppelt maskierte Zeichen im Prüfbericht.
  - Neuer Browser-Test `stadtkarte/tests/e2e_modell_auftrag.py` für diese Fälle.

- **11.12.2026:** Kundenversion 1.1: vor dem Abschicken eine 3D-Ansicht des fertigen Modells (drehen, zoomen, nicht herunterladbar), „Auftrag abschicken“ erst dort; Anzahl der Teelichter bei der Lithophanie wählbar.

- **11.12.2026:** Kundenversion im eigenen Repository [3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion) (nur das Nötigste, Wunschfeld, „Auftrag abschicken“ als Download im Testbetrieb) und Knopf **„Auftrag öffnen“** in der internen Fassung (Version 1.1).

- **11.12.2026:** Lithophanie- und Stadtkarten-Generator in einem Programm mit Startseite; Stadtkarte wahlweise mit Laserscan (amtliche 3D-Gebäude und Gelände in DE, CH, NL, FR; Gelände auch ES, CZ, US, JP).

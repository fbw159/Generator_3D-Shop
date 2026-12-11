# Liste für die nächste Version

Wünsche und Änderungen für die nächste Überarbeitung des Generator 3D-Shop (übernommen aus dem Stadtkarten-Generator). Erledigte Punkte wandern mit Datum nach unten.

## Offen

1. **Ausschnitt und Markierung gemeinsam verschieben** (gewünscht am 11.12.2026)
   - Heute: Die Markierung (Herz, Stern, Punkt, Pin) liegt auf der Karte genau über dem Griff des Ausschnitts (⊕). Beim Ziehen erwischt man entweder den Ausschnitt oder die Markierung. Zieht man die Markierung, bleibt der Ausschnitt stehen, und die Markierung sitzt danach an einem festen Punkt neben der Mitte.
   - Gewünscht: Ziehen verschiebt immer Ausschnitt und Markierung zusammen; die Markierung bleibt in der Kartenmitte.
   - Erst wenn man ausdrücklich wählt, dass die Markierung nicht in der Kartenmitte liegen soll (etwa ein Schalter „Markierung frei platzieren“ in Schritt 5), lässt sie sich einzeln ziehen. „Auf Kartenmitte“ schaltet das wieder zurück.
   - Ansatz: In `quellcode/stadtkarte/src/ui/mapview.js` die Markierung nur dann ziehbar machen, wenn sie frei platziert werden darf; sonst verschiebt Ziehen an der Markierung den Ausschnitt. In `quellcode/stadtkarte/src/ui/main.js` den Schalter in Schritt 5 ergänzen; „Auf Suchergebnis“ schaltet ihn ein.

2. **Bäume aus dem Laserscan** (zurückgestellt am 11.12.2026: sah im Experiment seltsam aus)
   - Im Experiment „Campus AUF“ entstanden Bäume aus Oberflächen- minus Geländemodell. Erst wieder aufnehmen, wenn eine Darstellung gefunden ist, die im Druck gut wirkt (z. B. nur große Baumgruppen, eigene Farbe).

3. **Weitere Länder für den Laserscan** (Stand 11.12.2026)
   - England (EA LIDAR DTM) und Norwegen (Kartverket DTM): Die Dienste geben die Daten nicht für Abrufe aus dem Browser frei (CORS). Möglich wäre ein kleiner eigener Zwischenserver – dann aber mit Betrieb und Kosten.
   - Spanien: Kanaren fehlen (andere Projektion, Coverage `Elevacion4083_5`).
   - Japan: PLATEAU bietet 3D-Gebäude für rund 200 Städte als 3D Tiles; je Stadt eine eigene Adresse, bräuchte einen Katalog.

## Erledigt

- **11.12.2026:** Lithophanie- und Stadtkarten-Generator in einem Programm mit Startseite; Stadtkarte wahlweise mit Laserscan (amtliche 3D-Gebäude und Gelände in DE, CH, NL, FR; Gelände auch ES, CZ, US, JP).

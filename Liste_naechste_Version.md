# Liste für die nächste Version

Wünsche und Änderungen für die nächste Überarbeitung des Generator 3D-Shop (interne Fassung und Kundenversion). Erledigte Punkte wandern mit Datum nach unten.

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
   - Größen der Kundenversion: „Groß“ ist bei Quadrat und Kreis 21 cm, weil darüber der Reinigungsturm nicht mehr mit auf die Platte passt (bei 21 cm steht die Karte seit 2.9 dafür am Rand). Größere Karten nur einfarbig/zweifarbig oder intern.

5. **Lithophanie: Foto-Ausschnitt selbst aufziehen statt zoomen** (gewünscht am 13.12.2026)
   - Den Ausschnitt des Fotos direkt mit der Maus bzw. dem Finger aufziehen und an Ecken und Kanten anpassen (wie ein Zuschneide-Rahmen), statt ihn nur über Zoom und Verschieben festzulegen. Gilt für die interne Fassung und die Kundenversion.
   - Offen: Bei Formen mit festem Seitenverhältnis (Herz, Kreis, Lampe) bleibt der Rahmen gebunden; frei nur bei Rechteck/Oval – oder ändert der Rahmen dort gleich die Bildmaße?

6. **Weitere Generatoren in beide Fassungen** (seit 15.12.2026 vorbereitet)
   - Die Liste `quellcode/gemeinsam/produkte.js` und `BAU` in `quellcode/build.mjs` nehmen neue Generatoren auf; Startseiten, Kopfzeilen und „Auftrag öffnen“ kennen sie dann automatisch (Anleitung im README, „Neuen Generator hinzufügen“). Naheliegend: der Topografie-Generator (bisher eigenes Repository auf Lennarts Konto).

## Erledigt

- **16.12.2026:** Version 2.9 (interne Fassung und Kundenversion) – Reinigungsturm, Ort und Ladeanzeige (Wünsche vom 16.12.2026):
  - **Reinigungsturm bei 21 cm:** Bisher rechnete der Generator den Turm mit alten Werten (45 mm³ je Wechsel, 42,5 × 27,5 mm) und viel Zuschlag und suchte nur neben der Karte Platz – bei Quadrat und Kreis mit 21 cm und Gelände schaltete er den Turm aus. Jetzt rechnet `quellcode/stadtkarte/src/core/checks.js` (`towerShape`, `towerPreSlice`) wie Bambu Studio 2.9: Quadrat vor dem Slicen (PLA Basic, vier Filamente: 31,6 mm), echter Turm nach dem Slicen (Kern 28,5 × 27,5 mm, Rippen über die Ecken, 3 mm Rand: etwa 40 × 39 mm), Spülvolumen je Filament (PLA Basic und PETG HF 30, sonst 45 mm³). `placeOne` in `model.js` stellt Karte und Turm mit 5 mm Abstand nahe der Mitte auf; wird es knapp, rückt die Karte an den Rand und der Turm daneben (21 cm: knapp 4 mm Abstand). Frei bleiben die gesperrte Ecke und die Reinigungslinie des P1S (unterste 3 mm). Die Projektdatei hat den Turm an der berechneten Stelle; in der Zusammenbau-Ansicht stehen Füße und Ständer an der Karte (sonst meldete Bambu Studio „Isolierte Objekte erkannt“). Test: `stadtkarte/tests/test_turm.mjs` (in `npm test`).
  - **Ort und Überschrift:** Der Generator merkte sich nur im offenen Fenster, was er selbst eingetragen hatte – nach dem Neuladen blieb ein früherer Ort stehen (Testauftrag SK-261216-56U3: Karte in Hamburg, Ort „Wismar“); Verschieben der Karte und Koordinaten änderten den Ort nie. Jetzt folgen Ort und Überschrift (intern auch der Name des Auftrags) der gewählten Adresse, bis man selbst etwas eintippt (`nameManual`, `text.topManual`, mit den Einstellungen und im Auftrag gespeichert; ein geleertes Feld folgt wieder dem Ort). Steht die Karte mehr als 500 m vom bekannten Ort entfernt (verschoben, Koordinaten, gespeicherter Stand), fragt `PlaceFollower` in `engine.js` einmal bei Nominatim nach dem Ort der Kartenmitte. Ältere Stände: Eine Überschrift, die nicht der Ortsname ist, gilt als von Hand eingegeben. Test: `kunde/tests/ort_e2e.py`.
  - **Ladeanzeige der Kundenversion:** beim Laden nur „Kartendaten laden …“ – keine Server, Quellen oder Datenmengen; „Die Kartenserver sind gerade ausgelastet – neuer Versuch in … s“ bleibt. Intern bleibt die ausführliche Anzeige.

- **16.12.2026:** Version 2.8.1 (interne Fassung und Kundenversion) – Wunschfeld der Kundenversion ohne Farbbeispiel:
  - Der Platzhalter im Wunschfeld der Stadtkarte hieß „z. B. „Das Herz bitte genau auf unser Haus“ oder „Schrift lieber in Gold““. Weil die Schrift immer schwarz ist und die Farben fest sind, hätten Kund:innen denken können, Gold ginge. Jetzt: „z. B. „Den Pin bitte genau auf unser Haus““ (`quellcode/kunde/stadtkarte.html`). Der Browser-Test prüft, dass dort kein Farbwunsch steht.

- **16.12.2026:** Version 2.8 (interne Fassung und Kundenversion) – Pin ohne Gebäude im Loch (Wunsch vom 15.12.2026, bisher Punkt 7):
  - Vorher ragten im Loch des Pin-Kopfs Gebäude, Straßen und Grün aus der Karte (gesehen an einer Hamburger Testkarte, 900 m), weil `quellcode/stadtkarte/src/core/model.js` die Form der Markierung samt Loch abzog.
  - Jetzt wird unter dem ganzen Umriss der Markierung ohne Loch abgezogen (neu `filled2` in `quellcode/stadtkarte/src/core/geo.js`): keine OSM- und keine amtlichen 3D-Gebäude, keine Straßen und keine Bahn, kein Grün. Im Loch sieht man nur den Untergrund – die Landfläche, steht der Pin im Wasser, das Wasser. Die Markierung selbst behält ihr Loch; Herz, Stern und Punkt haben keins und bleiben wie bisher.
  - Test: neuer `stadtkarte/tests/test_pin.mjs` in `npm test` (Gebäude, Fußweg, Park, See, Herz, Campus mit amtlichen 3D-Gebäuden); er schlug mit dem alten Stand bei Gebäuden, Straßen, Grün und den amtlichen Gebäuden an.

- **15.12.2026:** Version 2.7 (interne Fassung und Kundenversion) – Fuß- und Radwege standardmäßig an, nur bei kleinem Ausschnitt:
  - Kundenversion: Fuß- und Radwege immer an (keine Auswahl), auch ein früher gespeicherter Stand bekommt sie. Gezeichnet werden sie nur bis Maßstab 1:8.000 – Quadrat und Kreis: Klein bis etwa 1 km, Mittel 1,2 km, Groß 1,5 km (genau 1.456 m); Rechteck und Sechseck groß 1,6 km. Darüber entfallen sie von selbst. Der Text unter dem Regler sagt „mit Fuß- und Radwegen“ bzw. „Fuß- und Radwege nur bis etwa … km“, die Zusammenfassung (auch `LIESMICH.txt`) „mit Fuß- und Radwegen“ bzw. „ohne Fuß- und Radwege“; `auftrag.json` hat `params.include.footways: true`.
  - Interne Fassung: Fuß- und Radwege standardmäßig an (Schritt 6, abschaltbar), ein gespeicherter Stand von vorher bekommt sie einmal eingeschaltet. Der Hinweis unter dem Maßstab sagt über 1:8.000 „Fuß- und Radwege entfallen (gibt es bis 1:8.000)“, der Prüfbericht nennt die Zahl der Wege. Aufträge bis 2.6 enthalten „aus“ und entstehen weiter wie damals.
  - Rechenkern: eine Grenze für alles Feine (`FOOTWAY_MPMM` in `quellcode/stadtkarte/src/core/features.js`): Fuß- und Radwege, Treppen, Feldwege – und Parkplatzgassen und Grundstückszufahrten, die nur mit dem Schalter kommen und bisher bis 1:13.000 gezeichnet wurden. Über 1:8.000 ist das Modell damit genau dasselbe wie ohne Fuß- und Radwege (Test). Die Datenabfrage holt Wege wie bisher nur bis 1:8.000.
  - Mit echten Daten geprüft (interne Fassung, Quadrat 21 cm, genau 1:8.000, Gelände): Rostock Innenstadt 1.244 → 3.035 Wege, Farbwechsel 78 → 86, Material 239 → 245 g, Druckzeit 6 h 52 min → 7 h 9 min; Hamburg-Langenhorn 52 Wechsel, 198 g, 5 h 14 min. Beide Prüfberichte ohne Fehler, Draufsicht auch in der dichten Rostocker Altstadt gut lesbar (Wege in Parks und Höfen, Gehwege neben Straßen).
  - Tests: neuer Test `stadtkarte/tests/test_wege.mjs` in `npm test` (Grenze, Merkmale, Modell mit und ohne Wege); Browser-Test der Kundenversion und `stadtkarte/tests/e2e.py` um die Wege erweitert.

- **15.12.2026:** Version 2.6 (interne Fassung und Kundenversion) – Pin statt Punkt in der Kundenversion:
  - Markierung der Kundenversion: Herz, Stern, **Pin** (bisher Punkt) – derselbe Pin wie im internen Generator. Auf der Karte steht ein Pin-Bild mit der Spitze auf dem Ort, im Modell genauso (Kopf mit Loch nach Norden); der Knopf zeigt ein Pin-Symbol. Hinweis: „Pin auf der Karte an die gewünschte Stelle ziehen – seine Spitze zeigt auf den Ort.“ Die Prüfung, ob die Markierung im Ausschnitt liegt, rechnet beim Pin mit seinem ganzen Umriss. Gespeicherte Stände mit „Punkt“ werden zum Pin.
  - Browser-Test der Kundenversion jetzt 164 Prüfungen (Pin auf der Karte und im Modell, Auftrag mit Pin intern geöffnet, alter Stand mit „Punkt“).
  - Gesamtprüfung ohne Fehler: alle Tests (`npm test`, 15 Testvarianten mit den Bambu-Profilen und zusätzlich mit Gelände, Ständer und Standfüße, Lithophanie-Export und Projektdateien, Zufallsfälle, Teelichter, alle Browser-Tests). Online mit echten Daten die ganze Kette Kundenversion → Auftrags-ZIP → „Kundenauftrag öffnen“ auf der internen Startseite: Stadtkarte Rostock 21 cm, 1,5 km, mit Pin und Gelände (82 Farbwechsel, Reinigungsturm aus, intern ohne neuen Abruf dasselbe Modell) und Lithophanie mit Testfoto (alle Einstellungen und das Foto übernommen).

- **15.12.2026:** Version 2.5 (interne Fassung und Kundenversion, wieder gleiche Nummer) – Druckeinstellungen der Stadtkarte in der Projektdatei, interne Fassung auf dem Stand der Kundenversion:
  - Projektdatei der Stadtkarte wie bei der Lithophanie: Prozess „0.20mm Standard @BBL X1C“ und für jedes Objekt (Karte, Rahmen, Standfüße, Ständer) 0,20 mm Schichthöhe und Wandgenerator Arachne als Objekt-Einstellungen (`quellcode/stadtkarte/src/core/druck.js`). Gegen `bambu_optionen.json` geprüft (verify3mf.py, pruefe_projekte.py mit den Bambu-Profilen).
  - `LIESMICH.txt` der Kundenaufträge und von „Alles (.zip)“: Abschnitt „Drucken“ (Projekt öffnen statt importieren, Einstellungen, Filamente, Farbwechsel und Reinigungsturm je Platte). Passt der Turm nicht neben die Karte (Gelände, 21 cm), steht das dort und im Prüfbericht („Reinigungsturm aus“ statt bisher „kein Reinigungsturm nötig“).
  - Gelände ist jetzt auch intern Standard (Schalter in Schritt 6 bleibt); ein gespeicherter Stand von vorher bekommt es einmal eingeschaltet. Testvarianten ohne Höhendaten bleiben flach.
  - Regel ab jetzt: Interne Fassung und Kundenversion tragen dieselbe Versionsnummer; jede Änderung der Kundenversion kommt auch in die interne Fassung.

- **15.12.2026:** Kundenversion 2.4 – Stadtkarte immer mit Gelände (Höhenrelief):
  - Gelände ist fest an, mit den Standardwerten des Generators (2-fach überhöht, 0,4-mm-Stufen, höchstens 6 mm, Seen und Meer eben); Höhen wo vorhanden aus dem Laserscan (z. B. DGM5 von basemap.de), sonst Terrain Tiles. Keine neue Auswahl für Kund:innen; Hinweise zu Höhendaten und Filamentwechseln sehen sie nicht. Ohne erreichbare Höhendaten bleibt die Karte flach.
  - `auftrag.json` enthält die Höhendaten, `LIESMICH.txt` ihre Quelle; im internen Generator entsteht die Karte ohne neuen Abruf.
  - Wirkung mit echten Daten (Quadrat 21 cm, 1,8 km; Rostock, Dresden, Würzburg, Stuttgart): Farbwechsel 10 → 58–98, Druckzeit +51–94 min, Material +48–71 g (davon 21–39 g mehr Spülmaterial). Mit Gelände liegen bis zu 4 Farben in einer Schicht, der Reinigungsturm wächst auf 42,5 × 27,5 mm: Bei 21 cm (Quadrat, Kreis) passt er nicht mehr neben die Karte und ist in der Projektdatei aus; bei 18 cm passt er. Rechenzeit und Speicher steigen (dichte Teststadt 1,8 km: 10 → 42 s, 0,9 → 1,6–1,7 GB). Rostock 5 km mit Haken: 48 Wechsel, Prüfbericht ohne Fehler.
  - Browser-Test der Kundenversion jetzt 159 Prüfungen (Höhenkacheln nachgebildet): Gelände im Modell, keine Hinweise für die Kundschaft, Höhendaten und Quelle im Auftrag, intern ohne neue Höhenkacheln.

- **15.12.2026:** Version 2.3 (interne Fassung) und Kundenversion 2.3 – größere Ausschnitte auf Wunsch und Meldungen, wenn der Arbeitsspeicher nicht reicht:
  - Kundenversion Stadtkarte: Haken „Größeren Ausschnitt erlauben“ unter dem Regler. Dann bis etwa 1:27.500, höchstens 5 km (Klein 3,3 km, Mittel 4,1 km, Groß 5 km; Sechseck 3,2 / 4,0 / 5 km). Hinweis dazu: Mehr von der Stadt passt auf die Karte; ab etwa 1:11.000 werden die Häuser zu Häuserblöcken zusammengefasst, Dachformen und sehr kleine Straßen entfallen; „Probieren Sie es gerne aus – in der 3D-Ansicht sehen Sie genau, wie Ihre Karte gedruckt wird“; das Laden dauert etwas länger. Haken ab oder kleinere Größe: Ausschnitt mit Hinweis verkleinert. Über die normale Grenze hinaus nennt es die Zusammenfassung („größerer Ausschnitt gewählt, Häuser als Blöcke“), auch in `LIESMICH.txt`; `auftrag.json` hat dann `auftrag.grosserAusschnitt: true`. Gemessen (Rostock, Block-Modus): 2,5 km 21 s und 0,9 GB, 3,2 km 24 s und 1,0 GB, Prüfbericht ohne Fehler.
  - Arbeitsspeicher reicht nicht (vor allem Handys): Bricht die Berechnung mit einem Speicherfehler ab, steht statt des technischen Textes „Für diesen Ausschnitt reicht der Arbeitsspeicher dieses Geräts nicht. Bitte wählen Sie einen kleineren Ausschnitt oder öffnen Sie die Seite an einem PC.“; der Rechenprozess wird beendet und gibt den Speicher frei. Beendet der Browser die ganze Seite, erkennt die Seite das beim nächsten Laden am Vermerk „Berechnung läuft“ und meldet es mit derselben Empfehlung. Beim normalen Verlassen der Seite und beim Abbrechen wird der Vermerk gelöscht. Dasselbe für die Lithophanie (Empfehlung: kleinere Größe oder PC).
  - Der Rechenprozess meldet jetzt die Art des Fehlers (z. B. RuntimeError des Rechenkerns) mit; daran erkennt die Seite Speicherfehler.
  - Browser-Test der Kundenversion jetzt 154 Prüfungen: Haken und Grenzen, Auftrag mit 3 km, Absturz mitten in der Berechnung (Renderer hart beendet), Speicherfehler mit auf 37,5 MB begrenztem WebAssembly-Speicher.

- **15.12.2026:** Version 2.2 (interne Fassung) und Kundenversion 2.2 – Dächer und größter Ausschnitt der Stadtkarte:
  - Dächer: Jede Dachfläche der amtlichen 3D-Gebäude behält ihre Neigung. Bisher bekamen nur die 1.500 größten Flächen eine genaue Ebene, der Rest wurde flach auf mittlerer Höhe zusammengefasst – in der Steintor-Vorstadt (1 km, 4.761 Flächen) zwei Drittel, bei 2 km über 90 %. Daher die Fehler an Eckhäusern (Giebel des Nachbarflügels stand als Dreieck heraus). Neu: Flächen eines Gebäudes, deren Dach die untere Hülle ihrer Ebenen ist (Sattel-, Walm-, Mansarddach …), werden als ein Körper gebaut (Grundriss hochziehen, mit jeder Ebene abschneiden) – genauer und schneller. Nur Dachteile schmaler als 0,5 mm, die ganz in einem größeren Dach liegen (Kamine, Dachfenster, kleine Gauben), gehen in diesem Dach auf.
  - Geprüft mit echten Daten aus Rostock (Steintor-Vorstadt, Mitte 2 km, Auftrag SK-261214-9CNN), Berlin-Prenzlauer Berg, Leipzig-Süd, München-Haidhausen, Hamburg-Eimsbüttel, Warnemünde und Quedlinburg: Dachfläche mit mehr als 0,25 mm Abweichung vorher 2,3–18 %, jetzt 0,02–0,05 % (2 km: 0,3 %), Prüfbericht überall ohne Fehler. Rechenzeit kürzer (Steintor 14,6 → 10 s, 1,8 km 131 → 36 s), Speicher gleich oder geringer. Neuer Test `test_daecher.mjs` (256 Eckhäuser; mit dem Dach-Code bis 2.1 fiel er durch).
  - Nebenbei behoben: Ergänzen der OSM-Gebäude bei großen Ausschnitten sehr langsam (über 100 s bei 2 km, jetzt Sekunden); Prüfbericht meldete vereinzelt „Teile überschneiden sich“ (Rechenfehler beim Vereinigen) oder „Splitterkörper“ (nadeldünne Reste).
  - Kundenversion: größter Ausschnitt je nach Größe, damit der Maßstab höchstens 1:10.000 ist (bisher bis 8 km): Klein 1,2 km (Sechseck 1,1 km), Mittel 1,5 km (Sechseck 1,4 km), Groß 1,8 km (Rechteck 2,0 km, Sechseck 1,9 km). Grund: Ab etwa 1:10.000 fallen in der Altstadt über ein Fünftel der Häuser unter die druckbare Breite (0,5 mm), Dachneigungen sind kaum noch zu sehen; über 1:11.000 werden Häuser zu Blöcken. Wechselt man auf eine kleinere Größe, wird der Ausschnitt mit Hinweis verkleinert; der Text unter dem Regler nennt die Grenze.
  - Kundenversion, behoben: Nach einem Wechsel von Form oder Größe zeigte die Karte unter dem Rahmen nicht genau den eingestellten Ausschnitt (bis zur nächsten Bewegung der Karte).

- **15.12.2026:** Version 2.1 (interne Fassung) und Kundenversion 2.1 – Druckeinstellungen der Lithophanie für den P1S in der Projektdatei, damit in Bambu Studio nichts mehr anzupassen ist:
  - Prozess „0.12mm High Quality @BBL X1C“ (Bambus Qualitätsprofil: Außenwand 60, Innenwand 150, Füllung 180 mm/s, Beschleunigung 4.000/2.000 mm/s²) statt „0.20mm Standard“.
  - Lithophanie: nur Wände (Arachne, Zahl der Wandlinien aus der Rahmendicke), 100 % Füllung als Lückenfüller, Naht hinten, Rand 5 mm bzw. 8 mm bei flachen Bildern über 150 mm und beim Herz ohne Halterung; flach und gebogen ab 10 cm Höhe langsamer (ab 20 cm höchstens 45 mm/s und 1.000 mm/s², Bambu „Slow down by height“).
  - Halterung und Kopfring: 0,20 mm und das Tempo von „0.20mm Standard“ als Objekt-Einstellungen.
  - Intern wählbar: „Innenaufbau“ (nur Wände / 2 Wände + Füllung) für den Vergleich beim Probedruck; Zeile „Druck“ unter „Maße und Gewicht“; Anleitung im Auftragsordner und `LIESMICH.txt` der Kundenaufträge sagen, wie die Datei geöffnet wird.
  - Prüfung: `verify3mf.py` prüft jetzt jede Objekt-Einstellung gegen `bambu_optionen.json` (aus dem Quellcode von Bambu Studio), neue Tests `lithophanie/tests/test_druck.mjs` und `pruefe_projekte.py`.

- **15.12.2026:** Version 2.0 (interne Fassung) und Kundenversion 2.0:
  - Ein Design für beide Fassungen (`quellcode/gemeinsam/design.css`, intern zusätzlich `intern.css`): gleiche Kopfzeile mit Zeichen, Navigation und – intern – „Auftrag öffnen“; links die Bühne, rechts die Schritte, unten in der Leiste Hauptknopf und Downloads; Archivo Black und Fira Sans; Marineblau.
  - Kundenversion ohne Farbauswahl: Stadtkarte immer Weiß, Blau, Schwarz, Grün (Hinweis in der Leiste und in der Zusammenfassung); Lithophanie nur Farbe der Halterung. Neuer Standard auch intern (Vorlage „Standard“, bisheriger Standard als „Klassisch“ weiter wählbar).
  - Handy: Tippflächen mindestens 40 px, Felder mit 16 px (kein Hineinzoomen auf dem iPhone), Querformat mit Bühne links; Browser-Test mit echten Touch-Gesten (Karte ziehen und zoomen, 3D drehen und zoomen, Bildausschnitt) auf fünf Bildschirmgrößen.
  - Liste der Generatoren (`produkte.js`) steuert Startseiten, Navigation, Auftragsnummern und das Öffnen von Aufträgen; Aufträge lassen sich auch per Ziehen und Ablegen öffnen, ein Auftrag des anderen Generators wechselt automatisch dorthin.
  - Behoben: Beim Prüfen der Laserscan-Daten legte sich kurz die Warten-Ebene über die ganze Seite (gleicher Klassenname).
  - Die früheren Einzel-Repositories `stadtkarten-generator` und `lithophanie-generator` sind überholt und seit 15.12.2026 gelöscht; alles steckt hier.

- **12.12.2026:** Version 1.1.1 (Prüfung beider Generatoren und der Kundenversion):
  - Stadtkarte: Nach „Abbrechen“ während der Berechnung blieben die Downloads aktiv und brachen mit „Cannot read properties of null“ ab. Jetzt sind sie gesperrt; bricht man während des Kartenabrufs ab, bleibt das vorige Modell nutzbar.
  - Stadtkarte: „Auftrag öffnen“ nach einem erzeugten Modell ließ das alte Modell samt Downloads stehen, und „Auftrag speichern“ sicherte dessen Einstellungen mit den Kundenangaben des neuen Auftrags. Jetzt wird das alte Modell verworfen; „Auftrag speichern“ sichert immer die aktuellen Einstellungen, „Alles (.zip)“ die des erzeugten Modells.
  - Kundenversion: Abschicken prüft, ob das Modell noch im Rechenprozess liegt (sonst wird neu gerechnet); die Zusammenfassung der Lithophanie wird nachgezogen, wenn das Modell beim Wechsel in die 3D-Ansicht noch nicht fertig war; Hinweis zum Foto stimmt jetzt auch für abgeschickte Aufträge.
  - Texte: Startseite „sechs Umrisse“ (statt fünf), Hinweis auf „Generator starten.bat“ in der Stadtkarte, doppelt maskierte Zeichen im Prüfbericht.
  - Neuer Browser-Test `stadtkarte/tests/e2e_modell_auftrag.py` für diese Fälle.

- **11.12.2026:** Kundenversion 1.1: vor dem Abschicken eine 3D-Ansicht des fertigen Modells (drehen, zoomen, nicht herunterladbar), „Auftrag abschicken“ erst dort; Anzahl der Teelichter bei der Lithophanie wählbar.

- **11.12.2026:** Kundenversion im eigenen Repository [3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion) (nur das Nötigste, Wunschfeld, „Auftrag abschicken“ als Download im Testbetrieb) und Knopf **„Auftrag öffnen“** in der internen Fassung (Version 1.1).

- **11.12.2026:** Lithophanie- und Stadtkarten-Generator in einem Programm mit Startseite; Stadtkarte wahlweise mit Laserscan (amtliche 3D-Gebäude und Gelände in DE, CH, NL, FR; Gelände auch ES, CZ, US, JP).

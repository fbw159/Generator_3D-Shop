# Generator 3D-Shop – interne Fassung (Lithophanien, 3D-Stadtkarten und Reliefkarten für den Bambu Lab P1S)

<p><img src="bilder/startseite.png" width="70%" alt="Startseite der internen Fassung: Kundenauftrag öffnen, Lithophanie, Stadtkarte oder Topografie"></p>

Das Programm des 3D-Druckservice Rostock für uns: alle Einstellungen, Druckdateien und das Bearbeiten von Kundenaufträgen. Auf der Startseite wählt man, was entstehen soll:

- **[Lithophanie](ANLEITUNG_Lithophanie.md)** – aus einem Foto eine Lithophanie (flach, gebogen oder als Lampe) samt passender Halterung. Dunkle Fotos hellt der Generator von selbst auf.
- **[Stadtkarte](ANLEITUNG_Stadtkarte.md)** – 3D-Stadtkarte eines frei wählbaren Ortes – eckig, rund, sechseckig oder als Herz – mit Rahmen, Beschriftung und Markierung, **wahlweise mit Laserscan**: amtliche 3D-Gebäude mit echten Dachformen (Deutschland, Schweiz, Niederlande, Frankreich), mit dem Laserscan vermessene Häuser (Österreich, Südtirol, Tschechien, Norwegen, Großbritannien, Flandern, Spanien, Kanada u. a.) und genaues Gelände in fast ganz Mittel-, West- und Nordeuropa, den USA, Kanada und Japan. **Wahrzeichen und Kirchen** stehen in erkennbarer Form und Höhe auf der Karte. Standardfarben: **Weiß, Marineblau, Schwarz, Grün** (Bambu PLA Matte, Standardpalette).

- **[Topografie](ANLEITUNG_Topografie.md)** – 3D-Reliefkarte von 1 km bis 6.000 km Breite (Tal, Gebirge, Insel, Land, Europa) mit Meer, Seen, Flüssen, eigener Strecke (GPX), Rahmen und Beschriftung, auf Wunsch ohne Rahmen und aus mehreren Karten nebeneinander. Reliefhöhe und Höhenfarben stellt eine **Automatik** ein, mit Reglern zum Nachstellen. Standardfarben: **Weiß, Marineblau, Grau, Grün**; die eigene Strecke ist ein roter Streifen zum Einschieben.

Alle drei liefern eine Projektdatei für Bambu Studio (P1S, Filamente, Platten und alle Druckeinstellungen vorbelegt – in Bambu Studio nichts anpassen) und STL-Dateien. Alles läuft im Browser; nichts muss installiert werden.

**Version 3.13 · Stand 25.12.2026** – interne Fassung und Kundenversion tragen dieselbe Nummer und bleiben auf demselben Stand: Jede Änderung der Kundenversion kommt auch hier an. **Nachtrag vom 25.12.2026, nur Topografie (Hinweise von Lennart):** Flüsse laufen jetzt durchgehend von der Quelle bis ins Meer, in einen See oder einen größeren Fluss und werden zur Mündung hin breiter. Auf der Europakarte sind es knapp 80 statt sieben. In der Kundenversion lassen sich Flüsse und Seen ausschalten. **Nachträge vom 24.12.2026, nur Topografie (Wünsche von Lennart):** Ohne Rahmen hängt eine Reliefkarte jetzt an einem Aufhänger, der hinten einklickt, und bis zu sieben Karten lassen sich nebeneinanderlegen: Das Relief läuft über die Fugen weiter, Klammern halten sie von hinten zusammen. Größere Wasserflächen haben feine Wellen. Die eigene Strecke (GPX) wird als roter Streifen einzeln gedruckt und in eine Nut im Relief eingeschoben, ohne einen Farbwechsel mehr auf der Karte. Schnee läuft in Zungen die Rinnen hinunter, steile Wände bleiben grau, und die Regler für Schnee, Fels und Übergang färben die 3D-Vorschau sofort um (Kundenversion: ein Regler). In Skandinavien wird es nicht mehr zu winterlich, kleine Bergseen kosten keine Farbwechsel mehr. Gespeicherte Aufträge bleiben, wie sie sind. Stadtkarte und Lithophanie sind unverändert, deshalb bleibt die Nummer 3.13. **Neu in 3.13: Stadtkarte in Herzform.** Das Herz ist die fünfte Form in beiden Fassungen, zum Aufhängen und zum Hinstellen. Die zwei Texte laufen auf den Bögen links und rechts, und es gibt einen eigenen Ständer mit V-förmiger Nut, in dem das Herz auf seinen Flanken liegt. Rechts stehen von selbst kurze Koordinaten, bis man etwas anderes einträgt. Karten in den anderen Formen bestehen aus denselben Dreiecken wie in 3.12, Lithophanie und Topografie sind unverändert. **Neu in 3.12: „NUR LED“ ist in die Halterungen der Lithophanie eingeprägt,** damit niemand eine Kerze hineinstellt: im Boden jeder Schale und Mulde, bei Füßen ohne Licht hinter dem Bild. Ältere Aufträge bleiben ohne. Stadtkarte und Topografie sind unverändert. **Neu in 3.11: Lampe und Bilderrahmen gibt es auch in der Kundenversion.** Neues ist ab jetzt immer in beiden Fassungen zu sehen, auch vor dem Testdruck. Soll zum Start etwas fehlen, blendet eine Zeile es aus (`LAMPE_ZEIGEN` und `RAHMEN_ZEIGEN` in `quellcode/kunde/lithophanie.js`). **Neu in 3.10: Auf der Lampe ist das ganze Foto zu sehen.** Bisher lief es einmal um den Zylinder: Von vorn sah man nur etwa ein Drittel davon, bei Hochformat war meist mehr als die Hälfte abgeschnitten, und oben kam kaum Licht an. Jetzt steht das Foto passend oft ringsum (quer zweimal, sonst drei- oder viermal), die Höhe ist auf das 1,35-Fache des Durchmessers begrenzt, und ein weißer Deckel wirft das Licht zurück. Oben kommen so 45 bis 70 % statt 12 bis 19 % des hellsten Lichts an. Aufträge und Einstellungen aus früheren Versionen bleiben, wie sie waren. Stadtkarte und Topografie sind unverändert. **Neu in 3.9: Fehler aus dem großen Prüflauf behoben.** Stadtkarte: Häuser in Baulücken, Plätze mit Insel, Fußgängerbrücken über Flüsse und dünne Burgtürme sind da; Karten mit Häuserblöcken lassen Flüsse frei; sehr große Ausschnitte zeigen wieder die bebaute Fläche; in den Niederlanden gibt es wieder echte 3D-Gebäude. Fehlen beim Laden Daten oder sind sie alt, steht das jetzt im Prüfbericht und in der Kundenversion. Sucht man einen Ortsteil, steht sein Name auf der Karte (Warnemünde statt Rostock), und an der Küste heißt der Ort nicht mehr „Küstengewässer einschließlich Anteil am Festlandsockel“. Reliefkarte: richtige Höhen im hohen Norden (Island lag 67 m zu hoch), Land unter dem Meeresspiegel (Totes Meer, Flevoland), Karten über die Datumsgrenze (Fidschi), Hauptland bei der Suche nach Ländern mit Übersee, Fels an Vulkanen ab der richtigen Höhe, genaues Ufer großer Seen bis 120 km Kartenbreite. Quellenvermerke überall mit dem Wortlaut der Anbieter und den Lizenzadressen. Alles, was davon nicht betroffen ist, besteht aus denselben Dreiecken wie in 3.8. Die Lithophanie ist unverändert. **Neu in 3.8: Lithophanie heller, gleichmäßiger und mit Bilderrahmen.** Dunkle Fotos hellt der Generator von selbst auf, bis das Bild im Mittel knapp 1,9 mm dick ist (Regler und Vergleich vorher/nachher in Schritt 1). Das LED-Teelicht steht bei flachen und gebogenen Bildern auf einer geneigten Säule in halber Bildhöhe statt unten im Sockel: Oben kommen gut 20 bis 30 % statt 1 bis 4 % des hellsten Lichts an, den übrigen Unterschied gleicht die Dicke zur Hälfte aus. Die Vorschau rechnet mit demselben Licht und zeigt dunkle Stellen auch dunkel. Neu ist der Bilderrahmen für die flachen LED-Platten von Bambu in drei Größen, in der Kundenversion bis zum Testdruck ausgeblendet. Zwei neue Druckeinstellungen schließen die meisten Lücken zwischen den Wandlinien (0,7 bis 0,9 statt 8 bis 9 je Schicht). Den Ausschnitt zieht man mit Maus oder Finger direkt im Foto auf. In der Kundenversion geht ein Auftrag erst raus, wenn die Rechte am Foto bestätigt sind. Aufträge und Einstellungen aus früheren Versionen ergeben dasselbe Modell wie bisher. Gedruckt ist davon noch nichts, die Testdrucke stehen in der [Liste](Liste_naechste_Version.md) unter Punkt 5. **Neu in 3.7: Kirchtürme wie in Wirklichkeit.** Wahrzeichen und Kirchen werden auf der Stadtkarte höchstens 20 statt 25 mm hoch, gestaucht wird ab 10 mm und vor allem der Turm; schlanke Türme sind etwas breiter. Die Petrikirche in Rostock ist auf einer Karte mit 21 cm und 1,8 km jetzt 16,2 statt 23,9 mm hoch und 1,7 statt 1,3 mm dick. Der höhere Turm bleibt immer der höhere. Gewöhnliche Häuser, Material und Druckzeit bleiben praktisch gleich, eine Karte ist höchstens gut 29 statt 34 mm hoch. Aufträge bis 3.2 bleiben, wie sie waren; Aufträge aus 3.3 bis 3.6 bekommen beim Öffnen die neuen Höhen. Behoben: Nach der Eingabe von Koordinaten oder einem Sprung in eine andere Stadt konnte noch der alte Ort in Name, Überschrift und Auftrag stehen, wenn die Ortsabfrage langsam oder nicht erreichbar war (Karte von Rostock, Ort „Hamburg“). Jetzt wartet die Berechnung auf den Ort; kommt keine Antwort, bleibt er leer, mit Hinweis. **Neu in 3.6: Kliffküsten und Hügelland höher.** Niedriges Gelände wird auf Reliefkarten mindestens 3 statt 2 % der Kartenbreite hoch, soweit die Höhendaten das hergeben: Königsstuhl 5,9 statt 4,5 mm, Rostock 5,4 statt 3,9 mm, Hamburg 6,3 statt 4,4 mm, ganz Rügen 5,7 statt 4,6 mm. Das kostet gemessen bis zu sieben Farbwechsel und neun Minuten mehr. Ab 600 m Höhenunterschied (Mittelgebirge, Alpen) bleibt die Zielhöhe, wie sie war. Steile kleine Karten – ein Gipfel auf 4 bis 12 km – staucht die Automatik jetzt in feineren Schritten und liegt damit höchstens einen halben statt bis zu drei Millimeter neben ihrer Zielhöhe. Gespeicherte Aufträge bleiben, wie sie sind, bis jemand „Daten neu laden“ drückt. **Neu in 3.5: flaches Land doppelt so hoch.** Küste und Ebene waren auf Reliefkarten fast platt, weil in den alten Höhendaten Wälder und Häuser als Hügel stecken und die Automatik sie klein halten musste. Das Geländemodell aus dem Laserscan zeigt den nackten Boden; auf Karten bis 25 km Breite wird flaches Land deshalb jetzt bis doppelt so hoch (Warnemünde 2,6 statt 1,3 mm, Sylt 3,6 statt 1,8 mm). Das kostet gemessen bis zu acht Farbwechsel und zehn Minuten mehr. Behoben: Öffnete man einen Auftrag über die Startseite, zeigte die Hintergrundkarte weiter den zuletzt benutzten Ort (Topografie und Stadtkarte). Und der Prüfbericht meldete an manchen Küsten zu Unrecht eine Überschneidung. **Neu in 3.4.1: richtige Höhen an Landesgrenzen.** Die Dienste aus Tschechien und Spanien liefern jenseits ihrer Grenze 0 m statt „keine Daten“, der französische am Rand seiner Daten tiefe Löcher. Auf Karten über diese Grenzen (Schneekoppe, Böhmerwald, Monte Viso, Norden von Portugal) stand deshalb schon vor 3.4 ein Loch oder eine Klippe im Gelände, in der Topografie wie in der Stadtkarte. Jetzt kommt das Nachbarland aus seinen eigenen Daten. Karten, die ganz in einem Land liegen, sind unverändert. **Neu in 3.4: genaue Höhen für Reliefkarten in vielen weiteren Ländern.** Bis 25 km Kartenbreite nimmt die Topografie jetzt wie die Stadtkarte das Geländemodell der Vermessungsämter – zum Beispiel in Österreich, Südtirol und Italien, Slowenien, der Slowakei, Polen, Norwegen, Schweden, Finnland, Dänemark, Großbritannien, Belgien, Portugal, Kanada und Neuseeland, dazu in der Schweiz auf Karten ab etwa 5 km Breite. Gipfel stehen damit fast auf ihrer echten Höhe (Triglav 2.856 statt 2.777 m, in Wirklichkeit 2.864 m), Grate und Täler sind schärfer; Farbwechsel und Druckzeit bleiben praktisch gleich. Behoben: In den freien Höhendaten fehlen an manchen Stellen ganze Streifen (Ätna, Hohe Tatra), daraus wurden bisher stumm 0 m; an der deutschen Grenze gab es eine kleine Stufe im Gelände; große Ausschnitte im hohen Norden brachen ab. Aufträge bis 3.3.1 bleiben, wie sie waren – erst „Daten neu laden“ holt die neuen Höhen. Karten in Deutschland sind unverändert. **Neu in 3.3.1:** Liegt das Herz (oder Stern, Punkt, Pin) auf einem Wahrzeichen oder einer Kirche, rückt es direkt daneben; das Bauwerk bleibt ganz und weiß. **Neu in 3.3: Wahrzeichen in der Stadtkarte.** Dom, Rathausturm und Stadttor erkennt man jetzt wieder: Wahrzeichen und Kirchen werden bis 25 mm hoch (seit 3.7 bis 20 mm; bis 3.2 war für alles bei 14 mm Schluss), andere hohe Häuser bis 18 mm. 400 Bauwerke in Deutschland sind hinterlegt, 86 davon mit eigener Form (z. B. Kröpeliner Tor, Brandenburger Tor, Hohenzollernbrücke) – nur solche, deren Architektur frei ist. Intern gibt es dafür einen Schalter in Schritt 6 und eine Tabelle im Prüfbericht, die Kundenversion nennt die Bauwerke in der Zusammenfassung. Aufträge bis 3.2 bleiben, wie sie waren; Lithophanie und Topografie sind unverändert. **Neu in 3.2: bessere Karten außerhalb Deutschlands.** Wo es keine amtlichen 3D-Gebäude gibt, misst die Stadtkarte jedes Haus mit dem Laserscan des Landes aus – Höhe, Traufe, First, Dachform (Österreich, Südtirol, Tschechien, Norwegen, England, Wales, Schottland, Flandern mit Brüssel, Spanien, Estland, Kanada). Genaues Gelände gibt es jetzt in fast ganz Mittel-, West- und Nordeuropa. Die Kartendaten kommen zuerst von private.coffee (Österreich), overpass-api.de ist die Reserve, der russische Server ist raus; sind beide ausgelastet, versucht es der Generator länger. Behoben: In Tschechien und den USA lag das Gelände falsch (in Prag um 55 % gestaucht) – auch in der Topografie. Der Prüfbericht meldete auf dichten Karten manchmal zu Unrecht eine Überschneidung. Das Zusammensetzen dicht bebauter Karten geht viel schneller (Palma 23 statt 63 s Rechenzeit). Karten in Deutschland bleiben, wie sie sind. **Neu in 3.1: die Topografie** – Lennarts Topografie-Generator 4.0 als dritter Generator in beiden Fassungen, im gemeinsamen Design und mit „Auftrag öffnen“. Dabei neu: Automatik für die Reliefhöhe (richtet sich nach dem Gelände statt nur nach der Kartenbreite) und für Fels und Schnee (Klima, Gelände, Maßstab) mit je einem Regler ±50 %, natürliche Übergänge zwischen den Höhenfarben, weißer Rahmen, Markierung als ebene Plattform (wenige Farbwechsel auch am Hang); Gipfel, Orte und Skilifte sind entfallen. Lithophanie und Stadtkarte sind unverändert (der Code für die Plattenbelegung der Stadtkarte liegt jetzt in einer eigenen Datei, die auch die Topografie nutzt). Neu in 3.0.3: Die Halterung der Lithophanie gibt es nur noch in Farben, die wir auf Vorrat haben – neun statt zehn, Gelb (Lemon Yellow) ist nicht mehr dabei (Liste: `Allgemein/Filamente_Standardpalette.xlsx` im Projektordner); gespeicherte Einstellungen und Aufträge mit Gelb bekommen beim Öffnen Beige. Neu in 3.0.2: Mit Standfüßen bzw. Ständer zeigt die 3D-Ansicht der Stadtkarte (intern: 3D-Vorschau *Produkt*) die Karte so, wie sie dann steht – auf ihren Füßen bzw. im Ständer, in deren Farbe; das Vorschaubild ebenso. Karte, Füße und Projektdateien sind unverändert, die Druckplatten-Ansicht auch. Neu in 3.0.1: Material, Spülabfall und Reinigungsturm der Stadtkarte rechnen mit der Dichte der gewählten Filamente (PLA Matte 1,32 g/cm³, PLA Basic 1,26 g/cm³, Werte aus den Bambu-Profilen) – mit dem Standard PLA Matte zeigt der Generator also etwa 5 % mehr Gramm als in 3.0; Geometrie, Farbwechsel, Druckzeit und Projektdateien sind unverändert. Neu in 3.0: Alle Farben kommen aus der Standardpalette des 3D-Druckservice (Bambu PLA Matte; Liste mit Bestelllinks `Allgemein/Filamente_Standardpalette.xlsx` im Projektordner). Stadtkarte: Standard Weiß, Marineblau (Wasser, statt Blau #0086D6), Schwarz, Grün (Grass Green), Profil PLA Matte; Standfüße bzw. Ständer in beiden Fassungen wahlweise weiß oder schwarz; alle Vorlagen aus der Palette; gespeicherte Stände und Aufträge mit den alten Standardfarben bekommen die neuen. Lithophanie: zehn Halterungsfarben aus der Palette in PLA Matte, die Lithophanie selbst bleibt PLA Basic Jade White. Neu in 2.9.3: Standfüße und Ständer der Stadtkarte passen – die Nut ist 0,6 mm breiter als der Rahmen dick ist (vorher 0,3 mm: zwei gedruckte Karten gingen nicht in ihre Füße), und die vordere Nutwand endet 1 mm unter der Karte, damit hohe Häuser am unteren Rand nicht auf ihr aufsitzen. Karte und Rahmen sind unverändert. Neu in 2.9.2: Die Markierung (Pin, Herz, Stern, Punkt) ist nie niedriger als die Gebäude direkt daneben – was sie berührt oder höchstens 2 mm daneben steht, überragt sie um 1 mm; vorher stand ein Pin auf einem hohen Haus wie in einem Loch. Neu in 2.9.1: Der Reinigungsturm steht mindestens 15 mm vom Plattenrand – näher lässt Bambu Studio ihn nicht stehen, bis 2.9 sprang er beim Verschieben in die Karte. Beim Kreis und Sechseck kommt er in eine freie Ecke, beim 21-cm-Quadrat ist er schmal und ohne Rippen (Rippenwand aus, 22 mm breit), damit er neben die Karte passt; so hat jetzt auch PLA Matte bei 21 cm einen Turm. Neu in 2.9: Der Reinigungsturm passt jetzt bei allen Größen der Kundenversion mit auf die Platte und ist in der Projektdatei an; seine Größe rechnet der Generator wie Bambu Studio 2.9. Ort und Überschrift folgen immer der gewählten Adresse, auch nach dem Neuladen der Seite, nach dem Verschieben der Karte in einen anderen Ort und bei Koordinaten; was man selbst eintippt, bleibt. Die Kundenversion zeigt beim Laden nur noch „Kartendaten laden …“ (ausgelastete Kartenserver meldet sie weiter). Neu in 2.8.1: Das Wunschfeld der Kundenversion nennt als Beispiel nur noch „Den Pin bitte genau auf unser Haus“ – kein Farbwunsch mehr, die Farben sind fest. Neu in 2.8: Im Loch des Pin-Kopfs ragt nichts mehr aus der Karte – keine Gebäude (auch keine amtlichen 3D-Gebäude), keine Straßen, kein Grün; man sieht dort nur den Untergrund (Land, im Wasser das Wasser). Neu in 2.7: Fuß- und Radwege sind in beiden Fassungen Standard (hier in Schritt 6 abschaltbar), gezeichnet aber nur bis Maßstab 1:8.000 – bei größeren Ausschnitten entfallen sie von selbst, mit ihnen Parkplatzgassen und Grundstückszufahrten; die Kundenversion sagt unter dem Regler, bis zu welcher Breite sie dabei sind. Neu in 2.6: In der Kundenversion heißt die dritte Markierung „Pin“ statt „Punkt“ – wie hier (intern gibt es weiter Herz, Stern, Punkt und Pin). Neu in 2.5: Die Projektdatei der Stadtkarte enthält die Druckeinstellungen (Prozess „0.20mm Standard“, für alle Teile 0,20 mm und Wandgenerator Arachne); `LIESMICH.txt` von Kundenaufträgen und „Alles (.zip)“ haben einen Abschnitt „Drucken“, der auch sagt, wenn der Reinigungsturm nicht neben die Karte passt; Gelände ist jetzt auch hier Standard (abschaltbar). Kundenversion 2.4: Stadtkarte immer mit Gelände (Höhenrelief, Laserscan-Höhen wo vorhanden). Kundenversion 2.3: Haken „Größeren Ausschnitt erlauben“ (bis 5 km, Häuser als Blöcke) und verständliche Meldungen, wenn der Arbeitsspeicher eines Geräts nicht reicht. Version 2.2: alle Dachflächen der amtlichen 3D-Gebäude mit genauer Neigung (keine Fehler mehr an Eckhäusern), schneller; Kundenversion mit größtem Ausschnitt je nach Größe (Maßstab höchstens 1:10.000). Version 2.1: die Lithophanie-Projektdatei enthält alle Druckeinstellungen für den P1S (Bambus Prozess „0.12mm High Quality“, nur Wände, Rand, langsamer mit der Höhe; Halterung 0,20 mm im Standard-Tempo) – in Bambu Studio muss nichts mehr angepasst werden. Seit 2.0: gleiches Design wie die Kundenversion (Kopfzeile mit beiden Generatoren und „Auftrag öffnen“, links die Bühne, rechts die Schritte), Standardfarben der Stadtkarte Weiß, Blau, Schwarz und Grün, Aufträge auch per Ziehen und Ablegen, eine zentrale Liste der Generatoren für weitere Generatoren (siehe unten). Einzelheiten in [Liste_naechste_Version.md](Liste_naechste_Version.md).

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
| **Notlösung** | `index.html` direkt öffnen | Lithophanie läuft vollständig; bei Stadtkarte und Topografie bleibt die OpenStreetMap-Hintergrundkarte leer (dann zeigen sie die Karte von basemap.de, nur Deutschland). |

Die Lithophanie braucht kein Internet, Fotos bleiben auf dem Rechner. Die Stadtkarte lädt Karten- und Laserscan-Daten live, die Topografie Höhendaten und Gewässer – beide brauchen Internet. Getestet mit Chrome.

---

## Kundenversion und Kundenaufträge

<p><img src="bilder/kundenauftrag.png" width="70%" alt="Kundenauftrag in der Stadtkarte geöffnet: gelber Kasten mit Auftragsnummer und Wunsch"></p>

Für Kundinnen und Kunden gibt es eine eigene, schlichte Fassung im gleichen Design: **[3D-Shop_Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion)** (online unter https://fbw159.github.io/3D-Shop_Kundenversion/, auch auf dem Handy). Sie bietet nur das Nötigste – bei der Stadtkarte Ort, Form und Größe, Beschriftung und Markierung (**keine Farbauswahl**: immer Weiß, Marineblau, Schwarz, Grün – nur die Standfüße weiß oder schwarz), bei der Lithophanie Foto, Form, Größe, Halterung samt **Farbe der Halterung** und Anzahl der Teelichter. Danach kommt eine **3D-Ansicht** des fertigen Modells (drehen, zoomen, nicht herunterladbar) mit Zusammenfassung und Feld für Wünsche; erst dort gibt es **„Auftrag abschicken“**. Das lädt im Testbetrieb die Datei `Auftrag_<Nummer>.zip` herunter: druckfertige 3MF, `auftrag.json` mit allen Einstellungen und Daten, `vorschau.png` und `LIESMICH.txt` mit dem Wunsch. Bei der Lithophanie bestätigt man vorher die Rechte am Foto (seit 3.8).

Seit 3.1 gibt es dort auch die **3D-Reliefkarte** (Topografie): Gebiet, Form und Größe (mit oder ohne Rahmen, auch mehrere Karten nebeneinander), Beschriftung, Markierung und auf Wunsch die eigene Strecke als GPX-Datei – ohne Farbauswahl. In der 3D-Ansicht gibt es zwei Regler: Relief flacher oder höher und im Gebirge weniger oder mehr Fels und Schnee. Auftragsnummern beginnen mit `TO-`.

**Phase 2:** Laut Treffen vom 21.12.2026 kommt die Reliefkarte erst in Phase 2 in den Shop. In der Kundenversion (Testbetrieb) ist sie zum Ausprobieren sichtbar und bleibt es vorerst (Lennart, 24.12.2026); zum echten Start lässt sie sich mit einer Zeile ausblenden: in `quellcode/gemeinsam/produkte.js` beim Eintrag `topografie` `kunde.aktiv: false` setzen und die Kundenversion neu bauen – Kachel, Navigation, Seite und die Nennung auf der Startseite entfallen dann dort, intern bleibt alles.

**Auftrag öffnen** – auf der Startseite im Kasten „Kundenauftrag öffnen“, oben rechts in der Kopfzeile jeder Seite oder einfach die Datei ins Fenster ziehen:

- nimmt die ZIP aus der Kundenversion, „Alles (.zip)“ beider Werkzeuge und die gespeicherten JSON-Dateien („Auftrag speichern“, „Einstellungen sichern“);
- erkennt Stadtkarte, Topografie oder Lithophanie und öffnet den passenden Generator mit allen Einstellungen (Stadtkarten mit Karten- und Laserscan-Daten, Reliefkarten mit Höhendaten, Gewässern und Strecke – also ohne neuen Abruf; Lithophanien mit Foto);
- zeigt oben in der Leiste einen gelben Kasten mit Auftragsnummer, Eingang und dem **Wunsch** der Kundin oder des Kunden (z. B. „Schrift lieber in Gold“);
- danach lässt sich alles wie gewohnt ändern – auch Farben und alles, was die Kundenversion nicht anbietet; beim Speichern bleiben die Kundenangaben im Auftrag.

Die Kundenversion wird aus demselben Quellcode gebaut (`quellcode/kunde`, siehe unten) – Rechenkern, Vorschau, Datenabruf und Auftragsdatei sind dieselben wie hier.

---

## Stadtkarte mit Laserscan – das Wichtigste

<p><img src="bilder/stadtkarte/laserscan_rostock_campus.png" width="49%" alt="Campus Südstadt Rostock mit amtlichen 3D-Gebäuden und Gelände"> <img src="bilder/stadtkarte/laserscan_zuerich.png" width="49%" alt="Zürich Altstadt mit swissBUILDINGS3D"></p>

- Schalter **Laserscan-Daten verwenden** in Schritt 6 *Karteninhalt* (Standard: an). Darunter steht für den gewählten Ausschnitt, welche Daten es dort gibt.
- **Gebäude:** echte Dachformen und gemessene Höhen statt Schätzung – aus amtlichen 3D-Gebäuden oder, seit 3.2, selbst vermessen: Grundriss aus OpenStreetMap, Höhe und Dach aus dem Laserscan. Was dort fehlt (Neubauten), kommt aus OpenStreetMap. Gilt bis etwa 1:11.000; bei größeren Ausschnitten (Häuserblöcke) wie bisher aus OpenStreetMap.
- **Gelände:** Laserscan-Raster von 0,5 bis 5 m statt der freien Höhendaten (etwa 30 m).
- **Wahrzeichen und Kirchen** (seit 3.3) werden bis 20 mm hoch, andere Häuser bis 18 mm; 86 Bauwerke haben eine eigene Form. Die Markierung steht seit 3.3.1 daneben statt darauf. Schalter in Schritt 6, Einzelheiten und Rechte in der Anleitung.
- **Ohne Daten oder Schalter aus:** genau wie bisher.
- **Bäume** aus dem Laserscan sind bewusst (noch) nicht dabei.
- **Quellenvermerk** der amtlichen Daten wird wie der OpenStreetMap-Vermerk in die Rückseite geprägt und gehört auch ins Angebot.

| Land | 3D-Gebäude | Gelände |
|---|---|---|
| Deutschland | LoD2 (basemap.de) | DGM5 (basemap.de) |
| Schweiz | swissBUILDINGS3D (swisstopo) | swissALTI3D (swisstopo) |
| Niederlande | 3D BAG (TU Delft) | AHN |
| Frankreich | BD TOPO, gemessene Höhe, flaches Dach (IGN) | RGE ALTI (IGN) |
| Österreich, Südtirol, Tschechien, Norwegen, England, Wales, Schottland, Flandern mit Brüssel, Spanien, Kanada | vermessen aus dem Laserscan (0,5–2,5 m) | Laserscan, 0,5–5 m |
| Estland | gemessene Höhen (5 m) | 1 m |
| Dänemark, Schweden, Finnland, Polen, Slowakei, Slowenien, Luxemburg, Wallonien, Portugal, Italien, USA, Japan u. a. | OpenStreetMap | 0,4–10 m, meist über Mapterhorn |

Alles Weitere: [ANLEITUNG_Stadtkarte.md](ANLEITUNG_Stadtkarte.md) · Dienste, Lizenzen und Vermerke: [DATENQUELLEN.md](DATENQUELLEN.md).

---

## Topografie – das Wichtigste

<p><img src="bilder/topografie/uebersicht.png" width="70%" alt="Topografie: Tirol um Innsbruck als Relief, daneben die Regler der Automatik"></p>

- **Automatik statt Probieren:** Die Reliefhöhe richtet sich nach dem Gelände (3 bis 8,5 % der Geländebreite, fast ebenes Land weniger, sehr steiles Gelände höchstens 15 %), Fels und Schnee nach Klima, Gelände und Maßstab. Regler stellen nach: Relief bis 50 % flacher oder höher, *Schnee ab* und *Fels ab* in Metern, *Übergang* von gerade bis verzahnt. Die 3D-Vorschau färbt sich dabei sofort um.
- **Natürliche Übergänge** zwischen Grün, Grau und Weiß: Schnee in den Rinnen, steile Wände grau, Grün zwischen den Felsrippen.
- **Eigene Strecke (GPX)** als roter Streifen auf eigener Platte, wird in eine Nut im Relief eingeschoben und klemmt ohne Kleber. Vor dem ersten Mal die Passprobe drucken (Schritt 5, Feineinstellungen).
- **Ohne Rahmen und mehrere Karten:** Schritt 2, „Karten anfügen“: bis zu sieben Sechsecke, Quadrate oder Rechtecke, ein durchgehendes Relief, je Karte eine Druckplatte. Klammern und Aufhänger klicken von hinten ein. Vor dem ersten Mal deren Passprobe drucken (Schritt 7, Feineinstellungen).
- **Wellen** auf größeren Wasserflächen, 0,4 mm hoch (abschaltbar in Schritt 4, Feineinstellungen).
- **Farben:** Rahmen, Sockel und Schnee weiß, Gewässer, Schrift und Markierung marineblau, Land grün, Fels grau. Rot braucht nur die Platte mit der Strecke, Jadeweiß (PLA Basic) nur die mit Klammern und Aufhängern.
- **Farbwechsel:** 25–40 im Flachland und Mittelgebirge, 50–80 im Hochgebirge. Die Strecke zum Einschieben kostet keinen; rot aufgedruckt wäre es einer je Schicht (Beispiel: 132 statt 67).
- **Höhen:** bis 25 km Kartenbreite das Geländemodell der Vermessung, wo es eins gibt – in Deutschland, der Schweiz, den Niederlanden, Frankreich, Spanien, Tschechien und Japan direkt beim Amt, seit 3.4 in fast ganz Europa, Nordamerika, Australien und Neuseeland über die Sammlung Mapterhorn. Größere Karten und Länder ohne freies Geländemodell nutzen die weltweiten Terrain Tiles (etwa 30 m), nördlich von 60° bis etwa 40 km Breite und an der Datumsgrenze ebenfalls Mapterhorn. Schritt 3 nennt die Quelle für den gewählten Ausschnitt.
- **Kundenversion:** nur Gebiet, Form, Größe, Rahmen oder mehrere Karten, Beschriftung, Markierung, Strecke; je ein Regler fürs Relief und für Fels und Schnee.

Alles Weitere: [ANLEITUNG_Topografie.md](ANLEITUNG_Topografie.md).

---

## Ordner

```
Generator_3D-Shop/
├── index.html                  Startseite (Kundenauftrag öffnen, Lithophanie, Stadtkarte, Topografie)
├── lithophanie.html            Lithophanie (eine Datei, läuft offline)
├── stadtkarte.html             Stadtkarte mit Laserscan (eine Datei)
├── topografie.html             Topografie – Reliefkarten (eine Datei)
├── Generator starten.bat       Start unter Windows ohne Internetseite (mit server.ps1)
├── server.ps1
├── README.md                   diese Übersicht
├── ANLEITUNG_Lithophanie.md    Bedienung, Formen, Halterungen, Druck
├── ANLEITUNG_Stadtkarte.md     Bedienung, Laserscan, Bauformen, Farben, Druck, Recht
├── ANLEITUNG_Topografie.md     Automatik für Relief und Höhenfarben, Schritte, Farbwechsel, Druck, Recht
├── DATENQUELLEN.md             alle Datendienste mit Lizenz und Quellenvermerk
├── LIZENZEN.txt                Lizenzen der eingebetteten Bibliotheken, Schriften und OpenStreetMap-Formen
├── Liste_naechste_Version.md   Wünsche für die nächste Version
├── bilder/                     Bilder der Anleitungen
└── quellcode/                  Quellcode beider Fassungen (JavaScript) und Tests
    ├── build.mjs               baut die interne Fassung und die Kundenversion
    ├── gemeinsam/              für beide Fassungen: produkte.js (Liste der Generatoren), design.css (Gestaltung),
    │                           intern.css (Ergänzungen intern), auftragsdatei.js (Auftrag öffnen, Übergabe)
    ├── start/                  Startseite der internen Fassung, Startskript
    ├── lithophanie/            src/ (core: Rechenkern, ui: interne Oberfläche; werkzeug.js auch für die Kundenversion) und tests/
    ├── stadtkarte/             src/ (core: Rechenkern, ui: interne Oberfläche – engine.js und vorlagen.js auch für die Kundenversion, worker) und tests/
    ├── topografie/             src/ (core: Rechenkern – relief.js ist die Automatik –, ui: interne Oberfläche, engine.js auch für die Kundenversion, worker) und tests/
    └── kunde/                  Kundenversion: Startseite, je Generator eine Oberfläche (Stadtkarte und Reliefkarte mit „Sucher“), Auftragspaket, Tests, Dateien fürs Repository
```

Die HTML-Dateien enthalten jeweils alles (Programm, Rechenkern als WebAssembly, Schriften, Dekoder); sie werden aus `quellcode/` gebaut und sind deshalb mit im Repository. Die Kundenversion wird in ihr eigenes Repository gebaut.

**Ein Design für beide Fassungen:** `quellcode/gemeinsam/design.css` bestimmt Farben (Marineblau aus dem eigenen Filament), Schriften (Archivo Black, Fira Sans), Kopfzeile, Knöpfe, Auswahlkacheln, Bühne und Leiste, Handy-Ansicht. Die interne Fassung lädt zusätzlich `intern.css` (aufklappbare Schritte, kleine Eingabefelder, Prüfbericht). Was hier geändert wird, ändert beide Fassungen.

## Neuen Generator hinzufügen

Die Liste `quellcode/gemeinsam/produkte.js` bestimmt für beide Fassungen die Kacheln der Startseiten, die Navigation in der Kopfzeile, das Kürzel der Auftragsnummer und welcher Generator eine Auftragsdatei öffnet. So kommt ein weiterer Generator dazu (zuletzt am 21.12.2026 die Topografie):

1. Rechenkern und interne Oberfläche in `quellcode/<id>/` anlegen (Aufbau wie `stadtkarte/` oder `lithophanie/`, Vorlage mit den Platzhaltern `<!--__KOPF__-->`, `/*__FONTS__*/`, `/*__DESIGN_CSS__*/`, `/*__INTERN_CSS__*/`), Kundenoberfläche als `quellcode/kunde/<id>.html` und `.js` (Bausteine aus `kunde/auftrag.js`: Auftragsnummer, Auftragspaket, Bestätigung).
2. In `produkte.js` einen Eintrag ergänzen: `id`, `name`, `datei`, `kuerzel` (für die Auftragsnummer), `app` (Kennung in der Auftragsdatei), `erkennen`, Texte und Bild für beide Startseiten. Für die Kunden-Startseite zusätzlich `kunde.mehrzahl`, `kunde.beschreibung` und `kunde.wahl` (Titel, Beschreibung und Ablauf nennen genau die Generatoren der Liste); `kunde.aktiv: false` blendet einen Generator in der Kundenversion aus.
3. In `build.mjs` unter `BAU.<id>` angeben, wie die interne Seite und die Kundenseite gebaut werden.
4. `node build.mjs …` – Startseiten, Kopfzeilen und „Auftrag öffnen“ kennen den neuen Generator dann automatisch.

## Bauen und prüfen

```
cd quellcode
npm install                                       # einmalig
node build.mjs ..                                 # interne Fassung (index.html, lithophanie.html, stadtkarte.html, topografie.html) hierher
node build.mjs --kunde ../../3D-Shop_Kundenversion   # Kundenversion in ihr Repository (Ordnername anpassen)
npm test                                          # Stadtkarten-Varianten, Reinigungsturm, Laserscan-Tests, Vermessung der Häuser, Dächer, Wege, Markierung, Wahrzeichen, Ort, Ausfall der Dienste, Inhalt der Karte, Standfüße, Herzform, Lithophanie (alte Aufträge, Aufhellen, Licht, Bilderrahmen, Ausschnitt, Geometrie, Druckeinstellungen), Topografie (Automatik, Fels und Schnee, Strecke zum Einschieben, Karten ohne Rahmen und nebeneinander, Flüsse, Höhendaten, besondere Gebiete, Modellvarianten, Größen)

node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern   # Kundenversion am Rechner und auf dem Handy (Touch), abschicken, hier öffnen
python3 kunde/tests/ort_e2e.py /tmp/kunde /tmp/intern     # Ort und Überschrift (Suche, Neuladen, Verschieben, Koordinaten), Ladeanzeige
python3 kunde/tests/herz_e2e.py /tmp/kunde /tmp/intern    # Stadtkarte in Herzform in beiden Fassungen: Rahmen auf der Karte, Texte links und rechts, 3D-Ansicht, Handy, Auftrag hier öffnen
python3 stadtkarte/tests/e2e_vermessung.py /tmp/kunde /tmp/intern   # Österreich: Häuser vermessen, defekter Kartenserver, Auftrag hin und zurück, Kundenversion, Ausfall des BEV
python3 topografie/tests/e2e.py /tmp/kunde /tmp/intern    # Topografie in beiden Fassungen: Kundenversion (Rechner, Handy), Auftrag hier öffnen, Regler, Schalter für Flüsse und Seen, Downloads, Landmassen, mehrere Karten (allein: --karten), Ausfall der Dienste
python3 topografie/tests/e2e_hoehen.py /tmp/kunde /tmp/intern   # Höhendaten der Topografie: Mapterhorn, Quelle in Schritt 3, leere Kacheln, Aufträge früherer Versionen, Ausfall – in beiden Fassungen

node topografie/tests/test_relief.mjs             # Automatik: Reliefhöhe, Klimagrenzen, Regler, Übergänge alter Aufträge
node topografie/tests/test_aussehen.mjs           # Fels und Schnee: Zungen, Grenzen von Hand, Übergang, Winter, Skandinavien, kleine Bergseen, Sofortvorschau wie Modell
node topografie/tests/test_einlage.mjs            # Strecke zum Einschieben: Spiel, Klemmnasen, Nut bis auf den Sockel, Rundweg, Serpentinen, Markierung, Kartenrand
node topografie/tests/test_karten.mjs             # ohne Rahmen: Felder, Sitz von Klammern und Aufhängern, Wellen, Höhe und Farbe an den Fugen, Lageplan, Platten
node topografie/tests/test_fluesse.mjs            # Flüsse: 30 echte Flüsse im Netz, Auswahl je Karte, Mündungen, OpenStreetMap ohne Lücken, Breite von der Quelle an, Bett ohne Damm
node topografie/tests/test_hoehen.mjs             # Höhendaten: welche Quelle wo, hoher Norden, alte Aufträge, Vermerke, leere Kacheln und Gräben, Übergang an der Grenze, Ausfall, flaches Land
node topografie/tests/test_gebiet.mjs             # besondere Gebiete: Hauptland, Datumsgrenze, hoher Norden, große Seen, Land unter null, Vulkane
node topografie/tests/test_modell.mjs             # 19 Reliefkarten aus echten Höhen (Tirol) und künstlichen Inseln: Netze, Farbschichten, Farbwechsel
python3 topografie/tests/pruefe_dateien.py        # deren Projektdateien und STL mit verify3mf, lib3mf und Schichtenprüfung
node topografie/tests/test_groessen.mjs           # alle Größen der Kundenversion mit Reinigungsturm (hängend, stehend, ohne Rahmen), Markierung am Hang
node topografie/tests/labor.mjs <DEM-Ordner> <Ausgabe>   # Labor der Automatik mit eigenen Höhendaten (Bilder: labor_bilder.py)
node topografie/tests/browser/build_topo.mjs      # Testbündel, um Karten im Browser mit echten Daten zu rechnen, ohne sie zu veröffentlichen (Anleitung oben in topo_entry.js)

node stadtkarte/tests/test_laserscan.mjs          # Laserscan: Koordinaten, GeoTIFF, Dächer, echte Kacheln, Modell
node stadtkarte/tests/test_daecher.mjs            # Dächer an Eckhäusern: 2.900 Dachflächen, Höhe gegen die Ebenen
node stadtkarte/tests/test_turm.mjs               # Reinigungsturm wie Bambu Studio 2.9: Größe, 15 mm vom Rand, Platz für alle Größen der Kundenversion
node stadtkarte/tests/test_herz.mjs               # Herzform: Umriss, Rahmen, Schrift, Schlüssellöcher, Ständer, Kippreserve, Häuser an der Kerbe
node stadtkarte/tests/test_pin.mjs                # Markierung: nichts im Loch des Pin-Kopfs, mindestens 1 mm über den Gebäuden daneben
node stadtkarte/tests/test_wahrzeichen.mjs        # Wahrzeichen: Rechte und Marken im Katalog, 86 Formen in vier Maßstäben druckbar, Höhenregel, Markierung daneben, alte Aufträge
node stadtkarte/tests/test_ausfall.mjs            # Dienste fallen ganz oder teilweise aus, alte Kartendaten, Hinweise dazu, Quellenvermerke
node stadtkarte/tests/test_inhalt.mjs             # fehlt nichts? Baulücken, Plätze mit Insel, Siedlungsflächen, Türme, Fußgängerbrücken, Flüsse zwischen Blöcken
node stadtkarte/tests/testplatte_wahrzeichen.mjs Testplatte.3mf   # Probedruck: fünf Stäbe und zwölf Wahrzeichen auf einer kleinen Platte
node stadtkarte/tests/build_variants.mjs          # 17 Testkarten ohne Laserscan
python3 stadtkarte/tests/e2e_laserscan.py /tmp/intern   # Browser-Test mit Laserscan
python3 stadtkarte/tests/e2e.py /tmp/intern       # Browser-Test ohne erreichbare Laserscan-Dienste
python3 stadtkarte/tests/e2e_modell_auftrag.py /tmp/intern   # Abbrechen, Auftrag öffnen/speichern, Downloads, Hintergrundkarte nach dem Öffnen über die Startseite (auch Topografie)
node stadtkarte/tests/browser/build_ldt.mjs       # Testbündel, um echte Dienste im Browser zu prüfen
node lithophanie/tests/test_geometry.mjs 0.3      # Lithophanie: alle Formen und Halterungen
node lithophanie/tests/test_druck.mjs             # Lithophanie: Druckeinstellungen (Wände, Lücken, Rand, langsamer mit der Höhe, Halterung)
node lithophanie/tests/test_licht.mjs             # Lithophanie: Säule, Licht, Lichtausgleich und Vorschau; dazu test_lampe, test_aufhellen, test_rahmen, test_ausschnitt, test_alte_auftraege
python3 lithophanie/tests/browser_test_ausschnitt.py /tmp/intern/lithophanie.html /tmp/kunde/lithophanie.html   # Ausschnitt aufziehen, Bildrechte; ebenso browser_test_aufhellen, _licht, _rahmen
node lithophanie/tests/test_export.mjs /tmp/litho 0.4 \
  && python3 lithophanie/tests/pruefe_projekte.py /tmp/litho <BambuStudio>/resources/profiles/BBL
                                                  # Projektdateien wie Bambu Studio prüfen, wirksame Werte je Objekt
python3 -m lib.bambu_optionen v02.08.02.61        # (in stadtkarte/tests/pylib) Liste der Objekt-Einstellungen aus dem Bambu-Studio-Quellcode erneuern
```

Die Browser-Tests brauchen Playwright und Chrome und bilden das Netz nach (keine echten Abrufe). Python-Pakete für alle Tests: `pip install playwright numpy pillow scipy manifold3d lib3mf`. Die Laserscan-Tests arbeiten mit echten, mitgelieferten basemap.de-Kacheln vom Campus Südstadt Rostock, die Topografie-Tests mit echten Höhen aus Tirol (`topografie/tests/fixtures/tirol.json`, abgeleitet aus ALOS World 3D 30 m © JAXA).

Ohne Programmieren geht es auch: Claude im Projekt sagen, was geändert werden soll – Claude baut, testet und pusht beide Repositories.

## Woher es kommt

Zusammengeführt aus dem früheren Lithophanie-Generator und dem früheren Stadtkarten-Generator (eigene Repositories bis 15.12.2026, jetzt vollständig hier enthalten) sowie dem Laserscan-Experiment „Campus AUF Rostock“ vom 11.12.2026. Die Topografie stammt aus Lennarts Topografie-Generator 4.0 (github.com/lennartbrokate-hue/Topographie-Generator-, dort unverändert auf dem Stand 4.0) und ist am 21.12.2026 mit Version 3.1 hierher umgezogen – weitergebaut und getestet wird sie seitdem hier (Treffen vom 21.12.2026). Programm: eigene Entwicklung (3D-Druckservice Rostock). Eingebettete Fremdsoftware und Schriften: [LIZENZEN.txt](LIZENZEN.txt).

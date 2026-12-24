# Topografie – 3D-Reliefkarten für den Bambu Lab P1S

<p><img src="bilder/topografie/uebersicht.png" width="80%" alt="Topografie in der internen Fassung: Tirol um Innsbruck als Relief mit weißem Rahmen, grünem Land und grauem Fels"></p>

Gebiet suchen, Breite wählen (1 km bis 6.000 km – vom Tal bis Europa), Form und Größe einstellen, „Modell erzeugen“. Der Generator lädt Höhendaten und Gewässer und baut daraus eine druckfertige Reliefkarte mit Rahmen, Beschriftung und Rückseite. Heraus kommt eine Projektdatei für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt), dazu STL-Einzelteile, Vorschaubild und Prüfbericht.

**Generator 3D-Shop 3.11 · Stand 24.12.2026** · Teil des Generator 3D-Shop (Startseite → *Topografie erstellen*), Kundenversion: *3D-Reliefkarte*. Grundlage ist der Topografie-Generator 4.0 von Lennart ([github.com/lennartbrokate-hue/Topographie-Generator-](https://github.com/lennartbrokate-hue/Topographie-Generator-), dort unverändert); seit dem Treffen vom 21.12.2026 wird er hier weitergebaut. Rechenkern für Flächen und Körper, Projektdatei, Prüfungen, Plattenbelegung, Schlüssellöcher und Standfüße teilt sie sich mit der Stadtkarte. Mit nachgebildeten Diensten und online mit echten Daten getestet (siehe „Stand der Prüfung“), mit dem Rechenkern von Bambu Studio geslict – noch ohne Probedruck.

**Standardfarben** (Bambu PLA Matte, Standardpalette): **Weiß** für Rahmen, Sockel und Schnee, **Marineblau** für Gewässer, Schrift und Markierung, **Grün** fürs Land, **Grau** für Fels. Eine farbige Strecke (GPX) ist **Rot** und nimmt den Platz von Grau – mehr als vier Farben fasst ein AMS nicht.

---

## Neu gegenüber Lennarts Generator 4.0

| Was | Vorher | Jetzt |
|---|---|---|
| Reliefhöhe | Überhöhung nach Kartenbreite, Schnellwahl oder Millimeter | **Automatik nach dem Gelände**, ein Regler −50 % … +50 % |
| Fels und Schnee | zwei Höhen in Metern (automatisch nach Breitengrad oder Regler) | **Automatik nach Klima, Gelände und Maßstab**, ein Regler −50 % … +50 % |
| Farbgrenzen | waagerechte Linie | **natürliche Übergänge** (folgen Schatten, Mulden, Steilhängen); „gerade“ bleibt wählbar |
| Rahmen | grün wie das Land | **weiß**, Schrift marineblau (Entscheidung 21.12.2026) |
| Flüsse | überall farbig (ein Farbwechsel je Schicht) | farbig, soweit sie nicht höher liegen als der Rahmen; darüber eingetieft |
| Markierung | 1 mm dick dem Gelände folgend | **ebene Plattform** mit farbiger Deckschicht (drei Schichten) |
| Gipfel, Orte, Skilifte | wählbar | **entfallen** – die Karte soll einfach und hochwertig wirken |
| „Nur Landmasse in der Mitte“ | nur das Land unter der Kartenmitte | dazu alle Inseln, die ganz auf der Karte liegen (Wunsch Lennart 21.12.2026) |
| Aussehen | eigenes Design | wie Stadtkarte und Kundenversion; „Auftrag öffnen“ kennt die Topografie |

Gespeicherte Einstellungen aus Lennarts Generator lassen sich über **Auftrag laden** öffnen; was es nicht mehr gibt, fällt weg, eine feste Überhöhung bleibt.

---

## Die Automatik

### Reliefhöhe

<p><img src="bilder/topografie/relief_regler.png" width="100%" alt="Dasselbe Gebiet mit Regler −50 %, Automatik und +50 %"></p>

Früher hing die Überhöhung nur an der Kartenbreite – ein flaches und ein gebirgiges Gebiet gleicher Breite bekamen denselben Faktor, eines wurde zu flach, das andere zu hoch. Jetzt sieht der Generator das Gelände an:

1. **Zielhöhe** aus dem Höhenunterschied im Ausschnitt: 3 % der Geländebreite bei niedrigem Land bis 8,5 % im Hochgebirge (bei 176 mm Geländebreite also etwa 5 bis 15 mm).
2. **Maßstabsgetreu flacher als das Ziel:** überhöhen bis zum Ziel. Zwei Bremsen: in der Ebene nie mehr als etwa 0,08 mm je Höhenmeter, mit den gröberen Terrain Tiles 0,04 mm (siehe „Flaches Land und Hügel“), und nie so steil, dass Berge zu Nadeln werden (99,5 % der Hänge unter 76°).
3. **Maßstabsgetreu schon so hoch wie das Ziel:** nicht überhöhen – bis 11 % der Breite bleibt das Relief, wie es ist.
4. **Noch höher** (ein enges Tal mit 2.000 m Wänden): etwas gestaucht, höchstens 15 % der Breite.

Der Faktor wird auf runde Stufen gelegt (1,3-fach, 2-fach, 30-fach …; gestaucht in Schritten von 0,01) und steht nach dem Erzeugen unter dem Regler, im Prüfbericht und auf der Rückseite. Der **Regler** macht das Relief bis zu 50 % flacher oder höher. Wer eine bestimmte Überhöhung will: *Feineinstellungen → Feste Überhöhung* (0 = Automatik).

Beispiele mit echten Höhendaten, Karte 200 mm (Gelände 176 mm), gemessen am 21. und 23.12.2026, die Tiroler Werte aus den Testdaten:

| Gebiet | Breite | Relief | Überhöhung |
|---|---|---|---|
| Garmisch (amtliches Geländemodell) | 12 km | 25,6 mm | 0,79-fach (gestaucht) |
| Inntal | 30 km | 14 mm | maßstabsgetreu |
| Zugspitze | 40 km | 13 mm | 1,3-fach |
| Tirol um Innsbruck | 45 km | 13,5 mm | 1,3-fach |
| Jotunheimen (Norwegen) | 60 km | 13,5 mm | 2-fach |
| Mecklenburg | 60 km | 5,7 mm | 15-fach |
| Rügen | 75 km | 5,7 mm | 15-fach |
| Deutschland | 900 km | 16 mm | 30-fach |
| Europa | 4.000 km | 10 mm | 80-fach |

Bei Deutschland zählt für die Zielhöhe der Höhenunterschied ohne die wenigen höchsten Gipfel – die Alpen am Kartenrand ragen deshalb darüber hinaus, die Mittelgebirge bleiben unter etwa 9 mm. Bei Europa greift die Bremse für zu steile Hänge.

**Flaches Land und Hügel (höher seit 3.5 und 3.6).** Zwei Regeln halten niedriges Gelände flach:

- **Die Bremse je Höhenmeter.** In den Terrain Tiles stecken Wälder und Häuser als Hügel; damit sie nicht herausragen, sind dort höchstens 0,04 mm je Höhenmeter erlaubt. Das Geländemodell aus dem Laserscan (Karten bis 25 km Breite) zeigt den nackten Boden, deshalb darf es seit 3.5 doppelt so viel sein. Sie begrenzt Karten bis etwa 70 m Höhenunterschied, mit den Terrain Tiles bis etwa 140 m.
- **Die Zielhöhe.** Alles darüber hielt bis 3.5 das Ziel von 2 % der Kartenbreite niedrig – auch Kliffküsten und Hügelland. Seit 3.6 sind es 3 %. Der Zuschlag nimmt mit dem Höhenunterschied gleichmäßig ab und ist bei 600 m weg: Mittelgebirge und Alpen bleiben, wie sie waren.

<p><img src="bilder/topografie/huegel_alt_neu.jpg" width="80%" alt="Königsstuhl, Rostock, Hamburg und Rügen: links bis 3.5, rechts seit 3.6 mit deutlich höheren Kliffs und Hügeln"></p>

Mit echten Daten gemessen am 23.12.2026, Quadrat 200 mm (vorher = bis 3.4.1):

| Karte | Höhenunterschied | Relief vorher → jetzt | Farbwechsel | Druckzeit (Richtwert) |
|---|---|---|---|---|
| Darß, 10 km | 11 m | 0,5 → 1,0 mm | 16 → 18 | 215 → 217 min |
| Hiddensee (Mitte), 8 km | 18 m | 0,7 → 1,4 mm | 16 → 20 | 217 → 225 min |
| Skagen, 10 km | 22 m | 1,0 → 1,9 mm | 19 → 25 | 219 → 227 min |
| Warnemünde, 10 km | 30 m | 1,3 → 2,6 mm | 24 → 31 | 227 → 236 min |
| Sylt, 15 km | 44 m | 1,8 → 3,6 mm | 26 → 30 | 230 → 237 min |
| Müritz, 20 km | 52 m | 2,3 → 4,6 mm | 29 → 31 | 233 → 235 min |
| Rostock, 15 km | 66 m | 2,7 → 5,4 mm | 31 → 37 | 228 → 234 min |
| Hiddensee mit dem Dornbusch, 8 km | 71 m | 2,6 → 5,4 mm | 25 → 25 | 230 → 231 min |
| Hamburg, 20 km | 72 m | 3,2 → 6,3 mm | 30 → 31 | 235 → 236 min |
| Kühlung, 15 km | 129 m | 4,6 → 6,1 mm | 29 → 31 | 226 → 228 min |
| Mecklenburg, 60 km | 130 m | 4,6 → 5,7 mm | 35 → 39 | 235 → 240 min |
| Møns Klint, 8 km | 141 m | 4,6 → 6,2 mm | 32 → 35 | 233 → 238 min |
| Königsstuhl, 8 km | 158 m | 4,5 → 5,9 mm | 33 → 37 | 234 → 239 min |
| Rügen, 75 km | 163 m | 4,6 → 5,7 mm | 25 → 25 | 229 → 230 min |

- **Wo es bei 0,04 mm je Höhenmeter bleibt:** auf Karten über 25 km Breite, mit ausgeschalteten amtlichen Höhen und überall dort, wo grobe Höhen auf mehr als 2 % des Landes über 5 m aus dem Boden ringsum ragen – etwa an der Grenze zu Ungarn oder Belarus, wo es kein freies Geländemodell gibt. Strände, Watt und Bodden stören nicht.
- **Land unter dem Meeresspiegel (seit 3.9):** Bis 3.8 lag alles unter null auf 0 m. Jetzt zählt die echte Höhe, wenn mindestens 2 % des Landes mehr als 1,5 m unter null liegen: am Toten Meer −408 bis 1.291 m statt 0 bis 1.291 m (120 km, Relief 12,5 statt 9,5 mm), in Flevoland die Polder unter dem IJsselmeer. Das Meer steht dann entsprechend höher als das tiefste Land. Meeres- und Flusstiefen in den Höhendaten bleiben außen vor, normale Küstenkarten sind unverändert. Regel: `belowSea` in `relief.js`.
- **Steile kleine Karten (seit 3.6 genauer):** Gestaucht wird in Schritten von 0,01 statt 0,05. Ein Gipfel auf 4 bis 12 km Breite liegt damit höchstens etwa 0,5 mm neben seiner Zielhöhe, vorher waren es bis zu 3 mm. An 13 Gipfeln gemessen macht das 0,8 mm weniger bis 0,5 mm mehr Höhe, zwei Farbwechsel weniger bis vier mehr und drei Minuten weniger bis sechs mehr – zu sehen ist es kaum. Triglav, 8 km: 27,4 statt 26,9 mm (0,61- statt 0,6-fach), Matterhorn, 5 km: 26,6 statt 27,4 mm. Zwischen 0,9- und 1,1-fach wird eine Karte weiterhin genau maßstabsgetreu.
- **Gespeicherte Aufträge** behalten ihre Reliefhöhe und ihre Farbgrenzen, auch die aus 3.8. „Daten neu laden“ (*Auftrag und Daten*) stellt sie auf die neue um.

### Fels und Schnee

<p><img src="bilder/topografie/fels_regler.png" width="100%" alt="Dasselbe Gebiet mit Regler „Fels und Schnee“ −50 %, Automatik und +50 %"></p>

- **Klima:** Schneegrenze und Baumgrenze hängen vom Breitengrad ab (Alpen bei 47°: Schnee ab etwa 2.800 m, Bäume bis etwa 1.900 m; Südnorwegen 1.700 und 1.050 m; Tropen 4.800 und 3.800 m; Südhalbkugel eigene Werte). **Fels** beginnt ein Viertel des Wegs von der Baum- zur Schneegrenze – in den Alpen bei etwa 2.150 m.
- **Maßstab:** Auf einer Karte von Deutschland ist ein Rasterpunkt mehrere Kilometer breit, Gipfel und Grate sind darin eingeebnet. Die Grenzen rücken deshalb so weit nach unten, dass der Anteil an Fels und Schnee derselbe bleibt wie in der Natur.
- **Kleine Flecken** unter 1,5 mm² und Zonen unter 12 mm² entfallen. Reicht nichts hoch genug, bleibt alles grün; die Seite nennt dann, ab welcher Höhe es Fels und Schnee gäbe.
- Der **Regler** schiebt beide Grenzen tiefer („mehr“) oder höher („weniger“) – ganz rechts um 35 % der Höhe über dem tiefsten Punkt. **Fels grau** und **Schnee weiß** lassen sich einzeln abschalten.
- Bei Karten über 150 km Breite gilt der Breitengrad jedes Punktes (in Europa liegt die Schneegrenze in Norwegen tiefer als in den Alpen).
- **Vulkane (seit 3.9):** Auf Lava und Asche wächst kaum etwas, der Fels beginnt dort viel tiefer als nach dem Klima. Elf Vulkane haben deshalb eine eigene Grenze: Ätna 2.200 m (bis 3.8 ab 3.250 m), Fuji 2.500 m (3.510 m) und Teide 2.300 m (vorher gar kein Fels), dazu Vesuv, Stromboli, Pico, Fogo, Mauna Kea, Mauna Loa, Haleakalā und Piton de la Fournaise. Das kostet meist sieben bis neun Farbwechsel mehr. Liste: `LAVA` in `relief.js`.
- **Grenze der Automatik:** Die Tabelle kennt nur den Breitengrad. Im Binnenland Skandinaviens liegt die echte Schneegrenze höher als an der Küste – Jotunheimen (60 km) wird mit Schnee ab 1.570 m zu 30 % weiß und mit Fels ab 1.100 m zur Hälfte grau. Wirkt das zu winterlich: Regler auf „weniger“.

### Natürliche Übergänge

<p><img src="bilder/topografie/uebergaenge.png" width="80%" alt="Farbgrenze zwischen Grün und Grau: links natürlich, rechts gerade"></p>

Eine Höhenlinie als Farbgrenze wirkt hart. Mit **Übergänge: Natürlich** (Standard) weicht die Grenze bis zu 0,5 mm nach oben oder unten aus: Schattenhänge und Mulden bekommen Schnee und Fels tiefer, Sonnenhänge später, dazu eine leichte Unruhe. Das kostet wenig, weil die zwei Farben nur in sieben Schichten nebeneinander liegen (bei einer geraden Grenze in einer). Beim Testmodell (Tirol 45 km, 200 mm): 33 Farbwechsel mit natürlichen Übergängen, 21 mit geraden.

---

## Die acht Schritte

1. **Gebiet** – Suche (Gebirge, Insel, Ort, Land oder Koordinaten); hat der Treffer einen Umriss, stellt er die Breite ein. Bei Ländern mit Gebieten in Übersee zählt seit 3.9 nur das Hauptland (Frankreich mit Korsika, Norwegen ohne Spitzbergen, Spanien mit Balearen, ohne Kanaren). Kartenbreite per Regler, Feld oder Schnellwahl (Tal 15 km, Gebirge 60 km, Region 250 km, Land 900 km, Europa 4.000 km). Auf der Karte am ⊕ verschieben. **Inseln und Küsten ausblenden:** „Landmassen zeigen“ färbt jede Landmasse ein – antippen macht sie zu Meer. „Nur die Landmasse in der Mitte“ behält die Mitte und alle Inseln, die ganz auf der Karte liegen; was der Kartenrand anschneidet (gegenüberliegendes Festland), wird Meer.
2. **Form und Größe** – Quadrat, Rechteck, Kreis, Sechseck; Breite (Standard 200 mm), beim Rechteck auch die Höhe.
3. **Relief und Höhenfarben** – die zwei Regler der Automatik, Fels und Schnee an/aus, Übergänge natürlich oder gerade. *Feineinstellungen:* feste Überhöhung, Sockel (bis zum Meeresspiegel, Standard 2 mm), Glättung, amtliche Höhen (Geländemodell der Vermessung, bis 25 km Breite, im hohen Norden und an der Datumsgrenze weiter). Darunter steht, was es für den gewählten Ausschnitt gibt, zum Beispiel „Geländemodell 1 m aus dem Laserscan (ARSO, über Mapterhorn)“ – siehe „Höhendaten“.
4. **Gewässer** – Meer, Seen (eben), Flüsse farbig, eingetieft oder aus; Bäche (nur bis 60 km). *Feineinstellungen:* Flussbreite, „Flüsse auch oberhalb des Rahmens farbig“.
5. **Strecke** – GPX-Datei laden (auch per Ziehen ins Fenster), Ausschnitt anpassen. Darstellung **Rot** (erhaben, eigene Farbe), **Erhaben** in Landfarbe oder **Eingetieft**. Start ● und Ziel ■. Rückseite: Name, Datum, Strecke, Höhenmeter, Dauer und Tempo.
6. **Markierung** – Herz, Stern, Punkt oder Pin, in der Kartenmitte, auf dem Suchergebnis oder frei gezogen. Gedruckt als ebene Plattform mit farbiger Deckschicht (siehe „Farbwechsel“).
7. **Rahmen und Schrift** – Text oben und unten (auch Koordinaten), Schrift, **Schlüssellöcher** (Rahmen dann 7 mm dick; Kreis 13 mm, Sechseck 14 mm breit) und **zwei Standfüße** (eigene Platte, nur eckige Formen). *Feineinstellungen:* Rahmenbreite und -höhe, Versalhöhe.
8. **Farben** – Vorlage *Standard* (folgt den Einstellungen: mit roter Strecke entfällt Grau, ohne Fels drei Farben) oder eigene Zuordnung aus der Palette: Alpin mit roter Strecke, Wüste, Schwarzer Rahmen, Zweifarbig, Einfarbig.

Darunter: **Rückseite** (Name, Koordinaten, Maßstab, Überhöhung, Quellen spiegelverkehrt eingeprägt, eigene Zeile) und **Auftrag und Daten** (Auftrag speichern und laden – mit Höhendaten, Gewässern und Strecke, also ohne neuen Abruf; Overpass-Server; Daten neu laden).

Oben auf der Bühne: **Karte**, **3D-Vorschau** (Produkt, Druckplatten, Draufsicht, Schräg, Farben an/aus) und **Prüfbericht**. Unten: **Modell erzeugen**, danach **Bambu-Projekt (.3mf)**, **STL-Teile (.zip)**, **Alles (.zip)**.

### Kundenversion: „3D-Reliefkarte“

Bewusst einfach: 1 Gebiet und Ausschnitt (Suche, Karte unter dem Rahmen verschieben und zoomen, Regler für die Breite), 2 Form und Größe (15, 18, 21 bzw. 23 cm; aufhängen oder Standfüße), 3 Beschriftung, 4 Markierung (Herz, Stern, Pin), 5 eigene Strecke (GPX). Keine Farbauswahl, keine Einstellungen zu Relief, Gewässern oder Höhenfarben – alles Automatik. In der 3D-Ansicht gibt es genau **einen Regler: Relief flacher oder höher** (±50 %). Sonderwünsche stehen im Wunschfeld und werden hier nach „Auftrag öffnen“ eingestellt (Fels und Schnee, Landmassen, Strecke in Landfarbe, Farben).

Laut Treffen vom 21.12.2026 kommt die Reliefkarte erst in **Phase 2** in den Shop. Im Testbetrieb der Kundenversion ist sie sichtbar; ausblenden lässt sie sich mit `kunde.aktiv: false` in `quellcode/gemeinsam/produkte.js` (siehe README).

---

## Höhendaten: woher und wie genau

| Kartenbreite | Quelle | Raster |
|---|---|---|
| bis 25 km, „Amtliche Höhen“ an (Standard) | Geländemodell der Vermessung: Deutschland, Niederlande, Frankreich, Spanien, Tschechien, Japan und kleine Karten der Schweiz direkt beim Amt; seit 3.4 über die Sammlung Mapterhorn auch die Schweiz ab etwa 5 km Breite, Österreich, Italien (Südtirol, Trentino, Aostatal, Lombardei, Piemont, Sizilien, Sardinien besonders genau), Slowenien, Slowakei, Polen, Norwegen, Schweden, Finnland, Dänemark, Färöer, Island, Estland, Lettland, England, Wales, Schottland, Belgien, Luxemburg, Portugal, Zypern, USA, Neuseeland, Taiwan; nur teilweise Rumänien, Kanada, Australien und Grönland | 0,4–5 m, in Italien stellenweise, auf Island und den Färöern 10 m, in Lettland und Taiwan 20 m |
| nördlich von 60° bis etwa 40 km, an der Datumsgrenze (Fidschi) bis etwa 600 km (seit 3.9) | wie oben über Mapterhorn; wo es kein Geländemodell gibt (Russland, große Teile Kanadas, Fidschi), das weltweite Modell Copernicus GLO-30 | 1–30 m |
| größer, oder ein Land ohne freies Geländemodell (Irland mit Nordirland, Griechenland, Kroatien, Ungarn, Bulgarien, Serbien, Malta, Litauen, Ukraine, Türkei u. a.) | Terrain Tiles, weltweit | etwa 30 m, in manchen Ländern 10 m |

- **Warum nur bis 25 km?** Ein Rasterpunkt der Karte ist dort schon rund 50 m breit. An zehn Orten gemessen macht das feinere Gelände bei 40 km Breite fast überall höchstens eine Schicht aus (0,2 mm).
- **Hoher Norden (berichtigt in 3.9):** Die feinen Terrain Tiles zählen dort ihre Höhen nicht ab dem Meeresspiegel. Island lag auf Karten zwischen 25 und 40 km Breite 67 m zu hoch, die Färöer 53 m, Tromsø und Spitzbergen gut 30 m, Finnland 18 m; Nordkanada bis 42 m zu tief. Jetzt kommen die Höhen dort aus Mapterhorn. Esja bei Reykjavík: 908 m auf der Karte, 914 m in Wirklichkeit.
- **Mitten in Deutschland** wird Mapterhorn nicht gefragt; das Gelände kommt wie bisher aus dem DGM5 (5 m). Nur an den Grenzen liefert es das Gelände auf der anderen Seite.
- **An Landesgrenzen** kommt jedes Land aus seinen eigenen Daten. Berichtigt in 3.4.1: Jenseits der Grenzen von Tschechien und Spanien lag das Gelände bis dahin auf 0 m, am Rand der französischen Daten gab es tiefe Löcher – in allen Versionen davor und ohne Warnung. Die Schneekoppe (8 km) hatte so 0–1.603 m und 121 Farbwechsel, jetzt sind es 599–1.603 m und 29. Aufträge von dort, die mit 3.4 oder früher entstanden sind, mit „Daten neu laden“ auffrischen.
- **Fällt Mapterhorn aus,** entsteht die Karte aus den Terrain Tiles, im hohen Norden und an der Datumsgrenze nur aus den groben, die dort stimmen. Intern steht das im Prüfbericht („Genauere Höhen waren beim Laden nicht erreichbar …“), auch bei Kundenaufträgen; „Daten neu laden“ versucht es noch einmal.
- **Aufträge bis 3.3.1** ergeben weiter genau dasselbe Modell, ohne neuen Abruf. Erst „Daten neu laden“ (*Auftrag und Daten*) holt die neuen Höhen.
- **Lücken in den Terrain Tiles:** Am Ätna, in der Hohen Tatra und an anderen Stellen fehlen dort ganze Streifen. Seit 3.4 füllt der Generator sie aus der gröberen Zoomstufe; vorher wurden daraus ohne Warnung 0 m (Karten bis etwa 7 km Breite). Einzelheiten in [DATENQUELLEN.md](DATENQUELLEN.md).

<p><img src="bilder/topografie/hoehen_alt_neu.png" width="100%" alt="Triglav, Langkofel und Ätna: oben aus den Terrain Tiles, unten aus dem Laserscan mit scharfen Graten und deutlichen Kratern"></p>

Alt gegen neu, mit echten Daten gemessen am 23.12.2026 (Quadrat 200 mm; alt = „Amtliche Höhen“ aus, also Terrain Tiles; Reliefhöhe nach der Automatik von 3.4):

| Karte | Gipfel in echt | höchster Punkt im Modell alt → neu | Relief alt → neu | Farbwechsel | Druckzeit (Richtwert) | mindestens eine Schicht Unterschied |
|---|---|---|---|---|---|---|
| Matterhorn, 8 km (in der Schweiz ab etwa 5 km Breite) | 4.478 m | 4.352 → 4.461 m | 26,2 → 28,0 mm | 65 → 69 | 241 → 246 min | nicht gemessen |
| Triglav, 8 km | 2.864 m | 2.777 → 2.856 m | 28,0 → 26,9 mm (0,65- → 0,6-fach) | 45 → 44 | 185 → 192 min | auf 47 % der Fläche |
| Triglav, 15 km | 2.864 m | 2.772 → 2.844 m | 23,2 → 23,9 mm | 50 → 50 | 219 → 224 min | 34 % |
| Kriváň (Hohe Tatra), 5 km | 2.495 m | 2.450 → 2.489 m | 27,9 → 26,6 mm (0,6- → 0,55-fach) | 66 → 64 | 222 → 224 min | 37 % |
| Langkofel (Dolomiten), 8 km | 3.181 m | 3.130 → 3.161 m | 26,1 → 26,7 mm | 59 → 59 | 231 → 233 min | 26 % |
| Langkofel, 15 km | 3.181 m | 3.128 → 3.150 m | 21,2 → 21,5 mm | 63 → 65 | 247 → 250 min | 20 % |
| Watzmann, 15 km (der deutsche Teil war schon in 3.3.1 so genau) | 2.713 m | 2.648 → 2.686 m | 22,2 → 22,6 mm | 56 → 56 | 244 → 247 min | 25 % |
| Ätna, 5 km | rund 3.350 m, ändert sich mit den Ausbrüchen | 3.320 → 3.319 m | 26,0 → 26,2 mm | 26 → 28 | 151 → 152 min | 24 % |
| Møns Klint, 8 km | 143 m | 139 → 140 m | 4,6 → 4,6 mm | 34 → 32 | 236 → 233 min | 22 % des Landes |
| Großglockner, 8 km | 3.798 m | 3.783 → 3.783 m | 28,3 → 28,3 mm | 58 → 57 | 222 → 221 min | 15 % |
| Ben Nevis, 15 km | 1.345 m | 1.327 → 1.340 m | 15,6 → 15,7 mm | 49 → 49 | 237 → 237 min | 7 % des Landes |
| Lofoten, 25 km | – | 1.080 → 1.095 m | 9,9 → 10,0 mm | 52 → 52 | 273 → 280 min | 5 % des Landes |

**Was man davon sieht:** auf Karten bis etwa 15 km Breite schärfere Grate, steilere Wände und klarere Täler, dazu höhere, spitzere Gipfel. In Österreich und Norwegen ist der Unterschied klein, weil die Terrain Tiles dort schon ein gutes Modell enthalten. Bei 25 km sieht man fast nichts mehr. Fels und Schnee liegen gleich (höchstens 1 Prozentpunkt Unterschied), Farbwechsel höchstens 4 mehr, Druckzeit höchstens 7 Minuten. Die Höhen laden schneller als vorher (0,1–0,7 statt 0,9–1,7 s), die Auftragsdatei bleibt etwa gleich groß (0,3–3,4 MB, an der deutschen Grenze bis 4,5 MB). Der höchste Punkt im Modell liegt etwas unter dem Gipfel, weil ein Rasterpunkt das Gelände in seinem Umkreis mittelt.

**Die Automatik** stellt mit den genaueren Höhen dieselbe Überhöhung ein. Triglav und Kriváň rutschten in 3.4 beim groben Runden eine Stufe tiefer; seit 3.6 rundet sie feiner.

## Aufbau des Modells

```
        Schrift 0,6 mm ──┐
   ┌────────────────────┐│        Gelände (grün), oben Fels (grau) und Schnee (weiß)
   │ Rahmen weiß, 4 mm  ├┘   ╱╲╱╲
   │ (7 mm mit          │ ╱╲╱    ╲╱╲     Wasser: oberste 0,6 mm marineblau
   │  Schlüssellöchern) │╱          ╲~~~~~  ← Meeresspiegel = Sockelhöhe (2 mm)
   │        Sockel weiß bis 0,8 mm unter dem Meeresspiegel
   └──────────────────────────────────────  Rückseite: Angaben und Quellen eingeprägt
```

- **Raster:** etwa 520 Punkte über die Breite (am Handy 400; ein Auftrag vom Handy behält sein Raster, damit intern genau dasselbe Modell entsteht). Tiefstes Land 0,4 mm über dem Meeresspiegel; Seen eben und Flüsse je 0,4 mm unter dem Ufer.
- **Projektion:** flächentreue Azimutalprojektion um die Kartenmitte – auch Europa ohne die Verzerrung der Webkarte. (Die Auswahl auf der Karte zeigt den Ausschnitt deshalb bei großen Karten mit gebogenen Kanten.)
- **Mit Schlüssellöchern** wächst der Sockel mit dem Rahmen (5 statt 2 mm): Das Gelände sitzt immer gleich tief im Rahmen.
- **Höhen:** bis 25 km Breite amtliche Geländemodelle, wo es sie gibt, sonst Terrain Tiles (siehe „Höhendaten“). **Gewässer:** bis 60 km OpenStreetMap, darüber Natural Earth. Große Seen (ab 60 mm² auf der Karte) bekommen seit 3.9 bis 120 km Breite ihr genaues Ufer aus OpenStreetMap, zum Beispiel der Bodensee mit der Reichenau. Antworten die Kartenserver gut eine Minute lang nicht, bleibt es beim groben Ufer aus Natural Earth; das steht im Prüfbericht und in `LIESMICH.txt`, „Daten neu laden“ versucht es noch einmal.
- **Datumsgrenze (seit 3.9):** Karten über den 180. Längengrad (Fidschi, Taveuni) entstehen wie überall. Vorher fehlten dort die Gewässer, und Inseln waren zu niedrig. In den Terrain Tiles liegt das Land zwischen 178,6° und 180° Ost ab Zoomstufe 8 doppelt und verschoben, deshalb kommen die Höhen dort aus Mapterhorn.

## Farbwechsel – was sie kostet

Jede Schicht, in der zwei Farben liegen, kostet einen Farbwechsel (etwa 80 s und etwas Spülmaterial). Der Prüfbericht nennt die Zahl; über 60 warnt der Generator und nennt Ursache und Abhilfe.

| Was | Farbwechsel | Bemerkung |
|---|---|---|
| Weißer Rahmen um grünes Land | 14 | so viele Schichten liegt das Land im Rahmen (unabhängig von den Schlüssellöchern) |
| Schrift auf dem Rahmen | 3 | |
| Fels, Schnee | je 7 | mit natürlichen Übergängen; gerade je 1 |
| Meer, Seen, Flüsse im Tal | 0–12 | liegen meist in Schichten, die schon zwei Farben haben |
| Markierung | 0–4 | ebene Plattform: Farbe nur in drei Schichten, auch am Hang (dem Gelände folgend wären es am Berg 30–40) |
| **Seen in vielen Höhen** | +1 je Schicht mit Wasserfarbe über dem Rahmen | Seenreiches Gebirge: Jotunheimen 60 km mit 128 Seen 85 statt 49 Farbwechsel (etwa 55 min mehr). Der Hinweis nennt die Zahl der Schichten; Abhilfe: Relief flacher oder Seen aus |
| Flüsse überall farbig | +1 je Schicht bis zur Quelle | deshalb Standard: nur bis zur Rahmenhöhe |
| **Rote Strecke am Berg** | **+1 je Schicht, über die sie steigt** | Testtour an der Nordkette (1.300 Höhenmeter, Karte 11 km breit, 18 cm): 107 statt 32 Farbwechsel, nach Richtwert etwa 1¾ Stunden und 40 g Spülmaterial mehr. Online mit echten Höhen (Testlinie Garmisch–Reintal–Zugspitze, von 730 auf 2.940 m, Karte 13 km breit, 20 cm): 162 Farbwechsel mit roter Strecke, 52 mit der Strecke in Landfarbe – laut Prüfbericht 6 h 46 min statt 4 h 3 min und 279 statt 213 g. Abhilfe: Strecke „Erhaben“ oder „Eingetieft“ (kein zusätzlicher Wechsel), Relief flacher (mit −50 % noch 65) |

Typisch ohne Strecke: 25–50 Farbwechsel. Die Markierung sitzt am Steilhang etwas im Hang (höchstens 4 mm über dem tiefsten Punkt darunter); ihr Unterbau hat die Farbe des Geländes.

## Drucken

1. **Bambu-Projekt (.3mf)** in Bambu Studio mit *Datei → Projekt öffnen* laden (nicht importieren). Hinterlegt sind Prozess „0.20mm Standard“, 0,20 mm Schichthöhe und Wandgenerator Arachne für alle Teile, Textured PEI Plate, die Filamente und der Reinigungsturm – nichts anpassen.
2. Projekt-Filamente mit dem AMS abgleichen, slicen, Farbwechsel und Zeit in der Vorschau prüfen.
3. Standfüße liegen auf Platte 2; sie kommen links und rechts neben den unteren Text.

**Größen:** Mit Reinigungsturm passen Quadrat und Kreis bis 210 mm, Rechteck und Sechseck bis 230 mm auf die Platte (geprüft für alle Formen, hängend und stehend). Material und Zeit im Prüfbericht sind Richtwerte nach der Formel der Stadtkarte und für Reliefkarten noch nicht geeicht – verbindlich ist Bambu Studio. **Im Gebirge ist die Zeit zu niedrig angesetzt:** Laut Slicer (Bambu Studio 2.9.2) braucht eine Tirol-Karte mit 20 cm 6 h 10 min statt 4 h 1 min, als Kreis mit 19 cm 4 h 35 min statt 2 h 45 min; bei einer Insel passt es (4 h 3 min statt 4 h 11 min). Das Material stimmt auf rund 10 % ([Liste](Liste_naechste_Version.md), Punkt 9). Richtwerte der Tests: 150 mm etwa 65–120 g, 180 mm 95–170 g, 210/230 mm 160–235 g.

## Recht und Quellen

- Die Quellen der Höhendaten und Gewässer stehen auf der Rückseite, im Prüfbericht und in `LIESMICH.txt`. **Sie gehören auch ins Angebot und auf den Beileger** – vollständige Texte in [DATENQUELLEN.md](DATENQUELLEN.md).
- **Geländemodelle über Mapterhorn:** Auf der Rückseite steht der kurze Vermerk („Höhen: ARSO, Copernicus (über Mapterhorn)“), im Prüfbericht und in `LIESMICH.txt` der ausführliche mit Amt, Datensatz und Lizenz. Der ausführliche gehört ins Angebot.
- **Großbritannien und Neuseeland:** Die Warnung vor „All rights reserved“ ist seit 3.9 weg. Der Satz gehört zum vorgeschriebenen Vermerk; die Daten stehen unter der Open Government Licence und CC BY 3.0 und dürfen verkauft werden (nachgelesen am 23.12.2026).
- **GPX-Dateien** von Kund:innen nur für den Auftrag verwenden und danach löschen (Datenschutzerklärung). Fremde Routen aus Tourenportalen nicht als Motiv übernehmen.

## Stand der Prüfung (24.12.2026)

- **Besondere Gebiete (3.9), mit echten Daten vor dem Hochladen gerechnet:** 25 Karten, alle Prüfberichte ohne Fehler. *Hoher Norden:* Reykjavík, Tórshavn, Longyearbyen, Tromsø, Kiruna, St. Petersburg und Nuuk ohne Stufe an der Küste. *Unter dem Meeresspiegel:* Totes Meer 120 km (−408 bis 1.291 m) und 50 km, Flevoland 20 km (−6 bis 12 m). *Datumsgrenze:* Fidschi 350 km, Taveuni 50 km (1.194 m, in Wirklichkeit 1.241 m), Wrangelinsel 180 km. *Vulkane:* Ätna, Fuji, Teide und Hawaii mit Fels ab der richtigen Höhe, das kostet 7 bis 9 Farbwechsel mehr. *Seen:* Bodensee 75 km mit genauem Ufer und der Reichenau. *Ländersuche:* Frankreich 1.320 km breit, Spanien 1.360 km, Norwegen 1.700 km, Neuseeland 1.790 km.
- **Unverändert seit 3.8, Dreieck für Dreieck:** Matterhorn 8 km, Zugspitze 40 km, Rügen 75 km, Alpen 600 km, Deutschland 900 km.
- **Slicer** (Rechenkern von Bambu Studio 2.9.2): drei Testkarten mit 26 bis 44 Farbwechseln, 130 bis 171 g und 4 bis 6 Stunden, keine Warnung, der Reinigungsturm steht neben der Karte.
- **Online nach dem Hochladen von 3.9** (24.12.2026): alle acht Seiten Byte für Byte gleich mit dem geprüften Bau. Intern Reykjavík 12 km aus dem isländischen Geländemodell (0 bis 152 m); mit gesperrtem Mapterhorn 0 bis 134 m aus den groben Terrain Tiles, mit Hinweis und ohne Stufe an der Küste. Kundenversion „Norwegen“: 1.700 km breit, ohne Spitzbergen, 46 Farbwechsel, Prüfbericht ohne Fehler.
- **Kliffküsten, Hügelland und feineres Stauchen (3.6), mit echten Daten vor dem Hochladen gerechnet:** 36 Karten mit den Regeln von 3.5 und von 3.6 verglichen, zwölf davon in der 3D-Ansicht nebeneinander angesehen (Bild und Tabelle unter „Die Automatik“), alle Prüfberichte ohne Fehler. Höher werden zum Beispiel auch die Schlei (20 km, 6,0 statt 4,2 mm), die Sächsische Schweiz (10 km, 7,1 statt 5,9 mm) und die Mosel bei Zell (12 km, 6,9 statt 6,3 mm). Dreieck für Dreieck unverändert: Darß, Warnemünde, Sylt und Müritz (dort zählt die Bremse), Eifel 25 km, Harz und Jotunheimen 60 km, Zugspitze 40 km, Ben Nevis 15 km, Schleswig-Holstein 150 km, Deutschland und Europa.
- **Online nach dem Hochladen von 3.6** (23.12.2026): alle acht Seiten Byte für Byte gleich mit dem geprüften Bau. Intern einen Auftrag aus 3.5 (Königsstuhl 8 km) über die Startseite geöffnet: 4,5 mm und 33 Wechsel wie damals, dieselben Netze wie mit dem Programm von 3.5, kein neuer Abruf; nach „Daten neu laden“ 5,9 mm und 37 Wechsel. Kundenversion Rostock 15 km, 18 cm (4,8 mm, 7-fach); diesen Auftrag abgeschickt und intern geöffnet: gleiche Höhe, 34 Wechsel, Prüfbericht ohne Fehler.
- **Flaches Land (3.5), mit echten Daten vor dem Hochladen gerechnet:** zwölf flache Karten von Skagen bis zur Müritz alt gegen neu (Tabelle unter „Die Automatik“), alle Prüfberichte ohne Fehler. Dreieck für Dreieck unverändert: Garmisch 12 km, Zugspitze 40 km, Triglav 8 km, Møns Klint 8 km, Königsstuhl 8 km und Kühlung 15 km, dazu Białowieża (Grenze zu Belarus) und Andau (Grenze zu Ungarn), wo jenseits der Grenze Wald in den Höhen steckt. Aufträge aus 3.4.1 ergeben dieselben Netze (fünf Testkarten verglichen).
- **Online nach dem Hochladen von 3.5** (23.12.2026): alle acht Seiten Byte für Byte gleich mit dem geprüften Bau. Intern Sylt 15 km als Auftrag über die Startseite geöffnet: Die Hintergrundkarte steht auf Sylt, das Modell hat dieselben Netze wie vor dem Hochladen (3,6 mm, 30 Wechsel). Kundenversion Warnemünde 11 km, 18 cm (2,5 mm, 31 Wechsel); diesen Auftrag abgeschickt und intern geöffnet: Karte am richtigen Ort, kein neuer Abruf, gleiche Höhe und gleich viele Farbwechsel. Die Auftragsdatei rundet Höhen auf 0,25 m, im Druck sind das höchstens 0,01 mm. In der Stadtkarte steht die Hintergrundkarte ebenfalls auf dem Ort des Auftrags.
- **Höhen an Landesgrenzen (3.4.1), mit echten Daten vor dem Hochladen gerechnet:** Schneekoppe 8 und 15 km, Böhmerwald (Plöckenstein), Fichtelberg, Großer Arber, Bad Schandau, Zittauer Gebirge, Monte Viso, Menton, Douro und Minho-Mündung – überall steht das Nachbarland auf seiner echten Höhe, und die beiden Modelle liegen an der Grenze meist höchstens 3,5 m auseinander (im Druck höchstens 0,06 mm). An der deutsch-tschechischen Grenze sind es wie schon in 3.4 meist 5 bis 8,5 m (rund 0,1 mm, eine halbe Schicht). Zehn Karten zum Vergleich, darunter Triglav, Watzmann und Mallorca, bestehen aus denselben Dreiecken wie in 3.4. An der Minho-Mündung meldete der Prüfbericht 0,002 cm³ Überschneidung zwischen Land und Wasser – ein Fehlalarm, seit 3.5 behoben. **Online nachgesehen** am 23.12.2026: alle acht Seiten waren Byte für Byte gleich mit dem geprüften Bau. Stadtkarten über Grenzen mit echten Daten: Teschen, Retz, Menton und Nizza ohne Löcher (Teschen vorher 0–357 m, jetzt 260–357 m; Menton vorher bis −972 m), Tui, Barcelona, Montgenèvre und Bielsa unverändert.
- **Höhendaten aus 3.4, mit echten Daten vor dem Hochladen gerechnet** (23.12.2026, Rechenkern der gebauten Seite im Browser): elf Karten alt gegen neu, siehe Tabelle unter „Höhendaten“, alle Prüfberichte ohne Fehler. Dazu Aoraki in Neuseeland (12 km, 3.698 m im Modell, in echt 3.724 m, keine Lizenz-Warnung mehr) und acht Karten im Flachland von Skagen bis Hamburg. Am Watzmann ist an der Grenze zwischen deutschem und österreichischem Geländemodell keine Stufe zu sehen (Unterschied im Druck meist 0,03 mm, in 3.3.1 waren es 0,14 mm und stellenweise 0,5 mm). **Unverändert:** Zugspitze 40 km besteht aus genau denselben Dreiecken wie in 3.3.1, Garmisch 12 km weicht nur an 37 von 267.000 Punkten um weniger als 0,001 mm ab; Reliefhöhe, Fels und Farbwechsel sind gleich.
- **Online nach dem Hochladen von 3.4** (23.12.2026, beide Seiten auf GitHub Pages, Byte für Byte gleich mit dem geprüften Bau): intern Triglav 8 km (816–2.856 m, 26,9 mm, 44 Wechsel) und Brocken 8 km (nur DGM5, Mapterhorn wird nicht gefragt); Kundenversion Langkofel 10 km (1.214–3.159 m, 22,8 mm, 65 Wechsel). Diesen Auftrag abgeschickt und über die Startseite intern geöffnet: dasselbe Modell bis auf das letzte Dreieck, kein neuer Abruf. Prüfberichte ohne Fehler.
- **Aufträge früherer Versionen:** mit 3.1, 3.2, 3.3 und 3.3.1 erzeugt und in 3.4 geöffnet – dieselben Netze, kein Abruf.
- **Höhendaten in den automatischen Tests:** `test_hoehen.mjs` (welche Quelle wo, hoher Norden, alte Aufträge, Vermerke, leere Kacheln und Gräben, Übergang an der Grenze, Ausfall) und `e2e_hoehen.py` (dasselbe in beiden Fassungen im Browser, Netz nachgebildet).
- **Rechenkern (Node, in `npm test`):** Automatik (`test_relief.mjs`), 19 Modellvarianten aus echten Höhen (Tirol) und künstlichen Inseln – alle Formen, Schlüssellöcher, Standfüße, Strecke rot und eingetieft, beide Regler an den Anschlägen, gerade Grenzen, Landmassen (auch vom Kartenrand angeschnitten), ein- und zweifarbig, flache Küste: Netze geschlossen, keine Überschneidung der Farbteile (die Gegenprobe der Dateien erlaubt bis 0,1 mm³, weil Land und Wasser getrennt auf 0,004 mm vereinfacht werden), Projektdateien mit `verify3mf` und lib3mf ohne Fehler (`test_modell.mjs`, `pruefe_dateien.py`). Dazu alle Größen der Kundenversion mit Reinigungsturm und die Markierung am Hang (`test_groessen.mjs`).
- **Große Karten mit echten Küsten und Flüssen** (Natural Earth, Höhen aus ETOPO): Deutschland, Europa mit „Nur die Landmasse in der Mitte“, Rügen, Island, Skandinavien, Italien, Alpen, Neuseeland (mit Lizenz-Hinweis), Mittelmeer 6.000 km – ohne Fehler, 26–60 Farbwechsel.
- **Browser (Chrome, Netz nachgebildet):** Kundenversion am Rechner und am Handy (Touch), Auftrag in der internen Fassung öffnen (auch der vom Handy: dasselbe Modell ohne neuen Abruf), beide Regler, Downloads, Landmassen, Ausfall der Gewässer-Dienste – 116 Prüfungen ohne Fehler. Die Tests von Stadtkarte, Lithophanie und Kundenversion laufen unverändert durch.
- **Online mit echten Daten** (21.12.2026 abends und in der Nacht zum 22.12., Chrome am Rechner, beide Seiten auf GitHub Pages): interne Fassung – Zugspitze 40 km (13,2 mm, Fels ab 2.125 m auf 6 % der Fläche, 13 Seen, 42 Farbwechsel), Garmisch 12 km mit amtlichem DGM5 (25 mm, 50 Wechsel), Rügen 75 km mit „Nur die Landmasse in der Mitte“ (Festland wird Meer, Hiddensee bleibt, 25 Wechsel), Mecklenburg 60 km (97 Seen, 31 Wechsel), Deutschland 900 km (41 Wechsel), Europa 4.000 km (Afrika wird Meer, 42 Wechsel), Jotunheimen 60 km (85 Wechsel, siehe oben; der Hinweis nennt „Seen in vielen Höhen (Wasserfarbe in 38 Schichten über dem Rahmen)“), Strecke als GPX-Datei ohne Höhen (Testlinie Garmisch–Reintal–Zugspitze, 361 Punkte, 22 km: Der Ausschnitt stellt sich auf die Strecke ein – 13 km –, die Höhen kommen aus dem amtlichen Geländemodell, Relief 24,4 mm, 0,8-fach gestaucht; rot 162 Wechsel, in Landfarbe 52). Kundenversion – Suche „Watzmann“, Herz, 3D-Ansicht (11,6 mm, 49 Wechsel), Regler +30 % (15 mm). Alle Prüfberichte ohne Fehler; Rechnen 10–23 s, mit Laden der Daten 40–100 s. Die online abgerufenen Seiten sind Byte für Byte gleich mit dem geprüften Bau.
- **Weitere Länder mit echten Daten** (23.12.2026, 8–12 km breit, im Modell / in Wirklichkeit): Kebnekaise 2.087 / 2.097 m, Saana (Finnland) 1.026 / 1.029 m, Suur Munamägi (Estland) 316 / 318 m, Torre (Portugal) 1.993 / 1.993 m, Olympos (Zypern) 1.950 / 1.952 m, Half Dome 2.693 / 2.694 m, Scafell Pike 975 / 978 m, Snowdon 1.078 / 1.085 m, Yushan (Taiwan) 3.932 / 3.952 m, Gaiziņkalns (Lettland) 311 / 312 m, Fuji 3.764 / 3.776 m. Am Kirkjufell auf Island (427 statt 463 m) ist das Raster von 10 m für den schmalen Grat zu grob. Am Moldoveanu (Rumänien) und am Mount Kosciuszko (Australien) hat auch Mapterhorn nichts Genaueres; dort sind es die Terrain Tiles. Alle Prüfberichte ohne Fehler.
- **Offen:** wie die feineren Grate im Druck wirken; echte Handys, Probedruck (Stand auf den Füßen, Schlüssellöcher, Lesbarkeit der Rückseite, Plattform der Markierung); eine echte aufgezeichnete Tour (mit Höhen und Zeiten); die Höhen für Fels und Schnee im Binnenland Skandinaviens.

Wünsche für die nächste Version stehen in [Liste_naechste_Version.md](Liste_naechste_Version.md) – darunter der Rahmen als eigenes Teil und die Strecke als Einlage (beides von Lennart).

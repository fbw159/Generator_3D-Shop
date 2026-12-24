# Stadtkarte – 3D-Stadtkarten für den Bambu Lab P1S

<p><img src="bilder/stadtkarte/echt_rostock.jpg" width="49%" alt="Rostock-Innenstadt als Quadrat 200 mm aus echten OpenStreetMap-Daten"> <img src="bilder/stadtkarte/laserscan_rostock_campus.png" width="49%" alt="Campus Südstadt Rostock mit amtlichen 3D-Gebäuden und Gelände aus dem Laserscan"></p>

*Links wie bisher aus OpenStreetMap (Rostock-Innenstadt, 1,5 km). Rechts neu mit Laserscan: Campus Südstadt Rostock, 665 m, 387 amtliche 3D-Gebäude mit echten Dachformen und Gelände aus dem DGM5.*

Ort suchen, Ausschnitt festlegen, Form, Größe, Rahmen, Beschriftung und Farben einstellen. Der Generator lädt die Kartendaten und baut daraus eine druckfertige 3D-Stadtkarte mit Gebäuden, Straßen, Wasser und Grünflächen. Heraus kommt eine Projektdatei für Bambu Studio (P1S, Filamente und Platten vorbelegt), dazu STL-Einzelteile, Vorschaubild und Prüfbericht.

**Stadtkarte mit Laserscan · Generator 3D-Shop 3.13 · Stand 24.12.2026** · Teil des Generator 3D-Shop (Startseite → *Stadtkarte erstellen*). Gestaltung, Rahmen, Halterungen und Programm sind selbst entwickelt. Seit 15.12.2026 im gleichen Design wie die Kundenversion; Standardfarben **Weiß, Blau, Schwarz, Grün**.

---

## Wahrzeichen (seit 3.3, Höhen neu in 3.7)

Bis 3.2 war bei 14 mm Schluss: Dom, Rathausturm und Hochhaus standen gleich hoch auf der Karte. Und wo das amtliche 3D-Modell nur einen Klotz kennt (Tore, Denkmäler, Brücken), war auch auf der Karte nur ein Klotz. Jetzt erkennt man die Wahrzeichen wieder.

<p><img src="bilder/stadtkarte/wahrzeichen_vergleich.jpg" width="98%" alt="Köln und Rostock als Karte mit 21 cm und 1,5 km: links Version 3.2 mit 14 mm Höchsthöhe, rechts 3.7 mit Wahrzeichen in eigener Form und Höhe"></p>

*Links 3.2 (so sieht es auch heute aus, wenn der Schalter aus ist), rechts 3.7 – oben Köln mit Dom, Groß St. Martin und Hohenzollernbrücke, unten Rostock mit Marien- und Petrikirche, beide 21 cm und 1,5 km breit.*

**Höhe:**

| | Höhe auf der Karte (Standard) |
|---|---|
| Wahrzeichen und Kirchen | bis 10 mm wie im Maßstab, darüber sanft gestaucht, höchstens **20 mm** |
| alle anderen Häuser | bis 14 mm wie im Maßstab, darüber nur noch ein Viertel, höchstens **18 mm** |

Bei 21 cm und 1,5 km betrifft das Wahrzeichen und Kirchen über 41 m und andere Häuser über 58 m. Mit Platte und Gelände wird eine Karte so höchstens gut 29 mm hoch.

**Kirchtürme wie in Wirklichkeit (3.7):** Alle Gebäude sind auf der Karte doppelt so hoch wie im Maßstab, sonst wären sie zu flach. Ein Kirchturm wurde dadurch auch doppelt so schlank. Bis 3.6 war die Petrikirche in Rostock 23,9 mm hoch und 1,3 mm dick und sah aus wie ein Schornstein.

<p><img src="bilder/stadtkarte/petrikirche_vergleich.jpg" width="98%" alt="Rostock mit 21 cm und 1,8 km: links Version 3.6 mit der Petrikirche als langer, dünner Säule, rechts 3.7 mit niedrigerem, kräftigerem Turm"></p>

*Rostock, 21 cm, 1,8 km: oben die Petrikirche, vorn die Nikolaikirche; unten die ganze Karte.*

- **Der höhere Turm bleibt der höhere.** Die Höhe läuft sanft auf 20 mm zu, statt dort abzuschneiden:

| Rostock, 21 cm | Petrikirche (117 m) | Marienkirche (86 m) | Nikolaikirche (60 m) |
|---|---|---|---|
| 1,8 km | 16,2 statt 23,9 mm | 14,1 statt 17,6 mm | 11,5 statt 12,3 mm |
| 1,5 km | 17,2 statt 25 mm | 15,3 statt 20,9 mm | 12,8 statt 14,6 mm |
| 1 km | 19,0 statt 25 mm | 17,8 statt 25 mm | 15,7 statt 21,9 mm |

- **Gestaucht wird vor allem der Turm.** Würde die ganze Kirche gleichmäßig niedriger, versänke das Kirchenschiff auf nahen Ausschnitten zwischen den Häusern. Andere hohe Häuser werden im Ganzen gestaucht, ihre Proportionen bleiben.
- **Schlanke Türme eigener Formen sind etwas breiter:** Sie ragen höchstens rund sechsmal so hoch auf, wie sie breit sind (bis 1,9 mm Breite). Das entspricht etwa dem Original. Die Petrikirche ist jetzt 1,7 mm dick, ihr Helm wird gleichmäßig schlanker. Türme aus dem amtlichen 3D-Modell behalten ihre Breite.

**Form:** Fest hinterlegt sind **400 Bauwerke in Deutschland**. 86 bekommen eine eigene Form: 55 aus geprüften Teilen aus OpenStreetMap (z. B. Berliner Dom, Hamburger Michel, Leuchtturm Warnemünde), 31 selbst gebaut (z. B. Kröpeliner Tor, Brandenburger Tor, Hohenzollernbrücke, Blaues Wunder). Die übrigen 314 behalten ihre amtliche Form und werden nur richtig hoch; bei 16 davon ist der Turm in den amtlichen Daten zu niedrig und wird ergänzt (z. B. Alter Peter in München, Marienkirche Berlin).

**Kirchen** erkennt der Generator selbst, auch solche, die nicht in der Liste stehen, und auch in anderen Ländern. Kennt er nur Umriss und Turmhöhe (ohne 3D-Gebäude und ohne Laserscan), bleibt es bei 14 mm – sonst würde ein hoher Klotz daraus.

**Kleine Bauwerke** wie Stadttore, Denkmäler und Leuchttürme wachsen bis 1,6-fach, wenn ringsum Platz ist, höchstens auf gut 12 mm (bis 3.6: 14 mm).

**Turmspitzen:** Runde Spitzen unter rund 0,7 mm lässt der Slicer weg – der Wandgenerator Arachne findet dort weder Platz für einen Ring noch für eine Linie. Der Kölner Dom wäre im Druck 3,6 mm niedriger geworden als in der Vorschau, die Petrikirche 2 mm. Deshalb steckt in den Spitzen der Wahrzeichen und Kirchen ein achteckiger Kern von 0,76 mm, in hohen, dünnen Türmen einer bis 1,1 mm. Türme enden dadurch stumpf, breite Turmdächer mit einem kleinen Knauf; gedruckt sind sie so hoch wie geplant. Andere Häuser bleiben, wie sie sind.

**Markierung (seit 3.3.1):** Ein Wahrzeichen bleibt immer ganz und in der Farbe der Gebäude. Liegt das Herz, der Stern oder der Punkt darauf, rückt es **direkt daneben**, mit rund 1 mm Luft.

<p><img src="bilder/stadtkarte/herz_neben_wahrzeichen.jpg" width="98%" alt="Herz direkt neben dem Kölner Dom, dem Holstentor, dem Brandenburger Tor und dem Kröpeliner Tor in Rostock"></p>

- **Wohin:** an die nächste freie Stelle am Bauwerk – lieber auf einen Platz als auf Häuser oder ins Wasser, lieber an die Seite als davor oder dahinter, damit keins das andere verdeckt. Ragt die Markierung nur ein Stück hinein, rückt sie so wenig wie möglich. Das gilt auch für Kirchen, die nicht in der Liste stehen; Kapellen unter 1 mm² auf der Karte zählen wie ein Haus.
- **Pin:** Es zählt die Spitze. Steht sie auf dem Wahrzeichen, rückt der Pin mit der Spitze an seinen Rand. Steht sie daneben, bleibt er stehen, denn sie zeigt genau auf den gewählten Ort – auch wenn sein Kopf dann ein Bauwerk verdeckt. Darauf weisen Prüfbericht und Kundenversion hin.
- **Weißer Rand:** Plätze sind schwarz wie die Spitze der Markierung. Um eine verschobene Markierung bleiben deshalb 0,8 mm frei, sonst wäre sie von oben nicht zu sehen.
- **Höhe:** Das Wahrzeichen hebt die Markierung nicht mehr an, sie steht zu seinen Füßen. Gewöhnliche Häuser daneben überragt sie wie bisher um 1 mm. Nur in einem engen Hof oder wenn ein Pin hineinragt, steigt sie über seine Dächer (höchstens 15 mm), sonst stünde sie wie in einem Loch.
- **Kosten:** fast nichts – höchstens 4 Farbwechsel, 4 g und 9 Minuten mehr als ohne Markierung (Köln, 21 cm, 1,5 km: 70 statt 66 Farbwechsel). In 3.3 wurde stattdessen das ganze Bauwerk schwarz gedruckt; beim Kölner Dom waren das 185 Farbwechsel, dazu 78 g und drei Stunden mehr.

**Was nicht hervorgehoben wird:**

- Bauwerke, die am Kartenrand angeschnitten sind – ein Wahrzeichen aus der Liste erscheint nur ganz oder wie bisher.
- Karten mit Häuserblöcken (ab etwa 1:11.000).
- Moderne Bauten, deren Architekt noch keine 70 Jahre tot ist (z. B. Elbphilharmonie, Olympiaturm, Reichstagskuppel). Sie stehen wie bisher in schlichter amtlicher Form auf der Karte.
- Neun Fernsehtürme der Deutschen Funkturm (Berlin, Hamburg, Köln, Frankfurt, Düsseldorf, Dortmund, Mannheim, Nürnberg, Dresden): nur die amtliche Säule in richtiger Höhe, ohne Kugel oder Korb, bis die Erlaubnis da ist. Der Name steht nicht auf der Karte der Kund:innen.
- NS-Bauten, Gedenkstätten für NS-Opfer und sowjetische Ehrenmale: kein Schmuckstück, sie stehen wie jedes andere Gebäude da.

**Bedienung:** Schalter *Wahrzeichen und Kirchen hervorheben* in Schritt 6 (Standard: an). Der Prüfbericht hat eine Tabelle „Wahrzeichen auf der Karte“ mit Form, Höhe und dem Hinweis, wenn der Name eine Marke ist. **Alte Aufträge** (bis 3.2) öffnen mit ausgeschaltetem Schalter, damit eine Nachbestellung aussieht wie das Original. Aufträge aus 3.3 bis 3.6 bekommen beim Öffnen die neuen Höhen. In der Kundenversion sind Wahrzeichen immer an; die Zusammenfassung sagt „Auf Ihrer Karte: Kölner Dom, Groß St. Martin …“.

**Aufwand:** Weiße Wahrzeichen kosten kaum etwas: kein zusätzlicher Farbwechsel, höchstens 3 g und rund 11 Minuten mehr je Karte (gemessen an 15 Karten). Die Karte wird aber höher, bis gut 29 statt 23 mm – beim Verpacken beachten.

## Neu in Version 3.9: Lücken geschlossen

Aus dem großen Prüflauf vom 23.12.2026 (46 echte Karten gegen OpenStreetMap und Laserscan):

- **Häuser in Baulücken:** Steht ein Haus nur in OpenStreetMap und schmal zwischen amtlichen Häusern, fehlte es bisher (bei 1,5 km bis etwa 18 m Breite). Jetzt steht es da. In einer Altstadt sind das je Karte meist 5 bis 30 Häuser.
- **Plätze, Obstwiesen, Weinberge und Spielplätze mit Insel oder mehreren Teilen** (in OpenStreetMap „Relationen“) fehlten ganz, zum Beispiel ein Marktplatz mit Rathaus in der Mitte. Jetzt sind sie da.
- **Burgtürme und Dachreiter:** Türme mit offenem Hof und dünner Mauer verschwanden ab etwa 1:6.000 (Conwy Castle), Kapellen mit Dachreiter wurden zur Nadel. Dünne Ringe bekommen jetzt eine druckbare Wand oder werden gefüllt.
- **Brücken für Fußgänger und Räder** über Flüsse und Seen bleiben auch auf Karten ab 1:8.000 stehen, auf denen die Wege selbst entfallen (Görlitz, Passau). Gezeichnet wird, was auf der Karte mindestens 1 mm weit über Wasser führt.
- **Karten mit Häuserblöcken** (ab 1:11.000): Flüsse und Kanäle ab etwa 15 m bleiben offen, bisher wuchsen die Blöcke darüber (Pegnitz in Nürnberg).
- **Sehr große Ausschnitte** (ab 1:40.000, etwa 7 km): Die bebaute Fläche fehlte, sobald ein einziges Gebäude in den Daten war (Münster, Rostock). Jetzt zählen die Siedlungsflächen, wenn sie größer sind als die Gebäude.
- **Fehlt beim Amt ein Teil der 3D-Gebäude,** lädt der Generator den Rest trotzdem. Das steht jetzt im Prüfbericht und in `LIESMICH.txt`. In der Kundenversion erscheint ein kurzer Hinweis mit dem Knopf *Noch einmal laden*, wenn ein neuer Versuch etwas bringt. Ebenso, wenn es gar keine Höhen gibt und die Karte deshalb flach ist. In Görlitz hat basemap.de zurzeit gar keine 3D-Gebäude, dort kommen die Häuser aus OpenStreetMap.
- **Niederlande:** Die Adresse der 3D-Gebäude hatte sich geändert, Karten von dort hatten nur noch geschätzte Häuser. Behoben, mit einer Adresse, die immer auf die neueste Ausgabe zeigt.
- **Alte Kartendaten:** Liefert ein Kartenserver Daten, die älter als 30 Tage sind, fragt der Generator den anderen. Hat keiner neuere, steht das Datum im Prüfbericht.
- **Zitadelle Spandau:** Der Hof ist wieder ein Hof; das amtliche Modell legt eine Platte darüber. **Porta Westfalica:** nur noch das Denkmal, ohne die 2018 neu gebaute Ringterrasse (Rechte).

Aufträge aus früheren Versionen bekommen beim Öffnen die fehlenden Häuser dazu, alles andere bleibt Dreieck für Dreieck gleich. Plätze, Brücken und neue Daten kommen erst mit *Daten neu laden*.

## Neu in Version 3.2: Häuser selbst vermessen

Nur wenige Länder geben 3D-Gebäude so frei, dass der Generator sie laden kann. Viele geben aber den **Laserscan** frei, aus dem solche Modelle entstehen. Dort misst der Generator jetzt jedes Haus selbst aus: Der Grundriss kommt aus OpenStreetMap, aus den Höhen darin bestimmt er Traufe, First und Dachform.

- **Einfache Häuser** bekommen ein glattes Flach-, Sattel- oder Walmdach, Häuser mit mehreren Dachflächen ihre gemessenen Ebenen. Türme, Kirchen und verwinkelte Altstadthäuser folgen dem Laserscan in Stufen von einer Druckschicht (0,2 mm).
- **Lage:** Weichen Grundrisse und Laserscan ein bis sechs Meter voneinander ab, schiebt der Generator sie übereinander; der Prüfbericht nennt den Versatz. Passt ein Raster gar nicht zur Karte, bleiben die Höhen aus OpenStreetMap, mit Hinweis.
- **Nicht messbar** sind Neubauten nach der Befliegung, Häuser unter Baumkronen und winzige Schuppen – sie behalten ihre Höhe aus OpenStreetMap. Wie viele es sind, steht im Prüfbericht.
- **Genauigkeit:** im Schnitt 0,2 m statt 1,9 m Fehler der Haushöhe (geprüft am Campus Südstadt gegen die amtlichen 3D-Gebäude).

**Gelände:** Für die Länder ohne eigenen Dienst im Generator kommt es über die Sammlung Mapterhorn, meist mit 1 m Raster statt 30 m. Liegt eine Karte über einer Landesgrenze, stimmen seit 3.4.1 beide Seiten: Bis dahin lag das Nachbarland von Tschechien und Spanien auf 0 m, und am Rand der französischen Daten gab es einzelne tiefe Löcher (z. B. Teschen, Tui und Valença, Menton). Ältere Aufträge von dort mit *Daten neu laden* (Schritt 8) auffrischen.

**Kartenserver:** zuerst private.coffee, dann overpass-api.de; der russische Server ist raus. Sind beide ausgelastet, wartet der Generator und versucht es bis zu fünfmal neu (zusammen rund 80 Sekunden).

**Behoben:** Das Gelände in Tschechien und den USA lag bis 3.1 an der falschen Stelle (in Prag nach Norden und Süden um 55 % gestaucht). Gespeicherte Aufträge aus diesen Ländern behalten ihr altes Gelände – mit *Daten neu laden* (Schritt 8) kommt das richtige. Der Prüfbericht meldete auf dichten Karten manchmal fälschlich „Teile überschneiden sich“.

## Neu in Version 2.0: Laserscan

Schritt 6 *Karteninhalt* hat den Schalter **Laserscan-Daten verwenden** (Standard: an). Dann nimmt der Generator dort, wo es sie gibt:

- **amtliche 3D-Gebäude** statt der geschätzten OpenStreetMap-Gebäude: echte Dachformen (Sattel-, Walm-, Pult-, Mansarddächer, Anbauten, Türme) und gemessene Höhen,
- **genaues Gelände** aus dem Laserscan (0,5 bis 5 m Raster) statt der groben freien Höhendaten (etwa 30 m).

Unter dem Schalter steht, sobald ein Ausschnitt gewählt ist, was es für genau diesen Ort gibt, z. B. „✓ 3D-Gebäude: Amtliche 3D-Gebäude LoD2 der Länder (basemap.de)“ und „✓ Gelände: Digitales Geländemodell DGM5“. Wo es nichts gibt, steht „–“, und die Karte entsteht **wie bisher** aus OpenStreetMap und den freien Höhendaten. Ist der Schalter aus, ist alles wie in Version 1.1.

<p><img src="bilder/stadtkarte/laserscan_schritt6.png" width="40%" alt="Schritt 6 mit dem Schalter Laserscan-Daten verwenden und der Anzeige, welche Daten es am Ort gibt"></p>

### Wo es Daten gibt

| Land | 3D-Gebäude | Gelände |
|---|---|---|
| **Deutschland** (alle Länder) | LoD2 mit Dachformen (basemap.de) | DGM5, 5 m (basemap.de) |
| **Schweiz** | swissBUILDINGS3D mit Dachformen (swisstopo) | swissALTI3D, 2 m (swisstopo) |
| **Niederlande** | 3D BAG LoD2.2 mit Dachformen (TU Delft) | AHN, 0,5 m |
| **Frankreich** | BD TOPO: Grundriss mit gemessener Höhe, flaches Dach (IGN) | RGE ALTI, 1 m (IGN) |
| **Österreich** | vermessen, 1 m (BEV) | 1 m (BEV) |
| **Südtirol** | vermessen, 0,5 m (Provinz Bozen) | 2,5 m |
| **Tschechien** | vermessen, 1 m (ČÚZK) | DMR 5G, 2 m (ČÚZK) |
| **Norwegen** | vermessen, 1 m (Kartverket) | 1 m |
| **England, Wales** | vermessen, 1 m | 1 m |
| **Schottland** (wo beflogen) | vermessen, 0,5–1 m | 1 m |
| **Flandern mit Brüssel** | vermessen, 1 m | 1 m |
| **Spanien** (mit Balearen und Kanaren) | vermessen, 2,5 m (IGN España) | MDT05, 5 m; Kanaren 0,5–5 m |
| **Kanada** (wo beflogen) | vermessen, 1–2 m | 2 m |
| **Estland** | gemessene Höhe je Haus, 5 m | 1 m |
| **Dänemark, Schweden, Finnland, Polen, Slowakei, Slowenien, Luxemburg, Wallonien, Portugal, Zypern** | – (OpenStreetMap) | 0,4–5 m |
| **Italien** (übrige Regionen) | – (OpenStreetMap) | 10 m, im Norden und in Sizilien 2–5 m |
| **USA** | – (OpenStreetMap) | 1–10 m (USGS) |
| **Japan** | – (OpenStreetMap) | 5 m (GSI) |
| **alle anderen Länder** | OpenStreetMap wie bisher | freie Höhendaten wie bisher (Neuseeland 1 m, Australien 5 m, Island 10 m, Lettland 20 m) |

Am Rand eines Landes werden die Quellen kombiniert (z. B. Basel: Gelände aus Deutschland und der Schweiz; Laufen an der Salzach: auf der deutschen Seite amtliche 3D-Gebäude, auf der österreichischen vermessene Häuser). Einzelne Gebäude, die im amtlichen Modell fehlen (Neubauten), ergänzt der Generator aus OpenStreetMap; der Prüfbericht nennt, wie viele. Alle Dienste wurden mit echten Daten im Browser geprüft: am 11.12.2026 Rostock, Zürich, Amsterdam, Paris, Madrid, Prag, Basel, San Francisco und Tokio, am 22.12.2026 die neuen Länder. Details, Adressen und Lizenzen: [DATENQUELLEN.md](DATENQUELLEN.md).

<p><img src="bilder/stadtkarte/laserscan_zuerich.png" width="49%" alt="Zürich Altstadt mit swissBUILDINGS3D"> <img src="bilder/stadtkarte/laserscan_amsterdam.png" width="49%" alt="Amsterdam mit 3D BAG"></p>

*Zürich-Altstadt (swissBUILDINGS3D, 250 m) und Amsterdam (3D BAG, 200 m) – nur die amtlichen Gebäude, ohne Straßen und Wasser (Testaufbau).*

### Gut zu wissen

- **Maßstab:** Amtliche 3D-Gebäude gibt es bis etwa 1:11.000 (rund 2,3 km Kartenbreite bei 200 mm). Darüber fasst der Generator Häuser zu Blöcken zusammen und nimmt dafür wie bisher die OpenStreetMap-Gebäude; das Laserscan-Gelände wird trotzdem genutzt.
- **Dächer (seit 2.2):** Jede Dachfläche behält ihre gemessene Neigung, auch bei Tausenden Flächen. Bis 2.1 bekamen nur die 1.500 größten eine genaue Neigung, alle übrigen wurden flach gedrückt – in dichten Altbauvierteln schon bei 1 km Kartenbreite die Mehrheit; an Eckhäusern stand dann oft der Giebel des Nachbarflügels als Dreieck heraus. Nur Dachteile, die schmaler als 0,5 mm sind und ganz in einem größeren Dach liegen (Kamine, Dachfenster, kleine Gauben – vor allem in den Schweizer und niederländischen Daten), gehen in diesem Dach auf; drucken ließen sie sich ohnehin nicht. Der Prüfbericht nennt die Zahl.
- **Rechenzeit:** 1 km Altstadt (Rostock Steintor-Vorstadt, 4.700 Dachflächen) etwa 10 s, 1,8 km (20.000 Dachflächen) etwa 36 s. Sehr genaue Daten wie in der Schweiz brauchen länger (künstliche Altstadt mit 59.000 Dachflächen: etwa 56 s).
- **Rechenzeit vermessener Karten (3.2):** 1,2 bis 1,5 km Innenstadt brauchen 15 bis 50 s (Innsbruck 20 s, London 27 s, Palma 23 s, Prag 42 s, Wien 49 s), dazu 10 bis 30 s für die Prüfung der Netze. Das Zusammensetzen dichter Karten geht seit 3.2 viel schneller (Palma ohne Laserscan brauchte vorher 63 s). London dauert mit vermessenen Häusern dagegen etwas länger als früher aus OpenStreetMap: 43 statt 30 s mit Prüfung.
- **Datenmenge:** Deutschland und Schweiz laden wenige MB, die neuen Länder meist 1 bis 15 MB (Schottland bis etwa 50 MB). Die niederländischen Kacheln sind groß (je etwa 2,5 MB, bei 700 m Ausschnitt 20–40 MB).
- **Auftrag speichern** enthält auch die Laserscan-Daten: Ein gespeicherter Auftrag lässt sich ohne neuen Abruf genau so wieder erzeugen. Aufträge aus Version 1.x laden ohne Laserscan, also genau wie damals.
- **Quellenangabe:** Die amtlichen Daten sind frei nutzbar, auch für verkaufte Ware, verlangen aber einen Quellenvermerk. Der Generator prägt ihn zusätzlich zur OpenStreetMap-Angabe in die Rückseite, z. B. „Gebäude und Gelände: © GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0“, und nennt ihn im Prüfbericht und in `LIESMICH.txt`. Bitte auch ins Angebot und auf den Beileger übernehmen.
- **Bäume** aus dem Laserscan sind (noch) nicht dabei.

---

## Starten

Startseite des Generator 3D-Shop öffnen (online: https://fbw159.github.io/Generator_3D-Shop/, siehe [README](README.md)) und *Stadtkarte erstellen* wählen. Oben in der Kopfzeile geht es zur Lithophanie; das Zeichen links führt zurück zur Startseite.

Eine Internetverbindung ist nötig, weil die Kartendaten bei jedem neuen Ausschnitt live geladen werden. Getestet mit Chrome; Edge und Firefox sollten genauso laufen. Wird `stadtkarte.html` direkt (ohne Webserver) geöffnet, bleibt die OpenStreetMap-Hintergrundkarte leer, weil die OSM-Server eine Webadresse als Herkunft verlangen; der Generator nimmt dann die Karte von basemap.de, die nur Deutschland zeigt. Deshalb am besten online öffnen (oder nach dem Herunterladen mit `Generator starten.bat`).

---


## Kundenaufträge öffnen

Aufträge aus der [Kundenversion](https://github.com/fbw159/3D-Shop_Kundenversion) kommen als `Auftrag_<Nummer>.zip`. Oben rechts in der Kopfzeile **„Auftrag öffnen“** wählen (oder auf der Startseite den Kasten „Kundenauftrag öffnen“, oder die Datei einfach ins Fenster ziehen) – ein Lithophanie-Auftrag öffnet automatisch die Lithophanie, ein Stadtkarten-Auftrag die Stadtkarte. Ein gelber Kasten oben in der Leiste zeigt Auftragsnummer, Eingang und den Wunsch der Kundin oder des Kunden – z. B. einen Farbwunsch, denn in der Kundenversion gibt es keine Farbauswahl (immer Weiß, Blau, Schwarz, Grün); hier lässt er sich in Schritt 7 *Farben* umsetzen. Danach alles wie gewohnt ändern, erzeugen und herunterladen; beim Speichern bleiben die Kundenangaben erhalten. Stadtkarten-Aufträge enthalten Karten-, Laserscan- und Höhendaten, das Modell entsteht also ohne neuen Abruf. Seit Kundenversion 2.4 haben sie immer **Gelände** an (Standardwerte: 2-fach, 0,4-mm-Stufen, höchstens 6 mm). Mit vier Farben bedeutet das viele Filamentwechsel (der Prüfbericht nennt die Zahl); der Reinigungsturm ist seit 2.9 bei allen Größen der Kundenversion an; beim 21-cm-Quadrat steht die Karte dafür am Rand der Platte und daneben ein schmaler Turm ohne Rippen (seit 2.9.1). Wer weniger Wechsel will, nimmt in Schritt 7 die Vorlage „Zweifarbig“ oder schaltet in Schritt 6 das Gelände ab – beides vorher mit der Kundin oder dem Kunden abstimmen, denn die 3D-Ansicht zeigte das Relief. Ein vorher erzeugtes Modell wird beim Öffnen verworfen (Vorschau leer, Downloads gesperrt), damit nichts vom alten Auftrag in den neuen gerät – „Modell erzeugen“ rechnet die Karte des Auftrags.

## Eine Karte in sieben Schritten

Links liegt die Bühne mit dem Umschalter *Karte · 3D-Vorschau · Prüfbericht*, rechts die Leiste mit den Schritten; unten in der Leiste stehen Status, **Modell erzeugen** und die Downloads. Eingeklappt zeigt jeder Schritt rechts seine aktuelle Einstellung.

1. **Ort und Ausschnitt:** Adresse, Ort oder Koordinaten (`54.0887, 12.1405`) suchen und einen Treffer anklicken. Der Ort des Treffers wird *Text oben* (Schritt 4) und *Name des Auftrags* (unter „Auftrag und Daten“); wer einen Ortsteil sucht, bekommt seit 3.9 dessen Namen (Warnemünde statt Rostock, Blankenese statt Hamburg) – auch wenn die Karte danach in einen anderen Ort geschoben wird oder Koordinaten eingegeben werden: Dann fragt der Generator einmal nach dem Ort in der Kartenmitte, sobald die Karte steht. Was man in diese beiden Felder selbst eintippt, bleibt stehen; ein geleertes Feld folgt wieder dem Ort (seit 2.9, wie in der Kundenversion). *Modell erzeugen* wartet auf die Antwort, höchstens acht Sekunden. Antwortet niemand, bleibt der alte Ort nur bis 3 km Entfernung stehen; weiter weg sind beide Felder leer, mit Hinweis (seit 3.7, vorher blieb der falsche Ort stehen). *Kartenbreite* in Metern legt den Maßstab fest (angezeigt als 1:…). Auf der Karte den Mittelpunkt ⊕ verschieben; *Drehung* dreht die Karte (0° = Norden oben). *Ausschnitt hierher* holt den Ausschnitt in die Mitte der angezeigten Karte. Der Rahmen auf der Karte zeigt genau, was gedruckt wird; der Strich zeigt nach oben.
2. **Form und Größe:** Quadrat, Rechteck, Kreis, Sechseck oder Herz (seit 3.13); Breite in mm (Außenmaß mit Rahmen).
3. **Rahmen und Halterung:** einteilig, als Bilderrahmen oder ohne Rahmen; Schlüssellöcher für die Wand, Standfüße (bei Kreis und Herz ein Ständer) – seit 3.0 wahlweise **weiß oder schwarz** (Umschalter unter dem Haken, wie in der Kundenversion).
4. **Beschriftung:** Text oben und unten auf dem Rahmen, beim Herz links und rechts auf den Bögen; *Koordinaten* setzt die Koordinaten der Markierung ein; vier Schriften, Größe automatisch.
5. **Markierung:** Herz, Stern, Punkt oder Pin. Steht in der Kartenmitte, bis man sie auf der Karte zieht oder *Auf Suchergebnis* wählt; *Auf Kartenmitte* setzt sie zurück. Die Spitze kann eine eigene Farbe haben. Unter der Markierung steht nichts, auch nicht im Loch des Pin-Kopfs (seit 2.8): Dort sieht man nur den Untergrund – Land, im Wasser das Wasser. *Höhe* (Feineinstellungen) ist die Mindesthöhe über dem Land (4 mm). Seit 2.9.2 ist die Markierung nie niedriger als die Gebäude daneben: Was sie berührt oder höchstens 2 mm daneben steht, überragt sie um 1 mm (der Prüfbericht nennt die Höhe). Sonst stand ein Pin auf einem hohen Haus wie in einem Loch, weil das Haus unter dem Umriss ausgespart ist. Eine höhere Markierung kann ein paar Farbwechsel mehr kosten, weil ihre Spitze höher liegt. Steht sie auf einem Wahrzeichen oder einer Kirche, rückt sie direkt daneben (seit 3.3.1, siehe oben).
6. **Karteninhalt:** *Laserscan-Daten verwenden* und *Wahrzeichen und Kirchen hervorheben* (siehe oben), was auf die Karte kommt (Gebäude, Straßen, Wasser, Grün …), Dächer und der Schalter *Gelände als Höhenrelief*. **Fuß- und Radwege** sind seit 2.7 Standard (wie in der Kundenversion), gezeichnet aber nur bis Maßstab 1:8.000 – bei größeren Ausschnitten entfallen sie von selbst, mit ihnen Parkplatzgassen und Grundstückszufahrten (der Hinweis unter dem Maßstab sagt es). Ihre Brücken über Wasser bleiben. Bei 200 mm Breite (Kartenfläche 172 mm) also bis etwa 1,4 km.
7. **Farben:** Standard ist **Weiß, Marineblau, Schwarz, Grün** in PLA Matte (wie in der Kundenversion). Für Sonderwünsche eine andere Vorlage wählen oder bis zu vier Filamente selbst festlegen und jedem Teil eine Farbe zuordnen.

Unter *Weitere Einstellungen* liegen Höhen und Schichten, die Rückseite und *Auftrag und Daten*. Dann:

- **Modell erzeugen:** Daten laden (Sekunden bis etwa eine Minute bei großen Ausschnitten), Modell rechnen. Danach 3D-Vorschau (*Produkt* oder *Druckplatten*) und Prüfbericht. Mit Standfüßen bzw. Ständer zeigt *Produkt* die Karte aufgestellt, wie sie dann steht (seit 3.0.2); *Draufsicht* blickt dann senkrecht auf die Karte.
- **Herunterladen:** *Bambu-Projekt (.3mf)* zum Drucken; *Alles (.zip)* für die Auftragsablage (Projekt, STL-Teile, Vorschaubild, Prüfbericht, Auftragsdatei, LIESMICH mit Quellenangaben). Die Auftragsdatei im ZIP gehört immer zum erzeugten Modell.
- **Auftrag speichern:** sichert die aktuellen Einstellungen samt Karten-, Höhen- und Laserscan-Daten (auch wenn danach noch nicht neu erzeugt wurde). Mit *Auftrag laden* lässt sich die Karte später exakt wieder erzeugen oder ändern, ohne neuen Datenabruf.
- **Abbrechen:** Während die Kartendaten laden, bleibt das vorige Modell erhalten und lässt sich weiter herunterladen. Während der Berechnung beendet „Abbrechen“ den Rechenprozess samt vorigem Modell; die Downloads sind dann gesperrt, bis neu erzeugt ist.

**Empfohlene Ausschnitte:** 0,5 bis 3 km Kartenbreite für Karten mit Einzelhäusern und Dächern (mit Laserscan bis etwa 2,3 km). Bis etwa 10 km geht es auch, dann mit Häuserblöcken statt Einzelhäusern. Alles unter 0,5 mm lässt der Generator bewusst weg, weil es nicht druckbar ist.

---

## Die drei Bauformen

| Bauform | Platten | Wann sinnvoll | Montage |
|---|---|---|---|
| **Einteilig** (Standard) | 1: Karte mit Rahmen · 2: Standfüße bzw. Ständer | Rahmen in der Farbe von Sockel und Gebäuden; ein Druck, keine Montage | Schlüssellöcher hinten im Rahmen oder Standfüße |
| **Bilderrahmen** | 1: Kartenplatte · 2: Rahmen · 3: Standfüße bzw. Ständer | Rahmen in eigener Farbe oder aus anderem Material (z. B. Holz-PLA, Schwarz), ohne Farbwechsel im Rahmendruck | Kartenplatte von vorn in den Rahmen drücken; sie liegt hinten auf einer 4-mm-Auflage und wird von Klemmrippen gehalten |
| **Ohne Rahmen** | 1: Kartenplatte | Untersetzer, Schreibtischplatte, Teil eines größeren Bildes | – |

**Bilderrahmen-Passung:** *Spiel je Seite* 0,3 mm und Klemmrippen mit 0,15 mm Übermaß sind der Startwert. Sitzt die Platte zu locker, 2–3 Tropfen Sekundenkleber auf die Auflage geben; geht sie zu schwer hinein, das Spiel auf 0,4 mm erhöhen. Die Passung ist noch nicht im Druck erprobt.

**Schlüssellöcher:** zwei Stück im linken und rechten Rahmenschenkel, im oberen Drittel. Passend für Schrauben mit Kopf bis 8 mm Durchmesser und Schaft bis 4 mm. Schraube 3–4 mm aus der Wand stehen lassen, Rahmen aufsetzen und nach unten ziehen. Dafür braucht der Rahmen mindestens etwa 13 mm Breite.

**Standfüße:** Die Rahmenunterkante steckt in einem um 12° nach hinten geneigten Schlitz, hinten 14 mm tief, vorn 13 mm (die vordere Wand endet 1 mm unter der Rahmeninnenkante, damit hohe Häuser am unteren Kartenrand nicht auf ihr aufsitzen; bei schmalerem Rahmen entsprechend niedriger). Die Breite rechnet der Generator aus der Rahmendicke plus 0,6 mm Spiel (0,3 mm je Seite); bis 2.9.2 waren es 0,3 mm, und gedruckte Karten gingen nicht hinein. Mit Gelände ist der Rahmen dicker – Füße passen deshalb nur zu Karten mit derselben Rahmendicke; der Prüfbericht nennt Nutbreite und Rahmendicke. Die Füße gehören links und rechts neben den unteren Text, möglichst weit außen. Jeder Fuß ist 76 mm lang und reicht 50 mm hinter die Nut: Eine 200-mm-Karte kippt erst, wenn man sie um etwa 15° nach hinten neigt. Die Füße liegen beim Druck auf der Seite, ohne Stützen.

**Farbe der Füße und des Ständers** (seit 3.0): weiß oder schwarz – in Schritt 3 unter dem Haken umschalten (intern auch über „Bauteile“ in Schritt 7, Zeile *Standfüße*), in der Kundenversion in Schritt 2. Beides gehört zu den Standardfarben; Füße und Ständer liegen auf einer eigenen Platte, die Farbe kostet also keinen Wechsel.

**Ständer für runde Karten:** Die Nut ist ein Stück des Kreisbogens (Radius der Karte + 0,3 mm Spiel am Nutgrund, Breite wie bei den Füßen Rahmendicke + 0,6 mm), 12° nach hinten geneigt und gleich lang abgestützt wie die Füße. Die vordere Kante endet wie bei den Füßen 1 mm unter der Rahmeninnenkante (13 mm); steht unten ein Text, ist sie 6 mm hoch, und der untere Text wird so viel kleiner, dass er darüber Platz hat. Er wird ohne Stützen gedruckt.

<p><img src="quellcode/stadtkarte/tests/bilder/staender_vorn.png" width="55%" alt="Runde Karte im Ständer, Ansicht von vorn"></p>

### Herzform (seit 3.13)

<p><img src="bilder/stadtkarte/herz.jpg" width="98%" alt="Stadtkarte in Herzform mit 15, 18 und 23 cm Breite im Ständer: Campus Südstadt Rostock mit amtlichen 3D-Gebäuden und Gelände"></p>

Zwei Kreisbögen und zwei gerade Flanken, der Rahmen ist überall gleich breit. Bögen, Winkel und Rundungen sind in jeder Größe gleich, die Höhe ergibt sich aus der Breite.

| Breite | Höhe | Kartenfläche breit | Ständer (Breite × Tiefe × Höhe) | Ständer im Slicer |
|---|---|---|---|---|
| 15 cm (Kundenversion „Klein“) | 13,7 cm | 122 mm | 48 × 51 × 24 mm | 15 g, 25 min |
| 18 cm („Mittel“) | 16,5 cm | 152 mm | 58 × 61 × 29 mm | 22 g, 34 min |
| 23 cm („Groß“) | 21,1 cm | 202 mm | 74 × 77 × 35 mm | 39 g, 48 min |

- **Schrift:** *Links* und *Rechts* stehen auf den beiden Bögen und sind gleich groß. Nur wenn ein Text viel länger ist als der andere, wird er kleiner. Rechts trägt der Generator kurze Koordinaten ein (54°05'N 12°08'O). Sie folgen der Karte, bis man selbst etwas eintippt; ein geleertes Feld bekommt sie wieder. Ohne linken Text bleibt auch rechts leer. *Koordinaten* setzt wie bei den anderen Formen die genauen ein.
- **Aufhängen:** zwei Schlüssellöcher, gleich hoch und über dem Schwerpunkt, deshalb hängt es gerade.
- **Ständer:** ein Stück mit V-förmiger Nut. Das Herz liegt mit beiden Flanken auf und rutscht von selbst in die Mitte, die Spitze hängt gut 1 mm frei. Nut (Rahmendicke + 0,6 mm) und Neigung (12°) sind wie bei Füßen und Kreis. Der Ständer wächst mit der Karte, denn der Schwerpunkt eines Herzens liegt hoch, bei 60 % der Höhe. So kippt es in jeder Größe erst, wenn man es um mehr als 10° weiter nach hinten neigt. Er wird stehend gedruckt, ohne Stützen.
- **Druckplatte:** Die Karte liegt in der Plattenmitte, der Reinigungsturm steht neben der Spitze. Das passt bis 23,6 cm Breite.
- **Häuser an der Kerbe** enden am Rahmen, wie überall sonst am Kartenrand.

Gedruckt ist noch kein Herz. Soll es zum Start in der Kundenversion fehlen, `HERZ_ZEIGEN` in `quellcode/kunde/stadtkarte.js` auf `false` setzen und den Text der Kachel in `quellcode/gemeinsam/produkte.js` kürzen.

---

## Aufbau und Farben

Die Karte wird in Schichten aufgebaut. Alle Höhen sind Vielfache von 0,2 mm, und jeder Farbwechsel liegt auf einer Schichtgrenze:

| Höhe (Standard) | Teil | Farbe (Standard) |
|---|---|---|
| 0 – 2,4 mm | Sockel, Rückseite mit eingeprägtem Quellenhinweis (spiegelverkehrt) | 1 Weiß |
| 2,4 – 2,8 mm | Wasser, liegt 0,4 mm tiefer als das Land | 2 Marineblau |
| 2,4 – 3,2 mm | Land, auch unter Brücken und Molen | 1 Weiß |
| ab 3,2 mm | Straßen und Bahn (+0,4), Grünflächen (+0,4), Gebäude (Höhe × Höhenfaktor), Markierung (Spitze in Schwarz) | 3 Schwarz · 4 Grün · 1 Weiß |
| 0 – 6,6 mm | Rahmen mit 45°-Fasen; Schrift 0,6 mm erhaben obenauf | 1 Weiß · 3 Schwarz |

So liegen die Farbwechsel fast nur in den 4 bis 6 Schichten direkt über dem Sockel. Eine 200-mm-Karte mit vier Farben braucht etwa 10 Filamentwechsel und einen kleinen Reinigungsturm, den der Generator auf der Platte freihält.

**Standardfarben** (seit 3.0, 20.12.2026, aus der Standardpalette des 3D-Druckservice): Weiß (#FFFFFF, Ivory White), Marineblau (#0078BF, Marine Blue), Schwarz (#000000, Charcoal), Grün (#61C680, Grass Green) – alle **Bambu PLA Matte**. Standfüße bzw. Ständer weiß oder schwarz. Bis 2.9.3 waren es Weiß, Blau (#0086D6), Schwarz und Grün (#3F8E43) in PLA Basic; gespeicherte Stände und Aufträge mit genau diesen Farben bekommen beim Öffnen die neuen. **Weitere Vorlagen** für Sonderwünsche, alle aus der Palette: Klassisch (Grau statt Schwarz), Hell (Weiß, Eisblau, Schwarz), Nacht (Schwarz, Marineblau, Gelb), Zweifarbig (Weiß mit marineblauem Wasser), Einfarbig (nur Relief), Herz (rote Markierung, graue Straßen). Liste aller Palettenfarben mit Bestelllinks: `Allgemein/Filamente_Standardpalette.xlsx` im Projektordner.

**Gebäudehöhen ohne Laserscan:** aus OpenStreetMap (`height` oder `building:levels` × 3 m), sonst nach Gebäudeart geschätzt (Wohnhaus 7 m, Mehrfamilienhaus 14 m, Kirche 18 m, ohne Angabe 10 m). Der *Gebäudehöhe-Faktor* (Standard 2) überhöht die Gebäude, damit sie im kleinen Maßstab sichtbar bleiben – auch bei den amtlichen Gebäuden. Bis *Gebäude max.* (14 mm) sind gewöhnliche Häuser maßstäblich, darüber gilt die Höhenregel oben (höchstens 18 mm; Wahrzeichen und Kirchen ab 10 mm gestaucht, höchstens 20 mm; ist der Schalter aus, ist für alle bei 14 mm Schluss).

**Dächer ohne Laserscan:** Sattel- oder Walmdach aus der OpenStreetMap-Dachform; ohne Angabe bei Wohnhäusern, Villen, Doppel- und Reihenhäusern bis 600 m² angenommen. Mit Laserscan kommen die Dächer aus dem amtlichen Modell oder aus der eigenen Messung.

**Gelände:** Mit *Gelände als Höhenrelief* (seit 2.5 standardmäßig an, wie in der Kundenversion; in Schritt 6 abschaltbar) druckt der Generator das Gelände in Stufen von 0,2, 0,4 oder 0,6 mm wie Höhenlinien. Die Überhöhung (Standard 2-fach) wird automatisch verringert, wenn das Relief sonst höher als *Höchstens* (Standard 6 mm) würde. Seen, Meer und flache Flüsse liegen eben. Mit mehreren Farben wechselt auf jeder Stufe die Farbe; eine Karte mit vier Farben kommt so auf 50 bis 90 Filamentwechsel (der Generator weist darauf hin). Mit *Zweifarbig* sind es um die 10, mit *Einfarbig* keine.

---

## Drucken

1. Bambu Studio öffnen, **Datei → Projekt öffnen** (nicht „Importieren“ – dann fehlen die Einstellungen), die `.3mf` wählen.
2. **Projekt-Filamente** prüfen oder mit dem AMS abgleichen. Hinterlegt sind P1S 0,4 mm, Textured PEI Plate, Bambu PLA Matte (oder PLA Basic/PETG HF, je nach Auswahl) und die Druckeinstellungen (unten) – nichts anpassen.
3. Platte slicen und in der **Vorschau** Farbwechsel, Reinigungsturm und Zeit kontrollieren.
4. Drucken und im Sendedialog die AMS-Slots zuordnen.

**Druckeinstellungen (stehen seit 2.5 in der Projektdatei, wie bei der Lithophanie):** Prozess „0.20mm Standard @BBL X1C“ (Bambus Standardprofil für den P1S: 2 Wände, 5 Deckschichten, 15 % Füllung, Außenwand 200 mm/s). Für jedes Teil – Karte, Rahmen, Standfüße, Ständer – zusätzlich als Objekt-Einstellung:

- **0,20 mm Schichthöhe:** Alle Höhen und Farbgrenzen liegen im 0,2-mm-Raster. Feinere Schichten bringen in diesem Raster nichts, kosten aber mehr Farbwechsel. Fest am Objekt, damit das Raster auch stimmt, wenn jemand in Bambu Studio einen anderen Prozess wählt.
- **Wandgenerator Arachne:** Bambus Standard „Classic“ (Erkennung dünner Wände aus) kann schmale Teile von 0,5–0,8 mm – kleine Häuser, enge Straßen, Buchstaben – nur als Schleife anlegen, die breiter ist als das Teil; Arachne druckt sie als eine Linie passender Breite.

`LIESMICH.txt` von Kundenaufträgen und von „Alles (.zip)“ hat einen Abschnitt „Drucken“ mit diesen Angaben, den Filamenten und dem Reinigungsturm je Platte. Im Programm: `quellcode/stadtkarte/src/core/druck.js`.

**Größe und Reinigungsturm (seit 2.9, Platz seit 2.9.1):** Bei mehreren Farben je Schicht stellt der Generator den Reinigungsturm mit auf die Platte und trägt seine Stelle in die Projektdatei ein. Die Größe rechnet er wie Bambu Studio 2.9 (im Quellcode nachgesehen): vor dem Slicen prüft Bambu einen Kasten (mit Rippen ein Quadrat), nach dem Slicen den echten Turm mit Rippen an den Ecken und 3 mm Rand. Mit Gelände in vier Farben und PLA Basic (30 mm³ je Wechsel) braucht er mit Rand etwa 40 × 39 mm; PLA Matte und PLA Translucent spülen 45 mm³, dann etwa 47 × 46 mm. **Bambu Studio hält den Turm vor dem Slicen mindestens 15 mm vom Plattenrand:** Beim Verschieben, beim Anordnen und sobald sich seine Größe ändert, zieht es ihn dorthin zurück. Der Generator stellt ihn deshalb nie näher an den Rand (bis 2.9 stand er 4 mm vom Rand und sprang beim Anfassen in die Karte). Die Karte steht so nah an der Mitte wie möglich, mit 5 mm Abstand zum Turm, gerechnet gegen den echten Umriss: Beim Kreis und Sechseck kommt der Turm in eine freie Ecke neben der Rundung bzw. Spitze. Beim **21-cm-Quadrat** fehlen für den Turm mit Rippen rund 9 mm; dort rückt die Karte an den Rand, und daneben steht ein **schmaler Turm ohne Rippen** (Rippenwand aus, 22 mm breit, mit Rand etwa 28 × 43 mm, 5 mm Abstand) – Rippenwand und Breite stehen dann in der Projektdatei. Der Turm ist bei der Stadtkarte nur so hoch wie die oberste Farbschicht (etwa 1 cm), die Rippen braucht er nicht. Frei bleiben die gesperrte Ecke vorne links und die Reinigungslinie, die der P1S vor jedem Druck vorn zieht (unterste 3 mm). Passt auch der schmale Turm nicht (größere Karten, nur intern), schaltet die Projektdatei ihn aus, und Prüfbericht und `LIESMICH.txt` sagen das. In Bambus Zusammenbau-Ansicht stehen Standfüße bzw. Ständer an der Karte, damit Bambu Studio nicht „Isolierte Objekte erkannt“ meldet. Größere Karten einfarbig drucken: höchstens etwa 236 mm.

**Richtwerte** (Schätzung des Generators):

| Karte | Material | Druckzeit | Wechsel |
|---|---|---|---|
| Rostock-Innenstadt (OSM): Kreis 200 mm, 1,5 km, Herz, 4 Farben | ca. 126 g | ca. 4 h 15 min | 10 |
| Campus Südstadt Rostock mit Laserscan: Quadrat 200 mm, 665 m, Gelände, 4 Farben | ca. 212 g | ca. 5 h | 86 |
| derselbe Campus mit Laserscan, ohne Gelände | ca. 136 g | – | 10 |
| Rostock großräumig (OSM): Quadrat 200 mm, 6 km, Häuserblöcke | ca. 133 g | ca. 4 h 5 min | 10 |
| Zwei Standfüße / Ständer für den Kreis | ca. 13 g / 35 g | 20 / 50 min | 0 |

Die Tabelle stammt aus Versionen mit PLA Basic. Seit 3.0.1 rechnet der Generator mit der Dichte der gewählten Filamente – mit dem Standard PLA Matte (1,32 statt 1,26 g/cm³) sind es etwa 5 % mehr Gramm, Druckzeit und Wechsel bleiben gleich. **Die Druckzeit ist zu niedrig angesetzt:** Drei Karten mit Gelände brauchen laut Slicer (Bambu Studio 2.9.2, 23.12.2026) 41 bis 51 % länger als im Prüfbericht (Kiel 9 h 26 min statt 6 h 15 min, Hamburg 7 h 52 min statt 5 h 34 min), vor allem, weil ein Farbwechsel samt Spülen und Turm gut 2½ Minuten dauert und nicht 80 Sekunden. Das Material stimmt auf 7 %. Die Formel muss noch geeicht werden ([Liste](Liste_naechste_Version.md), Punkt 9).

---

## Recht und Quellenangabe (kurz)

- **Kartendaten:** OpenStreetMap, Lizenz ODbL. Gedruckte Karten dürfen verkauft werden, verlangt ist aber eine Quellenangabe – auf Verpackung bzw. Beileger, im Angebot und, soweit möglich, am Produkt selbst. Der Generator prägt „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“ und darunter „openstreetmap.org/copyright“ in die Rückseite; die OSM-Stiftung verlangt auf Gegenständen die gedruckte Adresse.
- **Laserscan-Daten:** amtliche Daten unter freien Lizenzen (CC BY 4.0, CC0, Licence Ouverte, OGD …), gewerbliche Nutzung erlaubt, Quellenvermerk Pflicht. Der Generator prägt den kurzen Vermerk in die Rückseite. Der ausführliche mit Lizenz, Änderungshinweis und Adressen steht im Prüfbericht und in `LIESMICH.txt` – er gehört ins Angebot und auf den Beileger. Einzelheiten in [DATENQUELLEN.md](DATENQUELLEN.md).
- **Freie Höhendaten** (ohne Laserscan): Terrain Tiles mit EU-DEM (Copernicus) und SRTM (USGS); Vermerk „Höhen: EU-DEM (Copernicus), SRTM (USGS), Terrain Tiles“. An einigen Orten fehlen dort ganze Streifen (z. B. am Ätna); seit 3.4 füllt der Generator sie aus der gröberen Zoomstufe, vorher lag das Gelände dort auf 0 m.
- **Wahrzeichen (seit 3.3):** Als eigene Form kommt nur auf die Karte, was frei ist: Der Architekt ist über 70 Jahre tot, oder es ist ein historischer Bau. Die Panoramafreiheit (§ 59 UrhG) gilt für Fotos und Bilder, nicht für 3D-Nachbildungen. Zu jedem Bauwerk steht der Grund in `wahrzeichen_liste.js`; ein automatischer Test prüft die Jahreszahlen. 55 Formen stammen aus OpenStreetMap (ODbL, gleicher Quellenvermerk wie die Karte).
- **Geschützte Namen:** Berliner Fernsehturm, Hamburger Fernsehturm, Elbphilharmonie, Frauenkirche Dresden, Semperoper, Allianz Arena, Zollverein, Ostseestadion, Neuschwanstein, Sanssouci, Nymphenburg, Linderhof und Burg Eltz sind als Marke eingetragen – nicht in Titel, Suchwörter, Produktbilder oder Werbung schreiben. Der Prüfbericht erinnert daran, wenn eines davon auf der Karte steht und in der Liste ist. In der Kundenversion stehen diese Namen nirgends, seit 3.9 auch nicht im Quelltext der Seite. Die übrigen Namen sind nicht einzeln im Markenregister nachgeschlagen: Vor Werbung mit einem Bauwerksnamen dort nachsehen (register.dpma.de).
- **Auftragsdateien** enthalten die Rohdaten. Intern nutzen, nicht öffentlich weitergeben.
- **Datendienste:** Overpass, Nominatim, die OSM-Hintergrundkarte und die amtlichen Dienste sind öffentliche Angebote mit Fair-Use-Regeln: ein Abruf je Karte ist in Ordnung, automatisierte Massenabrufe nicht.
- **Etsy:** Die Karten sind eigene Designs (selbst erzeugt). Personalisierte Ware fällt regelmäßig unter die Ausnahme vom Widerrufsrecht (Wissensspeicher 03). Keine Marken, Logos oder Vereinsnamen im Angebot.
- Das ist eine Orientierung, keine Rechtsberatung.

---

## Was geprüft wurde

**Version 3.13 (24.12.2026), Herzform:**

- **33 Herzen mit echten Daten** (Campus Südstadt Rostock an sechs Stellen, auch gedreht, dazu drei echte Aufträge aus Hamburg und Kiel als Herz): einteilig und als Bilderrahmen, 15 bis 23 cm breit, Prüfbericht überall ohne Fehler.
- **Ständer:** im Netz nachgemessen. Das Herz steht ohne Überschneidung in der Nut, auch an jede Wand gelehnt, und liegt links und rechts gleich auf. Kippreserve nach hinten mindestens 10°, nach vorn 18°, zur Seite 15°.
- **Slicer** (Rechenkern von Bambu Studio 2.9.2, unsere Projektdateien): vier dieser Herzen, keine Warnung, der Reinigungsturm bleibt, wo er hingehört. Mit 23 cm und Gelände brauchen Kiel 7 h 25 min (196 g, 76 Wechsel) und der Campus 7 h 2 min (195 g, 84 Wechsel), Hamburg mit 15 cm 2 h 50 min (73 g, 32 Wechsel). Die gesperrte Ecke des P1S prüft Bambu Studio mit der Hülle des Teils, nicht mit seinem Umrisskasten, deshalb passt das Herz auch mit 23 cm.
- **Unverändert:** 27 Karten in den anderen Formen, drei echte Aufträge aus 2.9.2 und 19 Reliefkarten bestehen aus denselben Dreiecken wie in 3.12.
- **Neue Tests:** `test_herz.mjs` und `kunde/tests/herz_e2e.py` (beide Fassungen, Handy, Auftrag hin und zurück). Alle bisherigen Tests laufen durch.

**Version 3.9 (24.12.2026), Lücken geschlossen:**

- **Zwölf echte Karten mit 3.8 und 3.9 nebeneinander** (1,2 bis 10 km: Delft, Rostock, Köln, Stralsund, Spandau, Porta Westfalica, Conwy, Nürnberg, Münster, Passau, Görlitz, Warnemünde): jede als Bild angesehen, Prüfbericht überall ohne Fehler. Neu da sind zum Beispiel 55 Häuser in Rostock (1,5 km), 107 in Köln (1,8 km), 80 Häuser und acht Brücken in Stralsund (1,6 km) und acht Fußgängerbrücken in Passau. Material und Farbwechsel bleiben gleich, nur Stralsund braucht zwei Wechsel mehr.
- **Fünf echte Aufträge aus früheren Versionen** geöffnet: jedes Teil Punkt für Punkt gleich, dazu 1 bis 15 Häuser in Baulücken und die neue Zeile auf der Rückseite.
- **Slicer** (Rechenkern von Bambu Studio 2.9.2, unsere Projektdateien): drei dieser Aufträge mit 3.8 und 3.9. Kiel 9 h 26 min statt 9 h 23 min, Hamburg 7 h 52 min statt 7 h 50 min, Kiel als Kreis 7 h 37 min statt 7 h 36 min; Gramm und Farbwechsel sind gleich, keine Warnung, der Reinigungsturm bleibt, wo er hingehört. Dabei fiel auf, dass der Prüfbericht zu kurze Zeiten nennt (siehe „Drucken“).
- **Kundenversion:** Warnemünde, Blankenese und Travemünde behalten ihren Namen, auf See steht der Ort am Ufer. Fehlende Daten mit Hinweis und *Noch einmal laden*. Ein Auftrag aus Warnemünde, intern geöffnet: dieselben Teile, kein neuer Abruf.
- **Neue Tests:** `test_ausfall.mjs` (fehlende Teile, veraltete Kartendaten), `test_inhalt.mjs` (Baulücken, Plätze, Brücken, Flüsse, Burgtürme, Siedlungsflächen), `test_ort.mjs` Teil H (Ortsteile, Küste). Alle bisherigen Tests laufen in beiden Fassungen durch.
- **Online nach dem Hochladen** (24.12.2026): alle acht Seiten Byte für Byte gleich mit dem geprüften Bau. Intern Stralsund mit 900 m: Der Alte Markt ist schwarz mit seiner Insel in der Mitte, 1.317 Häuser, davon 1.209 amtlich, Prüfbericht ohne Fehler. Kundenversion Warnemünde mit 700 m: Überschrift WARNEMÜNDE, 900 Häuser, Quellen aufklappbar, kein Hinweis.

**Version 3.7 (23.12.2026), Höhe der Wahrzeichen und Ort:**

- **Rostock mit echten Daten** (21 cm; 1,8 km, 1,5 km, 1 km und 600 m): Prüfbericht überall ohne Fehler, jede Karte als Bild angesehen. Die Karte ist bei 1,8 km 22,2 statt 29,9 mm hoch, Material und Druckzeit bleiben gleich (236 g, 3 Minuten kürzer).
- **Alle 86 eigenen Formen** in vier Maßstäben: geschlossen, richtig hoch, nirgends dünner als eine Bahn, kein Überhang über 45°; alte und neue Form nebeneinander angesehen.
- **Probeschnitt** mit PrusaSlicer (Arachne, 0,2 mm): alle 86 Formen auf Karten mit 1,8, 1,5 und 1 km, jedes Stück in jeder Schicht gegen den G-Code. Alle Türme stehen darin in voller Höhe, bis auf höchstens eine Schicht. Wie bisher fehlen je Maßstab rund 50 winzige Reste an Firstenden und Nebentürmchen. Dazu die ganze Rostock-Karte mit 1,8 km: Alle Wahrzeichen und Kirchen sind darin vollständig.
- **Schalter aus:** weiter Byte für Byte wie 3.2. Gewöhnliche Häuser sind unverändert.
- **Ort:** Fehler nachgestellt (Koordinaten eingegeben, Ortsabfrage langsam oder nicht erreichbar) und in beiden Fassungen im Browser geprüft (`ort_e2e.py`, dazu `test_ort.mjs`).
- **Online:** Kundenversion mit Rostock (1,8 km, vorher Hamburg gewählt, Ortsabfrage künstlich verzögert): Ort, Zusammenfassung und Modell stimmen. Intern Köln (Dom 18,7 mm, Karte 25,9 mm hoch) und Lübeck (fünf Kirchtürme mit 15,6 bis 17,3 mm, Karte 24,3 mm hoch), je 1,5 km: Prüfbericht ohne Fehler.
**Version 3.3.1 (23.12.2026), Markierung neben Wahrzeichen:**

- **Echte Karten:** Herz, Stern, Punkt und Pin an 21 Stellen auf 11 Karten (Köln, Rostock, zweimal Berlin, Dresden, Lübeck, München, Wismar, Hamburg, Schwerin, Aachen): Alle Wahrzeichen und Kirchen haben mit und ohne Markierung dasselbe Volumen und dieselbe Höhe, Prüfbericht überall ohne Fehler. Dazu 24 Beispiele als Bild angesehen.
- **Suche nach dem Platz:** für alle 170 Wahrzeichen und Kirchen der 15 echten Karten und an über 7.000 zufälligen Orten dicht daneben – nie angeschnitten, nie über den Rand, höchstens 0,2 Sekunden.
- **Unverändert:** Karten, deren Markierung kein Wahrzeichen berührt und nicht dicht daneben steht, bestehen aus genau denselben Dreiecken wie in 3.3.
- **Test** `test_wahrzeichen.mjs`, neuer Teil E: alle vier Markierungen, Kirche mit und ohne amtliche 3D-Gebäude, schwarzer Platz, Hof, gedrehte Karte, kein Platz.

**Version 3.3 (22.12.2026), Wahrzeichen:**

- **15 echte Karten** (21 cm, meist 1,5 km) mit amtlichen Gebäuden und Gelände: Rostock, Warnemünde, Wismar, Schwerin, Lübeck, Hamburg, Berlin (drei Ausschnitte), Leipzig (zwei), Dresden, Köln, Aachen und München. Prüfbericht überall ohne Fehler, höchste Karte 34,2 mm. Die Rechenzeit steigt um ein bis drei Sekunden.
- **Schalter aus = 3.2:** Alle 15 echten Karten sind dann Byte für Byte gleich. Auch eingeschaltet ändern sich Karten ohne Wahrzeichen und ohne Häuser über 58 m nicht (vier der 15 Testvarianten, die übrigen enthalten Rostocker Kirchen).
- **Alle 86 eigenen Formen** in vier Maßstäben: geschlossen, richtig hoch, keine Wand unter 0,38 mm, kein Überhang über 45°, also ohne Stützen druckbar; jede einmal als Bild angesehen.
- **Probeschnitt** mit PrusaSlicer (Arachne und 0,2 mm wie in unserer Projektdatei): alle 86 Formen in drei Maßstäben, jedes Stück in jeder Schicht, dazu ganze Karten von Köln und Rostock. Dabei fiel auf, dass der Slicer runde Spitzen weglässt; seit dem Kern in den Spitzen (`spitzen.js`) stehen alle Türme in voller Höhe im G-Code. Es fehlen nur noch einzelne Schichten an Nebentürmchen und höchstens 0,6 mm an der Turmruine der Gedächtniskirche.
- **Rechte aller 400 Bauwerke** einzeln nachgelesen, auch was nach 1945 neu gestaltet wurde. Sieben sind deshalb wieder herausgenommen (Staatsoper und St.-Hedwigs-Kathedrale Berlin, Paulskirche Frankfurt, Dom Hildesheim, Schloss Wilhelmshöhe Kassel, Christuskirche Mainz, Kurhaus Warnemünde); sie stehen in amtlicher Form auf der Karte.
- **Höhen** mit veröffentlichten Maßen verglichen.
- **Neuer Test** `test_wahrzeichen.mjs`: Katalog, Rechte und Marken, alle Formen samt Spitzen, Höhenregel, Kartenrand, Markierung, gedrehte Karte, alte Aufträge.

**Version 3.2 (22.12.2026), mit echten Daten im Browser:**

- **Ganze Karten** (1,2 bis 1,5 km) erzeugt für Innsbruck, Wien, Bozen, Prag, Oslo, London, Cardiff, Edinburgh, Brügge, Palma, Las Palmas, Tallinn, Toronto, Kopenhagen, Seattle, San Francisco, Laufen (Grenze Bayern/Salzburg), Lindau, Rostock und Warnemünde, dazu Innsbruck mit 5 km (Häuserblöcke) Graz auf der fertigen Online-Seite und Salzburg in der Kundenversion: Prüfbericht überall ohne Fehler. Vermessen sind meist über 90 % der Häuser, z. B. Innsbruck 2.248 von 2.329, Graz 2.030 von 2.079, Salzburg 1.786 von 1.867, Wien 1.090 von 1.117, Brügge 5.685 von 5.970; weniger sind es in London (1.018 von 1.386) und Palma (1.854 von 2.327), in Tallinn nur 717 von 2.026, weil das Raster dort grob ist.
- **Kartenserver:** Am Prüftag war private.coffee meist gestört und overpass-api.de oft ausgelastet; die Karten kamen trotzdem, mit bis zu gut einer Minute Wartezeit.
- **Lage jedes Oberflächenmodells** gegen die Grundrisse und **Lage jedes Geländedienstes** gegen ein zweites Modell geprüft – dabei fiel der Fehler in Tschechien und den USA auf.
- **Unverändert:** Die 15 Testvarianten ohne Laserscan ergeben für jedes Einzelteil dieselben Dreiecke wie 3.1; nur die einfarbige Komplettdatei ist anders in Dreiecke geteilt (gleiches Volumen).
- **Neue Tests:** `test_vermessung.mjs` (Koordinaten gegen pyproj, Lesen großer Dateien gegen GDAL, künstliche Altstadt mit bekannten Dächern, Campus gegen die amtlichen Gebäude, Auftragsdatei) und `e2e_vermessung.py` (interne Fassung und Kundenversion in Österreich mit nachgebildeten Diensten, defekter Kartenserver, Ausfall des BEV).

**Version 2.0, Dächer 2.2:**


- **Echte Laserscan-Daten** im Browser (Chrome, von einer github.io-Seite aus, also mit denselben Zugriffsregeln wie die Online-Fassung): 3D-Gebäude aus Deutschland (Campus Südstadt Rostock: 427 Gebäude), der Schweiz (Zürich: 270 Gebäude, Draco-komprimiert), den Niederlanden (Amsterdam: 228 Gebäude, meshopt-komprimiert) und Frankreich (Paris-Montmartre: 475 Gebäude); Gelände aus Deutschland, der Schweiz, den Niederlanden, Frankreich, Spanien, Tschechien, den USA und Japan sowie an der Grenze Deutschland/Schweiz (Basel). Höhen plausibel (z. B. Zürich 406–439 m, Madrid 619–658 m, Amsterdam −0,2–2,6 m).
- **Modell mit echten Daten:** Campus Südstadt Rostock mit amtlichen Gebäuden und DGM: 387 amtliche Gebäude, 56 aus OSM ergänzt, Prüfbericht ohne Fehler, Netze geschlossen; wie im Experiment vom 11.12.2026. Zürich (10.000 Dachflächen) und Amsterdam in der Oberfläche erzeugt: Prüfbericht ohne Fehler.
- **Dächer (2.2):** echte LoD2-Daten aus Rostock (Steintor-Vorstadt 1 km, Mitte 2 km, Kundenauftrag SK-261214-9CNN), Berlin-Prenzlauer Berg, Leipzig-Süd, München-Haidhausen, Hamburg-Eimsbüttel, Warnemünde und Quedlinburg (je 1 km): Höhenbild der erzeugten Dächer gegen die amtlichen Dachflächen – Dachfläche mit mehr als 0,25 mm Abweichung 0,02–0,05 % (2 km: 0,3 %; bis 2.1: 2,3–18 %), Prüfbericht überall ohne Fehler.
- **Unverändert ohne Laserscan:** Die 15 Testvarianten aus Version 1.1 ergeben Byte für Byte dieselben STL-Dateien wie vorher (157 Dateien).
- **Automatische Tests:** `test_laserscan.mjs` (Koordinaten gegen pyproj, GeoTIFF-Leser gegen tifffile, Dachflächen, ganzer Ablauf mit echten basemap.de-Kacheln, Gelände, Modell), `test_daecher.mjs` (seit 2.2: künstliche Häuserblöcke mit 256 Eckhäusern und 2.900 Dachflächen, Dachhöhe an 13.000 Punkten gegen die Ebenen geprüft – der Dach-Code bis 2.1 lag an 3.900 Punkten daneben, in 232 der 256 Eckhäuser), Browser-Test mit Laserscan (`e2e_laserscan.py`: Startseite, Lithophanie und zurück, Laserscan-Anzeige, Erzeugen, ZIP mit Laserscan-Daten, Auftrag ohne neuen Abruf laden, Laserscan aus) und der bisherige Browser-Test (`e2e.py`, Laserscan-Dienste nicht erreichbar → wie bisher).

## Was nicht geprüft wurde

- Ein **Herz im Druck** (seit 3.13): Steht es sicher im Ständer, geht es leicht in die Nut, hängt es gerade?
- Ein **Druck mit Wahrzeichen** (seit 3.3): Schlanke Türme sind 1 bis 2 mm dick und bis 20 mm hoch. Zuerst die kleine Testplatte drucken (etwa 35 Minuten, 16 g: fünf Stäbe von 0,8 bis 2,0 mm Dicke und 20 mm Höhe, dazu zwölf Wahrzeichen im Maßstab der Karte; `node stadtkarte/tests/testplatte_wahrzeichen.mjs <ziel.3mf>`), dann eine ganze Karte, danach den Versand testen. Brechen die Türme, lassen sich die Mindestdicken in `form.js` (`slim`, `tip`, `RATIO`) und `spitzen.js` (`TIP`, `FULL`) und die Höhe in `hoehe.js` ändern.
- Das Fenster von **Bambu Studio** selbst (geslict ist nur mit seinem Rechenkern), ein **echter Druck** (Dächer und Geländestufen aus dem Laserscan im Druck, Passungen).
- Das Startskript `Generator starten.bat` unter **Windows**.
- Sehr große Ausschnitte mit genauen Dächern in Schweiz und Niederlanden direkt im Browser (geprüft in Node mit künstlichen Daten: 59.000 Dachflächen in etwa 56 s, gut 2 GB Speicher – auf dem Handy zu viel).
- Ein **Druck** mit vermessenen Häusern.
- Vermessene Karten auf dem **Handy** (Speicher und Rechenzeit bei dichten Altstädten).

---

## Für Änderungen

Der Quellcode liegt in `quellcode/stadtkarte/` (JavaScript), gebaut wird gemeinsam mit der Lithophanie (siehe [README](README.md)).

| Datei | Inhalt |
|---|---|
| `src/core/model.js` | Aufbau der Karte, Standardwerte (`DEFAULTS`), Rahmen, Schrift, Schlüssellöcher, Plattenbelegung |
| `src/core/laserdata.js` | **Laserscan:** Quellenkatalog (`BUILDING_SOURCES`, `TERRAIN_SOURCES`), Abruf, Lücken füllen |
| `src/core/tiles3d.js` | 3D Tiles lesen (b3dm/glb, Draco, meshopt, Tilesets) |
| `src/core/roofs.js`, `lod2.js` | Dachdreiecke zu Dachflächen; Gebäudekörper aus Dachflächen |
| `src/core/geodesy.js`, `tiff.js`, `decoders.js` | Landeskoordinaten (UTM, RD, LV95, Lambert), GeoTIFF-Leser, Dekoder |
| `src/core/features.js`, `buildings.js` | OSM-Daten einordnen, Gebäude aus OSM, Dächer, Blockbildung |
| `src/core/hoehe.js` | **Höhenregel** (14, 18 und 20 mm) und Stauchung der Kirchtürme |
| `src/core/wahrzeichen.js`, `form.js` | **Wahrzeichen** auf der Karte finden, Form einsetzen, vergrößern, Kirchen; Teile zu einem druckbaren Körper bauen |
| `src/core/markierung.js` | **Markierung neben ein Wahrzeichen** stellen: Suche nach dem Platz, Abstand, Vorlieben (`BESIDE`) |
| `src/core/spitzen.js` | Kerne in Turmspitzen und schlanken Türmen, damit der Slicer sie nicht weglässt |
| `src/core/wahrzeichen_liste.js` | die Bauwerke mit Lage, Höhe und **Rechten** |
| `src/core/wahrzeichen_osm.js`, `wahrzeichen_formen.js` | Formen aus OpenStreetMap (eigene Datei, ODbL) und selbst gebaute Formen |
| `src/core/terrain.js` | Höhendaten (Kacheln, Raster, Stapel), Geländestufen, ebene Gewässer |
| `src/core/coast.js`, `osm.js`, `shapes.js` | Meer aus der Küstenlinie, Overpass-Abfrage (Reihenfolge und Alter der Kartenserver), Formen und Halterungen |
| `src/core/quellen.js` | **alle Quellenvermerke**, kurz für die Rückseite und ausführlich fürs Angebot, dazu die Lizenzadressen |
| `src/core/b3mf.js`, `checks.js`, `export.js` | Bambu-Projektdatei, Netzprüfung, Filamentwechsel, Export |
| `src/ui/` | Oberfläche: Karte (Leaflet), 3D-Vorschau (three.js), Farbvorlagen |
| `src/ui/engine.js` | Suche und Ort der Kartenmitte (`PlaceFollower`), Datenabruf, Hinweise auf fehlende oder alte Daten (`dataNotes`), Auftragsdatei – gemeinsam mit der Kundenversion |
| `tests/` | Testdaten, Varianten, Laserscan-Tests mit echten Kacheln (`fixtures/laserscan_campus/`), Browser-Tests |

**Ein Wahrzeichen ergänzen:**

1. **Rechte klären.** Wer hat es entworfen, wann gestorben (über 70 Jahre)? Was wurde nach 1945 neu gestaltet? Ist der Name eine Marke (DPMAregister)? Im Zweifel nicht aufnehmen – das Bauwerk steht dann wie bisher in amtlicher Form auf der Karte.
2. **Zeile in `wahrzeichen_liste.js`** mit Kürzel, Name, Ort, Punkt im Gebäude, Höhe, Rechten und Zusätzen (oben in der Datei erklärt). Reicht die amtliche Form, ist das schon alles.
3. **Eigene Form,** wenn das amtliche Modell nur ein Klotz ist oder das Bauwerk fehlt: in `wahrzeichen_formen.js` aus einfachen Teilen zusammensetzen (Maße in Metern vom Ankerpunkt, Osten und Norden). Keine fremden 3D-Dateien verwenden.
4. `node stadtkarte/tests/test_wahrzeichen.mjs` – prüft Rechte, Marken, Wandstärke und Überhang – und eine echte Karte mit dem Bauwerk erzeugen.

Einen neuen Laserscan-Dienst einzutragen heißt meist nur einen Eintrag in `laserdata.js` ergänzen (Art: 3D Tiles, WCS, STAC, ArcGIS ImageServer, WMS oder Kacheln). Voraussetzung: Der Dienst erlaubt den Abruf aus dem Browser (CORS).

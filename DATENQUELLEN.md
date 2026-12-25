# Datenquellen der Stadtkarte und der Topografie

Stand 24.12.2026 (Version 3.9). Alle Dienste werden direkt aus dem Browser abgerufen (kein eigener Server). Jeder unten genannte Dienst wurde mit echten Daten von einer github.io-Seite aus geprüft, die ersten am 11.12.2026, die neuen Länder am 22.12.2026, die Höhen der Reliefkarte am 23.12.2026. Ändert ein Anbieter seine Adresse, steht sie zentral in `quellcode/stadtkarte/src/core/`: `laserdata.js` (amtliche 3D-Gebäude, Geländemodelle), `oberflaeche.js` (Oberflächenmodelle zum Vermessen der Häuser), `mapterhorn.js` (Gelände weiterer Länder), `osm.js` (Kartendaten), `terrain.js` (freie Höhendaten), `quellen.js` (alle Quellenvermerke).

**Quellenvermerk:** Alle Daten sind für gewerbliche Nutzung frei, verlangen aber eine Quellenangabe. Seit 3.9 hat jeder Vermerk zwei Fassungen: Die **kurze** (in den Tabellen unten) prägt der Generator in die Rückseite der Karte. Die **ausführliche** enthält den Wortlaut, den der Anbieter vorschreibt, dazu den Hinweis auf Änderungen und die Adressen der Lizenztexte; sie steht im Prüfbericht, in `LIESMICH.txt` und in der Kundenversion unter der 3D-Ansicht („Quellen der Kartendaten“). **Die ausführliche gehört ins Angebot und auf den Beileger.** Am 23.12.2026 bei jedem Anbieter nachgelesen. Orientierung, keine Rechtsberatung.

## Immer (wie bisher)

| Was | Dienst | Lizenz | Vermerk |
|---|---|---|---|
| Kartendaten (Gebäude, Straßen, Wasser, Grün) | OpenStreetMap über Overpass API: zuerst `overpass.private.coffee`, dann `overpass-api.de` | ODbL 1.0 | „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“, darunter seit 3.9 „openstreetmap.org/copyright“ – auf Gegenständen verlangt die OSM-Stiftung die gedruckte Adresse |
| Ortssuche | Nominatim (OpenStreetMap) | ODbL, Nutzungsregeln Nominatim | – |
| Hintergrundkarte zur Auswahl | OpenStreetMap-Kacheln, ersatzweise basemap.de Web Raster (BKG) | ODbL / CC BY 4.0 | auf der Webkarte: „© OpenStreetMap-Mitwirkende“ bzw. „© GeoBasis-DE / BKG (2026) CC BY 4.0“ mit Verweisen; wird nicht gedruckt |
| Gelände ohne Laserscan | Terrain Tiles (Mapzen, AWS Open Data) mit EU-DEM (Copernicus) und SRTM (USGS) | frei mit Quellenangabe | „Höhen: EU-DEM (Copernicus), SRTM (USGS), Terrain Tiles“; ausführlich mit EU-DEM, USGS, NOAA und den Ländern, deren Daten im Ausschnitt stecken (Liste unten bei der Topografie) |

**Kartenserver (seit 3.2):** private.coffee ist ein Verein aus Österreich; gewerbliche Nutzung ist erlaubt, es gibt keine feste Grenze, aber auch keine Zusage. overpass-api.de ist die Reserve – für fest eingebaute Nutzung erlaubt der Betreiber etwa 100 Abfragen und 10 MB am Tag über alle Besucher zusammen. Der russische Server maps.mail.ru (VK) ist nicht mehr dabei. Beide sind öffentliche Angebote: Am 22.12.2026 war private.coffee stundenlang gestört und overpass-api.de zeitweise ausgelastet; der Generator versucht es deshalb bis zu fünfmal neu (rund 80 Sekunden).

**Alter der Kartendaten (seit 3.9):** private.coffee lieferte am 22. und 23.12.2026 zeitweise Daten vom Mai bis Juli 2026, ohne es zu melden – neue Häuser fehlten. Der Generator liest jetzt den Stand aus jeder Antwort. Sind die Daten älter als 30 Tage (Gewässer der Reliefkarte: ein Jahr), fragt er den anderen Server; ältere nimmt er nur, wenn auch der nichts Neueres hat, und schreibt das in den Prüfbericht.

Für den Verkaufsstart ist ein eigener Weg vorgesehen (Kartendaten für Deutschland auf dem eigenen Webspace).

**Fehler in den Terrain Tiles (gefunden am 22. und 23.12.2026, seit 3.4 abgesichert – Stadtkarte und Topografie):** In Europa zwischen etwa 36° und 49° Nord stoßen an jedem durch 5 teilbaren Längen- und Breitengrad zwei Quelldateien zusammen. Auf den Zoomstufen 14 und 15 ist auf beiden Seiten dieser Linie je eine Reihe Kacheln ganz leer (alle Bildpunkte 0, das hieße −32.768 m), also ein Streifen von knapp 2 km Breite; in der Naht liegt manchmal ein Graben von mehreren tausend Metern Tiefe, einen Bildpunkt breit. Beispiele: Ätna (15° Ost), Hohe Tatra (20° Ost), Berninapass (10° Ost), der Südrand von Turin (45° Nord), bei Sevilla (5° West). Bis 3.3.1 wurde daraus ohne Warnung 0 m. Jetzt gelten solche Werte als Lücke; sie wird aus der nächstgröberen Zoomstufe gefüllt (dort stimmen die Daten), und der Übergang läuft über 48 Bildpunkte aus. Betroffen waren kleine Ausschnitte ohne amtliches Gelände: Reliefkarten bis etwa 7 km Breite, Stadtkarten bis etwa 5 km. Code: `terrarium`, `dropBroken` und `repairTiles` in `quellcode/stadtkarte/src/core/terrain.js`, von beiden Generatoren genutzt.

## Laserscan: amtliche 3D-Gebäude

| Land | Daten | Dienst | Lizenz | Vermerk (wird eingeprägt) |
|---|---|---|---|---|
| Deutschland | LoD2-Gebäude der Vermessungsverwaltungen, mit Dachflächen | basemap.de 3D-Gebäude (BKG), 3D Tiles: `sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_null.json` | CC BY 4.0 | „© GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0“ |
| Schweiz | swissBUILDINGS3D 3.0 (mit Gauben, Kaminen) | swisstopo, 3D Tiles (Draco): `3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json` | Freie Geodaten des Bundes (OGD), Quellenangabe Pflicht | „© swisstopo 2026 (swissBUILDINGS3D)“ |
| Niederlande | 3D BAG LoD2.2 | TU Delft / 3DGI, 3D Tiles (meshopt): `data.3dbag.nl/latest/cesium3dtiles/lod22/tileset.json` (seit 3.9 immer die neueste Ausgabe; die Adresse mit Datum war am 23.12.2026 abgeschaltet) | CC BY 4.0 | „© 3DBAG by tudelft3d and 3DGI (3dbag.nl), CC BY 4.0“ |
| Frankreich | BD TOPO Gebäude: Grundriss, gemessene Höhe (`hauteur`), Bodenhöhe – flaches Dach | IGN Géoplateforme, WFS `data.geopf.fr/wfs/ows`, Layer `BDTOPO_V3:batiment` | Licence Ouverte 2.0 | „© IGN 2026 (BD TOPO®), Licence Ouverte 2.0“ |

**Fehlende Teile (seit 3.9):** Fehlt beim Dienst eine einzelne Datei, lädt der Generator den Rest trotzdem. In Görlitz fehlt bei basemap.de ein Verzeichnis (`t_1347.json`, 1 von 1.347); bis 3.8 entstand dadurch die ganze Karte aus OpenStreetMap. Die Häuser in der Lücke ergänzt OpenStreetMap, der Prüfbericht nennt es.

## Wahrzeichen (seit 3.3, nur Stadtkarte)

Hier wird nichts live geladen: Die Angaben zu 400 Bauwerken in Deutschland liegen fest im Generator (`quellcode/stadtkarte/src/core/`). So kann keine fremde Änderung eine Karte verderben, und die Rechte sind je Bauwerk geprüft.

| Was | Herkunft | Lizenz | Vermerk |
|---|---|---|---|
| 55 Formen aus 3D-Teilen (`building:part`), Datei `wahrzeichen_osm.js` | OpenStreetMap, Stand 22.12.2026, ausgewählt, vereinfacht, Höhen berichtigt, Spitzen ergänzt; am Kaiser-Wilhelm-Denkmal (Porta Westfalica) seit 3.9 nur das Denkmal, ohne die 2018 neu gebaute Ringterrasse | **ODbL 1.0** – die Datei ist eine abgeleitete Datenbank und bleibt deshalb unter der ODbL; sie muss öffentlich zu haben sein (sie liegt in diesem Repository) | „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“ – steht schon auf jeder Karte |
| 31 selbst gebaute Formen, Datei `wahrzeichen_formen.js` | eigene Arbeit aus einfachen Körpern, nach veröffentlichten Maßen | eigene Rechte | – |
| 314 Bauwerke in amtlicher Form | 3D-Gebäude von basemap.de wie oben, nur der Höhenmaßstab ist anders | CC BY 4.0 | wie oben, schon eingeprägt |
| Liste mit Lage, Höhe, Baujahren und Lebensdaten, Datei `wahrzeichen_liste.js` | Tatsachen aus Wikipedia, Wikidata und den amtlichen 3D-Gebäuden, einzeln nachgelesen; keine Texte übernommen | – | – |

**Rechte an den Bauwerken selbst:** Neben der Lizenz der Daten zählt das Urheberrecht des Architekten. Die Panoramafreiheit (§ 59 UrhG) deckt Fotos und Bilder, keine 3D-Nachbildung. Deshalb steht nur in der Liste, was frei ist (Urheber über 70 Jahre tot oder historischer Bau); der Grund steht in jeder Zeile. Zwei Bauwerke zählen erst ab dem 1.1.2027 (Friedensengel München, Hauptbahnhof Stuttgart), der Generator achtet selbst auf das Datum. Für die neun Fernsehtürme der Deutschen Funkturm gilt bis zur Erlaubnis nur die amtliche Säule. Geschützte Namen und die Rechtetexte stehen seit 3.9 auch nicht mehr im Quelltext der Kundenseite (`build.mjs`, `listeKunde`).

**Nicht verwendet:** fertige Modelle von Printables, Thingiverse, MakerWorld oder aus dem 3D Model Repository – zu fein, Lizenzen unsicher, und Etsy verlangt eigene Entwürfe.

## Laserscan: Häuser vermessen (seit 3.2, nur Stadtkarte)

Diese Länder haben keine frei abrufbaren 3D-Gebäude, aber ein **Oberflächenmodell** aus dem Laserscan (Höhe von allem, was herausragt). Zieht man davon das Geländemodell ab, bleibt je Zelle die Höhe über dem Boden. Der Generator legt die Grundrisse aus OpenStreetMap darüber und misst jedes Haus: Höhe, Traufe und First, Dachform. So entstehen in Österreich auch die käuflichen 3D-Gebäudedaten.

| Land | Raster | Dienst | Lizenz | Vermerk (wird eingeprägt) |
|---|---|---|---|---|
| Österreich | 1 m | BEV ALS-Höhenraster, Dateien von 50 × 50 km (je 7–11 GB, gelesen werden nur die nötigen Stücke): `data.bev.gv.at/download/ALS/DSM/20250915/…` und `…/DTM/…` | CC BY 4.0 | „© BEV 2025 (ALS-Höhenraster, Daten verändert), CC BY 4.0“ |
| Südtirol | 0,5 m | Autonome Provinz Bozen, WCS `geoservices9.civis.bz.it/geoserver/p_bz-Elevation/ows` | CC0 | „© Autonome Provinz Bozen – Südtirol, CC0“ |
| Tschechien | 1 m | ČÚZK DMP 1G und DMR 5G, ArcGIS ImageServer `ags.cuzk.gov.cz/arcgis2/rest/services/…` | CC BY 4.0 | „© ČÚZK 2026 (DMP 1G, DMR 5G), CC BY 4.0“ |
| Norwegen | 1 m | Kartverket, ArcGIS ImageServer `hoydedata.no/arcgis/rest/services/NHM_DOM_25833` und `…/NHM_DTM_25833` | CC BY 4.0 | „© Kartverket 2026 (Nasjonal høydemodell), CC BY 4.0“ |
| England | 1 m | Environment Agency LIDAR Composite (letzter Rückstrahl), WCS `environment.data.gov.uk/spatialdata/…/wcs` | Open Government Licence v3.0 | „© Environment Agency copyright and/or database right 2022. All rights reserved.“ – so vorgeschrieben; die Daten stehen unter der Open Government Licence und dürfen gewerblich genutzt werden |
| Wales | 1 m | Welsh Government, zwei Dateien fürs ganze Land: `dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dsm_32bit_cog.tif` und `…dtm…` | Open Government Licence v3.0 | „© Crown copyright 2026 (Welsh Government), Open Government Licence v3.0“ |
| Schottland (wo beflogen) | 0,5–1 m | Scottish Remote Sensing Portal, Dateien je Kartenblatt: `srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/…` | Open Government Licence v3.0 | je Befliegung ein eigener, z. B. „Crown copyright Scottish Government, SEPA and Fugro (2021)“ (`SCHOTTLAND` in `quellen.js`) |
| Flandern mit Brüssel | 1 m | DHM Vlaanderen II, WCS `geo.api.vlaanderen.be/DHMV/wcs` | Modellicentie Gratis Hergebruik | „Quelle: Digitaal Vlaanderen, DHM Vlaanderen II“ |
| Spanien mit Balearen und Kanaren | 2,5 m | IGN/CNIG, fertige Gebäudehöhen (ohne Bäume), WCS `wcs-mds.idee.es/mds`, Coverage `mdsn_e025` | CC BY 4.0 | „MDSNE 2008-2015 CC-BY 4.0 scne.es“ |
| Estland | 5 m, nur Höhen | Maa- ja Ruumiamet, WCS `teenus.maaamet.ee/ows/wcs-dsm`, Coverage `ndsm-5` | Open-Data-Lizenz des Amtes | „© Maa- ja Ruumiamet 2026 (Estland)“; ausführlich „Map data: Republic of Estonia Land and Spatial Development Board 2026“ |
| Kanada (wo beflogen, Umriss ohne die USA) | 1–2 m | NRCan HRDEM-Mosaik, STAC `datacube.services.geo.ca/stac/api` und Cloud-Optimized GeoTIFF | Open Government Licence – Canada | „Contains information licensed under the Open Government Licence – Canada“ |

**Genauigkeit:** Campus Südstadt Rostock mit einem aus den amtlichen 3D-Gebäuden gerechneten Oberflächenmodell: mittlerer Fehler der Haushöhe 0,16 m statt 1,93 m aus OpenStreetMap. Gegen bekannte Bauwerke gemessen (22.12.2026, gemessen / wirklich): Stephansdom 131 / 136 m, Dom Bozen 65 / 62 m, Big Ben 88 / 96 m, Scott Monument Edinburgh 57 / 61 m, Belfried Brügge 81 / 83 m, Kathedrale Antwerpen 117 / 123 m, CN Tower Toronto 531 / 553 m; sehr schlanke Spitzen fehlen, weil das Raster zu grob ist. Estland liefert nur ungefähre Höhen je Haus.

**Grenzen:** Neubauten nach der Befliegung, Häuser unter Bäumen und winzige Schuppen lassen sich nicht messen – sie behalten ihre Höhe aus OpenStreetMap. Liegt ein Raster nicht zu den Grundrissen, nimmt der Generator es gar nicht und schreibt einen Hinweis in den Prüfbericht. Gemessen wird bis etwa 1:11.000; darüber gibt es Häuserblöcke.

**Achtung Österreich:** Der Ordnername enthält den Stichtag (20250915). Gibt das BEV eine neue Ausgabe heraus und nimmt die alte weg, muss das Datum in `oberflaeche.js` angepasst werden. Bis dahin entstehen die Karten dort wie früher aus OpenStreetMap.

## Laserscan: Geländemodelle

| Land | Daten | Dienst | Lizenz | Vermerk |
|---|---|---|---|---|
| Deutschland | DGM5 (5 m) | basemap.de 3D-Gelände, RGB-Kacheln (Mapbox-Kodierung, 512 px, bis Zoom 15): `sg.geodatenzentrum.de/gdz_basemapde_3d_gelaende/dgm5_rgb_tiles/{z}/{x}/{y}.png` | CC BY 4.0 | „© GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0“ |
| Niederlande | AHN DTM 0,5 m | PDOK WCS 2.0 `service.pdok.nl/rws/ahn/wcs/v1_0`, Coverage `dtm_05m` (RD New) | CC0 | „© AHN (Rijkswaterstaat), CC0“ |
| Schweiz | swissALTI3D (2 m) | swisstopo STAC + Cloud-Optimized GeoTIFF: `data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items` (LV95) | OGD, Quellenangabe Pflicht | „© swisstopo 2026 (swissALTI3D)“ |
| Frankreich | RGE ALTI® (1 m) | IGN Géoplateforme WMS-R `data.geopf.fr/wms-r`, Layer `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES` (Float32 BIL) | Licence Ouverte 2.0 | „© IGN 2026 (RGE ALTI®), Licence Ouverte 2.0“ |
| Spanien (Festland, Balearen) | MDT05 (5 m) | IGN/CNIG WCS 2.0 `servicios.idee.es/wcs-inspire/mdt`, Coverage `Elevacion25830_5` | CC BY 4.0 (scne.es) | „MDT05-cob1 2008-2015 CC-BY 4.0 scne.es“ |
| Tschechien | DMR 5G (2 m) | ČÚZK ArcGIS ImageServer `ags.cuzk.gov.cz/arcgis2/rest/services/dmr5g/ImageServer` | CC BY 4.0 | „© ČÚZK 2026 (DMR 5G), CC BY 4.0“ |
| USA | 3DEP (1–10 m) | USGS ArcGIS ImageServer `elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer` (antwortet langsam, 10–20 s) | gemeinfrei | „Höhen: USGS 3DEP (gemeinfrei)“ |
| Japan | DEM 5 m (5A) | GSI-Kacheln `cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png` | GSI-Nutzungsbedingungen: Quellenangabe und Hinweis auf die Bearbeitung, kein Antrag nötig | „Höhen: Geospatial Information Authority of Japan (GSI), bearbeitet“; ausführlich mit 加工して作成 und der Adresse der Kachelliste |

**Berichtigt in 3.2 (Stadtkarte und Topografie):** In Tschechien und den USA lag das Gelände falsch. Der Dienst dehnt den angefragten Ausschnitt von sich aus nach Norden und Süden (in Prag um 55 %, in New York um 32 %), der Generator rechnete aber mit dem angefragten – die Hügel saßen deshalb an der falschen Stelle. Jetzt wird der Ausschnitt unverzerrt angefordert und die Lage aus der Datei gelesen. Nachgeprüft am 22.12.2026 gegen ein zweites Geländemodell: Prag, Brünn, San Francisco, Zürich, Zermatt, Madrid, Granada, Paris, Grenoble, Maastricht und Kyoto liegen richtig.

**Berichtigt in 3.4.1 (Stadtkarte und Topografie): falsche Höhen jenseits der Grenze.** Gefunden am 23.12.2026 beim Prüfen von Karten über Landesgrenzen; der Fehler steckt in allen früheren Versionen.

| Dienst | Was er liefert | Was der Generator daraus macht |
|---|---|---|
| Tschechien | jenseits der Grenze 0 m, weiter weg „keine Daten“ | 0 m gilt als Lücke (`zeroNodata`; tiefer als 115 m liegt in Tschechien nichts) |
| Spanien | jenseits der Grenze 0 m, auf dem Meer auch | Liegt dort nach den Terrain Tiles eine ganze Fläche höher als 5 m, gilt 0 m als Lücke, sonst als Meer (`zeroSea`, `zeroIsLand`) – Küstenkarten bleiben dadurch, wie sie waren |
| Frankreich | Am Rand seiner Daten, einige Kilometer jenseits der Grenze, mischt er echte Höhen mit „keine Daten“ (−99.999): Löcher von einem Bildpunkt, bis 3.500 m tief | Am Rand zählen zwei Bildpunkte, mindestens aber 10 m, als Lücke (`erodeData`) |

Die Lücken füllen das Geländemodell des Nachbarlandes (Mapterhorn) oder die Terrain Tiles. Beispiel Schneekoppe, 8 km: vorher 0–1.603 m und 121 Farbwechsel, jetzt 599–1.603 m und 29. Der niederländische Dienst meldet Lücken richtig (geprüft bei Maastricht und Vaals), der deutsche ist seit 2.0 abgesichert. Code: `quellcode/stadtkarte/src/core/laserdata.js`.

### Weitere Länder über Mapterhorn (Stadtkarte seit 3.2, Topografie seit 3.4)

[Mapterhorn](https://mapterhorn.com) sammelt die offenen Geländemodelle der Vermessungsämter in einem gemeinsamen Kachelsatz: `tiles.mapterhorn.com/{z}/{x}/{y}.webp`; welche Quellen in einem Gebiet stecken, steht in `download.mapterhorn.com/coverage-index.pmtiles`. Gewerbliche Nutzung ist erlaubt, zu nennen sind die Ämter. Der Generator fragt dort nur, wenn der eigene Dienst eines Landes nichts liefert oder keiner bekannt ist – in Deutschland also nie (nur in einem Streifen von 5 km an den Grenzen). In der Topografie gilt das bis 25 km Kartenbreite, im hohen Norden und an der Datumsgrenze seit 3.9 darüber hinaus (siehe unten); darüber macht das feinere Gelände im Druck fast überall höchstens eine Schicht aus (0,2 mm, an zehn Orten gemessen).

| Land | Raster |
|---|---|
| Dänemark | 0,4 m |
| Luxemburg, Wallonien, Portugal (Lücken im Nordosten; Madeira 10 m, Azoren gar nicht), Rumänien (nur teilweise: Retezat ja, Făgăraș, Bucegi und Bukarest nein) | 0,5 m |
| Schweiz, wenn die Karte dem eigenen Dienst zu groß ist (ab etwa 5 km Breite) | 0,5 m |
| Österreich, Schweden, Norwegen, Estland, Slowakei, Slowenien, Flandern, England, Wales, Schottland, Zypern, Neuseeland | 1 m |
| Polen | 1–5 m |
| Finnland, Kanada (wo beflogen: Vancouver und Québec ja, Banff nein) | 2 m |
| Italien | 10 m überall, genauer in Südtirol (2,5 m), Lombardei, Piemont, Trentino (5 m), Aostatal, Sizilien (2 m), Sardinien (1 m) |
| Kanaren | 0,5–5 m |
| Australien (Küsten und Ballungsräume; nicht Uluru und Snowy Mountains), Tasmanien | 5 m, 2 m |
| Island, Färöer | 10 m |
| Grönland (teilweise) | 2 m |
| Lettland, Taiwan | 20 m |
| USA | 1–10 m (schneller als der Dienst des USGS, der ist jetzt nur noch Reserve) |

**Vermerk:** kurz auf der Rückseite, z. B. „Gelände: BEV, Copernicus (über Mapterhorn)“ (auf Reliefkarten „Höhen: …“), ausführlich mit Amt, Datensatz und Lizenz im Prüfbericht und in `LIESMICH.txt` – der ausführliche gehört ins Angebot und auf den Beileger. Wo ein Anbieter einen festen Wortlaut verlangt (Copernicus GLO-30 mit Haftungssatz, England, Kanada, Israel, Japan), steht er seit 3.9 dabei. Berichtigt in 3.9: Israel hieß auf der Karte „Island“, Spitzbergen „Kartverket“, die Färöer „Klimadatastyrelsen“ – alle 151 Kennungen sind jetzt geprüft (`tests/fixtures/mapterhorn_quellen.json`). Für Irland, Nordirland, die Isle of Man, Griechenland, Kroatien, Ungarn, Bulgarien, Serbien, Malta, Litauen, die Ukraine und die Türkei hat auch Mapterhorn nur das weltweite 30-m-Modell; dort bleibt es bei den Terrain Tiles.

**Grenze zu Ländern ohne Geländemodell (seit 3.5, Topografie):** Im 30-m-Modell stecken Wälder und Häuser als Hügel, und an der Grenze nennt das Verzeichnis für dieselbe Kachel beide Quellen. Damit flaches Land dort nicht zu hoch wird, kennt der Generator die Umrisse von Ungarn, Kroatien, Belarus, der Ukraine, Litauen und Russland entlang der Grenzen zu Ländern mit Geländemodell, auf etwa 1 km genau (`OHNE_MODELL` in `umrisse.js`, aus Natural Earth 1:10 Mio., gemeinfrei). Ragen Höhen von dort auf mehr als 2 % des Landes über 5 m aus dem Boden ringsum, wird das Relief nur halb so stark überhöht.

**Hoher Norden (seit 3.9, Topografie und Stadtkarte):** Nördlich von 60° stammen die Terrain Tiles ab Zoomstufe 11 meist aus ArcticDEM, und dessen Höhen zählen ab dem Ellipsoid statt ab dem Meeresspiegel. Gemessen am 23.12.2026 gegen Mapterhorn: Reykjavík 68 m zu hoch, Tórshavn 53, Tromsø 32, Kiruna 31, Longyearbyen 30, Nuuk 28, Oulu 18, St. Petersburg 16 m; Yellowknife 26 und Baker Lake 42 m zu tief. Zoomstufe 10 und gröber stimmt. Deshalb nimmt der Generator dort überall Mapterhorn, auch wenn es nur das 30-m-Modell Copernicus GLO-30 hat (`isNorth` in `mapterhorn.js`), und auf Reliefkarten so weit, wie sonst Zoomstufe 11 nötig wäre (je nach Breitengrad 27 bis 40 km). Fällt Mapterhorn aus, bleibt die Reliefkarte dort bei Zoomstufe 10: gröber, aber in der richtigen Höhe. Ältere Aufträge behalten ihre Höhen, bis man „Daten neu laden“ drückt.

**Datumsgrenze (seit 3.9, Topografie und Stadtkarte):** In der letzten Kachelspalte der Terrain Tiles (178,6° bis 180° Ost) liegen ab Zoomstufe 8 zwei Geländemodelle gegeneinander verschoben übereinander, und ab Zoomstufe 11 fehlen beiderseits der Grenze ganze Inseln (angesehen am 23.12.2026: Taveuni hatte 181 statt 1.241 m). Zoomstufe 7 stimmt. Dort nimmt der Generator deshalb Mapterhorn, auch wenn es nur GLO-30 hat (`isDateline` in `mapterhorn.js`), bis die Karte mit Zoomstufe 7 auskommt; fällt Mapterhorn aus, bleibt es bei Zoomstufe 7. OpenStreetMap schneidet Inseln auf der Grenze in zwei Hälften, `joinWater` in `topografie/src/core/data.js` fügt sie zusammen.

**Offene Frage Japan:** Wo es die 5-m-Kacheln der GSI nicht gibt, liefert Mapterhorn dort das Grundkartenmodell 基盤地図情報. Dessen Genehmigung gilt für Mapterhorn selbst; ob sie auch gedruckte Karten deckt, die wir verkaufen, ist nicht geklärt – vor einem Verkauf bei der GSI fragen.

**Seit 3.4 robuster:** Das Verzeichnis der Quellen wird für jeden Ausschnitt bis 25 km gelesen, auch im hohen Norden (bis 3.3.1 war bei 64 Kacheln Schluss: Lofoten ab gut 20 km Breite). Antwortet der Dienst nicht, versucht es der Generator nach einer Sekunde noch einmal; nach 20 Sekunden ohne Antwort geht es mit den Terrain Tiles weiter. In der Topografie steht dann intern ein Hinweis im Prüfbericht, und „Daten neu laden“ holt die genaueren Höhen später.

**So kombiniert der Generator die Quellen:** Zuerst die Quelle, die den Ort abdeckt. Löcher mitten in den Daten (im Geländemodell fehlen Gebäude und Wasser) werden aus der Umgebung gefüllt; am Rand der Daten (Ausland, offenes Meer) setzt er eine Quelle nur 30 m fort, dann folgt die nächste Quelle, danach Mapterhorn (Topografie seit 3.4) und zuletzt die freien Terrain Tiles. Der DGM5-Dienst liefert außerhalb Deutschlands Kacheln mit 0 m statt „keine Daten“ – diese Flächen und die zwei Pixel am Rand davon zählen als Lücke (zu Tschechien, Spanien und Frankreich siehe oben). Die Topografie setzt eine Quelle nicht fort, wenn Mapterhorn dahinter liegt: Ein Amt endet genau an der Grenze, dort geht es mit dem Nachbarn weiter. Am Watzmann liegen beide Modelle an der Grenze dadurch meist nur 2,5 m auseinander (im Druck 0,03 mm), in 3.3.1 waren es 13 m und an jedem zehnten Punkt mehr als 40 m (0,5 mm).

## Topografie (seit Version 3.1, 21.12.2026)

Die Topografie nutzt dieselben Wege wie die Stadtkarte, dazu Natural Earth. Adressen stehen in `quellcode/topografie/src/core/data.js`; die amtlichen Geländemodelle kommen über `quellcode/stadtkarte/src/core/laserdata.js`, seit 3.4 auch die weiteren Länder über `mapterhorn.js` (Go von Finn, Aufgabenliste Punkt 65). Übernommen aus Lennarts Topografie-Generator 4.0. **Stand der Prüfung:** alle Dienste mit echten Daten geprüft, zuletzt am 23.12.2026 an 13 Orten; die Messwerte stehen in `ANLEITUNG_Topografie.md`.

| Was | Dienst | Lizenz | Vermerk |
|---|---|---|---|
| Höhen (immer, wenn es nichts Genaueres gibt) | Terrain Tiles (Mapzen, AWS Open Data): `s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` – weltweit | frei mit Quellenangabe; Übersicht: github.com/tilezen/joerd/blob/master/docs/attribution.md | Rückseite: „Höhen: Terrain Tiles (Mapzen) – EU-DEM (Copernicus), SRTM, GMTED2010 (USGS), ETOPO1 (NOAA) u. a.“; ins Angebot die Zeilen unten |
| Höhen bis 25 km Kartenbreite, im hohen Norden bis etwa 40 km, an der Datumsgrenze bis etwa 600 km | Geländemodelle wie in „Laserscan: Geländemodelle“: DE, NL, CH, FR, ES, CZ und JP direkt beim Amt, seit 3.4 alle weiteren Länder über Mapterhorn (auch die USA; der USGS-Dienst ist Reserve); Lücken füllen die Terrain Tiles. Abschalten: Schritt 3, „Amtliche Höhen“ | wie dort | wie dort: kurz eingeprägt, ausführlich im Prüfbericht und in `LIESMICH.txt`; genannt wird nur, was im Ausschnitt wirklich steckt |
| Gewässer bis 60 km Kartenbreite | OpenStreetMap über Overpass API: Seen, breite Flüsse als Fläche, Flüsse, Kanäle (ohne verrohrte Stücke), Küstenlinie (ein Abruf je Karte; mehrere Karten nebeneinander in Stücken bis 75 km, dazwischen nur die Küstenlinie) | ODbL 1.0 | „Gewässer © OpenStreetMap-Mitwirkende (ODbL), openstreetmap.org/copyright“; ins Angebot: „© OpenStreetMap-Mitwirkende, verfügbar unter der Open Database License (ODbL), openstreetmap.org/copyright“ |
| Große Seen von 60 bis 120 km Kartenbreite (seit 3.9) | OpenStreetMap wie oben, nur Seen ab 60 mm² auf der Karte (Bodensee, Müritz), weil ihr Ufer in Natural Earth sichtbar eckig ist und Inseln fehlen. Versuche nur gut eine Minute lang, höchstens 12 MB; klappt es nicht, bleibt Natural Earth, mit Vermerk im Prüfbericht | ODbL 1.0 | „Gewässer: Natural Earth, © OpenStreetMap-Mitwirkende (ODbL), openstreetmap.org/copyright“ |
| Land und Seen ab 60 km | Natural Earth 5.1.2 (bis 900 km 1:10 Mio., in Europa mit der Europa-Datei der Seen, darüber 1:50 Mio.) als GeoJSON aus `github.com/nvkelso/natural-earth-vector` über jsDelivr, ersatzweise raw.githubusercontent.com | gemeinfrei | nicht nötig; der Generator nennt „Gewässer: Natural Earth (gemeinfrei)“ |
| Flüsse ab 60 km (seit 25.12.2026) | kein Abruf mehr: fertiges Netz in der Seite (`fluss_daten.js`), gebaut mit `daten/fluesse_bauen.mjs` aus den Flussdateien von Natural Earth 5.1.2 (Welt und Europa, 1:10 Mio.). Fließrichtung aus den Höhen von ETOPO1 (NOAA, gemeinfrei); die Höhen selbst stecken nicht darin. Dazu die Warnow, die in Natural Earth fehlt (`daten/warnow.json`, vereinfacht aus 32 Wegen von OpenStreetMap) | gemeinfrei; der Verlauf der Warnow ODbL 1.0 | wie oben. Für die Warnow ist keiner nötig: Ein einzelner Fluss (unter 100 Objekte) gilt nach den Leitlinien der OpenStreetMap Foundation als unwesentlicher Auszug |
| Gebietssuche | Nominatim (OpenStreetMap), ersatzweise Photon (komoot). Ist der Umriss über 1.500 km groß, fragt der Generator seit 3.9 einmal nach dem genauen Umriss und nimmt nur das Hauptland (Frankreich ohne Guayana, Norwegen ohne Spitzbergen) | ODbL, Nutzungsregeln der Dienste | – |
| Hintergrundkarte zur Auswahl | OpenStreetMap-Kacheln, ersatzweise basemap.de | ODbL / CC BY 4.0 | – (wird nicht gedruckt) |

**Terrain Tiles – ins Angebot und auf den Beileger:** Den vollständigen Text stellt der Generator seit 3.9 selbst zusammen (`tilesCredit` in `quellen.js`), er steht im Prüfbericht und in `LIESMICH.txt`. Immer dabei sind Mapzen, EU-DEM (Copernicus), USGS (3DEP, SRTM, GMTED2010) und NOAA (ETOPO1), dazu die Länder, deren eigene Daten im Ausschnitt stecken: Österreich, Norwegen, England, Kanada, Neuseeland, Australien, Mexiko, im hohen Norden ArcticDEM. Quelle: attribution.md im Repository tilezen/joerd.

**„All rights reserved“ bei England und Neuseeland:** Bis 3.8 warnte der Generator davor. Nachgelesen am 23.12.2026: Der Satz gehört zum vorgeschriebenen Vermerk. Die Daten selbst stehen unter der Open Government Licence v3.0 (Environment Agency) und CC BY 3.0 (Land Information New Zealand) und dürfen gewerblich genutzt werden. Die Warnung ist weg, der Vermerk samt Lizenz steht jetzt im Prüfbericht.

**GPX-Strecken:** eigene Dateien der Kundin bzw. des Kunden. In der internen Fassung bleiben sie im Browser; mit „Auftrag speichern“ und im Auftragspaket der Kundenversion (`auftrag.json`) liegt die Strecke in der Datei – nur für den Auftrag verwenden, danach löschen, in der Datenschutzerklärung erwähnen. Fremde Routen aus Tourenportalen nicht als Motiv übernehmen.

**Testdaten im Repository:** `quellcode/topografie/tests/fixtures/tirol.json` – Höhen aus Tirol, abgeleitet aus ALOS World 3D 30 m (AW3D30) © JAXA, auf 0,0025° gemittelt; nur für die automatischen Tests.

## Geprüft, aber nicht nutzbar (Stand 22.12.2026)

| Land | Daten | Grund |
|---|---|---|
| Frankreich | IGN Bâtiments 3D (LoD2 mit Dachformen) | Der Datenserver erlaubt keinen Abruf von anderen Seiten; laut Anbieter nur nach Absprache. Es bleibt bei Grundriss und gemessener Höhe |
| Polen, Slowakei, Slowenien, Kroatien, Lettland, Irland | Oberflächen- und 3D-Gebäudedaten | keine Freigabe für Abrufe aus dem Browser (CORS) |
| Dänemark, Finnland | Oberflächenmodelle | nur mit persönlichem Schlüssel |
| Schweden, Portugal | Oberflächenmodelle | nur mit Anmeldung |
| Wallonien | Oberflächenmodell | der Dienst liefert nur fertige Bilder, keine Höhen |
| Luxemburg | LoD2-Gebäude | Dienst beim Test nicht erreichbar |
| Estland | LoD2-Gebäude | nur als Download oder in einem Format, das der Generator nicht liest (I3S) – die Höhen kommen aus dem 5-m-Raster |
| Neuseeland | Oberflächenmodell | Dateien mit einer Kompression (LERC), für die ein Dekoder fehlt |
| USA | Gebäudehöhen „USA Structures“ (FEMA) | gebaut und wieder ausgebaut: Höhen fehlen oft oder liegen um 12–17 m daneben (New York, Chicago, Seattle) |
| weltweit | Gebäudehöhen von Overture Maps | nur für 10–40 % der Häuser, zum Teil aus Luftbildern geschätzt |
| Deutschland | BKG WCS DGM1 | nur mit Anmeldung (UUID) |

**Später möglich:** Japan – PLATEAU bietet 3D-Gebäude (LoD2) für rund 300 Städte als 3D Tiles, jede Stadt mit eigener Adresse; der Katalog ist abrufbar.

Für alle übrigen Länder entsteht die Karte wie bisher aus OpenStreetMap und den freien Höhendaten. Kommt eine Freigabe dazu, reicht meist ein Eintrag in `oberflaeche.js` oder `laserdata.js`.

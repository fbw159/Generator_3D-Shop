# Datenquellen der Stadtkarte

Stand 11.12.2026. Alle Dienste werden direkt aus dem Browser abgerufen (kein eigener Server). Jeder unten genannte Dienst wurde an diesem Tag mit echten Daten von einer github.io-Seite aus geprüft. Ändert ein Anbieter seine Adresse, steht sie zentral in `quellcode/stadtkarte/src/core/laserdata.js` (Laserscan) bzw. `osm.js`/`terrain.js`.

**Quellenvermerk:** Alle Daten sind für gewerbliche Nutzung frei, verlangen aber eine Quellenangabe. Der Generator prägt die Vermerke der tatsächlich genutzten Quellen in die Rückseite der Karte und schreibt sie in Prüfbericht und `LIESMICH.txt`. **Zusätzlich gehört der Vermerk ins Angebot und auf den Beileger.** Orientierung, keine Rechtsberatung.

## Immer (wie bisher)

| Was | Dienst | Lizenz | Vermerk |
|---|---|---|---|
| Kartendaten (Gebäude, Straßen, Wasser, Grün) | OpenStreetMap über Overpass API | ODbL 1.0 | „Kartendaten © OpenStreetMap-Mitwirkende (ODbL)“ |
| Ortssuche | Nominatim (OpenStreetMap) | ODbL, Nutzungsregeln Nominatim | – |
| Hintergrundkarte zur Auswahl | OpenStreetMap-Kacheln, ersatzweise basemap.de Web Raster (BKG) | ODbL / CC BY 4.0 | – (wird nicht gedruckt) |
| Gelände ohne Laserscan | Terrain Tiles (Mapzen, AWS Open Data) mit EU-DEM (Copernicus) und SRTM (USGS) | frei mit Quellenangabe | „Höhen: EU-DEM (Copernicus), SRTM (USGS), Terrain Tiles“; im Angebot zusätzlich „Produced using Copernicus data and information funded by the European Union – EU-DEM layers“ und „SRTM data courtesy of the U.S. Geological Survey“ |

## Laserscan: amtliche 3D-Gebäude

| Land | Daten | Dienst | Lizenz | Vermerk (wird eingeprägt) |
|---|---|---|---|---|
| Deutschland | LoD2-Gebäude der Vermessungsverwaltungen, mit Dachflächen | basemap.de 3D-Gebäude (BKG), 3D Tiles: `sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_null.json` | CC BY 4.0 | „© GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0“ |
| Schweiz | swissBUILDINGS3D 3.0 (mit Gauben, Kaminen) | swisstopo, 3D Tiles (Draco): `3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json` | Freie Geodaten des Bundes (OGD), Quellenangabe Pflicht | „© swisstopo 2026 (swissBUILDINGS3D)“ |
| Niederlande | 3D BAG LoD2.2 | TU Delft / 3DGI, 3D Tiles (meshopt): `data.3dbag.nl/v20250903/cesium3dtiles/lod22/tileset.json` | CC BY 4.0 | „© 3DBAG by tudelft3d and 3DGI, CC BY 4.0“ |
| Frankreich | BD TOPO Gebäude: Grundriss, gemessene Höhe (`hauteur`), Bodenhöhe – flaches Dach | IGN Géoplateforme, WFS `data.geopf.fr/wfs/ows`, Layer `BDTOPO_V3:batiment` | Licence Ouverte 2.0 | „© IGN 2026 (BD TOPO®), Licence Ouverte 2.0“ |

## Laserscan: Geländemodelle

| Land | Daten | Dienst | Lizenz | Vermerk |
|---|---|---|---|---|
| Deutschland | DGM5 (5 m) | basemap.de 3D-Gelände, RGB-Kacheln (Mapbox-Kodierung, 512 px, bis Zoom 15): `sg.geodatenzentrum.de/gdz_basemapde_3d_gelaende/dgm5_rgb_tiles/{z}/{x}/{y}.png` | CC BY 4.0 | „© GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0“ |
| Niederlande | AHN DTM 0,5 m | PDOK WCS 2.0 `service.pdok.nl/rws/ahn/wcs/v1_0`, Coverage `dtm_05m` (RD New) | CC0 | „© AHN (Rijkswaterstaat), CC0“ |
| Schweiz | swissALTI3D (2 m) | swisstopo STAC + Cloud-Optimized GeoTIFF: `data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items` (LV95) | OGD, Quellenangabe Pflicht | „© swisstopo 2026 (swissALTI3D)“ |
| Frankreich | RGE ALTI® (1 m) | IGN Géoplateforme WMS-R `data.geopf.fr/wms-r`, Layer `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES` (Float32 BIL) | Licence Ouverte 2.0 | „© IGN 2026 (RGE ALTI®), Licence Ouverte 2.0“ |
| Spanien (Festland, Balearen) | MDT05 (5 m) | IGN/CNIG WCS 2.0 `servicios.idee.es/wcs-inspire/mdt`, Coverage `Elevacion25830_5` | CC BY 4.0 (scne.es) | „MDT05 © Instituto Geográfico Nacional (scne.es), CC BY 4.0“ |
| Tschechien | DMR 5G (2 m) | ČÚZK ArcGIS ImageServer `ags.cuzk.gov.cz/arcgis2/rest/services/dmr5g/ImageServer` | CC BY 4.0 | „© ČÚZK 2026 (DMR 5G), CC BY 4.0“ |
| USA | 3DEP (1–10 m) | USGS ArcGIS ImageServer `elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer` (antwortet langsam, 10–20 s) | gemeinfrei | „Höhen: USGS 3DEP (gemeinfrei)“ |
| Japan | DEM 5 m (5A) | GSI-Kacheln `cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png` | GSI-Nutzungsbedingungen (Quellenangabe) | „Höhen: Geospatial Information Authority of Japan (GSI)“ |

**So kombiniert der Generator die Quellen:** Zuerst die Quelle, die den Ort abdeckt. Löcher mitten in den Daten (im Geländemodell fehlen Gebäude und Wasser) werden aus der Umgebung gefüllt; am Rand der Daten (Ausland, offenes Meer) setzt er eine Quelle nur 30 m fort, dann folgt die nächste Quelle und zuletzt die freien Terrain Tiles. Der DGM5-Dienst liefert außerhalb Deutschlands Kacheln mit 0 m statt „keine Daten“ – diese Flächen und die zwei Pixel am Rand davon zählen als Lücke.

## Geprüft, aber nicht nutzbar (Stand 11.12.2026)

| Land | Daten | Grund |
|---|---|---|
| England | EA LIDAR Composite DTM 1 m (WCS) | Abfrage der Daten ohne CORS-Freigabe (nur die Beschreibung des Dienstes ist abrufbar) |
| Norwegen | Kartverket DTM (WCS) | wie England |
| Flandern | DHM Vlaanderen (WCS) | Datenabfrage wird abgewiesen (403) |
| Wallonien | WalOnMap-Gelände | Adresse nicht mehr gültig |
| Polen | GUGiK NMT | keine CORS-Freigabe |
| Copernicus GLO-30 | weltweites Gelände 30 m (AWS) | keine CORS-Freigabe; zudem nicht genauer als die Terrain Tiles |
| Deutschland | BKG WCS DGM1 | nur mit Anmeldung (UUID) |

Für diese Länder entsteht die Karte wie bisher aus OpenStreetMap und den freien Höhendaten. Kommt eine Freigabe dazu, reicht ein Eintrag in `laserdata.js`.

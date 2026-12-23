// quellen.js – Quellenvermerke der Karten- und Höhendaten (seit 3.9 an einer Stelle, für Stadtkarte und Topografie).
//
// Jede Quelle hat zwei Fassungen: kurz für die Rückseite der Karte und lang für Prüfbericht, LIESMICH.txt und die
// 3D-Ansicht der Kundenversion. Die lange enthält den Wortlaut, den der Anbieter vorschreibt; sie gehört ins Angebot und
// auf den Beileger. Beim Anbieter nachgelesen am 23.12.2026, Übersicht in DATENQUELLEN.md.
import { UMRISSE, touches } from './umrisse.js';

const YEAR = new Date().getFullYear();
const CC = 'CC BY 4.0';

/** Vermerke der Dienste in laserdata.js und oberflaeche.js. */
export const VERMERK = {
  bkg: (was) => ({ kurz: `© GeoBasis-DE / BKG ${YEAR} (Daten verändert), ${CC}`, lang: `© GeoBasis-DE / BKG ${YEAR} (Daten verändert), ${CC} – ${was} (basemap.de, www.bkg.bund.de)` }),
  swisstopo: (was) => ({ kurz: `© swisstopo ${YEAR} (${was})`, lang: `© swisstopo ${YEAR} (${was}, Daten verändert), www.swisstopo.admin.ch` }),
  dreiDBag: { kurz: `© 3DBAG by tudelft3d and 3DGI (3dbag.nl), ${CC}`, lang: `© 3DBAG by tudelft3d and 3DGI (Daten verändert), ${CC}, 3dbag.nl` },
  ahn: { kurz: '© AHN (Rijkswaterstaat), CC0', lang: 'Actueel Hoogtebestand Nederland (AHN), Rijkswaterstaat, CC0' },
  ign: (was) => ({ kurz: `© IGN ${YEAR} (${was}), Licence Ouverte 2.0`, lang: `© IGN – ${was}, Abruf ${YEAR} (Daten verändert), Licence Ouverte 2.0` }),
  // Wortlaut der Produktseite scne.es: Der Dienst liefert die erste Befliegung
  spanienGelaende: { kurz: `MDT05-cob1 2008-2015 ${CC.replace(' ', '-')} scne.es`, lang: `MDT05-cob1 2008-2015 ${CC.replace(' ', '-')} scne.es (Instituto Geográfico Nacional, Daten verändert)` },
  spanienHaeuser: { kurz: `MDSNE 2008-2015 ${CC.replace(' ', '-')} scne.es`, lang: `MDSNE 2008-2015 ${CC.replace(' ', '-')} scne.es (Instituto Geográfico Nacional, Daten verändert)` },
  cuzk: (was) => ({ kurz: `© ČÚZK ${YEAR} (${was}), ${CC}`, lang: `© ČÚZK ${YEAR} (${was}, Daten verändert), ${CC}, www.cuzk.gov.cz` }),
  usgs: { kurz: 'USGS 3DEP (gemeinfrei)', lang: '3DEP data courtesy of the U.S. Geological Survey (gemeinfrei)' },
  gsi: { kurz: 'Geospatial Information Authority of Japan (GSI), bearbeitet', lang: 'Geospatial Information Authority of Japan (国土地理院), Höhenkacheln DEM5A, bearbeitet (加工して作成), maps.gsi.go.jp/development/ichiran.html' },
  bev: { kurz: `© BEV 2025 (ALS-Höhenraster, Daten verändert), ${CC}`, lang: `© BEV – Bundesamt für Eich- und Vermessungswesen 2025 (ALS-Höhenraster, Daten verändert), ${CC}, data.bev.gv.at` },
  bozen: { kurz: '© Autonome Provinz Bozen – Südtirol, CC0', lang: null },
  kartverket: { kurz: `© Kartverket ${YEAR} (Nasjonal høydemodell), ${CC}`, lang: `© Kartverket ${YEAR} (Nasjonal høydemodell, Daten verändert), ${CC}, www.kartverket.no` },
  england: { kurz: '© Environment Agency copyright and/or database right 2022. All rights reserved.', lang: '© Environment Agency copyright and/or database right 2022. All rights reserved. LIDAR Composite, Open Government Licence v3.0 (gewerbliche Nutzung erlaubt)' },
  wales: { kurz: `© Crown copyright ${YEAR} (Welsh Government), Open Government Licence v3.0`, lang: null },
  schottland: { kurz: 'Crown copyright Scottish Government, SEPA (Open Government Licence v3.0)', lang: null },
  flandern: { kurz: 'Quelle: Digitaal Vlaanderen, DHM Vlaanderen II', lang: 'Quelle: Digitaal Vlaanderen, DHM Vlaanderen II (Modellicentie Gratis Hergebruik)' },
  estland: { kurz: `© Maa- ja Ruumiamet ${YEAR} (Estland)`, lang: `Map data: Republic of Estonia Land and Spatial Development Board ${YEAR} (Maa- ja Ruumiamet)` },
  kanada: { kurz: 'Contains information licensed under the Open Government Licence – Canada', lang: 'Contains information licensed under the Open Government Licence – Canada. (Natural Resources Canada, HRDEM)' },
};

/**
 * Schottland: Jede Befliegung schreibt ihren eigenen Vermerk vor („must be used“). Schlüssel: Ordner im Portal
 * (oberflaeche.js, SCOT_DIRS).
 */
export const SCHOTTLAND = {
  'phase-1': 'Crown copyright Scottish Government, SEPA and Scottish Water (2012)',
  'phase-2': 'Copyright Scottish Government and SEPA (2014)',
  'phase-3': 'Crown copyright Scottish Government, SEPA and Fugro (2020)',
  'phase-4': 'Crown copyright Scottish Government, SEPA and Fugro (2020)',
  'phase-5': 'Crown copyright Scottish Government, SEPA and Fugro (2021)',
  'phase-6': 'Crown copyright Scottish Government, SEPA and Fugro (2022)',
  'national-lidar-programme': 'Crown copyright Scottish Government © Crown copyright and database right (2026)',
  'orkney-islands-council-23': 'Crown copyright Orkney Islands Council © Crown copyright and database right (2023)',
};

/** Vermerk der schottischen Befliegungen, die wirklich auf der Karte sind. */
export function schottland(dirs) {
  const list = [...new Set((dirs || []).map((d) => SCHOTTLAND[d]).filter(Boolean))];
  if (!list.length) return VERMERK.schottland;
  return { kurz: list.join('; '), lang: `${list.join('; ')}, Open Government Licence v3.0` };
}

/** Pflichttext für das weltweite Modell Copernicus GLO-30 (Lizenz „WorldDEM-30“), samt Haftungssatz. */
export const GLO30 = 'GLO-30: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.';

/**
 * Terrain Tiles: Länder, deren eigene Daten darin stecken (ab Zoom 10), mit dem Vermerk aus der Übersicht der Anbieter
 * (github.com/tilezen/joerd, attribution.md). „All rights reserved“ gehört dort zum vorgeschriebenen Wortlaut; die Daten
 * stehen unter der Open Government Licence (England) bzw. CC BY 3.0 (Neuseeland) und dürfen gewerblich genutzt werden.
 */
const box = (s, w, n, e) => [[s, w, s, e, n, e, n, w]];
const TILE_LAND = [
  [UMRISSE.AT, '© offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich (CC BY 3.0 AT)'],
  [UMRISSE.NO, '© Kartverket (CC BY 4.0)'],
  [UMRISSE.EN, '© Environment Agency copyright and/or database right 2015. All rights reserved. (Open Government Licence v3.0)'],
  [UMRISSE.CA, 'Contains information licensed under the Open Government Licence – Canada'],
  [box(-47.6, 166, -34, 179), 'Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government. All rights reserved (CC BY 3.0 NZ)'],
  [box(-44, 112, -10, 154.5), '© Commonwealth of Australia (Geoscience Australia) 2017 (CC BY 4.0)'],
  [box(14.4, -118.5, 32.8, -86.6), 'INEGI, Continental relief, 2016'],
];
const ARCTIC = 'ArcticDEM: DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736';

/** Ausführlicher Vermerk der Terrain Tiles für den Ausschnitt bbox [s, w, n, e]; z: Zoomstufe der Kacheln. */
export function tilesCredit(bbox, z = 14) {
  const land = z >= 10 && bbox ? TILE_LAND.filter(([area]) => touches(area, bbox)).map(([, text]) => text) : [];
  if (z >= 11 && bbox && bbox[2] > 60) land.push(ARCTIC);
  return ['Terrain Tiles (Mapzen, AWS Open Data) – EU-DEM: produced using Copernicus data and information funded by the European Union',
    '3DEP, SRTM and GMTED2010 data courtesy of the U.S. Geological Survey', 'ETOPO1: U.S. National Oceanic and Atmospheric Administration', ...land].join('; ');
}

// Lizenztexte: Name im Vermerk -> Adresse (CC BY und dl-de/by verlangen den Verweis)
const LICENSES = [
  [/CC[- ]BY 4\.0/i, 'CC BY 4.0', 'creativecommons.org/licenses/by/4.0'],
  [/CC[- ]BY 3\.0 AT/i, 'CC BY 3.0 AT', 'creativecommons.org/licenses/by/3.0/at'],
  [/CC[- ]BY 3\.0 NZ/i, 'CC BY 3.0 NZ', 'creativecommons.org/licenses/by/3.0/nz'],
  [/CC[- ]BY 3\.0(?! (AT|NZ))/i, 'CC BY 3.0', 'creativecommons.org/licenses/by/3.0'],
  [/CC[- ]BY 2\.5/i, 'CC BY 2.5', 'creativecommons.org/licenses/by/2.5'],
  [/dl-de\/by-2-0|DL-DE->BY-2\.0|Datenlizenz Deutschland.{0,3} Namensnennung/i, 'Datenlizenz Deutschland – Namensnennung 2.0', 'www.govdata.de/dl-de/by-2-0'],
  [/Datenlizenz Deutschland.{0,3} Zero/i, 'Datenlizenz Deutschland – Zero 2.0', 'www.govdata.de/dl-de/zero-2-0'],
  [/Open Government Licen[cs]e.{0,3} Canada/i, 'Open Government Licence – Canada', 'open.canada.ca/en/open-government-licence-canada'],
  [/Open Government Licen[cs]e(?!.{0,3} Canada)(?! \(OGL-ROU)/i, 'Open Government Licence v3.0', 'www.nationalarchives.gov.uk/doc/open-government-licence/version/3'],
  [/Licence Ouverte/i, 'Licence Ouverte 2.0', 'www.etalab.gouv.fr/licence-ouverte-open-licence'],
  [/ODbL/, 'Open Database License (ODbL)', 'opendatacommons.org/licenses/odbl'],
];

/** Zeile mit den Adressen aller Lizenzen, die in den Vermerken vorkommen, oder null. */
export function licenseLine(credits) {
  const all = credits.join(' ');
  const l = LICENSES.filter(([re]) => re.test(all)).map(([, name, url]) => `${name}: ${url}`);
  return l.length ? `Lizenztexte: ${l.join('; ')}` : null;
}

/** Vermerk für die Rückseite auf Zeilen von höchstens max Zeichen verteilen (an Leerzeichen, möglichst gleich lang). */
export function wrapBack(text, max = 80) {
  if (text.length <= max) return [text];
  const n = Math.ceil(text.length / max), goal = text.length / n, out = [''];
  for (const w of text.split(' ')) {
    const last = out[out.length - 1];
    if (last && (last.length + 1 + w.length > max || (out.length < n && last.length + w.length / 2 >= goal))) out.push(w);
    else out[out.length - 1] = last ? `${last} ${w}` : w;
  }
  return out;
}

/** Vermerk auf der Webkarte, wenn die Hintergrundkarte von basemap.de kommt (Wortlaut und Verweise wie vom BKG verlangt). */
export const BASEMAP_HTML = `© <a href="https://www.bkg.bund.de" target="_blank" rel="noopener">GeoBasis-DE / BKG</a> (${YEAR}) <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>`;

/** OpenStreetMap: auf der Rückseite mit der gedruckten Adresse, wie es die OSM-Stiftung für Gegenstände verlangt. */
export const OSM_BACK = ['Kartendaten © OpenStreetMap-Mitwirkende (ODbL)', 'openstreetmap.org/copyright'];
export const OSM_CREDIT = 'Kartendaten © OpenStreetMap-Mitwirkende, verfügbar unter der Open Database License (ODbL), openstreetmap.org/copyright';

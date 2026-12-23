# netz.py – nachgebildetes Netz für die Browser-Tests der Topografie (intern und Kundenversion):
# Suche (Nominatim), Hintergrundkarte, Höhendaten (Terrain Tiles aus den Testdaten tests/fixtures/tirol.json,
# außerhalb davon künstliche Hügel und Meer), Gewässer aus OpenStreetMap (Overpass) und Natural Earth.
# Mapterhorn (Geländemodelle weiterer Länder): Quellenverzeichnis und Kacheln mit derselben Landschaft, PLUS Meter höher
# als die Terrain Tiles – daran sieht ein Test, woher die Höhen kommen. In Tirol, Schottland und auf den Lofoten nennt das
# Verzeichnis ein Laserscan-Modell, sonst nur das weltweite GLO-30.
# Amtliche Höhendienste antworten mit „nicht da“ (dann nimmt der Generator Mapterhorn oder die Terrain Tiles).
import base64, functools, gzip, http.server, io, json, math, os, re, socketserver, struct, threading
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = json.load(open(os.path.join(HERE, '..', 'fixtures', 'tirol.json')))
_d = np.frombuffer(gzip.decompress(base64.b64decode(FIX['data'])), dtype='<i2').reshape(FIX['ny'], FIX['nx']).astype(np.int32)
TIROL = np.cumsum(_d, axis=1).astype(np.float32)   # Zeilen als Differenzen gespeichert
MITTE = (47.27, 11.45)   # Innsbruck


def hoehe(LAT, LON):
    """Höhe (m) an den Punkten: Tirol aus den Testdaten, sonst Hügelland; westlich von 3° O und südlich von 44° N Meer mit einer Insel."""
    gx = (LON - FIX['x0']) / FIX['dx'] - 0.5
    gy = (FIX['y1'] - LAT) / FIX['dy'] - 0.5
    inside = (gx >= 0) & (gy >= 0) & (gx <= FIX['nx'] - 1) & (gy <= FIX['ny'] - 1)
    i = np.clip(np.floor(gx).astype(int), 0, FIX['nx'] - 2)
    j = np.clip(np.floor(gy).astype(int), 0, FIX['ny'] - 2)
    fx = np.clip(gx - i, 0, 1); fy = np.clip(gy - j, 0, 1)
    t = (TIROL[j, i] * (1 - fx) + TIROL[j, i + 1] * fx) * (1 - fy) + (TIROL[j + 1, i] * (1 - fx) + TIROL[j + 1, i + 1] * fx) * fy
    hills = 380 + 160 * np.sin(LON * 2.1) * np.cos(LAT * 2.6) + 60 * np.sin(LON * 9) * np.sin(LAT * 11)
    # weicher Übergang am Rand der Testdaten
    edge = np.minimum.reduce([gx, gy, FIX['nx'] - 1 - gx, FIX['ny'] - 1 - gy]) / 12
    w = np.clip(edge, 0, 1)
    h = np.where(inside, t * w + hills * (1 - w), hills)
    sea = (LON < 3) | (LAT < 44)
    # Insel im Meer (für die Landmassen): 0,6–1,6° O, 49,0–49,8° N mit einem Berg in der Mitte
    insel = (LON > 0.6) & (LON < 1.6) & (LAT > 49.0) & (LAT < 49.8)
    berg = 40 + 520 * np.exp(-(((LON - 1.1) / 0.28) ** 2 + ((LAT - 49.4) / 0.2) ** 2))
    return np.where(insel, berg, np.where(sea, 0, h))


def terrarium(z, x, y, groesse=256, plus=0.0):
    n = 2 ** z
    px = x * groesse + np.arange(groesse) + 0.5
    py = y * groesse + np.arange(groesse) + 0.5
    lon = px / (groesse * n) * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / (groesse * n)))))
    LON, LAT = np.meshgrid(lon, lat)
    h = hoehe(LAT, LON)
    v = np.where(h > 0, h + plus, h) + 32768
    r = np.floor(v / 256); g = np.floor(v) - r * 256; b = np.floor((v - np.floor(v)) * 256)
    buf = io.BytesIO()
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), 'RGB').save(buf, 'PNG')
    return buf.getvalue()


def kachel():
    a = np.full((256, 256, 3), (232, 236, 226), dtype=np.uint8)
    a[100:108, :] = (255, 255, 255); a[:, 140:148] = (255, 255, 255); a[190:256, :] = (170, 211, 223)
    buf = io.BytesIO(); Image.fromarray(a).save(buf, 'PNG'); return buf.getvalue()


TILE = kachel()
_b = io.BytesIO(); Image.new('RGB', (256, 256)).save(_b, 'PNG'); LEER = _b.getvalue()   # leere Höhenkachel (alle Farbwerte 0)
NOMI = [{"lat": str(MITTE[0]), "lon": str(MITTE[1]), "display_name": "Karwendel, Tirol, Österreich", "name": "Karwendel", "type": "mountain_range",
         "boundingbox": ["47.14", "47.40", "11.27", "11.63"]},
        {"lat": "47.2692", "lon": "11.4041", "display_name": "Innsbruck, Tirol, Österreich", "name": "Innsbruck", "type": "city",
         "boundingbox": ["47.21", "47.36", "11.30", "11.46"]}]

# Gewässer aus OpenStreetMap, ungefähr nachgezeichnet (keine echten OSM-Daten): der Inn von Telfs bis Kramsach,
# die Sill vom Brenner nach Innsbruck, der Achensee und ein Bach (Bäche lädt der Generator nur auf Wunsch)
def _weg(i, tags, pts):
    return {"type": "way", "id": i, "tags": tags, "nodes": list(range(i * 100, i * 100 + len(pts))), "geometry": [{"lat": a, "lon": b} for a, b in pts]}


INN = [(47.300, 11.050), (47.307, 11.072), (47.290, 11.150), (47.274, 11.239), (47.262, 11.320), (47.269, 11.404), (47.276, 11.460), (47.283, 11.517),
       (47.293, 11.593), (47.318, 11.650), (47.350, 11.700), (47.391, 11.772), (47.420, 11.830), (47.444, 11.881), (47.460, 11.950)]
SILL = [(47.130, 11.452), (47.160, 11.440), (47.200, 11.418), (47.235, 11.405), (47.262, 11.402), (47.269, 11.404)]
ACHENSEE = [(47.4950, 11.7050), (47.4788, 11.7030), (47.4638, 11.7050), (47.4488, 11.7030), (47.4400, 11.7060), (47.4330, 11.7110), (47.4275, 11.7250), (47.4290, 11.7300),
            (47.4345, 11.7250), (47.4413, 11.7171), (47.4488, 11.7121), (47.4638, 11.7121), (47.4788, 11.7096), (47.4950, 11.7075), (47.4950, 11.7050)]   # Umriss aus den Testdaten (Zellen auf 923 m)
OVERPASS = {"version": 0.6, "osm3s": {"timestamp_osm_base": "2026-12-20T00:00:00Z"}, "elements": [
    _weg(1, {"natural": "water", "name": "Achensee"}, ACHENSEE),
    _weg(2, {"waterway": "river", "name": "Inn"}, INN),
    _weg(3, {"waterway": "river", "name": "Sill"}, SILL),
    _weg(4, {"waterway": "stream", "name": "Bach"}, [(47.330, 11.430), (47.300, 11.420), (47.276, 11.415)]),
]}


def natural_earth(name):
    """Kleine Nachbildungen der Natural-Earth-Dateien: Festland östlich von 3° O und nördlich von 44° N, eine Insel, ein See, ein Fluss."""
    if '_land' in name:
        land = [[[3, 44], [40, 44], [40, 72], [3, 72], [3, 44]]]
        insel = [[[0.6, 49.0], [1.6, 49.0], [1.6, 49.8], [0.6, 49.8], [0.6, 49.0]]]
        stueck = [[[-30, 52], [-12, 52], [-12, 60], [-30, 60], [-30, 52]]]   # angeschnittenes Land am Westrand
        return {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": {"type": "MultiPolygon", "coordinates": [land, insel, stueck]}}]}
    if '_lakes' in name:
        return {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"name": "Bodensee", "min_zoom": 3},
                "geometry": {"type": "Polygon", "coordinates": [[[9.0, 47.5], [9.7, 47.5], [9.7, 47.7], [9.0, 47.7], [9.0, 47.5]]]}}]}
    if '_rivers' in name:
        return {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"name": "Donau", "min_zoom": 3, "featurecla": "River"},
                "geometry": {"type": "LineString", "coordinates": [[8.5, 48.0], [10.0, 48.4], [12.0, 48.9], [13.5, 48.6], [16.4, 48.2]]}}]}
    return {"type": "FeatureCollection", "features": []}


# ---------------------------------------------------------------- Mapterhorn
PLUS = 50.0   # so viel höher liegt das Land in den Mapterhorn-Kacheln
def _quelle(kennung, aufloesung, kurz, amt, name, lizenz):
    return {kennung: {"resolution": aufloesung, "name": name, "producer": amt, "producer_short": kurz, "license": lizenz, "website": "https://example.org"}}


_GLO = _quelle('glo30', 30, 'Copernicus', 'DLR e.V.', 'COPERNICUS GLO-30', 'COPERNICUS full, free and open license')
GEBIETE = [   # [Süd, West, Nord, Ost], Quellen
    ((46.6, 10.4, 47.6, 12.6), {**_quelle('at1', 1, 'BEV', 'Bundesamt für Eich- und Vermessungswesen', 'ALS DTM', 'Creative Commons Attribution 4.0 (CC BY 4.0)'), **_GLO}),
    ((56.2, -6.0, 57.4, -3.8), {**_quelle('ukscotland', 1, 'GI-SAT', 'Scottish Government', 'LiDAR DTM', 'Open Government Licence'), **_GLO}),
    ((67.4, 12.0, 69.0, 17.0), {**_quelle('no', 1, 'Kartverket', 'Kartverket', 'Nasjonal detaljert høydemodell', 'CC BY 4.0'), **_GLO}),
]


def _kachel_nr(z, x, y):
    """Nummer einer Kachel im PMTiles-Archiv (gröbere Zoomstufen, dann Hilbert-Kurve)."""
    nr = (4 ** z - 1) // 3
    s = 2 ** (z - 1)
    while s >= 1:
        rx, ry = (x // s) % 2, (y // s) % 2
        nr += s * s * ((3 * rx) ^ ry)
        if ry == 0:
            x, y = x % s, y % s
            if rx == 1:
                x, y = s - 1 - x, s - 1 - y
            x, y = y, x
        s //= 2
    return nr


def _verzeichnis():
    """coverage-index.pmtiles: Kopf, Wurzel mit Unterverzeichnissen, je Kachel der Zoomstufe 12 die Quellen (gleiche nur einmal)."""
    def zahl(n):
        o = b''
        while True:
            o += bytes([n & 127 | (128 if n > 127 else 0)]); n >>= 7
            if not n:
                return o
    def verz(e):
        ids = [e[0][0]] + [b[0] - a[0] for a, b in zip(e, e[1:])]
        return gzip.compress(zahl(len(e)) + b''.join(map(zahl, ids)) + b''.join(zahl(q[1]) for q in e) + b''.join(zahl(q[2]) for q in e) + b''.join(zahl(q[3] + 1) for q in e))
    X = lambda lo: int((lo + 180) / 360 * 4096)
    Y = lambda la: int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * 4096)
    texte = [json.dumps(q, ensure_ascii=False).encode() for q in [_GLO] + [g[1] for g in GEBIETE]]
    lage = [sum(map(len, texte[:k])) for k in range(len(texte))]
    teil = {}
    for k, ((s, w, n, o), _) in enumerate(GEBIETE):
        for y in range(Y(n), Y(s) + 1):
            for x in range(X(w), X(o) + 1):
                teil[_kachel_nr(12, x, y)] = k + 1
    e, pos = [], (4 ** 12 - 1) // 3
    ende = pos + 4 ** 12
    for nr in sorted(teil):
        k = teil[nr]
        if nr > pos:
            e.append([pos, nr - pos, len(texte[0]), lage[0]])
        if e and e[-1][3] == lage[k] and e[-1][0] + e[-1][1] == nr:
            e[-1][1] += 1
        else:
            e.append([nr, 1, len(texte[k]), lage[k]])
        pos = nr + 1
    e.append([pos, ende - pos, len(texte[0]), lage[0]])
    blaetter = [verz(e[i:i + 1000]) for i in range(0, len(e), 1000)]
    wurzel = verz([[e[i * 1000][0], 0, len(b), sum(map(len, blaetter[:i]))] for i, b in enumerate(blaetter)])
    vor = 20000   # Unterverzeichnisse und Inhalte liegen hinter dem ersten Stück, das der Generator holt
    leaves, inhalt = b''.join(blaetter), b''.join(texte)
    kopf = bytearray(127)
    kopf[0:8] = b'PMTiles\x03'
    kopf[97], kopf[98], kopf[100], kopf[101] = 2, 1, 4, 12
    for stelle, wert in [(8, 127), (16, len(wurzel)), (40, vor), (48, len(leaves)), (56, vor + len(leaves)), (64, len(inhalt))]:
        struct.pack_into('<Q', kopf, stelle, wert)
    return bytes(kopf) + wurzel + bytes(vor - 127 - len(wurzel)) + leaves + inhalt


VERZEICHNIS = _verzeichnis()


class Zaehler(dict):
    def add(self, k):
        self[k] = self.get(k, 0) + 1


AMTLICH = ['sg.geodatenzentrum.de', 'service.pdok.nl', 'data.geo.admin.ch', 'data.geopf.fr', 'servicios.idee.es', 'ags.cuzk.gov.cz',
           'elevation.nationalmap.gov', 'cyberjapandata.gsi.go.jp', 'gdz_basemapde_3d']


def routen(ctx, base, zaehler=None, gewaesser=True, kacheln=True, zustand=None):
    """Netz für einen Browser-Kontext nachbilden: Alles außer den Seiten unter base beantwortet der Test selbst.
    zaehler zählt die Abrufe je Dienst ('fremd': unbekannte Adressen, werden abgewiesen). gewaesser=False: die
    Gewässer-Dienste (Overpass, Natural Earth) fallen aus; kacheln=False: die Höhenkacheln fallen aus.
    zustand (dict, während des Tests änderbar): 'mapterhorn_aus' – Mapterhorn antwortet mit 503; 'leer' – Funktion
    (z, x, y), die leere Terrain Tiles bestimmt."""
    zustand = zustand if zustand is not None else {}
    z = zaehler if zaehler is not None else Zaehler()
    cors = {'Access-Control-Allow-Origin': '*'}
    js = lambda o: {'status': 200, 'body': json.dumps(o), 'headers': {'Content-Type': 'application/json', **cors}}

    def route(r):
        u = r.request.url
        if u.startswith(base) or u.startswith('blob:') or u.startswith('data:'):
            return r.continue_()
        if 'nominatim.openstreetmap.org' in u:
            z.add('suche'); return r.fulfill(**js(NOMI))
        if 'photon.komoot.io' in u:
            z.add('suche'); return r.fulfill(**js({'features': []}))
        if 'tile.openstreetmap.org' in u or 'sgx.geodatenzentrum.de' in u:
            z.add('karte'); return r.fulfill(status=200, body=TILE, headers={'Content-Type': 'image/png'})
        if 'elevation-tiles-prod/terrarium/' in u:
            z.add('hoehen')
            if not kacheln:
                return r.fulfill(status=503, body='aus', headers=cors)
            zz, x, y = [int(v) for v in u.split('terrarium/')[1].split('.png')[0].split('/')]
            if zustand.get('leer') and zustand['leer'](zz, x, y):
                return r.fulfill(status=200, body=LEER, headers={'Content-Type': 'image/png', **cors})
            return r.fulfill(status=200, body=terrarium(zz, x, y), headers={'Content-Type': 'image/png', **cors})
        if 'mapterhorn.com' in u:
            if r.request.method == 'OPTIONS':
                return r.fulfill(status=204, headers={**cors, 'Access-Control-Allow-Headers': '*'})
            verz = 'download.' in u
            z.add('mapterhorn_verzeichnis' if verz else 'mapterhorn')
            if zustand.get('mapterhorn_aus'):
                return r.fulfill(status=503, body='aus', headers=cors)
            if verz:
                a, b = [int(v) for v in re.match(r'bytes=(\d+)-(\d+)', r.request.headers['range']).groups()]
                return r.fulfill(status=206, body=VERZEICHNIS[a:b + 1], headers={**cors, 'Content-Range': f'bytes {a}-{b}/{len(VERZEICHNIS)}'})
            zz, x, y = [int(v) for v in re.search(r'/(\d+)/(\d+)/(\d+)\.webp', u).groups()]
            return r.fulfill(status=200, body=terrarium(zz, x, y, 512, PLUS), headers={'Content-Type': 'image/webp', **cors})
        if 'overpass' in u or 'interpreter' in u:
            z.add('overpass')
            if not gewaesser:
                return r.fulfill(status=504, body='<html>Gateway Timeout</html>', headers=cors)
            return r.fulfill(**js(OVERPASS))
        if 'natural-earth' in u or 'natural_earth' in u or 'naturalearth' in u or u.endswith('.geojson'):
            z.add('naturalearth')
            if not gewaesser:
                return r.fulfill(status=503, body='aus', headers=cors)
            return r.fulfill(**js(natural_earth(u.split('/')[-1])))
        if any(h in u for h in AMTLICH):
            z.add('amtlich'); return r.fulfill(status=404, body='nicht da', headers=cors)
        z.add('fremd'); z.setdefault('fremd_urls', []).append(u)
        return r.abort()

    ctx.route('**/*', route)
    return z


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


GPX = """<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Test" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Testtour Nordkette</name><trkseg>
%s
</trkseg></trk></gpx>""" % '\n'.join(
    f'<trkpt lat="{47.27 + 0.0011 * k:.5f}" lon="{11.38 + 0.0016 * k + 0.004 * np.sin(k / 5):.5f}"><ele>{600 + 22 * k}</ele><time>2026-08-14T{7 + k // 20:02d}:{(k * 3) % 60:02d}:00Z</time></trkpt>' for k in range(60))

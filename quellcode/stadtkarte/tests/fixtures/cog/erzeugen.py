# Erzeugt die kleinen Cloud-Optimized GeoTIFFs für test_vermessung.mjs (einmalig, braucht rasterio mit GDAL):
#   python3 erzeugen.py
# Geprüft wird damit cog.js: nur Kopf, Kachelverzeichnis und die nötigen Kacheln lesen, auch aus Übersichten.
import json, os
import numpy as np, rasterio
from rasterio.transform import from_origin
from rasterio.shutil import copy

H, W = 180, 200
y, x = np.mgrid[0:H, 0:W]
z = (571.3 + 0.21 * x - 0.13 * y + 9 * np.sin(x / 23) * np.cos(y / 31)).astype('float32')
z = np.round(z * 32) / 32                    # wenige Nachkommastellen: kleine Dateien
z[60:90, 40:85] += 14.5                      # ein Block mit scharfen Kanten
z[150:, 170:] = -9999                        # Ecke ohne Daten
X0, Y1 = 4426400.0, 2684900.0
ref = {}
for name, opt in {
    'lzw_big': dict(compress='LZW', predictor=3, bigtiff='YES'),       # wie die Dateien des BEV
    'deflate': dict(compress='DEFLATE', predictor=3),                  # wie Schottland und HRDEM
}.items():
    tmp = f'/tmp/{name}_roh.tif'
    with rasterio.open(tmp, 'w', driver='GTiff', width=W, height=H, count=1, dtype='float32', crs='EPSG:3035',
                       transform=from_origin(X0, Y1, 1, 1), nodata=-9999, tiled=True, blockxsize=64, blockysize=64, **opt) as d:
        d.write(z.astype('float32'), 1)
        d.build_overviews([2, 4], rasterio.enums.Resampling.average)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), f'{name}.tif')
    copy(tmp, out, driver='GTiff', copy_src_overviews=True, tiled=True, blockxsize=64, blockysize=64, **opt)
    stufen = []
    for lvl in (None, 0, 1):
        with rasterio.open(out, **({} if lvl is None else {'overview_level': lvl})) as d:
            a = d.read(1)
            rng = np.random.default_rng(7)
            pts = [[int(rng.integers(0, a.shape[0])), int(rng.integers(0, a.shape[1]))] for _ in range(40)]
            pts += [[a.shape[0] - 1, a.shape[1] - 1], [a.shape[0] - 3, a.shape[1] - 2]]   # Ecke ohne Daten
            stufen.append({'w': a.shape[1], 'h': a.shape[0], 'dx': d.transform.a, 'werte': [[r, c, float(a[r, c])] for r, c in pts]})
    ref[name] = {'x0': X0, 'y1': Y1, 'epsg': 3035, 'stufen': stufen}
    print(name, os.path.getsize(out), 'Bytes', [(s['w'], s['h'], s['dx']) for s in stufen])
json.dump(ref, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ref.json'), 'w'), separators=(',', ':'))

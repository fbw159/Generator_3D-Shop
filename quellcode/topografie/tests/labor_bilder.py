# labor_bilder.py – Bilder zu den Rastern aus labor.mjs: Draufsicht mit Schummerung und Farben, Schrägansicht
# in den wahren Proportionen des Modells und Profil durch den höchsten Punkt (1:1, mm zu mm).
# Aufruf: python3 labor_bilder.py <Ordner mit Rastern> <Ausgabe.png> name1 name2 …
import json, sys, numpy as np
from PIL import Image, ImageDraw, ImageFont

COL = {0: (244, 244, 244), 1: (0, 120, 191), 2: (97, 198, 128), 3: (155, 158, 160), 4: (255, 255, 255)}

def load(d, name):
    info = json.load(open(f'{d}/{name}.json'))
    nx, ny = info['nx'], info['ny']
    Z = np.fromfile(f'{d}/{name}.z', dtype='<f4').reshape(ny, nx)
    C = np.fromfile(f'{d}/{name}.cls', dtype=np.uint8).reshape(ny, nx)
    return info, Z[::-1].copy(), C[::-1].copy()  # Norden oben

def shade(Z, c, az=315, alt=45):
    gy, gx = np.gradient(Z, c)
    gy = -gy  # Bildzeilen laufen nach Süden
    a, e = np.radians(az), np.radians(alt)
    lx, ly, lz = np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)
    n = np.sqrt(gx * gx + gy * gy + 1)
    return np.clip((-gx * lx - gy * ly + lz) / n, 0, 1)

def colors(C):
    out = np.zeros(C.shape + (3,), dtype=np.float32)
    for k, v in COL.items(): out[C == k] = v
    return out

def top_view(info, Z, C, size):
    s = shade(Z, info['c'])
    img = colors(C) * (0.45 + 0.75 * s[..., None])
    img[C == 0] = COL[0]
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    return im.resize((size, int(size * Z.shape[0] / Z.shape[1])), Image.BILINEAR)

def oblique(info, Z, C, size, elev=32):
    ny, nx = Z.shape
    c = info['c']
    k = size / (nx * c)  # Pixel je mm
    ce, se = np.cos(np.radians(elev)), np.sin(np.radians(elev))
    H = int((ny * c * ce + (Z.max() + 2) * se) * k) + 8
    W = size
    s = shade(Z, c)
    col = colors(C) * (0.45 + 0.75 * s[..., None])
    xi = np.clip((np.arange(W) / k / c).astype(int), 0, nx - 1)
    img = np.full((H, W, 3), 250, dtype=np.float32)
    maxy = np.zeros(W)
    Y = np.arange(H)[:, None]
    inside = C > 0
    for j in range(ny - 1, -1, -1):  # von vorn (Süden) nach hinten
        d = (ny - 1 - j) * c
        z = np.where(inside[j, xi], Z[j, xi], 0)
        ys = (d * ce + z * se) * k
        y0 = np.where(inside[j, xi], (d * ce) * k if j == ny - 1 else maxy, maxy)
        vis = (ys > maxy) & inside[j, xi]
        m = (Y >= np.floor(maxy)[None, :]) & (Y < np.ceil(ys)[None, :]) & vis[None, :]
        cj = col[j, xi]
        # Vorderkante (Wand) dunkler
        if j == ny - 1 or True:
            img[m] = np.broadcast_to(cj[None, :, :], (H, W, 3))[m]
        maxy = np.where(vis, ys, maxy)
    img = img[::-1]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))

def profile(info, Z, C, size, hpx):
    ny, nx = Z.shape
    c = info['c']
    j = np.unravel_index(np.argmax(np.where(C > 1, Z, 0)), Z.shape)[0]
    k = size / (nx * c)
    im = Image.new('RGB', (size, hpx), (255, 255, 255))
    d = ImageDraw.Draw(im)
    pts = [(i * c * k, hpx - 4 - Z[j, i] * k) for i in range(nx) if C[j, i] > 0]
    if len(pts) > 2:
        d.polygon([(pts[0][0], hpx - 4)] + pts + [(pts[-1][0], hpx - 4)], fill=(90, 90, 90))
    for mm in range(0, 61, 10):
        y = hpx - 4 - mm * k
        if y > 0: d.line([(0, y), (size, y)], fill=(215, 215, 215))
    return im

def panel(d, name, size=520):
    info, Z, C = load(d, name)
    t = top_view(info, Z, C, size)
    o = oblique(info, Z, C, size)
    p = profile(info, Z, C, size, 110)
    H = t.height + o.height + p.height + 64
    im = Image.new('RGB', (size, H), (255, 255, 255))
    dr = ImageDraw.Draw(im)
    try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
    except Exception: f = ImageFont.load_default()
    i = info
    dr.text((4, 2), f"{name}: {i['breite_km']:g} km, {i['lo']}–{i['hi']} m", fill=(0, 0, 0), font=f)
    dr.text((4, 18), f"Relief {i['relief_mm']} mm ({i['ueberhoehung']}×, {i['regel']}{'/' + i['grenze'] if i['grenze'] else ''}, steil {i['steil_tan']})", fill=(0, 0, 0), font=f)
    dr.text((4, 34), f"Fels {i['fels_m']} m {i['anteil_fels']} %, Schnee {i['schnee_m']} m {i['anteil_schnee']} %, Band {i['band']}, +{i['wechsel_grenzen']} W.", fill=(0, 0, 0), font=f)
    y = 52
    im.paste(t, (0, y)); y += t.height + 4
    im.paste(o, (0, y)); y += o.height + 4
    im.paste(p, (0, y))
    return im

def zoom(d, name, box, size=760):
    info, Z, C = load(d, name)
    x0, y0, x1, y1 = [int(v) for v in box.split(',')]
    Z, C = Z[y0:y1, x0:x1], C[y0:y1, x0:x1]
    t = top_view(info, Z, C, size)
    im = Image.new('RGB', (size, t.height + 22), (255, 255, 255))
    ImageDraw.Draw(im).text((4, 4), f"{name}  Band {info['band']}  +{info['wechsel_grenzen']} Wechsel", fill=(0, 0, 0))
    im.paste(t, (0, 22))
    return im

if __name__ == '__main__':
    d, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]
    if names[0].startswith('zoom='):
        ps = [zoom(d, n, names[0][5:]) for n in names[1:]]
    else:
        ps = [panel(d, n) for n in names]
    W = sum(p.width for p in ps) + 8 * (len(ps) - 1)
    H = max(p.height for p in ps)
    sheet = Image.new('RGB', (W, H), (255, 255, 255))
    x = 0
    for p in ps:
        sheet.paste(p, (x, 0)); x += p.width + 8
    sheet.save(out)
    print(out, sheet.size)

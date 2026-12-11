# -*- coding: utf-8 -*-
"""Testfotos für tests/browser_test_fotos.py erzeugen: alle gängigen Formate, Hoch-/Quer-/Panoramaformat,
sehr kleine und sehr große Bilder, EXIF-Drehung, dazu Dateien, die der Browser nicht öffnen kann.

Aufruf:  python3 tests/testbilder.py ZIELORDNER      (braucht Pillow; für AVIF zusätzlich ffmpeg)
"""
import os
import shutil
import subprocess
import sys
from PIL import Image, ImageDraw

out = sys.argv[1] if len(sys.argv) > 1 else 'testbilder'
os.makedirs(out, exist_ok=True)
P = lambda name: os.path.join(out, name)


def motif(w, h, bg=(70, 110, 160)):
    im = Image.new('RGB', (w, h), bg)
    d = ImageDraw.Draw(im)
    for i in range(0, w, max(1, w // 12)):
        d.line([(i, 0), (i, h)], fill=(200, 200, 210), width=max(1, w // 200))
    d.ellipse([w * 0.3, h * 0.3, w * 0.7, h * 0.7], fill=(240, 220, 180))
    d.rectangle([w * 0.05, h * 0.8, w * 0.95, h * 0.95], fill=(20, 20, 30))      # dunkler Balken unten
    d.text((w * 0.08, h * 0.05), 'OBEN', fill=(255, 255, 0))
    return im


motif(1600, 1200).save(P('quer_4zu3.jpg'), quality=88)
# Hochformat vom Handy: Pixel liegen quer, EXIF-Orientierung 6 (90° drehen) -> angezeigt 1200 x 1600
exif = Image.Exif()
exif[0x0112] = 6
motif(1200, 1600).rotate(90, expand=True).save(P('handy_hochformat_exif6.jpg'), quality=88, exif=exif.tobytes())
motif(1000, 1000).save(P('quadratisch.png'))
t = Image.new('RGBA', (900, 600), (0, 0, 0, 0))
ImageDraw.Draw(t).ellipse([150, 50, 750, 550], fill=(30, 30, 30, 255))
t.save(P('transparent.png'))
motif(1200, 800).save(P('bild.webp'), quality=85)
motif(800, 600).convert('P').save(P('bild.gif'))
motif(800, 600).save(P('bild.bmp'))
motif(4000, 800).save(P('panorama_5zu1.jpg'), quality=85)
motif(600, 3000).save(P('sehr_hoch_1zu5.jpg'), quality=85)
motif(40, 30).save(P('winzig_40x30.png'))
motif(8000, 6000).save(P('riesig_8000x6000.jpg'), quality=80)
Image.new('L', (1200, 900), 128).save(P('grau_1kanal.jpg'), quality=90)
motif(1200, 900).convert('CMYK').save(P('cmyk.jpg'), quality=90)
with open(P('bild.svg'), 'w') as f:
    f.write('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#447"/>'
            '<circle cx="200" cy="150" r="100" fill="#fff"/></svg>')
with open(P('kaputt.jpg'), 'wb') as f:
    f.write(b'\xff\xd8\xff\xe0' + os.urandom(3000))
with open(P('iphone.heic'), 'wb') as f:
    f.write(b'\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic' + os.urandom(2000))
motif(600, 400).save(P('scan.tif'))
with open(P('kamera.NEF'), 'wb') as f:
    f.write(os.urandom(5000))
with open(P('text.txt'), 'w') as f:
    f.write('kein Bild')
if shutil.which('ffmpeg'):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', P('quer_4zu3.jpg'),
                    '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '35', P('bild.avif')], check=False)
print(len(os.listdir(out)), 'Testdateien in', out)

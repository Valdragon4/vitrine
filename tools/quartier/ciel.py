"""
Ciel du quartier : HDRI Poly Haven « Autumn Field (Pure Sky) » (CC0), soleil écrêté.

    blender -b --factory-startup -P tools/quartier/ciel.py -- \
        --source ~/opt/dl/polyhaven/autumn_field_puresky_1k.hdr --sortie public/quartier/ciel.hdr

Le soleil de la HDRI est environ 100 000 fois plus lumineux que le ciel. Laissé
tel quel dans l'éclairage d'ambiance, il éclairerait aussi l'intérieur des
bâtiments (l'ambiance ignore les murs). On l'écrête : le ciel donne la lumière
diffuse et les reflets, la lumière directionnelle du moteur, qui projette des
ombres, joue le soleil. Le script affiche la position du soleil (élévation et
azimut équirectangulaire) pour aligner les deux (`index.ts`).
"""
import argparse
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('--source', required=True)
ap.add_argument('--sortie', required=True)
ap.add_argument('--plafond', type=float, default=40.0, help='luminance maximale gardée')
A = ap.parse_args(argv)

img = bpy.data.images.load(os.path.expanduser(A.source))
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
lum = px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
y, x = np.unravel_index(np.argmax(lum), lum.shape)
print(f'SOLEIL u={(x + 0.5) / w:.4f} élévation={((y + 0.5) / h - 0.5) * 180:.1f}° luminance={lum.max():.0f}')
scale = np.minimum(1.0, A.plafond / np.maximum(lum, 1e-6))
px[..., :3] *= scale[..., None]
print(f'écrêtés : {(scale < 1).sum()} pixels ; ciel moyen {lum[h // 2:].mean():.2f}')
out = bpy.data.images.new('ciel', w, h, float_buffer=True)
out.pixels = px.ravel()
out.filepath_raw = os.path.abspath(os.path.expanduser(A.sortie))
out.file_format = 'HDR'
out.save()
print('ÉCRIT', out.filepath_raw, os.path.getsize(out.filepath_raw) // 1024, 'Ko')

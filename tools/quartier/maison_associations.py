"""
Maison des associations : pierre de taille au rez-de-chaussée, étage enduit, toit en pavillon d'ardoise.

    blender -b --factory-startup -P tools/quartier/maison_associations.py -- --sortie /tmp/asso_src.glb

Cotes du moteur (layout.ts : 7,2 × 6,2 m, façade au nord ; keys.ts) :
  porte double   x de -0,75 à 0,75 (la caméra entre par là) ; rez-de-chaussée de 3,3 m, corniche à 6,3 m
  grande table   3,0 × 1,3 m en z = -0,45, plateau à 0,86 m ; pupitre des téléphones en (0,68 ; 0,04)
  ordinateur d'Akhilleus en x = -0,6 (écran et clavier : le moteur pose l'écran, le modèle le pied)
  bureau d'ALHPI contre le mur est (x = 2,95), portable et téléphone posés par le moteur
Ce qui vit reste dans le moteur : écrans, téléphones, la bénévole.
Aucune texture : matières `surface:*` substituées par la bibliothèque de la ville.
"""
import argparse
import math
import sys

sys.path.insert(0, __import__('os').path.dirname(__file__))
import bmesh  # noqa: E402
from commun import Builder, P, finish, plain, reset, surface  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser(); ap.add_argument('--sortie', required=True); ap.add_argument('--sans-cuisson', action='store_true')
A = ap.parse_args(argv)
reset()

W, D, T, GF, H = 7.2, 6.2, 0.3, 3.3, 6.3
ZF = D / 2 - T / 2
B = Builder('maison_associations')

PIERRE = surface('stone', '#efe8da')
ENDUIT = surface('plaster', '#e8dcc6')
ENDUIT_INT = surface('plaster', '#f4ede0')
ARDOISE = surface('slate', '#ffffff')
PARQUET = surface('wood', '#b98a5e')
BOIS = surface('wood', '#6e4a32')
VOLETS = plain('volets_bleus', '#3e5a6e', 0.55)
CHASSIS = plain('menuiseries', '#f1efe8', 0.5)
VERRE = plain('verre', '#cfe0ea', 0.04, 0.0, alpha=0.18)
FER = plain('fer_forge', '#1c1f22', 0.45, 0.7)
ZINC = plain('zinc', '#8a9095', 0.35, 1.0)
LIEGE = plain('liege', '#b08a5a', 1.0)
NOIR = plain('plastique_noir', '#1c1e21', 0.45)
ABAT = plain('abat_jour', '#f1e6cf', 0.6, emit='#ffd9a0', strength=2.5)
BLEU, BLANC, ROUGE = plain('drapeau_bleu', '#21468b', 0.8), plain('drapeau_blanc', '#f3f3f0', 0.8), plain('drapeau_rouge', '#ae1c28', 0.8)

DOOR = (-0.75, 0.75, 0.0, 2.7)
GWIN = [(-2.4, 1.2, 0.9, 2.6), (2.4, 1.2, 0.9, 2.6)]          # x, largeur, bas, haut
UWIN = [(-2.4, 0.95, 1.45), (0.0, 0.95, 1.45), (2.4, 0.95, 1.45)]
# ================================================================ murs
B.wall(PIERRE, W, GF, T, 0, ZF, [list(DOOR)] + [[x - w / 2, x + w / 2, y0, y1] for (x, w, y0, y1) in GWIN])
B.wall(ENDUIT, W, H - GF, T, 0, ZF, [[x - w / 2, x + w / 2, 1.5 - h / 2, 1.5 + h / 2] for (x, w, h) in UWIN], y0=GF)
B.box(ENDUIT, 0, H / 2, -D / 2 + T / 2, W, H, T)
for sx in (-1, 1):
    B.box(ENDUIT, sx * (W / 2 - T / 2), H / 2, 0, T, H, D - 2 * T)
    B.box(PIERRE, sx * (W / 2 - T / 2), GF / 2, 0, T + 0.04, GF, D - 2 * T)        # soubassement de pierre sur les côtés
# chaînages d'angle de l'étage, en saillie
for sx in (-1, 1):
    for sz in (-1, 1):
        for k in range(4):
            long_ = k % 2 == 0
            B.box(PIERRE, sx * (W / 2 - (0.31 if long_ else 0.25)), GF + 0.35 + k * 0.7, sz * (D / 2 + 0.03), 0.62 if long_ else 0.5, 0.62, 0.06)
# bandeau, corniche moulurée
B.box(PIERRE, 0, GF + 0.06, D / 2 + 0.05, W + 0.14, 0.2, 0.14)
for k, (hh, dd) in enumerate([(0.12, 0.06), (0.1, 0.16), (0.16, 0.26)]):
    B.box(PIERRE, 0, H - 0.05 + [0.06, 0.17, 0.3][k], 0, W + 2 * dd, hh, D + 2 * dd)
# ================================================================ porte, perron, enseigne gravée, tableau d'affichage, drapeau
x0, x1, _, y1 = DOOR
for x in (x0 - 0.15, x1 + 0.15):
    B.box(PIERRE, x, y1 / 2, D / 2 + 0.03, 0.3, y1 + 0.1, 0.36)
B.box(PIERRE, 0, y1 + 0.12, D / 2 + 0.03, x1 - x0 + 0.6, 0.24, 0.36)
B.box(PIERRE, 0, y1 + 0.15, D / 2 + 0.06, 0.26, 0.3, 0.4)                         # clé de voûte (sous l'enseigne)
for k, (dz, w) in enumerate([(0.3, 2.4), (0.6, 2.8)]):
    B.box(PIERRE, 0, 0.08 + k * 0.0 if k == 0 else 0.04, D / 2 + dz, w, 0.16 if k == 0 else 0.08, 0.3)
for hx, sgn in ((x0, 1), (x1, -1)):
    lw = 0.73; ry = sgn * 1.35
    cx, cz = hx + sgn * (lw / 2) * math.cos(ry), ZF - 0.1 - sgn * (lw / 2) * math.sin(ry)
    B.box(VOLETS, cx, 1.3, cz, lw, 2.6, 0.06, ry)
    B.box(VERRE, cx, 1.85, cz, lw - 0.2, 0.9, 0.07, ry)
B.text(FER, 'MAISON DES ASSOCIATIONS', 0.19, 0, 3.13, D / 2 + 0.13, depth=0.015)
B.box(BOIS, 1.28, 1.55, D / 2 + 0.04, 0.8, 0.9, 0.06)
B.box(LIEGE, 1.28, 1.55, D / 2 + 0.07, 0.7, 0.8, 0.01)
B.box(VERRE, 1.28, 1.55, D / 2 + 0.08, 0.72, 0.82, 0.01)
# drapeau à l'angle de la façade, loin de l'enseigne
FX = -W / 2 + 0.35
B.cyl(FER, (FX, 3.7, D / 2 + 0.05), (FX - 0.3, 4.3, D / 2 + 0.75), 0.02, 8)
for k, m in enumerate((BLEU, BLANC, ROUGE)):
    t0 = 0.35 + k * 0.17
    B.box(m, FX - 0.3 * t0 - 0.02, 3.7 + 0.6 * t0 - 0.28, D / 2 + 0.05 + 0.7 * t0, 0.012, 0.5, 0.17, ry=0.4)
# ================================================================ fenêtres
for (x, w, y0, y1) in GWIN:
    B.window(CHASSIS, VERRE, x, (y0 + y1) / 2, D / 2, w, y1 - y0, sill=PIERRE, surround=None)
    for k in range(6):
        B.box(FER, x - w / 2 + 0.1 + k * (w - 0.2) / 5, (y0 + y1) / 2, D / 2 + 0.03, 0.02, y1 - y0 - 0.1, 0.02)
for (x, w, h) in UWIN:
    yc = GF + 1.5
    B.window(CHASSIS, VERRE, x, yc, D / 2, w, h, sill=PIERRE, surround=PIERRE)
    for k in (-1, 1):
        B.box(VOLETS, x + k * (w / 2 + w * 0.27), yc, D / 2 + 0.05, w * 0.52, h + 0.06, 0.035)
    if x == 0.0:   # balconnet de fer forgé
        B.box(FER, x, yc - h / 2 + 0.95, D / 2 + 0.12, w + 0.3, 0.03, 0.03)
        for k in range(10):
            B.box(FER, x - w / 2 - 0.12 + k * (w + 0.24) / 9, yc - h / 2 + 0.5, D / 2 + 0.12, 0.015, 0.9, 0.015)
# ================================================================ toit en pavillon d'ardoise, lucarnes, souches
hw, hd, rise = W / 2 + 0.4, D / 2 + 0.4, 2.6
yb = H + 0.36
bm = bmesh.new()
c = [bm.verts.new(P(sx * hw, yb, sz * hd)) for (sx, sz) in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
r0, r1 = bm.verts.new(P(-0.6, yb + rise, 0)), bm.verts.new(P(0.6, yb + rise, 0))
for f in [(c[3], c[2], r1, r0), (c[1], c[0], r0, r1), (c[0], c[3], r0), (c[2], c[1], r1)]:
    bm.faces.new(f)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
B._add(bm, ARDOISE)
for sz in (-1, 1):
    B.cyl(ZINC, (-hw, yb - 0.05, sz * (hd - 0.05)), (hw, yb - 0.05, sz * (hd - 0.05)), 0.07, 12)
for x in (-1.5, 1.5):   # lucarnes sur le pan avant
    zc, yc = hd * 0.45, yb + rise * 0.55 - 0.2
    B.box(ENDUIT, x, yc, zc, 1.1, 1.3, 1.2)
    B.box(ZINC, x, yc + 0.75, zc, 1.3, 0.08, 1.4, rx=0.0)
    B.window(CHASSIS, VERRE, x, yc - 0.05, zc + 0.6, 0.6, 0.85, mullion=True, depth=0.06)
for (x, z) in ((-2.6, -1.0), (2.6, -1.0)):
    B.box(PIERRE, x, yb + rise * 0.6, z, 0.7, 2.6, 0.9)
    B.box(PIERRE, x, yb + rise * 0.6 + 1.32, z, 0.85, 0.12, 1.05)
# ================================================================ dedans
B.box(PARQUET, 0, 0.03, 0, W - 2 * T - 0.02, 0.06, D - 2 * T - 0.02)
B.box(ENDUIT_INT, 0, GF - 0.08, 0, W - 2 * T - 0.02, 0.16, D - 2 * T - 0.02)
for (x, z, w, d) in [(0, -D / 2 + T + 0.02, W - 2 * T - 0.06, 0.03), (-W / 2 + T + 0.02, 0, 0.03, D - 2 * T - 0.06), (W / 2 - T - 0.02, 0, 0.03, D - 2 * T - 0.06)]:
    B.box(BOIS, x, 0.5, z, w, 1.0, d)
    B.box(ENDUIT_INT, x, GF - 0.25, z, w, 0.12, d + 0.04)                          # corniche moulurée
B.cyl(FER, (0, GF - 0.16, 0.3), (0, 2.7, 0.3), 0.008, 6)
B.cyl(ABAT, (0, 2.7, 0.3), (0, 2.5, 0.3), 0.25, 24, r2=0.08)
# grande table, chaises, bibliothèque, tableau de liège
B.box(BOIS, 0, 0.83, -0.45, 3.0, 0.06, 1.3)
for (x, z) in [(-1.4, -1.0), (1.4, -1.0), (-1.4, 0.1), (1.4, 0.1)]:
    B.box(FER, x, 0.4, z, 0.06, 0.8, 0.06)
for (x, z) in [(-1.9, -0.45), (0.3, -1.6)]:
    B.box(BOIS, x, 0.46, z, 0.45, 0.05, 0.45); B.box(BOIS, x, 0.72, z - 0.2, 0.45, 0.5, 0.05)
    for (a, b2) in [(-0.19, -0.19), (0.19, -0.19), (-0.19, 0.19), (0.19, 0.19)]:
        B.box(FER, x + a, 0.22, z + b2, 0.03, 0.44, 0.03)
B.box(LIEGE, 0, 1.9, -D / 2 + T + 0.03, 2.4, 1.4, 0.04)
B.box(BOIS, -W / 2 + T + 0.9, 1.0, -D / 2 + T + 0.22, 1.4, 2.0, 0.4)
for s in range(4):
    for k in range(9):
        B.box([VOLETS, LIEGE, NOIR][k % 3], -W / 2 + T + 0.36 + k * 0.13, 0.32 + s * 0.48, -D / 2 + T + 0.12, 0.06, 0.3, 0.24)
# ordinateur d'Akhilleus : pied d'écran et clavier (l'écran est posé par le moteur), pupitre des téléphones
B.box(NOIR, -0.6, 0.87, -0.78, 0.2, 0.02, 0.16); B.box(NOIR, -0.6, 0.97, -0.8, 0.05, 0.22, 0.04)
B.box(NOIR, -0.6, 0.87, -0.35, 0.46, 0.02, 0.15)
B.box(NOIR, 0.68, 0.885, 0.04, 0.8, 0.05, 0.13)
# bureau d'ALHPI contre le mur est, sa chaise ; le portable et le téléphone sont posés par le moteur
dx = 2.95
B.box(BOIS, dx, 0.74, 0.8, 0.75, 0.04, 1.6)
for (a, z) in [(-0.3, 0.1), (0.3, 0.1), (-0.3, 1.5), (0.3, 1.5)]:
    B.box(FER, dx + a, 0.36, z, 0.04, 0.72, 0.04)
B.box(BOIS, dx - 0.65, 0.46, 0.9, 0.45, 0.05, 0.45); B.box(BOIS, dx - 0.87, 0.72, 0.9, 0.05, 0.5, 0.45)
B.box(NOIR, dx + 0.02, 0.769, 0.95, 0.24, 0.018, 0.36)
B.box(NOIR, dx - 0.02, 0.775, 0.6, 0.06, 0.03, 0.05)

finish(B, A.sortie, ao_size=1024, samples=48, bake=not A.sans_cuisson)

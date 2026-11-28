"""
Maison sport-santé (Le Coucou), pavillon moderne au bord de l'avenue des Sports.

    blender -b --factory-startup -P tools/quartier/sport_sante.py -- --sortie /tmp/sport_src.glb

Cotes du moteur (layout.ts : 6,8 × 6,2 m, façade sur l'avenue ; keys.ts) :
  baie vitrée     x de -3,0 à 1,5        porte vitrée  x de 1,95 à 3,05 (la caméra entre par là)
  tapis           x = -2,4, -0,8, 0,8, 2,4 ; z = -0,3 (les adhérents et leurs téléphones sont dans le moteur)
  horloge à coucou contre le mur du fond, x = 2,3 (dans le moteur)
Le côté x = -3,4 donne sur la rue du Four : il est vu en arrivant, il a sa fenêtre en bandeau.
Aucune texture : matières `surface:*` substituées par la bibliothèque de la ville.
"""
import argparse
import math
import sys

sys.path.insert(0, __import__('os').path.dirname(__file__))
from commun import Builder, finish, plain, reset, surface  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser(); ap.add_argument('--sortie', required=True); ap.add_argument('--sans-cuisson', action='store_true')
A = ap.parse_args(argv)
reset()

W, D, T, H = 6.8, 6.2, 0.3, 4.2
ZF = D / 2 - T / 2
B = Builder('sport_sante')

BARDAGE = surface('wood', '#c9a27a')
ENDUIT = surface('plaster', '#eef0ec')
ENDUIT_INT = surface('plaster', '#f6f6f2')
BETON = surface('concrete', '#cfcac2')
PARQUET = surface('wood', '#e2c9a2')
ALU = plain('aluminium', '#3a4044', 0.35, 0.8)
VERRE = plain('verre', '#cfe0ea', 0.04, 0.0, alpha=0.16)
VERT = plain('vert_sport_sante', '#2f5d50', 0.5)
BLANC = plain('lettres_blanches', '#f4f6f4', 0.5)
MIROIR = plain('miroir', '#d8e4ea', 0.03, 1.0)
PANNEAU = plain('panneau_solaire', '#1a2433', 0.15, 0.4)
LED = plain('dalle_led', '#f6f8ff', 0.3, emit='#f2f5ff', strength=3.0)
CAOUT = [plain('tapis_bleu', '#3d6b7a', 0.9), plain('tapis_vert', '#7ed3a8', 0.9)]
BALLON = [plain('ballon_rouge', '#c0392b', 0.4), plain('ballon_bleu', '#2f6db0', 0.4), plain('ballon_gris', '#8a9096', 0.4)]
FONTE = plain('halteres', '#222528', 0.4, 0.8)

# ================================================================ murs
GLAZ = (-3.0, 1.5, 0.4, 3.3)
DOOR = (1.95, 3.05, 0.0, 2.6)
B.wall(ENDUIT, W, H, T, 0, ZF, [list(GLAZ), list(DOOR)], plinth=BETON, plinth_h=0.45)
B.box(ENDUIT, 0, H / 2, -D / 2 + T / 2, W, H, T)
RIBBON = (-1.8, 1.8, 2.1, 3.1)   # fenêtre en bandeau, côté rue du Four
B.wall(ENDUIT, D - 2 * T, H, T, 0, -W / 2 + T / 2, [list(RIBBON)], axis='z')
B.box(ENDUIT, W / 2 - T / 2, H / 2, 0, T, H, D - 2 * T)
# bardage bois à lames verticales sur les deux côtés (en saillie, jamais dans le plan du mur)
for sx in (-1, 1):
    x = sx * (W / 2 + 0.03)
    z = -D / 2 + 0.06
    while z < D / 2 - 0.06:
        in_ribbon = sx < 0 and RIBBON[0] < z < RIBBON[1]
        if in_ribbon:
            B.box(BARDAGE, x, 0.45 + (RIBBON[2] - 0.45) / 2, z, 0.04, RIBBON[2] - 0.45, 0.11)
            B.box(BARDAGE, x, RIBBON[3] + (H - RIBBON[3]) / 2, z, 0.04, H - RIBBON[3], 0.11)
        else:
            B.box(BARDAGE, x, 0.45 + (H - 0.45) / 2, z, 0.04, H - 0.45, 0.11)
        z += 0.135
    B.box(BETON, sx * (W / 2 + 0.02), 0.22, 0, 0.06, 0.45, D)
# fenêtre en bandeau : châssis aluminium et vitrage
B.window(ALU, VERRE, -W / 2 - 0.05, (RIBBON[2] + RIBBON[3]) / 2, (RIBBON[0] + RIBBON[1]) / 2, RIBBON[1] - RIBBON[0], RIBBON[3] - RIBBON[2], axis='z', side=-1, mullion=True, depth=0.1)
# ================================================================ baie vitrée et porte
gx0, gx1, gy0, gy1 = GLAZ
B.box(VERRE, (gx0 + gx1) / 2, (gy0 + gy1) / 2, D / 2 - 0.16, gx1 - gx0 - 0.05, gy1 - gy0 - 0.05, 0.012)
for k in range(4):
    x = gx0 + k * (gx1 - gx0) / 3
    B.box(ALU, x, (gy0 + gy1) / 2, D / 2 - 0.14, 0.07, gy1 - gy0, 0.1)
for y in (gy0, gy1, gy0 + 0.9):
    B.box(ALU, (gx0 + gx1) / 2, y, D / 2 - 0.14, gx1 - gx0, 0.07, 0.1)
dx0, dx1, _, dy1 = DOOR
for x in (dx0, dx1):
    B.box(ALU, x, dy1 / 2, D / 2 - 0.14, 0.07, dy1, 0.1)
B.box(ALU, (dx0 + dx1) / 2, dy1, D / 2 - 0.14, dx1 - dx0, 0.07, 0.1)
B.box(VERRE, dx0 - 0.5, 1.3, D / 2 - 0.26, dx1 - dx0 - 0.1, 2.5, 0.012)      # porte coulissante, ouverte
B.box(ALU, dx0 - 0.5, 1.3, D / 2 - 0.26, 0.04, 2.5, 0.06)
# auvent au-dessus de la porte, bandeau d'acrotère vert et lettres
B.box(ALU, (dx0 + dx1) / 2, 2.85, D / 2 + 0.6, 1.8, 0.08, 1.2)
B.box(VERT, 0, H + 0.05, D / 2 + 0.06, W + 0.14, 0.7, 0.12)
B.text(BLANC, 'MAISON SPORT-SANTÉ', 0.3, -0.3, H + 0.05, D / 2 + 0.13, depth=0.02)
# ================================================================ toit : dalle, acrotère, panneaux solaires, lanterneau
B.box(BETON, 0, H + 0.12, 0, W + 0.12, 0.24, D + 0.12)
for (x, z, w, d) in [(0, -D / 2 - 0.03, W + 0.2, 0.08), (-W / 2 - 0.03, 0, 0.08, D + 0.2), (W / 2 + 0.03, 0, 0.08, D + 0.2)]:
    B.box(ALU, x, H + 0.42, z, w, 0.12, d)
for i in range(3):
    for j in range(2):
        B.box(PANNEAU, -1.9 + i * 1.3, H + 0.55, -1.6 + j * 1.25, 1.1, 0.04, 1.0, rx=0.3)
        B.box(ALU, -1.9 + i * 1.3, H + 0.38, -1.6 + j * 1.25 - 0.3, 0.05, 0.3, 0.05)
B.box(ALU, 1.6, H + 0.4, 0.8, 1.2, 0.25, 1.2)
B.box(VERRE, 1.6, H + 0.54, 0.8, 1.1, 0.02, 1.1)
# ================================================================ dedans
B.box(PARQUET, 0, 0.03, 0, W - 2 * T - 0.02, 0.06, D - 2 * T - 0.02)
B.box(ENDUIT_INT, 0, H - 0.08, 0, W - 2 * T - 0.02, 0.12, D - 2 * T - 0.02)
for (x, z) in [(-1.7, -1.4), (1.7, -1.4), (-1.7, 1.2), (1.7, 1.2)]:
    B.box(LED, x, H - 0.15, z, 1.2, 0.03, 0.6)
for i in range(4):   # tapis, aux places du moteur
    B.box(CAOUT[i % 2], -2.4 + i * 1.6, 0.08, -0.3, 1.1, 0.04, 2.4)
B.box(MIROIR, -1.2, 1.5, -D / 2 + T + 0.02, 4.2, 1.8, 0.02)
B.box(ALU, -1.2, 0.58, -D / 2 + T + 0.03, 4.3, 0.04, 0.04)
# espalier contre le mur nord (x = +3,1)
for k in range(9):
    B.cyl(PARQUET, (W / 2 - T - 0.08, 0.25 + k * 0.28, -1.6), (W / 2 - T - 0.08, 0.25 + k * 0.28, 0.2), 0.02, 8)
for z in (-1.6, 0.2):
    B.box(PARQUET, W / 2 - T - 0.08, 1.3, z, 0.06, 2.6, 0.08)
# ballons et haltères
import bmesh, bpy  # noqa: E402
from commun import P  # noqa: E402
for k, (x, z) in enumerate([(-2.6, 2.3), (-2.0, 2.45), (-1.4, 2.3)]):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=0.32)
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(x, 0.38, z))
    B._add(bm, BALLON[k])
B.box(FONTE, 2.6, 0.45, 2.4, 0.9, 0.06, 0.35)
for k in range(5):
    B.cyl(FONTE, (2.25 + k * 0.18, 0.55, 2.3), (2.25 + k * 0.18, 0.55, 2.5), 0.05, 12)

finish(B, A.sortie, ao_size=1024, samples=48, bake=not A.sans_cuisson)

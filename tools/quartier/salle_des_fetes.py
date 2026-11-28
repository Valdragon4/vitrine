"""
Salle des fêtes du village, où passe l'Ecran Vagabond : foyer d'accueil et grande salle voûtée.

    blender -b --factory-startup -P tools/quartier/salle_des_fetes.py -- --sortie /tmp/salle_src.glb

Cotes du moteur (layout.ts : 12 × 7 m, façade au nord ; keys.ts, path.ts) :
  foyer         x de -6 à -1,8, plafond à 3,8 m ; porte vitrée x de -5,1 à -3,3
  cloison       x = -1,8, passage z de -0,8 à 0,8 (2,4 m de haut)
  grande salle  x de -1,8 à 6, murs de 5,5 m, voûte ; sortie de secours x de -1,5 à -0,4
  télévision    contre le mur est, face intérieure x = -5,75 (le moteur la pose)
  écran         contre le mur ouest, face intérieure x = 5,75 (le moteur projette le film)
Ce qui vit reste dans le moteur : télé, film, faisceau, affiches, public, chaises.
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

W, D, T = 12.0, 7.0, 0.3
ZF = D / 2 - T / 2
XP = -1.8                  # cloison foyer / salle
HL, HH = 3.8, 5.5          # hauteurs foyer, salle
B = Builder('salle_des_fetes')

ENDUIT = surface('plaster', '#efe2c6')
ENDUIT_INT = surface('plaster', '#f3e6d0')
BRIQUE = surface('brick', '#ffffff')
PIERRE = surface('stone', '#ffffff')
ZINC = surface('zinc', '#c9ced2')
PARQUET = surface('wood', '#c79a6a')
BOIS_SOMBRE = surface('wood', '#6e4a32')
BETON = surface('concrete', '#d8d4cc')
CARRELAGE = surface('stone', '#e9e3d6')
VOLETS = plain('volets_peints', '#2f5a4a', 0.55)
VERRE = plain('verre', '#cfe0ea', 0.04, 0.0, alpha=0.18)
METAL = plain('metal_noir', '#1d2022', 0.4, 0.8)
LAITON = plain('laiton', '#b8923a', 0.3, 1.0)
VELOURS = plain('velours_rouge', '#6e1218', 0.9)
TAPIS = plain('tapis_rouge', '#7a1c22', 0.95)
CORDON = plain('cordon', '#8a1a20', 0.6)
ABAT = plain('abat_jour', '#f1e6cf', 0.6, emit='#ffd9a0', strength=2.5)
BANNIERE = plain('banniere', '#8a2a1f', 0.8)
CREME = plain('lettres_creme', '#f6ecd8', 0.6)
NOIR = plain('cadre_noir', '#141516', 0.5)

# ================================================================ foyer (brique dehors, enduit et lambris dedans)
fx0, fx1 = -W / 2, XP
fw, fc = fx1 - fx0, (fx0 + fx1) / 2
DOOR = (-5.1, -3.3, 0.0, 2.7)
B.wall(BRIQUE, fw, HL, T, fc, ZF, [list(DOOR)], plinth=PIERRE, plinth_h=0.5)
B.box(BRIQUE, fc, HL / 2, -D / 2 + T / 2, fw, HL, T)
B.box(BRIQUE, fx0 + T / 2, HL / 2, 0, T, HL, D - 2 * T)   # entre les deux façades : aucune face confondue
# corniche et fronton de pierre au-dessus de l'entrée, gravé
B.box(PIERRE, fc, HL + 0.15, 0, fw + 0.3, 0.3, D + 0.3)
B.box(PIERRE, fc, HL + 0.55, D / 2 + 0.02, fw + 0.2, 0.8, 0.34)
B.text(PIERRE, 'SALLE DES FÊTES', 0.36, fc, HL + 0.55, D / 2 + 0.2, depth=0.03)
B.box(ZINC, fc, HL + 0.32, -0.1, fw - 0.1, 0.06, D - 0.4)
# porte vitrée à deux battants (ouverte vers l'intérieur), encadrement de pierre
for x in (DOOR[0] - 0.12, DOOR[1] + 0.12):
    B.box(PIERRE, x, DOOR[3] / 2, D / 2 + 0.02, 0.24, DOOR[3] + 0.1, 0.36)
B.box(PIERRE, (DOOR[0] + DOOR[1]) / 2, DOOR[3] + 0.12, D / 2 + 0.02, DOOR[1] - DOOR[0] + 0.48, 0.24, 0.36)
for hx, sgn in ((DOOR[0], 1), (DOOR[1], -1)):
    lw = (DOOR[1] - DOOR[0]) / 2 - 0.02; ry = sgn * 1.3
    cx, cz = hx + sgn * (lw / 2) * math.cos(ry), ZF - 0.1 - sgn * (lw / 2) * math.sin(ry)
    B.box(METAL, cx, DOOR[3] / 2, cz, lw, DOOR[3] - 0.05, 0.05, ry)
    B.box(VERRE, cx, DOOR[3] / 2 + 0.1, cz, lw - 0.12, DOOR[3] - 0.4, 0.06, ry)
# marquise vitrée sur consoles
B.box(METAL, (DOOR[0] + DOOR[1]) / 2, 3.05, D / 2 + 0.75, 3.0, 0.08, 1.5, rx=-0.1)
B.box(VERRE, (DOOR[0] + DOOR[1]) / 2, 3.12, D / 2 + 0.75, 2.9, 0.02, 1.4, rx=-0.1)
for x in (DOOR[0] - 0.2, DOOR[1] + 0.2):
    B.box(METAL, x, 2.85, D / 2 + 0.55, 0.05, 0.05, 1.1, rx=0.6)
# vitrine d'affichage à droite de la porte (l'affiche est posée par le moteur)
B.box(NOIR, -2.5, 1.55, D / 2 + 0.05, 0.86, 1.18, 0.08)
B.box(VERRE, -2.5, 1.55, D / 2 + 0.1, 0.76, 1.06, 0.01)
# dedans : carrelage, lambris, enduit, plafond, suspensions, billetterie, cordons, tapis
B.box(CARRELAGE, fc + T / 2, 0.03, 0, fw - T - 0.02, 0.06, D - 2 * T - 0.02)
B.box(ENDUIT_INT, fc + T / 2, HL - 0.06, 0, fw - T - 0.02, 0.12, D - 2 * T - 0.02)   # plafond, entre les murs (aucune face confondue)
for (x, z, w, d) in [(fc, -D / 2 + T + 0.02, fw - 2 * T, 0.03), (fx0 + T + 0.02, 0, 0.03, D - 2 * T)]:
    B.box(ENDUIT_INT, x, HL / 2, z, w if w > 0.05 else 0.03, HL - 0.1, d)            # enduit intérieur sur la brique
    B.box(BOIS_SOMBRE, x, 0.55, z, (w if w > 0.05 else 0.04) + (0.02 if w > 0.05 else 0), 1.1, d + 0.02)
# façade : enduit et lambris percés à la porte (pleins, ils la bouchaient de l'intérieur et la
# caméra, qui entre par là, les traversait)
zi = D / 2 - T - 0.02
for (a, b) in ((fx0 + T, DOOR[0]), (DOOR[1], fx1 - T)):
    B.box(ENDUIT_INT, (a + b) / 2, HL / 2, zi, b - a, HL - 0.1, 0.03)
    B.box(BOIS_SOMBRE, (a + b) / 2, 0.55, zi, b - a, 1.1, 0.05)
B.box(ENDUIT_INT, (DOOR[0] + DOOR[1]) / 2, (DOOR[3] + HL - 0.05) / 2, zi, DOOR[1] - DOOR[0], HL - 0.05 - DOOR[3], 0.03)
B.box(TAPIS, -3.3, 0.065, 0.6, 3.2, 0.01, 1.2)
for x in (-4.3, -3.3, -2.3):
    B.cyl(LAITON, (x, 0.06, 1.35), (x, 1.0, 1.35), 0.025, 10)
    B.cyl(LAITON, (x, 0.04, 1.35), (x, 0.08, 1.35), 0.14, 16)
for (a, b) in ((-4.3, -3.3), (-3.3, -2.3)):
    for k in range(6):
        t0, t1 = k / 6, (k + 1) / 6
        y0 = 0.95 - 0.12 * math.sin(t0 * math.pi); y1 = 0.95 - 0.12 * math.sin(t1 * math.pi)
        B.cyl(CORDON, (a + (b - a) * t0, y0, 1.35), (a + (b - a) * t1, y1, 1.35), 0.02, 8)
# billetterie au fond
B.box(BOIS_SOMBRE, -4.6, 0.55, -2.55, 2.0, 1.1, 0.7)
B.box(PIERRE, -4.6, 1.13, -2.55, 2.1, 0.06, 0.8)
B.box(NOIR, -4.6, 1.55, -3.0, 1.4, 0.5, 0.04)
B.text(CREME, 'BILLETTERIE', 0.13, -4.6, 1.55, -2.97)
for x in (-5.0, -3.6):
    B.cyl(METAL, (x, HL - 0.1, -0.5), (x, 2.9, -0.5), 0.008, 6)
    B.cyl(ABAT, (x, 2.9, -0.5), (x, 2.7, -0.5), 0.2, 20, r2=0.06)
# cadres d'affiches au mur ouest et au fond (les affiches sont posées par le moteur)
for (x, z, ry) in [(-5.68, 1.6, math.pi / 2), (-5.68, 2.6, math.pi / 2), (-2.9, -3.14, 0.0), (-2.2, -3.14, 0.0)]:
    if ry:
        B.box(NOIR, x, 1.75, z, 0.04, 1.12, 0.82)
    else:
        B.box(NOIR, x, 1.75, z, 0.62, 0.9, 0.04)
# double porte vers la salle, encadrement et plaque « Salle »
for z in (-0.95, 0.95):
    B.box(BOIS_SOMBRE, XP - 0.17, 1.25, z, 0.08, 2.5, 0.15)
B.box(BOIS_SOMBRE, XP - 0.17, 2.48, 0, 0.08, 0.14, 2.0)
B.box(NOIR, XP - 0.17, 2.82, 0, 0.04, 0.32, 1.0)
B.text(CREME, 'SALLE', 0.18, XP - 0.2, 2.82, 0, ry=-math.pi / 2)

# ================================================================ grande salle (enduit, chaînages, volets clos, voûte)
hx0, hx1 = XP, W / 2
hw, hc = hx1 - hx0, (hx0 + hx1) / 2
EXIT = (-1.5, -0.4, 0.0, 2.3)
WINS = [(0.9, 2.0, 4.3), (2.9, 2.0, 4.3), (4.9, 2.0, 4.3)]
B.wall(ENDUIT, hw, HH, T, hc, ZF, [list(EXIT)] + [[x - 0.45, x + 0.45, y0, y1] for (x, y0, y1) in WINS], plinth=PIERRE, plinth_h=0.6)
B.wall(ENDUIT, hw, HH, T, hc, -D / 2 + T / 2, [[x - 0.45, x + 0.45, y0, y1] for (x, y0, y1) in WINS], plinth=PIERRE, plinth_h=0.6)
B.box(ENDUIT, hx1 - T / 2, HH / 2, 0, T, HH, D - 2 * T)
B.wall(ENDUIT, D - 2 * T, HH + 0.1, T, 0, XP, [[-0.8, 0.8, 0, 2.4]], axis='z')       # cloison, jusque sous la voûte
# chaînages d'angle : en saillie de 3 cm sur la façade (jamais dans le plan du mur)
for sx, sgn in ((hx0 + 0.25, 1), (hx1 - 0.25, -1)):
    for sz in (-1, 1):
        for k in range(8):
            long_ = k % 2 == 0
            B.box(PIERRE, sx + sgn * (0.06 if long_ else 0.0), 0.35 + k * 0.66, sz * (D / 2 + 0.03), 0.62 if long_ else 0.5, 0.6, 0.06)
# fenêtres hautes aux volets clos (une séance : la salle est noire), encadrements de pierre
for zf, side in ((D / 2, 1), (-D / 2, -1)):
    for (x, y0, y1) in WINS:
        yc, h = (y0 + y1) / 2, y1 - y0
        B.box(VERRE, x, yc, zf - side * 0.15, 0.84, h - 0.04, 0.012)
        for k in (-1, 1):   # volets clos, plus larges que la baie : pas un rai de jour
            B.box(VOLETS, x + k * 0.255, yc, zf + side * 0.05, 0.51, h + 0.12, 0.04)
            for j in range(1, 5):
                B.box(METAL, x + k * 0.255, y0 + j * h / 5, zf + side * 0.08, 0.46, 0.025, 0.012)
        B.box(PIERRE, x, y1 + 0.1, zf + side * 0.02, 1.25, 0.2, 0.08)
        B.box(PIERRE, x, y0 - 0.06, zf + side * 0.06, 1.15, 0.1, 0.24)
# sortie de secours (battant ouvert vers la rue) et son imposte
B.box(PIERRE, (EXIT[0] + EXIT[1]) / 2, EXIT[3] + 0.1, D / 2 + 0.02, EXIT[1] - EXIT[0] + 0.3, 0.2, 0.34)
lw = EXIT[1] - EXIT[0] - 0.04; ry = 1.35
cx, cz = EXIT[1] - (lw / 2) * math.cos(ry), ZF + 0.1 + (lw / 2) * math.sin(ry)
B.box(VOLETS, cx, EXIT[3] / 2, cz, lw, EXIT[3] - 0.05, 0.06, ry)
B.box(METAL, cx, 1.0, cz, lw - 0.2, 0.05, 0.08, ry)
# bannière de l'Ecran Vagabond sous la corniche (graphie de l'association, sans accent)
B.box(BANNIERE, 3.1, 4.88, D / 2 + 0.03, 4.9, 0.62, 0.02)
B.text(CREME, 'ECRAN VAGABOND · CE SOIR 20 H 30', 0.2, 3.1, 4.88, D / 2 + 0.05)
# corniche et voûte de zinc : les murs montent dans la voûte, rien ne laisse passer le jour
B.box(PIERRE, hc, HH, 0, hw + 0.3, 0.24, D + 0.3)
R = (D + 0.6) / 2
seg = 16
for k in range(seg):
    a0, a1 = math.pi * k / seg, math.pi * (k + 1) / seg
    z0, y0 = R * math.cos(a0), HH + 0.1 + 0.45 * R * math.sin(a0)
    z1, y1 = R * math.cos(a1), HH + 0.1 + 0.45 * R * math.sin(a1)
    B.prism(ZINC, [(z0, y0 - 0.12), (z1, y1 - 0.12), (z1, y1), (z0, y0)], hw + 0.4, hc, axis='x')
    if k % 2 == 0:
        B.prism(ZINC, [(z0, y0), (z1, y1), (z1, y1 + 0.03), (z0, y0 + 0.03)], 0.05, hc - hw / 4, axis='x')
        B.prism(ZINC, [(z0, y0), (z1, y1), (z1, y1 + 0.03), (z0, y0 + 0.03)], 0.05, hc + hw / 4, axis='x')
for xg in (hx0 - 0.05, hx1 + 0.05):    # pignons de la voûte
    pts = [(R * math.cos(math.pi * k / seg), HH + 0.1 + 0.45 * R * math.sin(math.pi * k / seg) - 0.1) for k in range(seg + 1)]
    B.prism(ENDUIT, [(D / 2, HH - 0.1)] + pts[1:-1] + [(-D / 2, HH - 0.1)], 0.3, xg, axis='x')
# dedans : parquet, lambris, plafond, scène et rideaux, appliques, cadre de l'écran
B.box(PARQUET, hc, 0.03, 0, hw - 2 * T - 0.02, 0.06, D - 2 * T - 0.02)
B.box(ENDUIT_INT, hc + 0.02, HH - 0.15, 0, hw - T - 0.06, 0.14, D - 2 * T - 0.02)
for k in range(5):
    B.box(BOIS_SOMBRE, hx0 + 0.9 + k * 1.6, HH - 0.32, 0, 0.18, 0.2, D - 2 * T)
for z in (-D / 2 + T + 0.02, D / 2 - T - 0.02):
    B.box(BOIS_SOMBRE, hc, 0.6, z, hw - 2 * T, 1.2, 0.04)
    B.box(BOIS_SOMBRE, hc, 1.22, z, hw - 2 * T, 0.05, 0.07)
    for x in (0.0, 2.0, 4.0):
        B.box(LAITON, x, 3.0, z - math.copysign(0.05, z), 0.12, 0.2, 0.08)
        B.box(ABAT, x, 3.2, z - math.copysign(0.1, z), 0.22, 0.22, 0.12)
B.box(BOIS_SOMBRE, 5.27, 0.25, 0, 0.95, 0.5, D - 2 * T)
B.box(BOIS_SOMBRE, 4.77, 0.18, 0, 0.06, 0.36, D - 2 * T - 0.4)
for z in (-2.85, 2.85):
    for k in range(5):
        B.box(VELOURS, 5.35 + (k % 2) * 0.04, 3.0, z + (k - 2) * 0.11 * (1 if z > 0 else -1), 0.08, 5.0, 0.11)
B.box(VELOURS, 5.4, HH - 0.55, 0, 0.12, 0.7, D - 2 * T)
B.box(NOIR, 5.69, 2.45, 0, 0.02, 2.95, 5.05)    # cadre de l'écran, devant le mur (face intérieure x = 5,7)
B.box(NOIR, -5.69, 1.95, -0.6, 0.03, 0.75, 1.26)   # cadre de la télévision, devant le mur est
# pied du projecteur (le projecteur et son faisceau sont dans le moteur)
B.box(NOIR, -1.25, 0.65, 1.4, 0.5, 1.3, 0.5)
B.box(NOIR, -1.25, 1.41, 1.4, 0.4, 0.22, 0.35)
B.cyl(METAL, (-1.04, 1.42, 1.4), (-0.98, 1.42, 1.4), 0.06, 16)

finish(B, A.sortie, ao_size=1024, samples=48, bake=not A.sans_cuisson)

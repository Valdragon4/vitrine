"""
Boulangerie du quartier, construite par script dans Blender puis exportée en glTF.

    blender -b --factory-startup -P tools/quartier/boulangerie.py -- \
        --textures ~/opt/dl/polyhaven/tex --sortie /tmp/boulangerie_src.glb

Puis compression (voir tools/quartier/README.md).

Les cotes sont celles du moteur (src/components/quartier/engine/layout.ts et
keys.ts) : 7,4 × 6,2 m au sol, rez-de-chaussée de 3,4 m, corniche à 6,4 m,
porte entre x = 1,3 et 2,7, vitrine entre x = -3,1 et 0,7, comptoir entre
x = -3,2 et 0,7. La caméra passe par cette porte et vient regarder la
tablette posée au bout du comptoir : ne pas déplacer l'un sans l'autre.

Repère : on écrit en coordonnées du moteur (x le long de la façade, y vers le
haut, z vers la rue) ; P() les convertit en coordonnées Blender (z vers le
haut), et l'export glTF (+Y en haut) les rend au moteur telles quelles.

Textures : Poly Haven, CC0 (voir public/quartier/CREDITS.md).
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--textures', required=True)
ap.add_argument('--sortie', required=True)
ap.add_argument('--ao', type=int, default=1024, help="taille de l'occlusion cuite")
ap.add_argument('--echantillons', type=int, default=64)
ap.add_argument('--sans-cuisson', action='store_true')
A = ap.parse_args(argv)
TEX = os.path.expanduser(A.textures)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'


def P(x, y, z):
    """Coordonnées du moteur (y en haut, z vers la rue) vers Blender (z en haut)."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- matériaux
MATS = {}


def pbr(name, tex_id, metres, tint=None, rough_mul=1.0, normal=1.0):
    """Matériau PBR Poly Haven (albédo, normale OpenGL, ARM) à l'échelle réelle `metres`."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / metres[0], 1 / metres[1], 1)
    nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])

    def img(kind, colour):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEX, f'{tex_id}_{kind}_2k.jpg'), check_existing=True)
        n.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
        return n

    diff = img('diff', True)
    if tint:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs['B'].default_value = (*tint, 1)
        nt.links.new(diff.outputs['Color'], mix.inputs['A'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(diff.outputs['Color'], bsdf.inputs['Base Color'])
    arm = img('arm', False)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(arm.outputs['Color'], sep.inputs['Color'])
    if rough_mul != 1.0:
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = rough_mul
        nt.links.new(sep.outputs['Green'], mul.inputs[0]); nt.links.new(mul.outputs[0], bsdf.inputs['Roughness'])
    else:
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    nor = img('nor', False)
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal
    nt.links.new(nor.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    MATS[name] = m
    return m


def plain(name, colour, rough=0.5, metal=0.0, alpha=1.0, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    MATS[name] = m
    return m


def srgb(h):
    """'#rrggbb' vers RVB linéaire."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def shared(name, hexa):
    """Matière photographique partagée de la ville (`surface:<nom>:<teinte>`), sans texture embarquée :
    le moteur lui substitue la bibliothèque PBR de toute la ville (voir commun.py)."""
    key = f'surface:{name}:{hexa}'
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(key); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(hexa), 1)
    b.inputs['Roughness'].default_value = 0.85
    MATS[key] = m
    return m


facade = shared('plaster', '#f3e6cc')
interieur = shared('plaster', '#fbf3e3')
pierre = shared('stone', '#ece3d3')
tuiles = shared('tiles', '#ffffff')
bois_peint = shared('wood', '#7a2c22')
carrelage = pbr('carrelage', 'floor_tiles_06', (3.0, 3.0))   # seule texture propre : la bibliothèque n'a pas de carreaux
bois = shared('wood', '#8a5a3a')
volets = shared('wood', '#6f8fa3')
zinc = plain('zinc', srgb('#8a9095'), rough=0.35, metal=1.0)
fer = plain('fer_forge', srgb('#1c1f22'), rough=0.45, metal=0.8)
laiton = plain('laiton', srgb('#c9a24a'), rough=0.25, metal=1.0)
vitre = plain('vitre', srgb('#cfe0ea'), rough=0.03, metal=0.0, alpha=0.12)
marbre = plain('marbre', srgb('#ece8e1'), rough=0.18)
ardoise = plain('ardoise_tableau', srgb('#20241f'), rough=0.85)
platre = plain('plafond', srgb('#f4efe6'), rough=0.9)
ampoule = plain('ampoule', srgb('#fff2d6'), rough=0.3, emit=srgb('#ffd9a0'), emit_strength=14.0)
toile = None  # store rayé, créé plus bas (image générée)


# ---------------------------------------------------------------- géométrie
OBJS = []


def add_mesh(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    OBJS.append(ob)
    return ob


def box(name, mat, cx, cy, cz, w, h, d, ry=0.0):
    """Pavé centré en (cx, cy, cz) du moteur, w le long de x, h en hauteur, d le long de z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        x, y, z = v.co.x * w, v.co.z * h, -v.co.y * d   # cube Blender → repère moteur
        c, s = math.cos(ry), math.sin(ry)
        x, z = x * c + z * s, -x * s + z * c
        v.co = P(cx + x, cy + y, cz + z)
    return add_mesh(name, bm, mat)


def prism(name, mat, pts, depth, cz, axis='z'):
    """Prisme : polygone (x, y) du moteur extrudé sur `depth` autour de z = cz (ou x = cz si axis='x')."""
    bm = bmesh.new()
    vs = []
    for (a, b) in pts:
        if axis == 'z':
            vs.append(bm.verts.new(P(a, b, cz - depth / 2)))
        else:
            vs.append(bm.verts.new(P(cz - depth / 2, b, a)))
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    vec = P(0, 0, depth) if axis == 'z' else P(depth, 0, 0)
    bmesh.ops.translate(bm, verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)], vec=vec)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh(name, bm, mat)


def cyl(name, mat, a, b, r, seg=16):
    """Cylindre entre deux points du moteur."""
    pa, pb = P(*a), P(*b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=(pb - pa).length)
    d = (pb - pa).normalized()
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(pa + pb) / 2)
    return add_mesh(name, bm, mat)


def pieces(w, h, holes):
    """Mur percé d'ouvertures [x0, x1, y0, y1] → pavés pleins (cx, cy, largeur, hauteur)."""
    xs = sorted(set([-w / 2, w / 2] + [o[0] for o in holes] + [o[1] for o in holes]))
    out = []
    for a, b in zip(xs, xs[1:]):
        if b - a < 1e-3:
            continue
        mid = (a + b) / 2
        hs = sorted([o for o in holes if o[0] <= mid <= o[1]], key=lambda o: o[2])
        y = 0.0
        for o in hs:
            if o[2] > y + 1e-3:
                out.append((mid, (y + o[2]) / 2, b - a, o[2] - y))
            y = max(y, o[3])
        if y < h - 1e-3:
            out.append((mid, (y + h) / 2, b - a, h - y))
    return out


# ---------------------------------------------------------------- dimensions (identiques au moteur)
W, D, T, GF, H = 7.4, 6.2, 0.3, 3.4, 6.4
ZF = D / 2 - T / 2           # plan médian de la façade
DOOR = (1.3, 2.7, 0.0, 2.6)
SHOP = (-3.1, 0.7, 0.65, 2.85)
UP_WIN = [(-2.4, 0.95, 1.45), (0.0, 0.95, 1.45), (2.4, 0.95, 1.45)]  # x, largeur, hauteur ; centre à GF + 1,5

# ---------------------------------------------------------------- murs
# rez-de-chaussée : soubassement de pierre sous la vitrine, enduit ailleurs
for i, (x, y, pw, ph) in enumerate(pieces(W, GF, [list(DOOR), list(SHOP)])):
    top = y + ph / 2
    box(f'facade_rdc_{i}', pierre if top <= 0.7 else facade, x, y, ZF, pw, ph, T)
up_holes = [[x - w / 2, x + w / 2, GF + 1.5 - h / 2 - GF, GF + 1.5 + h / 2 - GF] for (x, w, h) in UP_WIN]
for i, (x, y, pw, ph) in enumerate(pieces(W, H - GF, up_holes)):
    box(f'facade_etage_{i}', facade, x, GF + y, ZF, pw, ph, T)
box('mur_fond', facade, 0, H / 2, -D / 2 + T / 2, W, H, T)
box('mur_ouest', facade, -W / 2 + T / 2, H / 2, 0, T, H, D - 2 * T)
box('mur_est', facade, W / 2 - T / 2, H / 2, 0, T, H, D - 2 * T)
# chaînages d'angle en pierre, légèrement en saillie
for sx in (-1, 1):
    for k in range(9):
        y0 = 0.35 + k * 0.68
        long = k % 2 == 0
        box(f'chainage_{sx}_{k}', pierre, sx * (W / 2 - (0.22 if long else 0.16)), y0, D / 2 + 0.02, 0.44 if long else 0.32, 0.6, 0.08)
# doublage intérieur du rez-de-chaussée (l'enduit clair de la boutique)
box('doublage_fond', interieur, 0, GF / 2, -D / 2 + T + 0.01, W - 2 * T, GF, 0.02)
box('doublage_ouest', interieur, -W / 2 + T + 0.01, GF / 2, 0, 0.02, GF, D - 2 * T)
box('doublage_est', interieur, W / 2 - T - 0.01, GF / 2, 0, 0.02, GF, D - 2 * T)
box('plancher_etage', platre, 0, GF - 0.1, 0, W - 2 * T, 0.2, D - 2 * T)
for k in range(5):
    box(f'solive_{k}', bois, -2.8 + k * 1.4, GF - 0.28, 0, 0.16, 0.18, D - 2 * T)
box('sol', carrelage, 0, 0.02, 0, W - 2 * T, 0.04, D - 2 * T)
box('seuil', pierre, 2.0, 0.04, D / 2 - 0.05, 1.5, 0.08, 0.45)

# ---------------------------------------------------------------- modénature
box('bandeau', pierre, 0, GF + 0.06, D / 2 + 0.04, W + 0.12, 0.18, 0.1)
# corniche à ressauts
for k, (hh, dd) in enumerate([(0.12, 0.06), (0.1, 0.14), (0.16, 0.24)]):
    y = H - 0.05 + sum(x[0] for x in [(0.12, 0), (0.1, 0), (0.16, 0)][:k]) + hh / 2
    box(f'corniche_{k}', pierre, 0, y, 0, W + 2 * dd, hh, D + 2 * dd)
# appuis, encadrements et volets des fenêtres d'étage
for i, (x, w, h) in enumerate(UP_WIN):
    yc = GF + 1.5
    box(f'appui_{i}', pierre, x, yc - h / 2 - 0.05, D / 2 + 0.05, w + 0.3, 0.1, 0.3)
    box(f'linteau_{i}', pierre, x, yc + h / 2 + 0.08, D / 2 + 0.01, w + 0.24, 0.16, 0.06)
    # menuiserie à deux vantaux, en retrait dans l'embrasure
    zf = D / 2 - 0.12
    for (a, b, c, d2) in [(x, yc + h / 2 - 0.03, w, 0.06), (x, yc - h / 2 + 0.03, w, 0.06)]:
        box(f'traverse_{i}_{b:.2f}', platre, a, b, zf, c, d2, 0.06)
    for xx in (x - w / 2 + 0.03, x, x + w / 2 - 0.03):
        box(f'montant_{i}_{xx:.2f}', platre, xx, yc, zf, 0.05, h, 0.06)
    box(f'petit_bois_{i}', platre, x, yc + h * 0.18, zf, w, 0.03, 0.04)
    box(f'vitre_etage_{i}', vitre, x, yc, zf - 0.01, w - 0.06, h - 0.06, 0.01)
    # volets ouverts contre la façade, à lames
    for sgn in (-1, 1):
        cx = x + sgn * (w / 2 + w * 0.27)
        box(f'volet_{i}_{sgn}', volets, cx, yc, D / 2 + 0.03, w * 0.52, h + 0.06, 0.035)
        for k in range(1, 4):
            box(f'penture_{i}_{sgn}_{k}', fer, cx, yc - h / 2 + k * h / 4, D / 2 + 0.05, w * 0.48, 0.03, 0.01)
    # garde-corps en fer forgé
    box(f'gc_main_{i}', fer, x, yc - h / 2 + 0.95, D / 2 - 0.02, w, 0.03, 0.03)
    for k in range(9):
        box(f'gc_barreau_{i}_{k}', fer, x - w / 2 + 0.05 + k * (w - 0.1) / 8, yc - h / 2 + 0.5, D / 2 - 0.02, 0.015, 0.9, 0.015)

# ---------------------------------------------------------------- devanture
rouge = bois_peint
x0, x1, y0, y1 = SHOP
box('dev_pilastre_g', rouge, x0 - 0.12, 1.55, D / 2 + 0.06, 0.24, 3.1, 0.12)
box('dev_pilastre_m', rouge, (x1 + DOOR[0]) / 2, 1.55, D / 2 + 0.06, DOOR[0] - x1 + 0.1, 3.1, 0.12)
box('dev_pilastre_d', rouge, DOOR[1] + 0.12, 1.55, D / 2 + 0.06, 0.24, 3.1, 0.12)
box('dev_bandeau', rouge, (x0 + DOOR[1]) / 2, 3.08, D / 2 + 0.08, DOOR[1] - x0 + 0.5, 0.56, 0.12)
box('dev_corniche', rouge, (x0 + DOOR[1]) / 2, 3.39, D / 2 + 0.13, DOOR[1] - x0 + 0.62, 0.08, 0.2)
box('dev_allege', rouge, (x0 + x1) / 2, 0.36, D / 2 + 0.04, x1 - x0, 0.6, 0.06)
# vitrine : châssis et vitre en retrait
zf = D / 2 - 0.1
box('vit_haut', rouge, (x0 + x1) / 2, y1 - 0.04, zf, x1 - x0, 0.08, 0.08)
box('vit_bas', rouge, (x0 + x1) / 2, y0 + 0.04, zf, x1 - x0, 0.08, 0.1)
for xx in (x0 + 0.04, (x0 + x1) / 2, x1 - 0.04):
    box(f'vit_montant_{xx:.2f}', rouge, xx, (y0 + y1) / 2, zf, 0.08, y1 - y0, 0.08)
box('vitre_vitrine', vitre, (x0 + x1) / 2, (y0 + y1) / 2, zf - 0.02, x1 - x0 - 0.06, y1 - y0 - 0.06, 0.012)
# enseigne en lettres dorées sur le bandeau
bpy.ops.object.text_add()
txt = bpy.context.object
txt.data.body = 'BOULANGERIE'
txt.data.size = 0.36
txt.data.extrude = 0.012
txt.data.resolution_u = 3
txt.data.align_x = 'CENTER'; txt.data.align_y = 'CENTER'
txt.location = P((x0 + DOOR[1]) / 2, 3.08, D / 2 + 0.15)
txt.rotation_euler = (math.pi / 2, 0, 0)
bpy.ops.object.convert(target='MESH')
txt.name = 'enseigne'
txt.data.materials.clear(); txt.data.materials.append(laiton)
OBJS.append(txt)
# porte vitrée, ouverte vers l'intérieur (charnière en x = 2,7)
dx0, dx1 = DOOR[0], DOOR[1]
box('porte_dormant_g', rouge, dx0 + 0.04, 1.3, D / 2 - 0.12, 0.08, 2.6, 0.12)
box('porte_dormant_d', rouge, dx1 - 0.04, 1.3, D / 2 - 0.12, 0.08, 2.6, 0.12)
box('porte_imposte', rouge, (dx0 + dx1) / 2, 2.56, D / 2 - 0.12, dx1 - dx0, 0.08, 0.12)
ry = -1.45
lw, lh = 1.3, 2.48
hx, hz = dx1 - 0.08, D / 2 - 0.16
cx, cz = hx - (lw / 2) * math.cos(ry), hz + (lw / 2) * math.sin(ry)
box('porte_cadre_bas', rouge, cx, 0.45, cz, lw, 0.9, 0.05, ry)
box('porte_vitre', vitre, cx, 1.65, cz, lw - 0.16, 1.4, 0.01, ry)
for dy in (0.94, 2.4):
    box(f'porte_traverse_{dy}', rouge, cx, dy, cz, lw, 0.1, 0.05, ry)
for s in (-1, 1):
    ox, oz = s * (lw / 2 - 0.05) * math.cos(ry), -s * (lw / 2 - 0.05) * math.sin(ry)
    box(f'porte_montant_{s}', rouge, cx + ox, 1.24, cz + oz, 0.1, 2.48, 0.05, ry)
hx2, hz2 = cx - (lw / 2 - 0.12) * math.cos(ry), cz + (lw / 2 - 0.12) * math.sin(ry)
box('poignee', laiton, hx2, 1.05, hz2, 0.03, 0.25, 0.08, ry)

# ---------------------------------------------------------------- store rayé (image générée, pas de cuisson)
img = bpy.data.images.new('store_raye', 256, 16)
pix = []
for y in range(16):
    for x in range(256):
        band = (x // 32) % 2
        c = srgb('#f2ece0') if band else srgb('#9c3a2c')
        pix += [c[0], c[1], c[2], 1.0]
img.pixels = pix
img.file_format = 'PNG'
toile = bpy.data.materials.new('toile_store'); toile.use_nodes = True
tn = toile.node_tree
ti = tn.nodes.new('ShaderNodeTexImage'); ti.image = img
tuv = tn.nodes.new('ShaderNodeUVMap'); tuv.uv_map = 'UVMap'
tmap = tn.nodes.new('ShaderNodeMapping'); tmap.inputs['Scale'].default_value = (1 / 1.4, 1, 1)
tn.links.new(tuv.outputs['UV'], tmap.inputs['Vector']); tn.links.new(tmap.outputs['Vector'], ti.inputs['Vector'])
tn.links.new(ti.outputs['Color'], tn.nodes['Principled BSDF'].inputs['Base Color'])
tn.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.95
MATS['toile_store'] = toile
sw = x1 - x0 + 0.3
# toile inclinée (pavé mince basculé autour de x), puis lambrequin
sl = 1.35
ang = 0.42
cy, cz2 = 2.95 - math.sin(ang) * sl / 2, D / 2 + 0.12 + math.cos(ang) * sl / 2
b = box('store', toile, (x0 + x1) / 2, cy, cz2, sw, 0.02, sl)
b.rotation_euler = (0, 0, 0)
for v in b.data.vertices:
    co = v.co.copy()
    # rotation autour de l'axe x (moteur) passant par le centre du store
    ly, lz = co.z - cy, -co.y - cz2
    ny, nz = ly * math.cos(ang) - lz * math.sin(ang), ly * math.sin(ang) + lz * math.cos(ang)
    v.co.z, v.co.y = cy + ny, -(cz2 + nz)
fy, fz = 2.95 - math.sin(ang) * sl, D / 2 + 0.12 + math.cos(ang) * sl
box('lambrequin', toile, (x0 + x1) / 2, fy - 0.12, fz, sw, 0.24, 0.01)
for k in range(3):
    cyl(f'store_bras_{k}', fer, (x0 + 0.1 + k * (sw - 0.4) / 2, 2.95, D / 2 + 0.12), (x0 + 0.1 + k * (sw - 0.4) / 2, fy, fz), 0.012, 8)

# ---------------------------------------------------------------- toiture
RISE, OV = 2.6, 0.35
hw, hd = W / 2 + OV, D / 2 + OV
yb = H + 0.33
for side in (1, -1):
    pts = [(-hd * side, yb), (0, yb + RISE), (0, yb + RISE + 0.12), (-hd * side, yb + 0.12)]
    prism(f'pan_{side}', tuiles, [(z, y) for (z, y) in pts], 2 * hw, 0, axis='x')
for sx in (-1, 1):
    prism(f'pignon_{sx}', facade, [(-D / 2, H + 0.33), (D / 2, H + 0.33), (0, H + 0.33 + RISE * (D / 2) / hd)], T, sx * (W / 2 - T / 2), axis='x')
box('faitage', tuiles, 0, yb + RISE + 0.13, 0, 2 * hw, 0.16, 0.26)
for sz in (1, -1):
    cyl(f'gouttiere_{sz}', zinc, (-hw, yb - 0.05, sz * (hd - 0.05)), (hw, yb - 0.05, sz * (hd - 0.05)), 0.07, 12)
cyl('descente', zinc, (W / 2 + 0.12, yb - 0.05, hd - 0.05), (W / 2 + 0.12, 0.1, D / 2 + 0.08), 0.045, 10)
# souche de cheminée (la fumée du moteur part de x = 2,2, z = -1,2)
box('cheminee', pierre, 2.2, H + 1.9, -1.2, 0.75, 2.6, 0.95)
box('cheminee_couronne', pierre, 2.2, H + 3.25, -1.2, 0.9, 0.12, 1.1)
for k in (-1, 1):
    cyl(f'mitron_{k}', tuiles, (2.2 + k * 0.18, H + 3.3, -1.2), (2.2 + k * 0.18, H + 3.6, -1.2), 0.08, 10)

# ---------------------------------------------------------------- boutique
# comptoir (mêmes cotes que le moteur : la tablette est posée à son extrémité est)
box('comptoir', bois, -1.25, 0.5, 0.0, 3.9, 1.0, 0.75)
box('comptoir_plateau', marbre, -1.25, 1.025, 0.0, 4.0, 0.05, 0.85)
box('comptoir_plinthe', fer, -1.25, 0.05, 0.36, 3.9, 0.1, 0.04)
# vitrine réfrigérée : verre et montants laiton
vx0, vx1 = -3.0, 0.0
box('presentoir_fond', marbre, (vx0 + vx1) / 2, 1.06, -0.05, vx1 - vx0, 0.02, 0.6)
box('presentoir_face', vitre, (vx0 + vx1) / 2, 1.24, 0.27, vx1 - vx0, 0.34, 0.01)
box('presentoir_dessus', vitre, (vx0 + vx1) / 2, 1.42, -0.05, vx1 - vx0, 0.01, 0.62)
for xx in (vx0, (vx0 + vx1) / 2, vx1):
    box(f'presentoir_montant_{xx}', laiton, xx, 1.24, 0.27, 0.02, 0.36, 0.02)
# étagères du fond et paniers
box('etagere_fond', bois, 0, 1.25, -D / 2 + T + 0.22, 5.6, 2.5, 0.04)
for k in range(5):
    box(f'tablette_{k}', bois, 0, 0.35 + k * 0.5, -D / 2 + T + 0.2, 5.6, 0.04, 0.4)
for k in (-1, 1):
    box(f'joue_{k}', bois, k * 2.8, 1.25, -D / 2 + T + 0.2, 0.05, 2.5, 0.42)
# ardoise des prix
box('ardoise', ardoise, -1.2, 2.75, -D / 2 + T + 0.04, 2.0, 0.7, 0.03)
box('ardoise_cadre', bois, -1.2, 2.75, -D / 2 + T + 0.03, 2.1, 0.8, 0.02)
# suspensions
for k, xx in enumerate((-2.3, -0.2, 1.9)):
    cyl(f'suspension_fil_{k}', fer, (xx, GF - 0.2, 0.6), (xx, 2.55, 0.6), 0.005, 6)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.2, radius2=0.04, depth=0.18)
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(xx, 2.47, 0.6))
    add_mesh(f'abat_jour_{k}', bm, fer)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.06)
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(xx, 2.38, 0.6))
    add_mesh(f'ampoule_{k}', bm, ampoule)

# ---------------------------------------------------------------- pains : croûte dorée (image générée, à l'échelle réelle)
import random as _r
_g = _r.Random(11)
croute = bpy.data.images.new('croute', 128, 128)
cp = []
base = srgb('#c98a3e'); dark = srgb('#8e5422'); farine = srgb('#efe6d2')
for y in range(128):
    for x in range(128):
        t = _g.random()
        if t < 0.04:
            c = farine
        elif t < 0.30:
            c = dark
        else:
            k = 0.85 + 0.3 * _g.random()
            c = tuple(min(1.0, v * k) for v in base)
        cp += [c[0], c[1], c[2], 1.0]
croute.pixels = cp; croute.file_format = 'PNG'
pain = bpy.data.materials.new('pain'); pain.use_nodes = True
pn = pain.node_tree
pi = pn.nodes.new('ShaderNodeTexImage'); pi.image = croute
puv = pn.nodes.new('ShaderNodeUVMap'); puv.uv_map = 'UVMap'
pmp = pn.nodes.new('ShaderNodeMapping'); pmp.inputs['Scale'].default_value = (1 / 0.12, 1 / 0.12, 1)
pn.links.new(puv.outputs['UV'], pmp.inputs['Vector']); pn.links.new(pmp.outputs['Vector'], pi.inputs['Vector'])
pn.links.new(pi.outputs['Color'], pn.nodes['Principled BSDF'].inputs['Base Color'])
pn.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7
MATS['pain'] = pain
BREADS = []


def baguette(x, y, z, ang, length=0.62):
    r = 0.04 if length > 0.5 else 0.075
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
    for v in bm.verts:
        v.co.x *= length / 2; v.co.y *= r; v.co.z *= r * 0.8
        # grignes : creux réguliers sur le dessus
        if v.co.z > 0.02:
            v.co.z -= 0.006 * (0.5 + 0.5 * math.cos(v.co.x / (length / 2) * math.pi * 5))
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(ang, 3, 'Z'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(x, y, z))
    BREADS.append(add_mesh('baguette', bm, pain))


def boule(x, y, z, r=0.11):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
    for v in bm.verts:
        v.co.z *= 0.62
        if v.co.z < 0:
            v.co.z *= 0.3
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(x, y + 0.04, z))
    BREADS.append(add_mesh('boule', bm, pain))


def croissant(x, y, z, ang):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.03, radius2=0.03, depth=0.01)
    bm.free()
    bm = bmesh.new()
    # tore partiel épaissi au centre
    seg, ring = 14, 10
    rows = []
    for i in range(seg + 1):
        t = -1.1 + 2.2 * i / seg
        R = 0.07
        cx, cy2 = math.sin(t) * R, math.cos(t) * R - R
        rr = 0.03 * (1 - 0.6 * abs(t) / 1.1)
        row = []
        for j in range(ring):
            a = 2 * math.pi * j / ring
            nx, ny = math.sin(t), math.cos(t)
            px = cx + nx * math.cos(a) * rr
            py = cy2 + ny * math.cos(a) * rr
            pz = math.sin(a) * rr * 0.8
            row.append(bm.verts.new((px, py, pz)))
        rows.append(row)
    for i in range(seg):
        for j in range(ring):
            bm.faces.new((rows[i][j], rows[i][(j + 1) % ring], rows[i + 1][(j + 1) % ring], rows[i + 1][j]))
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(ang, 3, 'Z'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(x, y + 0.025, z))
    BREADS.append(add_mesh('croissant', bm, pain))


from mathutils import Matrix
import random
rnd = random.Random(7)
# présentoir : croissants et boules
for k in range(6):
    croissant(-2.75 + k * 0.22, 1.08, -0.1 + (k % 2) * 0.16, rnd.uniform(-0.4, 0.4))
for k in range(4):
    boule(-1.3 + k * 0.28, 1.08, -0.05)
# étagères : baguettes debout dans des paniers, boules et pains alignés
for k in range(14):
    baguette(-2.6 + k * 0.38, 0.4 + 0.035, -D / 2 + T + 0.22, rnd.uniform(-0.08, 0.08))
# étagères pleines : boules sur trois niveaux, bâtards allongés en haut
for s in range(1, 4):
    for k in range(14):
        if rnd.random() < 0.92:
            boule(-2.6 + k * 0.4 + rnd.uniform(-0.03, 0.03), 0.35 + s * 0.5 + 0.02, -D / 2 + T + 0.2, 0.12 + rnd.random() * 0.03)
for k in range(9):
    baguette(-2.5 + k * 0.62, 0.35 + 4 * 0.5 + 0.05, -D / 2 + T + 0.2, rnd.uniform(-0.1, 0.1), length=0.42)

# ---------------------------------------------------------------- détails de la boutique
# carrelage blanc derrière les étagères (image générée : carreaux métro, joints gris)
ti = bpy.data.images.new('faience', 256, 256)
px = []
for y in range(256):
    for x in range(256):
        row = y // 32
        xx = (x + (16 if row % 2 else 0)) % 64
        joint = (y % 32) < 2 or xx < 2
        c = (0.62, 0.62, 0.6) if joint else (0.93, 0.93, 0.9)
        px += [c[0], c[1], c[2], 1.0]
ti.pixels = px; ti.file_format = 'PNG'
faience = bpy.data.materials.new('faience'); faience.use_nodes = True
fn = faience.node_tree
fi = fn.nodes.new('ShaderNodeTexImage'); fi.image = ti
fuv = fn.nodes.new('ShaderNodeUVMap'); fuv.uv_map = 'UVMap'
fmp = fn.nodes.new('ShaderNodeMapping'); fmp.inputs['Scale'].default_value = (1 / 0.6, 1 / 0.6, 1)
fn.links.new(fuv.outputs['UV'], fmp.inputs['Vector']); fn.links.new(fmp.outputs['Vector'], fi.inputs['Vector'])
fn.links.new(fi.outputs['Color'], fn.nodes['Principled BSDF'].inputs['Base Color'])
fn.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.18
MATS['faience'] = faience
box('faience_fond', faience, 0, 1.35, -D / 2 + T + 0.025, W - 2 * T - 0.02, 2.7, 0.01)

# paniers en osier, baguettes debout
osier = plain('osier', srgb('#9a6b3c'), rough=0.9)
for k, xx in enumerate((-2.2, -1.2, 1.6)):
    cyl(f'panier_{k}', osier, (xx, 0.06, 1.25), (xx, 0.5, 1.25), 0.2, 20)
    for j in range(7):
        a = j / 7 * math.tau
        bx, bz = xx + math.cos(a) * 0.1, 1.25 + math.sin(a) * 0.1
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
        for v in bm.verts:
            v.co.x *= 0.035; v.co.y *= 0.035; v.co.z *= 0.33
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(0.12, 3, 'X') @ Matrix.Rotation(a, 3, 'Z'))
        bmesh.ops.translate(bm, verts=bm.verts, vec=P(bx, 0.72, bz))
        BREADS.append(add_mesh('baguette_debout', bm, pain))

# pâtisseries du présentoir : tartes et éclairs
creme = plain('tarte_pommes', srgb('#d9a25a'), rough=0.5)
citron = plain('tarte_citron', srgb('#f1e08a'), rough=0.4)
choco = plain('glacage_chocolat', srgb('#3b2416'), rough=0.25)
for k, (xx, m) in enumerate([(-2.6, creme), (-2.1, citron)]):
    cyl(f'tarte_{k}', m, (xx, 1.085, -0.15), (xx, 1.13, -0.15), 0.16, 32)
    cyl(f'tarte_bord_{k}', pain, (xx, 1.08, -0.15), (xx, 1.12, -0.15), 0.17, 32)
for k in range(4):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.065; v.co.y *= 0.02; v.co.z *= 0.017
    bmesh.ops.translate(bm, verts=bm.verts, vec=P(-0.75 + k * 0.05, 1.1, 0.0 + k * 0.07))
    add_mesh(f'eclair_{k}', bm, choco)

# caisse et terminal de paiement sur le comptoir
noir = plain('plastique_noir', srgb('#1d1f22'), rough=0.4)
box('caisse', noir, -2.9, 1.15, 0.05, 0.38, 0.2, 0.3)
box('caisse_ecran', noir, -2.9, 1.36, -0.02, 0.32, 0.2, 0.02)
box('terminal', noir, -0.25, 1.08, 0.22, 0.08, 0.035, 0.15)

# sacs en papier, sacs de farine
kraft = plain('kraft', srgb('#c49a6c'), rough=0.95)
for k in range(6):
    box(f'sac_papier_{k}', kraft, -3.15 + k * 0.004, 1.06 + k * 0.004, -0.25, 0.22, 0.004, 0.36)
toile_farine = plain('toile_farine', srgb('#e9e2d2'), rough=1.0)
for k, (xx, zz) in enumerate([(2.95, -2.4), (2.95, -1.85), (2.6, -2.4)]):
    box(f'farine_{k}', toile_farine, xx, 0.32, zz, 0.45, 0.6, 0.32)

# ardoise : les vrais produits et prix du catalogue de démonstration d'Ordely
craie = plain('craie', srgb('#f2f0ea'), rough=0.9)
lignes = ['Baguette tradition ..... 1,20', 'Croissant .................. 1,10', 'Pain au chocolat ....... 1,25', 'Pain de campagne ....... 4,20']
for i, t in enumerate(lignes):
    bpy.ops.object.text_add()
    o = bpy.context.object
    o.data.body = t; o.data.size = 0.085; o.data.extrude = 0
    o.data.resolution_u = 2
    o.location = P(-2.1, 2.98 - i * 0.13, -D / 2 + T + 0.06)
    o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.convert(target='MESH')
    o.data.materials.clear(); o.data.materials.append(craie)
    OBJS.append(o)

# ---------------------------------------------------------------- UV en mètres, un seul objet, occlusion cuite
def metric_uv(ob):
    """UV0 : projection plane par face, en mètres (les matériaux appliquent l'échelle réelle)."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers['UVMap'].data
    for poly in me.polygons:
        n = poly.normal
        up = Vector((0, 0, 1))
        u_ax = up.cross(n)
        if u_ax.length < 1e-4:
            u_ax = Vector((1, 0, 0))
        u_ax.normalize()
        v_ax = n.cross(u_ax).normalized()
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co.dot(u_ax), co.dot(v_ax))


for ob in OBJS:
    metric_uv(ob)

bpy.ops.object.select_all(action='DESELECT')
for ob in OBJS:
    ob.select_set(True)
bpy.context.view_layer.objects.active = OBJS[0]
bpy.ops.object.join()
bat = bpy.context.view_layer.objects.active
bat.name = 'boulangerie'
me = bat.data
# fusion des sommets doublés par pièce, normales propres
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0005)
bpy.ops.object.mode_set(mode='OBJECT')
# lissage selon l'angle : arêtes vives sur les pavés, pains et cylindres arrondis ;
# l'export ne dédouble plus chaque sommet entre ses faces (la géométrie pesait 3 Mo)
for p in me.polygons:
    p.use_smooth = True
me.set_sharp_from_angle(angle=math.radians(35))

# pains : UV par projection intelligente (pour la couleur cuite)
if 'UVMap' not in me.uv_layers:
    me.uv_layers.new(name='UVMap')
ao_layer = me.uv_layers.new(name='AO')
me.uv_layers.active = ao_layer
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')
me.uv_layers['UVMap'].active_render = True

print('BOULANGERIE', len(me.vertices), 'sommets', len(me.polygons), 'faces', len(me.materials), 'matériaux')

if not A.sans_cuisson:
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = A.echantillons
    scene.render.bake.margin = 6
    # 2) occlusion ambiante, pour tous les matériaux
    ao = bpy.data.images.new('boulangerie_ao', A.ao, A.ao, alpha=False, float_buffer=False)
    ao.colorspace_settings.name = 'Non-Color'
    # chaque matériau reçoit un nœud image actif (la même image) : c'est la cible de la cuisson
    for m in me.materials:
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = ao; n.name = 'AO_BAKE'
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'AO'
        nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
        for x in nt.nodes:
            x.select = False
        n.select = True
        nt.nodes.active = n
    me.uv_layers.active = me.uv_layers['AO']
    bpy.ops.object.select_all(action='DESELECT'); bat.select_set(True)
    bpy.context.view_layer.objects.active = bat
    scene.world = bpy.data.worlds.new('ciel'); scene.world.color = (1, 1, 1)
    bpy.ops.object.bake(type='AO')
    arr = list(ao.pixels[0::4][:5000])
    print('AO moyenne', sum(arr) / len(arr))
    ao.filepath_raw = os.path.splitext(A.sortie)[0] + '_ao.png'
    ao.file_format = 'PNG'
    ao.save()
    # l'occlusion part dans le glTF par le nœud « glTF Material Output »
    grp = bpy.data.node_groups.get('glTF Material Output')
    if grp is None:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for m in me.materials:
        if m.name == 'pain':
            continue  # le dessous aplati des pains cuisait une bande noire
        nt = m.node_tree
        g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(nt.nodes['AO_BAKE'].outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])

me.uv_layers.active = me.uv_layers['UVMap']
os.makedirs(os.path.dirname(os.path.abspath(A.sortie)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=A.sortie, export_format='GLB', use_selection=True,
    export_yup=True, export_apply=True, export_texcoords=True, export_normals=True,
    export_materials='EXPORT', export_image_format='AUTO', export_cameras=False, export_lights=False,
)
print('EXPORT', A.sortie)

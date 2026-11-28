"""
Le chantier « Votre projet ? » et sa grue à tour, construits par script dans Blender.

    blender -b --factory-startup -P tools/quartier/chantier.py -- \
        --textures ~/opt/dl/polyhaven/tex1k --sortie /tmp/chantier_src.glb

Origine : le centre de la parcelle (x = 29, z = -8 dans le moteur), 9 × 9 m.
Objets nommés :
  `chantier`     tout ce qui est fixe (palissade, base vie, dalle, murs en cours, matériel)
  `grue_mat`     le mât en treillis et ses massifs
  `grue_tete`    tout ce qui tourne (flèche, contre-flèche, cabine, tirants), pivot sur l'axe du mât
  `grue_charge`  la palette suspendue au crochet, enfant de la tête (elle se balance)
Coordonnées écrites dans le repère du moteur (x, y en haut, z) puis converties (P).
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('--textures', required=True)
ap.add_argument('--sortie', required=True)
A = ap.parse_args(argv)
TEX = os.path.expanduser(A.textures)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def P(x, y, z):
    return Vector((x, -z, y))


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def plain(name, colour, rough, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(colour), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    return m


def pbr(name, tex_id, metres, tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / metres, 1 / metres, 1)
    nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])
    def img(kind, colour):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEX, f'{tex_id}_{kind}.jpg'), check_existing=True)
        n.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        nt.links.new(mp.outputs['Vector'], n.inputs['Vector']); return n
    d = img('diff', True)
    if tint:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        mix.inputs['B'].default_value = (*lin(tint), 1)
        nt.links.new(d.outputs['Color'], mix.inputs['A']); nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    else:
        nt.links.new(d.outputs['Color'], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(img('arm', False).outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(img('nor', False).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


JAUNE = plain('peinture_grue', '#e2b42a', 0.45, 0.4)
BETON = pbr('beton', 'concrete_floor_02', 2.0)
PARPAING = pbr('parpaing', 'concrete_floor_02', 0.6, tint='#b7b2a8')
BRIQUE = pbr('briques', 'red_brick_03', 1.0)
BOIS = pbr('bois', 'wood_cabinet_worn_long', 1.0, tint='#d8b98a')
ACIER = plain('acier', '#6b6f73', 0.4, 0.9)
ROUILLE = plain('fers_a_beton', '#6e4a32', 0.8, 0.6)
CABINE = plain('base_vie', '#e8e6df', 0.5)
VITRE = plain('vitre', '#2a3a44', 0.08, 0.0, alpha=0.6)
SABLE = plain('sable', '#cdb48a', 1.0)
BLEU = plain('plastique_bleu', '#1f4f9a', 0.5)
ORANGE = plain('plastique_orange', '#e05a1a', 0.5)
NOIR = plain('caoutchouc', '#151517', 0.8)
CABLE = plain('cable', '#1b1b1b', 0.5, 0.8)
TERRE = pbr('terre', 'concrete_floor_02', 2.0, tint='#8a6e52')

# grillage des clôtures : image générée (mailles et cadre), alpha découpé
G = 128
grid = bpy.data.images.new('grillage', G, G, alpha=True)
px = []
for y in range(G):
    for x in range(G):
        on = (x % 16 < 2) or (y % 32 < 2) or x < 4 or x > G - 5 or y < 4 or y > G - 5
        px += [0.72, 0.74, 0.76, 1.0 if on else 0.0]
grid.pixels = px; grid.file_format = 'PNG'
GRILLE = bpy.data.materials.new('grillage'); GRILLE.use_nodes = True; GRILLE.use_backface_culling = False
gn = GRILLE.node_tree; gb = gn.nodes['Principled BSDF']
gt = gn.nodes.new('ShaderNodeTexImage'); gt.image = grid; gt.interpolation = 'Closest'
gn.links.new(gt.outputs['Color'], gb.inputs['Base Color'])
gg = gn.nodes.new('ShaderNodeMath'); gg.operation = 'GREATER_THAN'; gg.inputs[1].default_value = 0.5
gn.links.new(gt.outputs['Alpha'], gg.inputs[0]); gn.links.new(gg.outputs[0], gb.inputs['Alpha'])
gb.inputs['Metallic'].default_value = 0.8; gb.inputs['Roughness'].default_value = 0.4
GRILLE.surface_render_method = 'DITHERED'


class Kit:
    """Accumule des pièces dans un bmesh, une matière par index."""
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new(); self.mats = []
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _faces(self, verts, m):
        i = self.mi(m)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = i

    def box(self, m, c, s, rot=None):
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        v = r['verts']
        bmesh.ops.scale(self.bm, vec=(s[0], s[2], s[1]), verts=v)   # (x, y en haut, z) -> Blender
        if rot is not None:
            bmesh.ops.rotate(self.bm, verts=v, cent=(0, 0, 0), matrix=rot)
        bmesh.ops.translate(self.bm, vec=P(*c), verts=v)
        self._faces(v, m)

    def bar(self, m, a, b, r):
        """Barre de section carrée r × r, de a à b (repère moteur)."""
        pa, pb = P(*a), P(*b)
        d = pb - pa
        res = bmesh.ops.create_cube(self.bm, size=1.0)
        v = res['verts']
        bmesh.ops.scale(self.bm, vec=(r, r, d.length), verts=v)
        bmesh.ops.rotate(self.bm, verts=v, cent=(0, 0, 0), matrix=Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix())
        bmesh.ops.translate(self.bm, vec=(pa + pb) / 2, verts=v)
        self._faces(v, m)

    def cyl(self, m, c, r, h, seg=16, axis='y'):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=h)
        v = res['verts']
        if axis == 'x':
            bmesh.ops.rotate(self.bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
        bmesh.ops.translate(self.bm, vec=P(*c), verts=v)
        self._faces(v, m)

    def cone(self, m, c, r, h, seg=20):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=seg, radius1=r, radius2=0.05, depth=h)
        bmesh.ops.translate(self.bm, vec=P(c[0], c[1] + h / 2, c[2]), verts=res['verts'])
        self._faces(res['verts'], m)

    def plane(self, m, c, w, h, ry=0.0, uvw=1.0, uvh=1.0):
        """Panneau vertical w × h, tourné de ry autour de y."""
        cs, sn = math.cos(ry), math.sin(ry)
        pts = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        vs = [self.bm.verts.new(P(c[0] + x * cs, c[1] + y, c[2] - x * sn)) for (x, y) in pts]
        f = self.bm.faces.new(vs); f.material_index = self.mi(m)
        for lp, uv in zip(f.loops, [(0, 0), (uvw, 0), (uvw, uvh), (0, uvh)]):
            lp[self.uv].uv = uv

    def done(self):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me); scene.collection.objects.link(ob)
        # UV en mètres (projection cubique) là où aucune UV n'a été posée à la main
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.object.mode_set(mode='OBJECT')
        for p in me.polygons:
            p.select = me.materials[p.material_index] is not GRILLE
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.cube_project(cube_size=1.0, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT'); ob.select_set(False)
        return ob


# ================================================================ chantier (fixe)
K = Kit('chantier')
K.box(TERRE, (0, 0.04, 0), (9.2, 0.08, 9.2))
# palissade : panneaux de grillage 3,5 × 2 m sur plots de béton, portail ouvert côté avenue (-x)
def fence(x0, z0, x1, z1, gap=None):
    L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / 3.5)); ry = math.atan2(-(z1 - z0), x1 - x0)
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        if gap and gap[0] <= (t0 + t1) / 2 <= gap[1]:
            continue
        cx, cz = x0 + (x1 - x0) * (t0 + t1) / 2, z0 + (z1 - z0) * (t0 + t1) / 2
        K.plane(GRILLE, (cx, 1.07, cz), L / n - 0.05, 1.95, ry, uvw=(L / n) / 0.9, uvh=2.0)
        for tt in (t0, t1):
            px_, pz_ = x0 + (x1 - x0) * tt, z0 + (z1 - z0) * tt
            K.box(BETON, (px_, 0.08, pz_), (0.6, 0.14, 0.22), Matrix.Rotation(-ry, 3, 'Z'))
            K.box(ACIER, (px_, 1.07, pz_), (0.05, 2.0, 0.05))
h = 4.5
fence(-h, -h, h, -h); fence(h, -h, h, h); fence(h, h, -h, h); fence(-h, h, -h, -h, gap=(0.35, 0.65))
# base vie : bungalow de chantier, fenêtres, porte, marches
K.box(CABINE, (-2.0, 1.45, 2.9), (5.8, 2.5, 2.3))
K.box(ACIER, (-2.0, 0.12, 2.9), (5.9, 0.24, 2.4))
for x in (-3.9, -2.0):
    K.box(VITRE, (x, 1.75, 1.74), (1.1, 0.8, 0.02))
K.box(BLEU, (-0.2, 1.25, 1.74), (0.9, 2.0, 0.03))
K.box(BETON, (-0.2, 0.12, 1.4), (1.1, 0.24, 0.6))
# dalle coulée, fers en attente, murs de parpaings qui montent
K.box(BETON, (1.4, 0.2, -1.2), (5.4, 0.3, 5.0))
for x in (-1.0, 1.4, 3.8):
    for z in (-3.4, -1.2, 1.0):
        for dx in (-0.1, 0.1):
            K.bar(ROUILLE, (x + dx, 0.35, z), (x + dx, 1.6, z), 0.016)
for k in range(6):
    K.box(PARPAING, (1.4, 0.45 + k * 0.2, -3.6), (5.0, 0.2, 0.2))
for k in range(4):
    K.box(PARPAING, (-1.05, 0.45 + k * 0.2, -1.6), (0.2, 0.2, 3.8))
# matériel : palettes de briques, sable, bétonnière, brouette, toilettes, coffrages
for (x, z) in [(3.3, 2.6), (3.3, 3.6)]:
    K.box(BOIS, (x, 0.15, z), (1.2, 0.14, 0.8))
    K.box(BRIQUE, (x, 0.55, z), (1.1, 0.66, 0.72))
K.cone(SABLE, (-3.4, 0.08, -3.0), 1.1, 0.9)
K.cyl(ORANGE, (-1.7, 0.95, -3.1), 0.42, 0.75, axis='x')
K.box(ACIER, (-1.7, 0.45, -3.1), (0.9, 0.08, 0.5))
for sx in (-1.95, -1.45):
    K.cyl(NOIR, (sx, 0.22, -3.1), 0.2, 0.08, axis='x')
K.box(ACIER, (-0.3, 0.45, 3.3), (0.55, 0.25, 0.75))
K.cyl(NOIR, (-0.3, 0.2, 2.85), 0.18, 0.08, axis='x')
K.box(BLEU, (4.0, 1.15, 0.1), (1.1, 2.3, 1.1))
for k in range(5):
    K.box(BOIS, (-3.6 + k * 0.03, 0.06 + k * 0.03, -0.6), (2.4, 0.025, 1.2))
K.done()

# ================================================================ grue à tour (mât fixe, tête tournante)
MX, MZ, MH, MW = 2.4, -2.2, 22.0, 1.6   # pied du mât (repère moteur), hauteur, largeur
M_ = Kit('grue_mat')
M_.box(BETON, (MX, 0.4, MZ), (3.4, 0.8, 3.4))
hw = MW / 2
corners = [(MX - hw, MZ - hw), (MX + hw, MZ - hw), (MX + hw, MZ + hw), (MX - hw, MZ + hw)]
for (x, z) in corners:
    M_.bar(JAUNE, (x, 0.8, z), (x, MH, z), 0.12)
step = 1.6
y = 0.8
while y < MH - 0.1:
    for i in range(4):
        (xa, za), (xb, zb) = corners[i], corners[(i + 1) % 4]
        M_.bar(JAUNE, (xa, y, za), (xb, y, zb), 0.07)
        M_.bar(JAUNE, (xa, y, za), (xb, min(MH, y + step), zb), 0.05)
    y += step
M_.done()

T = Kit('grue_tete')   # pivot : l'axe du mât, au sommet (on recentre l'objet plus bas)
top = MH
T.box(JAUNE, (MX, top + 0.4, MZ), (2.0, 0.8, 2.0))                     # pivot d'orientation
T.box(CABINE, (MX + 1.4, top + 0.2, MZ + 1.0), (1.4, 1.8, 1.2))         # cabine du grutier
T.box(VITRE, (MX + 2.11, top + 0.4, MZ + 1.0), (0.02, 1.0, 1.0))
# porte-flèche (A) et tirants
T.bar(JAUNE, (MX - 0.6, top + 0.8, MZ), (MX, top + 6.0, MZ), 0.12)
T.bar(JAUNE, (MX + 0.6, top + 0.8, MZ), (MX, top + 6.0, MZ), 0.12)
# flèche triangulaire vers +x (24 m), contre-flèche vers -x (8 m)
JL, CL = 24.0, 8.0
def truss(x0, x1, y0, hgt, wid, m=JAUNE):
    zb = [MZ - wid / 2, MZ + wid / 2]
    T.bar(m, (x0, y0, zb[0]), (x1, y0, zb[0]), 0.09); T.bar(m, (x0, y0, zb[1]), (x1, y0, zb[1]), 0.09)
    T.bar(m, (x0, y0 + hgt, MZ), (x1, y0 + hgt, MZ), 0.09)
    n = int(abs(x1 - x0) / 1.2)
    for k in range(n + 1):
        x = x0 + (x1 - x0) * k / n
        T.bar(m, (x, y0, zb[0]), (x, y0, zb[1]), 0.05)
        if k < n:
            xn = x0 + (x1 - x0) * (k + 1) / n
            T.bar(m, (x, y0, zb[0]), (xn, y0 + hgt, MZ), 0.045); T.bar(m, (x, y0, zb[1]), (xn, y0 + hgt, MZ), 0.045)
truss(MX + 0.8, MX + JL, top + 0.8, 1.2, 1.1)
truss(MX - 0.8, MX - CL, top + 0.8, 0.6, 1.6)
for k in range(4):   # lest de la contre-flèche
    T.box(BETON, (MX - CL + 0.9 + k * 0.62, top + 0.2, MZ), (0.55, 1.4, 1.5))
T.bar(CABLE, (MX, top + 6.0, MZ), (MX + JL * 0.65, top + 2.0, MZ), 0.035)
T.bar(CABLE, (MX, top + 6.0, MZ), (MX - CL + 0.5, top + 1.4, MZ), 0.035)
# chariot, câble de levage, moufle
TX = MX + 14.0
T.box(ACIER, (TX, top + 0.7, MZ), (0.9, 0.3, 1.0))
# crochet haut : la charge passe au-dessus des toits et des cheminées les plus hauts (19,3 m),
# puisque la flèche balaie les immeubles voisins
HK = top - 1.6
T.bar(CABLE, (TX, top + 0.55, MZ), (TX, HK + 0.3, MZ), 0.025)
T.box(JAUNE, (TX, HK, MZ), (0.4, 0.5, 0.3))
tete = T.done()

C_ = Kit('grue_charge')   # palette de briques au crochet, sous le chariot
C_.bar(CABLE, (TX - 0.5, HK - 0.75, MZ), (TX, HK - 0.25, MZ), 0.02); C_.bar(CABLE, (TX + 0.5, HK - 0.75, MZ), (TX, HK - 0.25, MZ), 0.02)
C_.box(BOIS, (TX, HK - 1.55, MZ), (1.2, 0.14, 0.8))
C_.box(BRIQUE, (TX, HK - 1.15, MZ), (1.1, 0.66, 0.72))
charge = C_.done()

# pivots : la tête tourne autour de l'axe du mât ; la charge se balance sous le crochet
def set_origin(ob, pt):
    sc = bpy.context.scene; sc.cursor.location = pt
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
set_origin(tete, P(MX, top, MZ))
set_origin(charge, P(TX, HK, MZ))
charge.parent = tete
charge.matrix_parent_inverse = tete.matrix_world.inverted()

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='AUTO')
print('EXPORT', A.sortie, {o.name: len(o.data.polygons) for o in scene.objects})

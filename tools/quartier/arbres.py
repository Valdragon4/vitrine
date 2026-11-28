"""
Arbres du quartier, construits par script dans Blender puis exportés en glTF.

    blender -b --factory-startup -P tools/quartier/arbres.py -- \
        --feuilles ~/opt/dl/ambientcg --ecorce ~/opt/dl/polyhaven/tex1k --sortie /tmp/arbres_src.glb

1. Une image de « bouquet de feuilles » est composée à partir de vraies
   feuilles photographiées (ambientCG LeafSet010 et LeafSet027, CC0) :
   surtout du vert, quelques feuilles déjà roussies (le ciel est d'automne).
2. Chaque arbre pousse par récursion : tronc, charpentières, rameaux, en
   cônes à l'écorce photographiée (Poly Haven bark_brown_02, CC0).
3. Au bout des rameaux, des bouquets : deux cartes croisées par bouquet,
   transparentes là où il n'y a pas de feuille (alpha « découpé », sans tri).

Trois variantes (`arbre_1` à `arbre_3`), qu'on instancie dans le moteur.
Repère : le pied du tronc à l'origine, y vers le haut (après export).
"""
import argparse
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('--feuilles', required=True)
ap.add_argument('--ecorce', required=True)
ap.add_argument('--sortie', required=True)
A = ap.parse_args(argv)
FEU = os.path.expanduser(A.feuilles)
ECO = os.path.expanduser(A.ecorce)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(5)


# ---------------------------------------------------------------- image du bouquet de feuilles
def load_rgba(color, opacity):
    c = bpy.data.images.load(color); o = bpy.data.images.load(opacity)
    w, h = c.size
    cc = np.array(c.pixels[:], dtype=np.float32).reshape(h, w, 4)
    oo = np.array(o.pixels[:], dtype=np.float32).reshape(h, w, 4)
    cc[..., 3] = oo[..., 0]
    return cc


def cells(img, n):
    h, w, _ = img.shape
    s = h // n
    out = []
    for j in range(n):
        for i in range(n):
            c = img[j * s:(j + 1) * s, i * s:(i + 1) * s]
            ys, xs = np.nonzero(c[..., 3] > 0.3)
            if len(xs) < 50:
                continue
            out.append(c[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    return out


green = cells(load_rgba(f'{FEU}/LeafSet010/LeafSet010_1K-JPG_Color.jpg', f'{FEU}/LeafSet010/LeafSet010_1K-JPG_Opacity.jpg'), 2)
autumn = cells(load_rgba(f'{FEU}/LeafSet027/LeafSet027_1K-JPG_Color.jpg', f'{FEU}/LeafSet027/LeafSet027_1K-JPG_Opacity.jpg'), 3)
print('FEUILLES', len(green), 'vertes,', len(autumn), "d'automne")

S = 1024
cluster = np.zeros((S, S, 4), dtype=np.float32)


def paste(leaf, cx, cy, size, ang, shade):
    """Colle une feuille tournée et mise à l'échelle (rééchantillonnage au plus proche), par-dessus."""
    lh, lw, _ = leaf.shape
    k = size / max(lh, lw)
    r = int(size * 0.75) + 2
    x0, x1 = max(0, int(cx - r)), min(S, int(cx + r))
    y0, y1 = max(0, int(cy - r)), min(S, int(cy + r))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx, dy = xx - cx, yy - cy
    c, s = math.cos(-ang), math.sin(-ang)
    u = (dx * c - dy * s) / k + lw / 2
    v = (dx * s + dy * c) / k + lh / 2
    ok = (u >= 0) & (u < lw - 1) & (v >= 0) & (v < lh - 1)
    src = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.float32)
    src[ok] = leaf[v[ok].astype(int), u[ok].astype(int)]
    src[..., :3] *= shade
    a = src[..., 3:4]
    dst = cluster[y0:y1, x0:x1]
    dst[..., :3] = src[..., :3] * a + dst[..., :3] * (1 - a)
    dst[..., 3:4] = a + dst[..., 3:4] * (1 - a)


for n in range(46):
    rr = math.sqrt(rnd.random()) * S * 0.36
    th = rnd.random() * math.tau
    leaf = rnd.choice(autumn) if rnd.random() < 0.18 else rnd.choice(green)
    # les feuilles du fond sont plus sombres : un bouquet a du volume
    paste(leaf, S / 2 + math.cos(th) * rr, S / 2 + math.sin(th) * rr, S * rnd.uniform(0.16, 0.24), rnd.uniform(0, math.tau),
          0.55 + 0.45 * (n / 46) * rnd.uniform(0.85, 1.1))
# feuilles des photos : un vert tendre de printemps ; on les ramène vers un vert d'été mûr
cluster[..., 0] *= 0.62; cluster[..., 1] *= 0.78; cluster[..., 2] *= 0.55
img = bpy.data.images.new('feuillage', S, S, alpha=True)
img.pixels = cluster.ravel()
img.file_format = 'PNG'
img.filepath_raw = os.path.splitext(A.sortie)[0] + '_feuillage.png'
img.save()
img.reload()


# ---------------------------------------------------------------- matériaux
def bark_material():
    m = bpy.data.materials.new('ecorce'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    def tex(kind, colour):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(f'{ECO}/bark_brown_02_{kind}.jpg', check_existing=True)
        n.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        nt.links.new(uv.outputs['UV'], n.inputs['Vector'])
        return n
    nt.links.new(tex('diff', True).outputs['Color'], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex('arm', False).outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex('nor', False).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def leaf_material():
    m = bpy.data.materials.new('feuillage'); m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    # alpha « découpé » : l'export glTF en fait un alphaMode MASK (seuil 0,5), sans tri
    gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
    nt.links.new(t.outputs['Alpha'], gt.inputs[0]); nt.links.new(gt.outputs[0], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = 0.65
    m.surface_render_method = 'DITHERED'
    return m


BARK, LEAF = bark_material(), leaf_material()


# ---------------------------------------------------------------- croissance
def grow(seed, height, spread, name):
    g = random.Random(seed)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    leaves = []

    def segment(a, b, ra, rb, sides):
        """Cône de a à b, UV en mètres (u autour, v le long)."""
        d = (b - a); L = d.length; z = d.normalized()
        x = z.cross(Vector((0, 0, 1)) if abs(z.z) < 0.95 else Vector((1, 0, 0))).normalized(); y = z.cross(x)
        ring = lambda c, r: [bm.verts.new(c + (x * math.cos(i / sides * math.tau) + y * math.sin(i / sides * math.tau)) * r) for i in range(sides)]
        A_, B_ = ring(a, ra), ring(b, rb)
        for i in range(sides):
            j = (i + 1) % sides
            f = bm.faces.new((A_[i], A_[j], B_[j], B_[i]))
            f.material_index = 0
            for lp, (uu, vv) in zip(f.loops, [(i, 0), (i + 1, 0), (i + 1, L), (i, L)]):
                lp[uvl].uv = (uu / sides * math.tau * (ra + rb) / 2, vv)

    def branch(a, d, L, r, depth):
        b = a + d * L
        segment(a, b, r, r * 0.7, max(4, 8 - depth * 2))
        # feuillage tout le long des derniers niveaux, pas seulement au bout : une couronne pleine
        if depth >= 2:
            for _ in range(1 if depth == 2 else 2):
                leaves.append((a.lerp(b, g.uniform(0.3, 1.0)), d))
        if depth >= 4 or r < 0.015:
            leaves.append((b, d))
            return
        n = g.choice([2, 3, 3])
        for k in range(n):
            ang = k / n * math.tau + g.uniform(-0.4, 0.4)
            tilt = g.uniform(0.35, 0.75)
            nd = (d * math.cos(tilt) + Vector((math.cos(ang), math.sin(ang), 0)) * math.sin(tilt)).normalized()
            nd.z = max(nd.z, 0.15); nd.normalize()
            start = a.lerp(b, g.uniform(0.75, 1.0)) if depth else b
            branch(start, nd, L * g.uniform(0.6, 0.74), r * 0.64, depth + 1)

    trunk_h = height * 0.32
    segment(Vector((0, 0, -0.1)), Vector((0, 0, trunk_h)), 0.2, 0.15, 10)
    # flèche : le tronc continue au milieu de la couronne
    branch(Vector((0, 0, trunk_h)), Vector((0, 0, 1)), height * 0.3, 0.12, 1)
    for k in range(5):
        ang = k / 5 * math.tau + g.uniform(-0.3, 0.3)
        d = Vector((math.cos(ang) * 0.5, math.sin(ang) * 0.5, 0.9)).normalized()
        branch(Vector((0, 0, trunk_h + g.uniform(-0.2, 0.6))), d, height * 0.27 * spread, 0.1, 1)
    # bouquets : deux cartes croisées, orientées au hasard, autour du bout des rameaux
    for (p, d) in leaves:
        for _ in range(2):
            c = p + Vector((g.uniform(-0.35, 0.35), g.uniform(-0.35, 0.35), g.uniform(-0.2, 0.4)))
            s = g.uniform(1.0, 1.45)
            rot = Matrix.Rotation(g.uniform(0, math.tau), 3, 'Z') @ Matrix.Rotation(g.uniform(-0.6, 0.6), 3, 'X')
            for cross in (0, math.pi / 2):
                R = rot @ Matrix.Rotation(cross, 3, 'Z')
                vs = [bm.verts.new(c + R @ Vector((x * s / 2, 0, y * s / 2))) for (x, y) in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
                f = bm.faces.new(vs); f.material_index = 1
                for lp, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                    lp[uvl].uv = uv
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(BARK); me.materials.append(LEAF)
    for p in me.polygons:
        p.use_smooth = p.material_index == 0
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    print('ARBRE', name, len(me.polygons), 'faces,', len(leaves), 'bouquets')
    return ob


grow(11, 7.5, 1.0, 'arbre_1')
grow(23, 6.5, 1.15, 'arbre_2')
grow(37, 8.5, 0.9, 'arbre_3')

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='AUTO')
print('EXPORT', A.sortie)

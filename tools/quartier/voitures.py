"""
Voitures du quartier, construites par script dans Blender puis exportées en glTF.

    blender -b --factory-startup -P tools/quartier/voitures.py -- --sortie /tmp/voitures_src.glb

Quatre silhouettes aux cotes réelles (citadine, berline, break, petit
utilitaire) et une roue (`roue`, pneu et jante) que le moteur fait tourner.
Chaque caisse part d'un profil latéral extrudé sur la largeur, arrondi par
chanfrein et subdivision, ses passages de roue découpés ; on y pose le vitrage,
les montants, pare-chocs, calandre, optiques, rétroviseurs et plaques.

La peinture est blanche : le moteur teinte chaque voiture (couleur d'instance).
Repère : avant vers +x (Blender), le moteur tourne les voitures dans leur sens.
Les cotes (`TYPES`) sont reprises dans `engine/life.ts` (empattement, voie).
"""
import argparse
import math
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('--sortie', required=True)
A = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, colour, rough, metal=0.0, coat=0.0, alpha=1.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(colour), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.05
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


PAINT = mat('peinture', '#ffffff', 0.32, 0.45, coat=1.0)
GLASS = mat('vitrage', '#1b2228', 0.06, 0.0, alpha=0.82)
TRIM = mat('plastique', '#141518', 0.55)
CHROME = mat('chrome', '#c9ccd0', 0.18, 1.0)
HEAD = mat('phare', '#f4f1e6', 0.1, 0.0, emit='#fff3d2', strength=1.2)
TAIL = mat('feu', '#7a0f0f', 0.2, 0.0, emit='#c0281f', strength=0.8)
PLATE = mat('plaque', '#eef0f2', 0.4)
TYRE = mat('pneu', '#121214', 0.85)
RIM = mat('jante', '#aeb3b8', 0.25, 1.0)
MATS = [PAINT, GLASS, TRIM, CHROME, HEAD, TAIL, PLATE]

# longueur, largeur, empattement, rayon de roue, voie, profil (x de l'arrière à l'avant, z)
TYPES = {
    'citadine': dict(L=3.95, W=1.72, wb=2.50, r=0.30, profile=[(-1.97, 0.32), (-1.97, 0.95), (-1.85, 1.38), (-1.1, 1.47), (0.25, 1.45), (0.85, 1.0), (1.85, 0.84), (1.97, 0.62), (1.97, 0.32)],
                     belt=0.98, glass=[(-1.82, 0.99), (-1.72, 1.36), (-1.05, 1.43), (0.22, 1.41), (0.8, 1.0)]),
    'berline': dict(L=4.62, W=1.80, wb=2.76, r=0.32, profile=[(-2.31, 0.34), (-2.31, 0.92), (-1.95, 1.0), (-1.4, 1.38), (0.25, 1.44), (0.95, 1.02), (2.15, 0.86), (2.31, 0.62), (2.31, 0.34)],
                    belt=0.99, glass=[(-1.88, 1.0), (-1.38, 1.36), (0.22, 1.41), (0.9, 1.02)]),
    'break': dict(L=4.72, W=1.80, wb=2.76, r=0.32, profile=[(-2.36, 0.34), (-2.36, 0.98), (-2.25, 1.44), (0.3, 1.47), (1.0, 1.02), (2.2, 0.86), (2.36, 0.62), (2.36, 0.34)],
                  belt=1.0, glass=[(-2.2, 1.01), (-2.13, 1.42), (0.27, 1.44), (0.95, 1.03)]),
    'utilitaire': dict(L=4.30, W=1.83, wb=2.70, r=0.32, profile=[(-2.15, 0.36), (-2.15, 1.80), (0.75, 1.82), (1.35, 1.12), (2.05, 0.96), (2.15, 0.7), (2.15, 0.36)],
                       belt=1.08, glass=[(0.62, 1.1), (0.7, 1.72), (1.3, 1.13)], cargo=(-2.15, 0.62)),
}


def prism(bm, pts, w, mi):
    """Profil (x, z) extrudé sur la largeur w (y de -w/2 à w/2)."""
    a = [bm.verts.new((x, -w / 2, z)) for (x, z) in pts]
    b = [bm.verts.new((x, w / 2, z)) for (x, z) in pts]
    n = len(pts)
    faces = [bm.faces.new(a[::-1]), bm.faces.new(b)]
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new((a[i], a[j], b[j], b[i])))
    for f in faces:
        f.material_index = mi
    return faces


def box(bm, c, s, mi):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=r['verts'])
    bmesh.ops.translate(bm, vec=c, verts=r['verts'])
    for f in {f for v in r['verts'] for f in v.link_faces}:
        f.material_index = mi


def clip_below(pts, zc):
    """Partie du polygone sous la ligne z = zc (Sutherland-Hodgman)."""
    out = []
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        ina, inb = a[1] <= zc, b[1] <= zc
        if ina:
            out.append(a)
        if ina != inb:
            t = (zc - a[1]) / (b[1] - a[1])
            out.append((a[0] + t * (b[0] - a[0]), zc))
    return out


def car(name, t):
    L, W, wb, R = t['L'], t['W'], t['wb'], t['r']
    # ---- caisse : le bas de caisse seulement (sous la ceinture de caisse), extrudé,
    # chanfreiné et subdivisé, passages de roue découpés ; le pavillon vitré vient par-dessus
    me = bpy.data.meshes.new(name + '_caisse'); bm = bmesh.new()
    prism(bm, clip_below(t['profile'], t['belt'] + 0.02), W, 0)
    if t.get('cargo'):
        # utilitaire : la caisse de chargement monte jusqu'au toit, derrière la cabine
        c0, c1 = t['cargo']
        prism(bm, [(c0, t['belt'] - 0.05), (c1, t['belt'] - 0.05), (c1, 1.80), (c0, 1.80)], W, 0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    body = bpy.data.objects.new(name + '_caisse', me); scene.collection.objects.link(body)
    for m in MATS:
        me.materials.append(m)
    bv = body.modifiers.new('chanfrein', 'BEVEL'); bv.width = 0.09; bv.segments = 3; bv.limit_method = 'ANGLE'
    sd = body.modifiers.new('lissage', 'SUBSURF'); sd.levels = 1; sd.render_levels = 1
    for sx in (-wb / 2, wb / 2):
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=R + 0.05, depth=W + 0.4, location=(sx, 0, R + 0.02), rotation=(math.pi / 2, 0, 0))
        cut = bpy.context.object
        bo = body.modifiers.new('passage', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = cut; bo.solver = 'EXACT'
        bpy.context.view_layer.objects.active = body
        cut.hide_set(True)
    bpy.context.view_layer.objects.active = body
    for m in list(body.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for o in [o for o in scene.objects if o.name.startswith('Cylinder')]:
        bpy.data.objects.remove(o)
    for p in me.polygons:
        p.use_smooth = True
    # ---- pavillon : tout le vitrage (pare-brise, vitres, lunette), en retrait comme une vraie
    # voiture, puis le toit et les montants couleur caisse par-dessus
    bm = bmesh.new()
    g = t['glass']
    Wg = W - 0.12
    prism(bm, g + [(g[-1][0], t['belt'] - 0.03), (g[0][0], t['belt'] - 0.03)], Wg, 1)
    top = max(p[1] for p in g)
    roof = [p for p in g if p[1] > top - 0.08]
    x0, x1 = min(p[0] for p in roof), max(p[0] for p in roof)
    box(bm, ((x0 + x1) / 2, 0, top + 0.02), (x1 - x0 + 0.06, Wg + 0.02, 0.05), 0)
    xs = [p[0] for p in g]
    # montant central seulement : les vitres inclinées de l'avant et de l'arrière sont tenues par le toit
    if not t.get('cargo'):
        for side in (-1, 1):
            box(bm, ((x0 + x1) / 2, side * (Wg / 2 + 0.006), (t['belt'] + top) / 2), (0.07, 0.02, top - t['belt']), 0)
    # pare-chocs, calandre, optiques, rétroviseurs, plaques
    zb = 0.36 + 0.12
    for sgn in (-1, 1):
        box(bm, (sgn * (L / 2 - 0.02), 0, zb), (0.12, W - 0.08, 0.2), 2)
        box(bm, (sgn * (L / 2 + 0.035), 0, zb + 0.02), (0.01, 0.52, 0.11), 6)
        box(bm, (wb * 0.12, sgn * (W / 2 + 0.06), t['belt'] + 0.06), (0.12, 0.11, 0.08), 0)
        for side in (-1, 1):
            box(bm, (sgn * (L / 2 + 0.005), side * (W / 2 - 0.2), 0.78 if sgn > 0 else 0.86), (0.04, 0.3, 0.1 if sgn > 0 else 0.12), 4 if sgn > 0 else 5)
    box(bm, (L / 2 + 0.01, 0, 0.68), (0.03, W * 0.42, 0.12), 2)
    gm = bpy.data.meshes.new(name + '_details'); bm.to_mesh(gm); bm.free()
    for m in MATS:
        gm.materials.append(m)
    det = bpy.data.objects.new(name + '_details', gm); scene.collection.objects.link(det)
    # un seul objet par silhouette
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True); det.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.name = 'voiture_' + name
    body.data.uv_layers.new(name='UVMap')
    print('VOITURE', name, len(body.data.polygons), 'faces')
    return body


for n, t in TYPES.items():
    car(n, t)

# ---------------------------------------------------------------- roue : pneu et jante à cinq branches
bm = bmesh.new()
seg = 24
def ring(r, y):
    return [bm.verts.new((r * math.cos(i / seg * math.tau), y, r * math.sin(i / seg * math.tau))) for i in range(seg)]
prof = [(0.21, -0.1), (0.29, -0.1), (0.31, -0.06), (0.31, 0.06), (0.29, 0.1), (0.21, 0.1)]
rings = [ring(r, y) for (r, y) in prof]
for a, b in zip(rings, rings[1:]):
    for i in range(seg):
        j = (i + 1) % seg
        f = bm.faces.new((a[i], a[j], b[j], b[i])); f.material_index = 0; f.smooth = True
rim_out = ring(0.21, 0.08); hub = ring(0.06, 0.1)
for i in range(seg):
    j = (i + 1) % seg
    f = bm.faces.new((rings[-1][i], rings[-1][j], rim_out[j], rim_out[i])); f.material_index = 1
for k in range(5):
    a = k / 5 * math.tau
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.16, 0.03, 0.04), verts=r['verts'])
    bmesh.ops.translate(bm, vec=(0.1, 0, 0), verts=r['verts'])
    from mathutils import Matrix
    bmesh.ops.rotate(bm, verts=r['verts'], cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, 'Y'))
    bmesh.ops.translate(bm, vec=(0, 0.085, 0), verts=r['verts'])
    for f in {f for v in r['verts'] for f in v.link_faces}:
        f.material_index = 1
disc = bmesh.ops.create_circle(bm, cap_ends=True, segments=seg, radius=0.21)
for v in disc['verts']:
    v.co = Vector((v.co.x, 0.07, v.co.y))
for f in {f for v in disc['verts'] for f in v.link_faces}:
    f.material_index = 1
wm = bpy.data.meshes.new('roue'); bm.to_mesh(wm); bm.free()
wm.materials.append(TYRE); wm.materials.append(RIM)
wo = bpy.data.objects.new('roue', wm); scene.collection.objects.link(wo)
wo.data.uv_layers.new(name='UVMap')

for i, o in enumerate([o for o in scene.objects]):
    o.location = (0, 0, 0)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT')
print('EXPORT', A.sortie, sorted(o.name for o in scene.objects))

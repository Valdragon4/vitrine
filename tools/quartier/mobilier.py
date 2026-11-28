"""
Mobilier urbain du quartier (lampadaire, borne, banc), construit par script dans Blender.

    blender -b --factory-startup -P tools/quartier/mobilier.py -- \
        --bois ~/opt/dl/polyhaven/tex1k --sortie /tmp/mobilier_src.glb

Trois objets nommés (`lampadaire`, `borne`, `banc`), pied à l'origine, aux
cotes réelles ; le moteur les instancie là où il plaçait ses volumes simples.
Fonte peinte vert sombre, lanterne vitrée, lattes de bois (Poly Haven, CC0).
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
ap.add_argument('--bois', required=True)
ap.add_argument('--sortie', required=True)
A = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def plain(name, colour, rough, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(colour), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    return m


FONTE = plain('fonte', '#1f2b25', 0.45, 0.7)
VERRE = plain('lanterne', '#f4ead2', 0.15, 0.0, emit='#ffe2a8', strength=1.5)
BOIS = bpy.data.materials.new('lattes'); BOIS.use_nodes = True
nt = BOIS.node_tree
t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(os.path.expanduser(A.bois), 'wood_cabinet_worn_long_diff.jpg'))
nt.links.new(t.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
nt.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7


def lathe(bm, profile, seg, mat_index=0, z0=0.0):
    """Révolution d'un profil [(rayon, hauteur)] autour de z."""
    rings = []
    for (r, z) in profile:
        rings.append([bm.verts.new((r * math.cos(i / seg * math.tau), r * math.sin(i / seg * math.tau), z + z0)) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((a[i], a[j], b[j], b[i])); f.material_index = mat_index; f.smooth = True
    top = rings[-1]
    if profile[-1][0] > 1e-4:
        f = bm.faces.new(top); f.material_index = mat_index


def obj(name, bm, mats):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    # UV simples (projection cubique) pour les lattes du banc
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=1.0)
    bpy.ops.object.mode_set(mode='OBJECT'); ob.select_set(False)
    return ob


# ---------------------------------------------------------------- lampadaire (4,4 m)
bm = bmesh.new()
# socle cannelé, fût effilé, bagues, puis la lanterne hexagonale
lathe(bm, [(0.16, 0), (0.17, 0.05), (0.14, 0.12), (0.12, 0.35), (0.09, 0.5), (0.075, 0.6), (0.06, 3.7), (0.075, 3.72), (0.075, 3.78), (0.05, 3.8), (0.04, 3.95)], 16)
lathe(bm, [(0.05, 3.95), (0.12, 4.0), (0.16, 4.05)], 6)
lathe(bm, [(0.16, 4.05), (0.2, 4.45)], 6, 1)
lathe(bm, [(0.2, 4.45), (0.23, 4.48), (0.18, 4.55), (0.06, 4.68), (0.03, 4.75), (0.0, 4.8)], 6)
obj('lampadaire', bm, [FONTE, VERRE])

# ---------------------------------------------------------------- borne (0,9 m)
bm = bmesh.new()
lathe(bm, [(0.1, 0), (0.1, 0.06), (0.075, 0.1), (0.07, 0.7), (0.085, 0.72), (0.085, 0.76), (0.07, 0.78), (0.065, 0.84), (0.045, 0.88), (0.0, 0.9)], 14)
obj('borne', bm, [FONTE])

# ---------------------------------------------------------------- banc (1,8 m)
bm = bmesh.new()
def cube(cx, cy, cz, sx, sy, sz, mi, rx=0.0):
    r = bmesh.ops.create_cube(bm, size=1.0)
    vs = r['verts']
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=vs)
    if rx:
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(rx, 3, 'X'))
    bmesh.ops.translate(bm, verts=vs, vec=(cx, cy, cz))
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mi
for k in range(4):   # assise
    cube(0, -0.18 + k * 0.11, 0.45, 1.8, 0.09, 0.035, 1)
for k in range(3):   # dossier incliné
    cube(0, 0.24 + k * 0.03, 0.62 + k * 0.12, 1.8, 0.035, 0.09, 1, -0.25)
for sx in (-0.75, 0.75):   # pieds en fonte
    cube(sx, 0.0, 0.22, 0.05, 0.45, 0.44, 0)
    cube(sx, 0.27, 0.62, 0.05, 0.05, 0.42, 0, -0.25)
obj('banc', bm, [FONTE, BOIS])

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='AUTO')
print('EXPORT', A.sortie, [o.name for o in scene.objects])

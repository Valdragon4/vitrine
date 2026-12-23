"""
Mobilier de rue scanné (Poly Haven, CC0), allégé pour le temps réel et réuni dans un seul fichier.

    python tools/quartier/rue.py -- --modeles <dossier des glTF Poly Haven 1k> --sortie /tmp/rue_src.glb

(module `bpy` 5.x, ou `blender -b -P`). Chaque objet est posé à l'origine, réduit au nombre de
triangles indiqué, et nommé : le moteur l'instancie aux places choisies par `city.ts`. Ensuite :

    gltf-transform resize rue_src.glb a.glb --width 512 --height 512
    gltf-transform etc1s a.glb b.glb && gltf-transform optimize b.glb public/quartier/rue.glb --compress meshopt \
        --texture-compress false --simplify false --palette false --join false --flatten false --instance false
"""
import argparse
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument('--modeles', required=True); ap.add_argument('--sortie', required=True)
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
# nom dans le moteur, dossier Poly Haven, triangles visés
MODELS = [('jardiniere', 'planter_box_01', 2600), ('terrasse', 'outdoor_table_chair_set_01', 3600), ('corbeille', 'metal_trash_can', 1800),
          ('armoire', 'utility_box_02', 1200), ('regard', 'water_manhole_cover', 500), ('arbuste', 'shrub_02', 3000)]
bpy.ops.wm.read_factory_settings(use_empty=True)
keep = set()
for name, d, tris in MODELS:
    before = set(bpy.data.objects)
    p = os.path.join(A.modeles, d)
    bpy.ops.import_scene.gltf(filepath=os.path.join(p, next(f for f in os.listdir(p) if f.endswith('.gltf'))))
    new = [o for o in bpy.data.objects if o not in before]
    mesh = [o for o in new if o.type == 'MESH']
    if d == 'shrub_02':
        mesh = sorted(mesh, key=lambda o: -len(o.data.polygons))[:1]
    bpy.ops.object.select_all(action='DESELECT')
    for o in mesh:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(mesh) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.data.calc_loop_triangles(); n = len(o.data.loop_triangles)
    if n > tris:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
    P = [Vector(c) for c in o.bound_box]; lo = [min(v[i] for v in P) for i in range(3)]; hi = [max(v[i] for v in P) for i in range(3)]
    o.data.transform(__import__('mathutils').Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    o.name = name; o.data.name = name
    for x in [x for x in bpy.data.objects if x.name not in keep and x.name != name]:
        bpy.data.objects.remove(x)
    keep.add(name)
    print('OBJET', name, n, '->', len(o.data.polygons), [round(hi[i] - lo[i], 2) for i in range(3)], [s.material.name for s in o.material_slots])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_yup=True, export_image_format='JPEG')

"""
Passants du quartier, fabriqués avec MakeHuman (MPFB 2, assets CC0 du pack makehuman_system_assets_cc0).

    blender -b -P tools/quartier/passants.py -- --sortie /tmp/passants_src.glb [--basse] [--planche /tmp/planche.png]

Prérequis : MPFB installé comme extension (bl_ext.user_default.mpfb) et le pack d'assets décompressé
dans le dossier de données utilisateur de l'extension
(~/.config/blender/<version>/extensions/.user/user_default/mpfb/data).

Chaque personnage devient un seul maillage skinné (squelette « game_engine » de MPFB, 53 os), une
seule matière et une seule texture :
  1. corps allégé (proxy741, ~1 500 triangles), yeux basse définition, vêtements, chaussures, cheveux ;
  2. le corps caché sous les vêtements est retiré (masques MPFB appliqués), chaque pièce simplifiée ;
  3. les pièces sont fusionnées, leurs UV rangées dans un atlas (une case par pièce) ;
  4. couleur (diffuse × occlusion des vêtements) et alpha (cheveux) cuits dans l'atlas par Cycles.
Aucune animation : le moteur fait marcher, saluer et s'exercer les personnages en tournant les os.

Sortie : un glTF par qualité, un squelette par personnage (`passant_<n>`), à compresser ensuite
(tools/quartier/compresser-passants.sh).
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--sortie', required=True)
ap.add_argument('--basse', action='store_true', help='4 personnages, géométrie et atlas allégés')
ap.add_argument('--planche', help='rendu de contrôle de tous les personnages (PNG)')
A = ap.parse_args(argv)

from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402

# genre (0 femme, 1 homme), âge (0,5 = 25 ans, 1 = 90 ans), corpulence, taille ; origine ; peau ; tenue ; chaussures ; cheveux
PEOPLE = [
    dict(g=1.0, age=0.5, w=0.55, h=0.55, race='caucasian', skin='young_caucasian_male', clothes='male_casualsuit01', shoes='shoes01', hair='short02'),
    dict(g=0.0, age=0.5, w=0.5, h=0.5, race='african', skin='young_african_female', clothes='female_casualsuit01', shoes='shoes03', hair='afro01'),
    dict(g=0.0, age=0.85, w=0.6, h=0.4, race='caucasian', skin='old_caucasian_female', clothes='female_elegantsuit01', shoes='shoes03', hair='bob02'),
    dict(g=1.0, age=0.68, w=0.62, h=0.5, race='asian', skin='middleage_asian_male', clothes='male_casualsuit03', shoes='shoes02', hair='short04'),
    dict(g=0.0, age=0.5, w=0.45, h=0.5, race='asian', skin='young_asian_female', clothes='female_casualsuit02', shoes='shoes06', hair='ponytail01'),
    dict(g=1.0, age=0.88, w=0.5, h=0.45, race='african', skin='old_african_male', clothes='male_elegantsuit01', shoes='shoes04', hair='short01'),
    dict(g=1.0, age=0.45, w=0.5, h=0.65, race='african', skin='young_african_male', clothes='male_casualsuit05', shoes='shoes01', hair='short03'),
    dict(g=0.0, age=0.65, w=0.55, h=0.55, race='caucasian', skin='middleage_caucasian_female', clothes='female_sportsuit01', shoes='shoes06', hair='braid01'),
]
# numéro de chaque personnage (le moteur choisit les rôles par nom : `passant_<n>`) ; en basse, un sous-ensemble
IDS = [0, 1, 2, 4] if A.basse else list(range(len(PEOPLE)))
PEOPLE = [PEOPLE[i] for i in IDS]

# Retouches de textures avant cuisson (pixels, origine en haut à gauche) : le logo MakeHuman des
# t-shirts féminins est recouvert par le pan de tissu uni voisin, fondu sur les bords.
# (image, x source, x cible, y, largeur, hauteur)
RETOUCHES = [
    ('female_casualsuit01_diffuse', 1130, 1460, 330, 315, 290),
    ('female_casualsuit02_diffuse', 1130, 1460, 330, 315, 290),
]


def retouch(img):
    for key, sx, dx, y, w, h in RETOUCHES:
        if key not in os.path.basename(img.filepath) or img.get('retouche'):
            continue
        W, H = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
        rows = slice(H - (y + h), H - y)                # Blender : lignes de bas en haut
        src, dst = px[rows, sx:sx + w].copy(), px[rows, dx:dx + w]
        f = 24                                          # fondu sur les bords
        ramp = np.minimum(np.minimum(np.arange(w)[None, :], np.arange(w)[::-1][None, :]),
                          np.minimum(np.arange(h)[:, None], np.arange(h)[::-1][:, None])).astype(np.float32)
        a = np.clip(ramp / f, 0, 1)[..., None]
        px[rows, dx:dx + w] = dst * (1 - a) + src * a
        img.pixels[:] = px.ravel()
        img['retouche'] = True
        print('RETOUCHE', key)

ATLAS = 512 if A.basse else 1024
# triangles visés par pièce (le corps allégé et les yeux restent tels quels)
BUDGET = {'clothes': 1000 if A.basse else 2200, 'hair': 300 if A.basse else 700, 'shoes': 160 if A.basse else 400}

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 1


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def activate(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def make(k, p):
    info = HumanService._create_default_human_info_dict()
    info['phenotype'].update({'gender': p['g'], 'age': p['age'], 'muscle': 0.5, 'weight': p['w'], 'height': p['h']})
    info['phenotype']['race'] = {r: (1.0 if r == p['race'] else 0.0) for r in ('asian', 'caucasian', 'african')}
    info['proxy'] = 'proxy741/proxy741.proxy'
    info['rig'] = 'game_engine'
    info['skin_mhmat'] = f"{p['skin']}/{p['skin']}.mhmat"
    info['skin_material_type'] = 'MAKESKIN'
    info['hair'] = f"{p['hair']}/{p['hair']}.mhclo"
    info['eyes'] = 'low-poly/low-poly.mhclo'
    info['clothes'] = [f"{p['clothes']}/{p['clothes']}.mhclo", f"{p['shoes']}/{p['shoes']}.mhclo"]
    info['alternative_materials'] = {}
    settings = HumanService.get_default_deserialization_settings()
    settings['subdiv_levels'] = 0
    before = set(bpy.data.objects)
    basemesh = HumanService.deserialize_from_dict(info, settings)
    new = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in new if o.type == 'ARMATURE')
    parts = [o for o in new if o.type == 'MESH' and o is not basemesh]

    # le corps caché sous les vêtements disparaît (masques MPFB), puis chaque pièce est simplifiée
    report = []
    for o in parts:
        activate(o)
        for m in [m for m in o.modifiers if m.type == 'MASK']:
            bpy.ops.object.modifier_apply(modifier=m.name)
        kind = 'hair' if p['hair'] in o.name else 'shoes' if p['shoes'] in o.name else 'clothes' if p['clothes'] in o.name else None
        n0 = tris(o)
        if kind and n0 > BUDGET[kind]:
            d = o.modifiers.new('simplifier', 'DECIMATE')
            d.ratio = BUDGET[kind] / n0
            d.use_collapse_triangulate = True
            bpy.ops.object.modifier_move_to_index(modifier=d.name, index=0)
            bpy.ops.object.modifier_apply(modifier=d.name)
        report.append(f'{o.name.split(".")[-1]} {n0}->{tris(o)}')
    bpy.data.objects.remove(basemesh, do_unlink=True)

    # une seule pièce : les groupes de sommets (poids des os) se fusionnent par nom
    bpy.ops.object.select_all(action='DESELECT')
    body = next(o for o in parts if 'proxy741' in o.name)
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    mesh = body
    mesh.name = f'passant_{k}_corps'
    rig.name = f'passant_{k}'
    me = mesh.data

    # atlas : une case par matière, les plus grandes pour les pièces les plus visibles
    order = sorted(range(len(me.materials)), key=lambda i: -sum(1 for poly in me.polygons if poly.material_index == i))
    cells = [(0, 0, .5), (.5, 0, .5), (0, .5, .5), (.5, .5, .25), (.75, .5, .25), (.5, .75, .25), (.75, .75, .25)]
    cell = {mi: cells[r] for r, mi in enumerate(order)}
    src = me.uv_layers['UVMap']
    atlas_uv = me.uv_layers.new(name='atlas')
    pad = 2 / ATLAS
    for poly in me.polygons:
        u0, v0, s = cell[poly.material_index]
        for li in poly.loop_indices:
            u, v = src.data[li].uv
            u, v = u % 1.0 if u not in (1.0,) else 1.0, v % 1.0 if v not in (1.0,) else 1.0
            atlas_uv.data[li].uv = (u0 + pad + u * (s - 2 * pad), v0 + pad + v * (s - 2 * pad))
    me.uv_layers.active = atlas_uv            # cible de la cuisson
    src.active_render = True                  # les textures d'origine se lisent sur leur UV

    for m in me.materials:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                retouch(n.image)

    # cuisson : couleur puis alpha, en émission (aucun éclairage), dans deux images
    def bake(socket_name, name, default):
        img = bpy.data.images.new(name, ATLAS, ATLAS, alpha=False, float_buffer=False)
        img.colorspace_settings.name = 'sRGB' if socket_name == 'Base Color' else 'Non-Color'
        undo = []
        for m in me.materials:
            nt = m.node_tree
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            em = nt.nodes.new('ShaderNodeEmission')
            inp = bsdf.inputs[socket_name]
            if inp.is_linked:
                nt.links.new(inp.links[0].from_socket, em.inputs['Color'])
            else:
                v = inp.default_value
                em.inputs['Color'].default_value = (v[0], v[1], v[2], 1) if hasattr(v, '__len__') else (v, v, v, 1)
            prev = out.inputs['Surface'].links[0].from_socket
            nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
            tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
            for n in nt.nodes:
                n.select = False
            tex.select = True; nt.nodes.active = tex
            undo.append((nt, em, tex, prev, out))
        activate(mesh)
        sc.render.bake.margin = 4
        bpy.ops.object.bake(type='EMIT')
        for nt, em, tex, prev, out in undo:
            nt.links.new(prev, out.inputs['Surface'])
            nt.nodes.remove(em); nt.nodes.remove(tex)
        return img

    col = bake('Base Color', f'passant_{k}_couleur', None)
    alp = bake('Alpha', f'passant_{k}_alpha', None)
    rgba = np.array(col.pixels[:], dtype=np.float32).reshape(-1, 4)
    a = np.array(alp.pixels[:], dtype=np.float32).reshape(-1, 4)[:, 0]
    rgba[:, 3] = a
    img = bpy.data.images.new(f'passant_{k}', ATLAS, ATLAS, alpha=True)
    img.pixels[:] = rgba.ravel()
    img.file_format = 'PNG'
    img.filepath_raw = os.path.join(os.path.dirname(os.path.abspath(A.sortie)), f'passant_{k}.png')
    img.save()
    img.colorspace_settings.name = 'sRGB'

    # une seule matière : atlas, découpe alpha (cheveux), peau et tissu mats
    mat = bpy.data.materials.new(f'passant_{k}'); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.8
    mat.surface_render_method = 'DITHERED'
    me.materials.clear(); me.materials.append(mat)
    for poly in me.polygons:
        poly.material_index = 0
    me.uv_layers.remove(src)
    atlas_uv.name = 'UVMap'; atlas_uv.active_render = True
    rig.location.x = IDS.index(k) * 1.0  # côte à côte pour la planche ; remis à 0 à l'export
    print(f'PASSANT {k} {" | ".join(report)} | total {tris(mesh)} triangles, {len(me.vertices)} sommets')
    return rig, mesh


made = [make(k, p) for k, p in zip(IDS, PEOPLE)]

if A.planche:
    sc.cycles.samples = 32
    sc.render.resolution_x, sc.render.resolution_y = 260 * len(made), 640
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(2.2, len(made) * 1.0 * 1.02)
    sc.collection.objects.link(cam); sc.camera = cam
    cam.location = ((len(made) - 1) / 2, -8, 0.9); cam.rotation_euler = (math.radians(90), 0, 0)
    sun = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN'))
    sun.data.energy = 3.5; sun.rotation_euler = (math.radians(55), 0, math.radians(25)); sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new('ciel'); sc.world.color = (0.55, 0.6, 0.66)
    sc.render.filepath = A.planche
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(sun)

for rig, _ in made:
    rig.location.x = 0.0
bpy.ops.object.select_all(action='DESELECT')
for rig, mesh in made:
    rig.select_set(True); mesh.select_set(True)
bpy.ops.export_scene.gltf(filepath=A.sortie, export_format='GLB', use_selection=True, export_apply=False,
                          export_skins=True, export_animations=False, export_yup=True, export_image_format='AUTO')
print('EXPORT', A.sortie)

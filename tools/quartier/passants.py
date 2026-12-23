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

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ap = argparse.ArgumentParser()
ap.add_argument('--sortie', required=True)
ap.add_argument('--basse', action='store_true', help='4 personnages, géométrie et atlas allégés')
ap.add_argument('--planche', help='rendu de contrôle de tous les personnages (PNG)')
ap.add_argument('--seuls', help='numéros à fabriquer, séparés par des virgules (essais)')
A = ap.parse_args(argv)

import addon_utils  # noqa: E402
if not addon_utils.check('bl_ext.user_default.mpfb')[1]:       # module Python `bpy` : rien n'est activé d'office
    addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

# genre (0 femme, 1 homme), âge (0,5 = 25 ans, 1 = 90 ans), corpulence, taille ; origine ; peau ; cheveux ;
# tenue, du dessus vers le dessous : (vêtement, teinte ou None, rôle). Les rôles règlent le budget de
# triangles et ce qui est retiré parce que caché : `haut` recouvre `dessous` et `bas`, `chapeau` les cheveux.
P = lambda g, age, w, h, race, skin, hair, *wear: dict(g=g, age=age, w=w, h=h, race=race, skin=skin, hair=hair, wear=wear)  # noqa: E731
PEOPLE = [
    P(1.0, 0.5, 0.55, 0.55, 'caucasian', 'young_caucasian_male', 'short02', ('elvs_hooded_sweat_jacket1', '#46505c', 'haut'), ('mindfront_male_trousers_1', None, 'bas'), ('culturalibre_sneakers', '#8d8f90', 'pieds')),
    P(0.0, 0.5, 0.5, 0.5, 'african', 'young_african_female', 'afro01', ('toigo_basic_tucked_t-shirt', '#3f7f86', 'haut'), ('punkduck_female_tight_jeans', '#2a2c33', 'bas'), ('punkduck_comfortable_sneakers', None, 'pieds')),
    P(0.0, 0.85, 0.6, 0.4, 'caucasian', 'old_caucasian_female', 'bob02', ('mindfront_knitted_sweater_01', '#d8cdb8', 'haut'), ('elvs_jeans_straight_leg', '#2b2e36', 'bas'), ('shoes03', None, 'pieds')),
    P(1.0, 0.68, 0.62, 0.5, 'asian', 'middleage_asian_male', 'short04', ('mindfront_knitted_sweater_01', '#4c5a50', 'haut'), ('mindfront_male_trousers_2', None, 'bas'), ('mindfront_shoes_oxford_male', None, 'pieds')),
    # Lucie : long manteau camel ouvert sur un pull, bonnet de laine jade
    P(0.0, 0.5, 0.45, 0.5, 'asian', 'young_asian_female', 'ponytail01', ('mindfront_cardigan_long_open_front', '#94775a', 'haut'), ('mindfront_knitted_sweater_02', '#d9d0bd', 'dessous'), ('punkduck_female_tight_jeans', None, 'bas'), ('punkduck_female_half-boots', None, 'pieds'), ('mindfront_knitted_hat_01', '#2fa77c', 'chapeau')),
    P(1.0, 0.88, 0.5, 0.45, 'african', 'old_african_male', 'short01', ('toigo_male_suit_tie_and_jacket', None, 'haut'), ('shoes04', None, 'pieds')),
    P(1.0, 0.45, 0.5, 0.65, 'african', 'young_african_male', 'short01', ('toigo_fisherman_sweater', '#b08a3c', 'haut'), ('mindfront_male_trousers_2', '#2c3442', 'bas'), ('punkduck_comfortable_sneakers', None, 'pieds')),
    P(0.0, 0.65, 0.55, 0.55, 'caucasian', 'middleage_caucasian_female', 'braid01', ('elvs_hooded_sweat_jacket1', '#6d3f4a', 'haut'), ('punkduck_female_tight_jeans', None, 'bas'), ('punkduck_comfortable_sneakers', None, 'pieds')),
    P(0.0, 0.6, 0.5, 0.6, 'caucasian', 'middleage_caucasian_female', 'bob01', ('mindfront_cardigan_long_open_front', '#2f3846', 'haut'), ('mindfront_knitted_sweater_01', '#b9b4aa', 'dessous'), ('punkduck_female_tight_jeans', '#24262b', 'bas'), ('punkduck_female_half-boots', None, 'pieds')),
    P(1.0, 0.72, 0.6, 0.6, 'caucasian', 'middleage_caucasian_male', 'short04', ('toigo_male_double-breasted_suit', None, 'haut'), ('shoes02', None, 'pieds')),
    P(0.0, 0.48, 0.52, 0.45, 'caucasian', 'young_caucasian_female', 'long01', ('mindfront_knitted_sweater_02', None, 'haut'), ('punkduck_female_tight_jeans', None, 'bas'), ('punkduck_female_half-boots', None, 'pieds')),
]
# numéro de chaque personnage (le moteur choisit les rôles par nom : `passant_<n>`) ; en basse, un sous-ensemble
IDS = [0, 1, 2, 4] if A.basse else list(range(len(PEOPLE)))
if A.seuls:
    IDS = [int(i) for i in A.seuls.split(',')]
PEOPLE = [PEOPLE[i] for i in IDS]

# Retouches de textures avant cuisson (pixels, origine en haut à gauche) : le logo MakeHuman des
# t-shirts féminins est recouvert par le pan de tissu uni voisin, fondu sur les bords.
# (image, x source, x cible, y, largeur, hauteur)
RETOUCHES = [
    ('female_casualsuit01_diffuse', 1130, 1460, 330, 315, 290),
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
# triangles visés par pièce
BUDGET = {k: v[A.basse] for k, v in dict(corps=(4600, 1100), cheveux=(1700, 450), haut=(3000, 800), dessous=(900, 250), bas=(1500, 420), pieds=(700, 180), chapeau=(448, 260)).items()}


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c], dtype=np.float32)


def hide_under(inner, outer, reach, above=None):
    """Retire de `inner` les faces que `outer` recouvre (rayon vers l'extérieur) : plus rien ne le traverse."""
    import bmesh
    tree = BVHTree.FromObject(outer, bpy.context.evaluated_depsgraph_get())
    bm = bmesh.new(); bm.from_mesh(inner.data); bm.normal_update()
    M = outer.matrix_world.inverted() @ inner.matrix_world
    dead = set()
    for v in bm.verts:
        p = M @ v.co; n = (M.to_3x3() @ v.normal).normalized()
        near = tree.find_nearest(p)
        if (tree.ray_cast(p, n, reach)[0] is not None or (near[0] is not None and near[3] < 0.012)) and (above is None or p.z > above):
            dead.add(v)
    faces = [f for f in bm.faces if all(v in dead for v in f.verts)]
    bmesh.ops.delete(bm, geom=faces, context='FACES')
    bm.to_mesh(inner.data); bm.free()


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


from bl_ext.user_default.mpfb.services.locationservice import LocationService  # noqa: E402
CLOTHES = os.path.join(LocationService.get_user_data(), 'clothes')


def make(k, p):
    info = HumanService._create_default_human_info_dict()
    info['phenotype'].update({'gender': p['g'], 'age': p['age'], 'muscle': 0.5, 'weight': p['w'], 'height': p['h']})
    info['phenotype']['race'] = {r: (1.0 if r == p['race'] else 0.0) for r in ('asian', 'caucasian', 'african')}
    kind_ = 'male' if p['g'] > 0.5 else 'female'
    info['proxy'] = f'{kind_}_generic/{kind_}_generic.proxy'
    info['rig'] = 'game_engine'
    info['skin_mhmat'] = f"{p['skin']}/{p['skin']}.mhmat"
    info['skin_material_type'] = 'MAKESKIN'
    info['hair'] = f"{p['hair']}/{p['hair']}.mhclo"
    info['eyes'] = 'low-poly/low-poly.mhclo'
    info['eyebrows'] = 'eyebrow001/eyebrow001.mhclo'
    info['clothes'] = [f'{c}/{next(f for f in os.listdir(os.path.join(CLOTHES, c)) if f.endswith(".mhclo"))}' for c, _, _ in p['wear']]
    info['alternative_materials'] = {}
    settings = HumanService.get_default_deserialization_settings()
    settings['subdiv_levels'] = 0
    before = set(bpy.data.objects)
    basemesh = HumanService.deserialize_from_dict(info, settings)
    new = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in new if o.type == 'ARMATURE')
    parts = [o for o in new if o.type == 'MESH' and o is not basemesh]

    # le corps caché sous les vêtements disparaît (masques MPFB), puis chaque pièce est simplifiée
    report, role, tint = [], {}, {}
    for o in parts:
        activate(o)
        for m in [m for m in o.modifiers if m.type == 'MASK']:
            bpy.ops.object.modifier_apply(modifier=m.name)
        w = next((w for w in p['wear'] if w[0] in o.name), None)
        role[o.name] = w[2] if w else 'cheveux' if p['hair'] in o.name else 'corps' if 'generic' in o.name else 'yeux' if 'low-poly' in o.name else 'sourcils'
        tint[o.name] = w[1] if w else None
    by = {role[o.name]: o for o in parts}
    if 'dessous' in by:
        hide_under(by['dessous'], by['haut'], 0.10)
    if 'bas' in by:
        top = by.get('dessous', by['haut'])
        zs = sorted((top.matrix_world @ v.co).z for v in top.data.vertices)
        hem = zs[len(zs) // 100]                                   # ourlet : tout ce qui est au-dessus est caché
        hide_under(by['bas'], top, 0.14, hem + 0.03)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(by['bas'].data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all((by['bas'].matrix_world @ v.co).z > hem + 0.05 for v in f.verts)], context='FACES')
        bm.to_mesh(by['bas'].data); bm.free()
        # bottes portées par-dessus le pantalon
        hide_under(by['bas'], by['pieds'], 0.05)
    if 'chapeau' in by:
        zs = [(by['chapeau'].matrix_world @ v.co).z for v in by['chapeau'].data.vertices]
        hide_under(by['cheveux'], by['chapeau'], 0.08, min(zs) + 0.012)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(by['cheveux'].data); mid = min(zs) + 0.035
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all((by['cheveux'].matrix_world @ v.co).z > mid for v in f.verts)], context='FACES')
        bm.to_mesh(by['cheveux'].data); bm.free()
    for o in parts:
        activate(o)
        n0, b_ = tris(o), BUDGET.get(role[o.name])
        if b_ and n0 > b_:
            d = o.modifiers.new('simplifier', 'DECIMATE')
            d.ratio = b_ / n0
            d.use_collapse_triangulate = True
            bpy.ops.object.modifier_move_to_index(modifier=d.name, index=0)
            bpy.ops.object.modifier_apply(modifier=d.name)
        report.append(f'{role[o.name]} {n0}->{tris(o)}')
    bpy.data.objects.remove(basemesh, do_unlink=True)
    # le visage a sa propre case d'atlas : on le sépare du reste de la peau par une matière jumelle
    body = by['corps']
    neck = (rig.matrix_world @ rig.data.bones['neck_01'].head_local).z
    skin = body.data.materials[0].copy(); body.data.materials.append(skin); si_ = len(body.data.materials) - 1
    for poly in body.data.polygons:
        if (body.matrix_world @ poly.center).z < neck:
            poly.material_index = si_
    mat_role = {}
    for o in parts:
        for m in o.data.materials:
            mat_role[m.name] = (role[o.name], tint[o.name])
    mat_role[skin.name] = ('peau', None)

    # une seule pièce : les groupes de sommets (poids des os) se fusionnent par nom
    for o in parts:
        o.data.uv_layers.active.name = 'UVMap'
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    mesh = body
    mesh.name = f'passant_{k}_corps'
    rig.name = f'passant_{k}'
    me = mesh.data

    # atlas : deux grandes cases (visage, vêtement du dessus), huit petites ; chaque pièce y est étirée
    # sur la seule partie de sa texture qui sert, pour ne pas gâcher de pixels
    BIG = ['corps', 'haut']
    cells = [(0, 0, .5), (.5, 0, .5)] + [(x / 4, y, .25) for y in (.5, .75) for x in range(4)]
    used = sorted({poly.material_index for poly in me.polygons}, key=lambda i: (BIG + ['x'] * 9).index(mat_role[me.materials[i].name][0]) if mat_role[me.materials[i].name][0] in BIG else 5)
    cell, free = {}, cells[2:]
    for mi in used:
        rl = mat_role[me.materials[mi].name][0]
        cell[mi] = cells[BIG.index(rl)] if rl in BIG and cells[BIG.index(rl)] not in cell.values() else free.pop(0)
    src = me.uv_layers['UVMap']
    atlas_uv = me.uv_layers.new(name='atlas')
    src = me.uv_layers['UVMap']
    wrap = lambda t: t if 0 <= t <= 1 else t % 1.0  # noqa: E731
    span = {}
    for poly in me.polygons:
        q = span.setdefault(poly.material_index, [9, 9, -9, -9])
        for li in poly.loop_indices:
            u, v = map(wrap, src.data[li].uv)
            q[0], q[1], q[2], q[3] = min(q[0], u), min(q[1], v), max(q[2], u), max(q[3], v)
    pad = 3 / ATLAS
    for poly in me.polygons:
        u0, v0, s = cell[poly.material_index]; q = span[poly.material_index]
        for li in poly.loop_indices:
            u, v = map(wrap, src.data[li].uv)
            u, v = (u - q[0]) / max(1e-4, q[2] - q[0]), (v - q[1]) / max(1e-4, q[3] - q[1])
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
    # teintures : la couleur change, le tissage et les plis restent (on garde les écarts de luminance)
    px = rgba.reshape(ATLAS, ATLAS, 4)
    for mi, (u0, v0, sz) in cell.items():
        t = mat_role[me.materials[mi].name][1]
        if not t:
            continue
        box_ = px[int(v0 * ATLAS):int((v0 + sz) * ATLAS), int(u0 * ATLAS):int((u0 + sz) * ATLAS)]
        c = box_[..., :3]; L_ = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) @ np.array([.2126, .7152, .0722], dtype=np.float32)
        on = L_ > 0.0005; ref = np.median(L_[on]) if on.any() else 1
        out = np.clip(lin(t)[None, None] * np.clip((L_ / ref) ** 0.85, 0.15, 2.6)[..., None], 0, 1)
        box_[..., :3] = np.where(out <= .0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - .055)
    rgba = px.reshape(-1, 4)
    img = bpy.data.images.new(f'passant_{k}', ATLAS, ATLAS, alpha=True)
    img.pixels[:] = rgba.ravel()
    img.file_format = 'PNG'
    img.filepath_raw = os.path.join(os.path.dirname(os.path.abspath(A.sortie)), f'passant_{k}.png')
    img.save()
    img.colorspace_settings.name = 'sRGB'

    # relief : mailles, plis et coutures, depuis les normales des matières d'origine
    nimg = None
    if not A.basse:
        nimg = bpy.data.images.new(f'passant_{k}_relief', 1024, 1024, alpha=False); nimg.colorspace_settings.name = 'Non-Color'
        tmp = []
        for m in me.materials:
            nt = m.node_tree; tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = nimg
            for n in nt.nodes:
                n.select = False
            tx.select = True; nt.nodes.active = tx; tmp.append((nt, tx))
        activate(mesh)
        bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=4)
        for nt, tx in tmp:
            nt.nodes.remove(tx)
        nimg.scale(512, 512)
        nimg.file_format = 'PNG'; nimg.filepath_raw = os.path.join(os.path.dirname(os.path.abspath(A.sortie)), f'passant_{k}_relief.png'); nimg.save()

    # une seule matière : atlas, découpe alpha (cheveux), peau et tissu mats
    mat = bpy.data.materials.new(f'passant_{k}'); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.8
    if nimg:
        nx = nt.nodes.new('ShaderNodeTexImage'); nx.image = nimg
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nx.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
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

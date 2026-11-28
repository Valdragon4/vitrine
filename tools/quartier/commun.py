"""
Outils communs des bâtiments du quartier modélisés dans Blender (sport-santé,
salle des fêtes, maison des associations ; la boulangerie a son propre script).

Principe des matières : un bâtiment n'embarque AUCUNE texture. Une matière
« surface » s'appelle `surface:<nom>:<teinte>` (nom de la bibliothèque PBR de
la ville : plaster, brick, stone, tiles, slate, zinc, concrete, wood…) ; le
moteur lui substitue la matière photographique partagée, à la bonne échelle
(UV en mètres). Les autres matières (peintures, verre, métaux) sont simples.
Seule l'occlusion ambiante, cuite par bâtiment, voyage dans le fichier.

Coordonnées écrites dans le repère du moteur : x le long de la façade, y en
haut, z vers la rue (la façade est en z = d/2). P() convertit vers Blender.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def P(x, y, z):
    return Vector((x, -z, y))


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


_MATS = {}


def surface(name, tint='#ffffff'):
    """Matière photographique partagée de la ville (substituée par le moteur)."""
    key = f'surface:{name}:{tint}'
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new(key); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(tint), 1)
    b.inputs['Roughness'].default_value = 0.85
    _MATS[key] = m
    return m


def plain(name, colour, rough=0.5, metal=0.0, alpha=1.0, emit=None, strength=0.0):
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(colour), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    _MATS[name] = m
    return m


class Builder:
    """Accumule les pièces d'un bâtiment (un objet par pièce), puis les fond en un seul objet."""

    def __init__(self, name):
        self.name = name
        self.objs = []

    def _add(self, bm, mat, name='piece'):
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        ob.data.materials.append(mat)
        self.objs.append(ob)
        return ob

    def box(self, mat, cx, cy, cz, w, h, d, ry=0.0, rx=0.0):
        """Pavé centré (cx, cy, cz), w le long de x, h en hauteur, d le long de z ; tourné de rx puis ry."""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
        c, s = math.cos(ry), math.sin(ry)
        cxr, sxr = math.cos(rx), math.sin(rx)
        for v in bm.verts:
            x, y, z = v.co.x * w, v.co.z * h, -v.co.y * d
            y, z = y * cxr - z * sxr, y * sxr + z * cxr
            x, z = x * c + z * s, -x * s + z * c
            v.co = P(cx + x, cy + y, cz + z)
        return self._add(bm, mat)

    def prism(self, mat, pts, depth, c, axis='z'):
        """Polygone (a, b) extrudé : axis='z' → (x, y) sur une épaisseur en z autour de c ;
        axis='x' → (z, y) sur une épaisseur en x autour de c."""
        bm = bmesh.new()
        vs = [bm.verts.new(P(a, b, c - depth / 2) if axis == 'z' else P(c - depth / 2, b, a)) for (a, b) in pts]
        f = bm.faces.new(vs)
        ext = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)], vec=P(0, 0, depth) if axis == 'z' else P(depth, 0, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._add(bm, mat)

    def cyl(self, mat, a, b, r, seg=16, r2=None):
        pa, pb = P(*a), P(*b)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=(pb - pa).length)
        rot = Vector((0, 0, 1)).rotation_difference((pb - pa).normalized()).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(pa + pb) / 2)
        return self._add(bm, mat)

    def text(self, mat, body, size, cx, cy, cz, ry=0.0, depth=0.01, align='CENTER'):
        """Lettres en relief sur une façade (plan x-y du moteur, tournées de ry)."""
        bpy.ops.object.text_add()
        t = bpy.context.object
        t.data.body = body; t.data.size = size; t.data.extrude = depth; t.data.resolution_u = 3
        t.data.align_x = align; t.data.align_y = 'CENTER'
        t.location = P(cx, cy, cz); t.rotation_euler = (math.pi / 2, 0, ry)
        bpy.ops.object.convert(target='MESH')
        t.data.materials.clear(); t.data.materials.append(mat)
        self.objs.append(t)
        return t

    def wall(self, mat, w, h, t, cx, cz, holes, plinth=None, plinth_h=0.0, y0=0.0, axis='x'):
        """Mur percé d'ouvertures [a0, a1, y0, y1] (a le long du mur) ; axis='x' : mur en z = cz
        le long de x ; axis='z' : mur en x = cz le long de z."""
        for (a, y, pw, ph) in pieces(w, h, [[o[0] - cx, o[1] - cx, o[2], o[3]] for o in holes]):
            m = plinth if plinth is not None and y + ph / 2 <= plinth_h + 1e-3 else mat
            if axis == 'x':
                self.box(m, cx + a, y0 + y, cz, pw, ph, t)
            else:
                self.box(m, cz, y0 + y, cx + a, t, ph, pw)

    def window(self, frame, glass, x, y, z, w, h, sill=None, surround=None, axis='x', side=1, mullion=True, depth=0.12):
        """Fenêtre posée dans une ouverture : châssis en retrait de `depth`, vitre, appui et encadrement.
        axis='x' : façade en z = z (vers +z si side = 1) ; axis='z' : pignon en x = x."""
        def B(m, a, yy, dz, sw, sh, sd):
            if axis == 'x':
                self.box(m, x + a, yy, z + side * dz, sw, sh, sd)
            else:
                self.box(m, x + side * dz, yy, z + a, sd, sh, sw)
        d = -depth
        B(glass, 0, y, d - 0.01, w - 0.06, h - 0.06, 0.012)
        for a in (-w / 2 + 0.03, w / 2 - 0.03):
            B(frame, a, y, d, 0.06, h, 0.07)
        for yy in (y - h / 2 + 0.03, y + h / 2 - 0.03):
            B(frame, 0, yy, d, w, 0.06, 0.07)
        if mullion:
            B(frame, 0, y, d, 0.05, h, 0.06)
            B(frame, 0, y + h * 0.18, d, w, 0.035, 0.05)
        if sill is not None:
            B(sill, 0, y - h / 2 - 0.05, 0.08, w + 0.3, 0.1, 0.26)
        if surround is not None:
            B(surround, 0, y + h / 2 + 0.09, 0.015, w + 0.36, 0.18, 0.06)
            for a in (-w / 2 - 0.09, w / 2 + 0.09):
                B(surround, a, y, 0.015, 0.18, h, 0.06)

    def join(self):
        bpy.ops.object.select_all(action='DESELECT')
        for o in self.objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.objs[0]
        bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = self.name
        return ob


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


def metric_uv(ob):
    """UV0 en mètres, projection plane par face (les matières photographiques s'y répètent à l'échelle)."""
    me = ob.data
    if 'UVMap' not in me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers['UVMap'].data
    up = Vector((0, 0, 1))
    for poly in me.polygons:
        n = poly.normal
        u = up.cross(n)
        if u.length < 1e-4:
            u = Vector((1, 0, 0))
        u.normalize(); v = n.cross(u).normalized()
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co.dot(u), co.dot(v))


def finish(builder, out, ao_size=1024, samples=48, bake=True):
    """Fond le bâtiment, pose les UV, cuit l'occlusion (UV « AO ») et exporte en glTF."""
    for o in builder.objs:
        metric_uv(o)
    ob = builder.join()
    me = ob.data
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.object.mode_set(mode='OBJECT')
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(35))
    ao_uv = me.uv_layers.new(name='AO'); me.uv_layers.active = ao_uv
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers['UVMap'].active_render = True
    print('BATIMENT', builder.name, len(me.vertices), 'sommets', len(me.polygons), 'faces', len(me.materials), 'matières')
    if bake:
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
        sc.render.bake.margin = 6
        ao = bpy.data.images.new(builder.name + '_ao', ao_size, ao_size, alpha=False)
        ao.colorspace_settings.name = 'Non-Color'
        for m in me.materials:
            nt = m.node_tree
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = ao; n.name = 'AO_BAKE'
            uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'AO'
            nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
            for x in nt.nodes:
                x.select = False
            n.select = True; nt.nodes.active = n
        me.uv_layers.active = me.uv_layers['AO']
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO')
        ao.filepath_raw = os.path.splitext(out)[0] + '_ao.png'; ao.file_format = 'PNG'; ao.save()
        grp = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        if not grp.interface.items_tree:
            grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        for m in me.materials:
            if m.surface_render_method == 'BLENDED':
                continue  # verres : pas d'occlusion
            nt = m.node_tree
            g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(nt.nodes['AO_BAKE'].outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])
    me.uv_layers.active = me.uv_layers['UVMap']
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='AUTO')
    print('EXPORT', out)

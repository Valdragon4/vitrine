"""
Voitures du quartier, construites par script dans Blender puis exportées en glTF.

    blender -b --factory-startup -P tools/quartier/voitures.py -- --sortie /tmp/voitures_src.glb

Quatre silhouettes aux cotes réelles (citadine, berline, break, petit
utilitaire) et une roue (`roue`, pneu et jante) que le moteur fait tourner.
La caisse est tendue sur 73 sections le long de la voiture (galbe des flancs,
épaule, nez et poupe arrondis, ailes élargies), ses passages de roue découpés.
Le pavillon est fait d'anneaux inclinés ; les vitres y sont en retrait, ce qui
dessine les montants. Optiques, calandre, jeux de portes et plaques sont
projetés sur la carrosserie : ils en épousent les courbes.

La peinture est blanche : le moteur teinte chaque voiture (couleur d'instance).
Repère : avant vers +x (Blender), le moteur tourne les voitures dans leur sens.
Les cotes (`TYPES`) sont reprises dans `engine/life.ts` (empattement, voie).
"""
import argparse
import math
import sys

import bpy  # avant bmesh : le module Python (pip) le fournit
import bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ap = argparse.ArgumentParser()
ap.add_argument('--sortie', required=True)
ap.add_argument('--planche', help='rendu de contrôle (PNG)')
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
LENS = mat('optique', '#5f676e', 0.12, 0.7, coat=1.0)
MATS = [PAINT, GLASS, TRIM, CHROME, HEAD, TAIL, PLATE, LENS]

# Courbes de chaque silhouette, de l'arrière (x < 0) à l'avant : hauteur du capot, de la ceinture
# et du coffre (`top`), puis le pavillon : (x, z) du pied de lunette au pied de pare-brise.
TYPES = {
    'citadine': dict(L=3.95, W=1.74, wb=2.50, r=0.30, belt=0.93, roof=1.47,
                     top=[(-1.98, 0.90), (-1.5, 0.95), (0.4, 0.93), (0.95, 0.96), (1.45, 0.87), (1.80, 0.75), (1.98, 0.63)],
                     cab=dict(rear=(-1.90, -1.62), front=(1.02, 0.18)), pillars=(-0.95, -0.1), hatch=True),
    'berline': dict(L=4.62, W=1.82, wb=2.76, r=0.32, belt=0.94, roof=1.44,
                    top=[(-2.31, 0.88), (-1.9, 1.0), (-1.4, 1.01), (0.5, 0.94), (1.05, 0.97), (1.7, 0.88), (2.12, 0.75), (2.31, 0.62)],
                    cab=dict(rear=(-1.72, -0.95), front=(1.12, 0.22)), pillars=(-0.85, 0.02), hatch=False),
    'break': dict(L=4.72, W=1.82, wb=2.76, r=0.32, belt=0.95, roof=1.49,
                  top=[(-2.36, 0.92), (-1.9, 0.97), (0.5, 0.95), (1.05, 0.98), (1.75, 0.89), (2.17, 0.76), (2.36, 0.63)],
                  cab=dict(rear=(-2.26, -1.98), front=(1.12, 0.22)), pillars=(-1.0, 0.0), hatch=True),
    'utilitaire': dict(L=4.40, W=1.84, wb=2.80, r=0.32, belt=1.06, roof=1.84,
                       top=[(-2.20, 1.02), (0.6, 1.06), (1.15, 1.08), (1.62, 0.97), (2.02, 0.82), (2.20, 0.68)],
                       cab=dict(rear=(-2.17, -2.12), front=(1.30, 0.62)), pillars=(-0.35,), hatch=True, van=True),
}


def curve(pts, x):
    """Interpolation monotone (Hermite cubique, pentes limitées) : pas d'ondulation entre les points."""
    X = [p[0] for p in pts]; Y = [p[1] for p in pts]
    if x <= X[0]:
        return Y[0]
    if x >= X[-1]:
        return Y[-1]
    d = [(Y[i + 1] - Y[i]) / (X[i + 1] - X[i]) for i in range(len(X) - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, len(d))] + [d[-1]]
    i = next(k for k in range(len(d)) if x <= X[k + 1])
    h = X[i + 1] - X[i]; t = (x - X[i]) / h
    return ((2 * t**3 - 3 * t**2 + 1) * Y[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * Y[i + 1] + (t**3 - t**2) * h * m[i + 1])


def box(bm, c, s, mi):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=r['verts'])
    bmesh.ops.translate(bm, vec=c, verts=r['verts'])
    for f in {f for v in r['verts'] for f in v.link_faces}:
        f.material_index = mi


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def car(name, t):
    L, W, wb, R = t['L'], t['W'], t['wb'], t['r']
    van = t.get('van', False)
    # ---------------------------------------------------------------- caisse : sections le long de x
    NX, NV = 72, 15
    xs = [L / 2 * math.sin(math.pi / 2 * (2 * i / NX - 1)) for i in range(NX + 1)]   # serrées aux extrémités

    def section(x):
        """Demi-section (y, z), du dessous au milieu du capot ; galbe des flancs, ligne de caisse, épaule."""
        e = L / 2 - abs(x)                        # distance au bout
        rr = 0.30 if x > 0 else 0.22              # nez plus rond que la poupe
        k = 1 - math.sqrt(max(0.0, 1 - (1 - min(e, rr) / rr) ** 2))   # 0 loin du bout, 1 au bout
        plan = 1 - 0.055 * smooth(0.25, 1.0, abs(x) / (L / 2)) ** 2
        hw = W / 2 * plan - k * (0.26 if x > 0 else 0.17)
        zt = curve(t['top'], x) - k * (0.10 if x > 0 else 0.12)
        zb = 0.20 + k * 0.13 + 0.05 * smooth(0.75, 1.0, abs(x) / (L / 2))
        # élargissement des ailes au droit des roues
        fl = sum(0.022 * math.exp(-((x - s * wb / 2) / 0.42) ** 2) for s in (-1, 1))
        H = zt - zb
        P = [(0, zb), (hw * 0.6, zb), (hw * 0.90, zb + 0.01), (hw * 0.955 + fl * 0.6, zb + 0.07), (hw * 0.985 + fl, zb + H * 0.30),
             (hw + fl, zb + H * 0.52), (hw * 0.992 + fl * 0.8, zb + H * 0.66), (hw * 0.997 + fl * 0.5, zb + H * 0.76), (hw * 0.982, zb + H * 0.88), (hw * 0.95, zb + H * 0.955),
             (hw * 0.89, zt - 0.004), (hw * 0.78, zt + 0.010), (hw * 0.55, zt + 0.022), (hw * 0.28, zt + 0.029), (0, zt + 0.031)]
        return P

    bm = bmesh.new()
    rows = []
    for x in xs:
        P = section(x)
        rows.append([bm.verts.new((x, y, z)) for (y, z) in P] + [bm.verts.new((x, -y, z)) for (y, z) in P[-2:0:-1]])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    body = bpy.data.objects.new(name, me); scene.collection.objects.link(body)
    for m in MATS:
        me.materials.append(m)
    # passages de roue
    for sx in (-wb / 2, wb / 2):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=44, radius=R + 0.055, depth=0.52, location=(sx, side * (W / 2 - 0.10), R + 0.015), rotation=(math.pi / 2, 0, 0))
            cut = bpy.context.object; cut.data.materials.append(TRIM)
            bo = body.modifiers.new('passage', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = cut; bo.solver = 'EXACT'; bo.material_mode = 'TRANSFER'
            bpy.context.view_layer.objects.active = body; bpy.ops.object.modifier_apply(modifier=bo.name)
            bpy.data.objects.remove(cut)
    me = body.data
    tr = me.materials.find('plastique')
    for p in me.polygons:
        p.use_smooth = True
        c = p.center
        # bas de caisse et dessous en plastique noir
        if c.z < 0.285 or p.normal.z < -0.8:
            p.material_index = tr
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(body, dg)

    parts = [body]

    def obj(build, nm, smooth_=True):
        b2 = bmesh.new(); build(b2); mm = bpy.data.meshes.new(nm); b2.to_mesh(mm); b2.free()
        for m in MATS:
            mm.materials.append(m)
        for p in mm.polygons:
            p.use_smooth = smooth_
        o = bpy.data.objects.new(nm, mm); scene.collection.objects.link(o); parts.append(o); return o

    # ---------------------------------------------------------------- pavillon : anneaux horizontaux
    cab = t['cab']; belt, roof = t['belt'], t['roof']; NR, NZ = 96, 14
    gm = W / 2 * 0.905

    def ringpt(h, i, shrink=0.0):
        """Point i d'un anneau à la hauteur h (0 ceinture, 1 toit) ; coins arrondis (superellipse)."""
        xr = cab['rear'][0] + (cab['rear'][1] - cab['rear'][0]) * h ** 0.92 + shrink
        xf = cab['front'][0] + (cab['front'][1] - cab['front'][0]) * h ** 1.12 - shrink
        yw = gm - (0.04 if van else 0.165) * h ** 1.25 - shrink
        a = i / NR * math.tau; ex = 0.30
        c, s = math.cos(a), math.sin(a)
        px = (abs(c) ** ex) * (1 if c > 0 else -1); py = (abs(s) ** ex) * (1 if s > 0 else -1)
        x = (xr + xf) / 2 + px * (xf - xr) / 2
        # pare-brise et lunette bombés en plan
        bow = (1 - py * py) * 0.07
        x += bow * (1 if px > 0.6 else -0.6 if px < -0.6 else 0) * smooth(0.6, 1.0, abs(px))
        base = curve(t['top'], x) + 0.012
        z = base + (roof - 0.035 - base) * h
        return Vector((x, py * yw, z)), px, py

    glassI, paintI = me.materials.find('vitrage'), 0

    def cabin(b2):
        lv = [0, 0.05, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.94, 1.0]
        R_ = [[b2.verts.new(ringpt(h, i)[0]) for i in range(NR)] for h in lv]
        for k in range(len(lv) - 1):
            for i in range(NR):
                j = (i + 1) % NR
                f = b2.faces.new((R_[k][i], R_[k][j], R_[k + 1][j], R_[k + 1][i]))
                h = (lv[k] + lv[k + 1]) / 2
                _, px, py = ringpt(h, i + 0.5)
                c = f.calc_center_median(); x = c.x
                front, rear = px > 0.93 and abs(py) < 0.93, px < -0.93 and abs(py) < 0.93
                side = abs(py) > 0.965
                glass = 0.04 < h < 0.9 and (front or (rear and not van) or (rear and van and 0.2 < h < 0.8 and abs(py) < 0.8 and abs(py) > 0.08))
                if side and 0.04 < h < 0.9 and abs(px) < 0.955:
                    # colonne entière d'un côté ou de l'autre du montant : la coupe suit les anneaux, sans escalier
                    glass = not (van and ringpt(0.5, i + 0.5)[0].x < t['pillars'][0])
                    if x < cab['rear'][0] + (cab['rear'][1] - cab['rear'][0]) * h + 0.16 and not van:
                        glass = False
                f.material_index = glassI if glass else (tr if h <= 0.04 else paintI)
        # toit bombé
        prev = R_[-1]
        for s, dz in ((0.93, 0.018), (0.8, 0.032), (0.55, 0.044), (0.25, 0.050)):
            cx = sum(v.co.x for v in R_[-1]) / NR
            cur = [b2.verts.new((cx + (v.co.x - cx) * s, v.co.y * s, v.co.z + dz)) for v in R_[-1]]
            for i in range(NR):
                j = (i + 1) % NR; b2.faces.new((prev[i], prev[j], cur[j], cur[i])).material_index = 0
            prev = cur
        b2.faces.new(prev).material_index = 0
        # vitres en retrait de 9 mm, chants noirs : c'est ce qui dessine les montants
        gl = [f for f in b2.faces if f.material_index == glassI]
        r = bmesh.ops.inset_region(b2, faces=gl, thickness=0.012, depth=-0.009, use_even_offset=True)
        for f in r['faces']:
            f.material_index = tr
        bmesh.ops.recalc_face_normals(b2, faces=b2.faces)
    pav = obj(cabin, name + '_pavillon')
    # montants centraux, noirs, posés sur les vitres
    ptree = BVHTree.FromObject(pav, bpy.context.evaluated_depsgraph_get())
    if not van:
        for q0 in t['pillars'][:]:
            for side in (-1, 1):
                def build(b2):
                    last = None
                    for k in range(13):
                        z = belt + 0.02 + (roof - 0.10 - belt) * k / 12; lean = 0.10 * (z - belt)
                        row = []
                        for dx in (-0.035, 0.035):
                            h = ptree.ray_cast(Vector((q0 + dx - lean, side * 2, z)), Vector((0, -side, 0)))
                            row.append(b2.verts.new(h[0] + Vector((0, side * 0.007, 0))) if h[0] else None)
                        if last and all(row) and all(last):
                            f = b2.faces.new((last[0], last[1], row[1], row[0])); f.material_index = tr; f.normal_update()
                            if f.normal.y * side < 0:
                                f.normal_flip()
                        last = row
                obj(build, name + '_montant')

    # ---------------------------------------------------------------- pièces posées sur la caisse par projection
    def cast(o, d):
        h = tree.ray_cast(Vector(o), Vector(d).normalized())
        return (h[0], h[1]) if h[0] else (None, None)

    def patch(outline, o, u, v, d, mi, off=0.004, nu=12, nv=6, inset=0.0):
        """Pièce qui épouse la carrosserie : grille (a, b) déformée par `outline`, projetée selon d."""
        o, u, v, d = Vector(o), Vector(u), Vector(v), Vector(d).normalized()
        def build(b2):
            g = []
            for j in range(nv + 1):
                row = []
                for i in range(nu + 1):
                    p, q = outline(i / nu, j / nv)
                    hit, nn = cast(o + u * p + v * q, d)
                    row.append(b2.verts.new(hit + nn * off) if hit else None)
                g.append(row)
            for j in range(nv):
                for i in range(nu):
                    q = (g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])
                    if all(q) and max((a.co - b.co).length for a in q for b in q) < 0.25:
                        f = b2.faces.new(q); f.material_index = mi
                        f.normal_update()
                        if f.normal.dot(d) > 0:
                            f.normal_flip()
        obj(build, name + '_piece')

    def ribbon(pts, w, mi, off=0.0015):
        """Jeu de carrosserie : filet sombre posé sur une ligne (x, z), des deux côtés."""
        for side in (-1, 1):
            def build(b2):
                last = None
                dense = []
                for (a, b) in zip(pts, pts[1:]):
                    n_ = max(2, int(math.dist(a, b) / 0.05))
                    dense += [(a[0] + (b[0] - a[0]) * k / n_, a[1] + (b[1] - a[1]) * k / n_) for k in range(n_)]
                dense.append(pts[-1])
                for k, p in enumerate(dense):
                    q0, q1 = dense[max(0, k - 1)], dense[min(len(dense) - 1, k + 1)]
                    dx, dz = q1[0] - q0[0], q1[1] - q0[1]; l = math.hypot(dx, dz) or 1; nx, nz = -dz / l * w / 2, dx / l * w / 2
                    a, na = cast((p[0] + nx, side * 2, p[1] + nz), (0, -side, 0)); b, nb = cast((p[0] - nx, side * 2, p[1] - nz), (0, -side, 0))
                    if a is None or b is None:
                        last = None; continue
                    va, vb = b2.verts.new(a + na * off), b2.verts.new(b + nb * off)
                    if last:
                        f = b2.faces.new((last[0], va, vb, last[1])); f.material_index = mi; f.normal_update()
                        if f.normal.y * side < 0:
                            f.normal_flip()
                    last = (va, vb)
            obj(build, name + '_filet')

    X, F = L / 2, me.materials.find
    hd, tl, pl, ch = F('phare'), F('feu'), F('plaque'), F('chrome')
    zh = curve(t['top'], X - 0.16) - 0.085                        # hauteur des phares
    for side in (-1, 1):
        # phare en amande, qui remonte sur l'aile : fond noir, puis le verre
        eye = lambda a, b, g=0.0: ((a - 0.5) * (0.46 + g), (b - 0.5) * (0.125 + g * 0.6) * (0.55 + 0.45 * math.sin(math.pi * (0.18 + 0.62 * a))) + 0.045 * (a - 0.5))
        dr = (-1, -0.62 * side, 0); ax = Vector((-0.62 * side, 1, 0)).normalized() * side
        o = Vector((X - 0.13, side * (W / 2 - 0.27), zh)) - Vector(dr).normalized() * 1.0
        patch(lambda a, b: eye(a, b, 0.035), o, ax, (0, 0, 1), dr, tr, 0.003, 16, 6)
        patch(lambda a, b: eye(a, b), o, ax, (0, 0, 1), dr, F('optique'), 0.007, 16, 6)
        for k, rad in ((0.60, 0.040), (0.30, 0.033)):
            patch(lambda a, b: ((k - 0.5) * 0.46 + (a - 0.5) * 2 * rad * math.sqrt(max(0.0, 1 - (2 * b - 1) ** 2) + 0.02), (b - 0.5) * 2 * rad + 0.004), o, ax, (0, 0, 1), dr, hd, 0.012, 8, 8)
        # feu arrière
        dr = (1, -0.55 * side, 0); ax = Vector((0.55 * side, 1, 0)).normalized() * side
        hz = (0.30, 0.42) if (t['hatch'] and not van) else (0.36, 0.17)
        if van:
            hz = (0.16, 0.40)
        zt_ = min(curve(t['top'], -X + 0.1) - 0.11, 0.80)
        o = Vector((-X + 0.10, side * (W / 2 - 0.20), zt_)) - Vector(dr).normalized() * 1.0
        blk = lambda a, b, g=0.0: ((a - 0.5) * (hz[0] + g), (b - 0.5) * (min(hz[1], 0.24) + g) * (0.75 + 0.25 * a))
        patch(lambda a, b: blk(a, b, 0.025), o, ax, (0, 0, 1), dr, tr, 0.003, 12, 8)
        patch(lambda a, b: blk(a, b), o, ax, (0, 0, 1), dr, tl, 0.007, 12, 8)
        # antibrouillard
        patch(lambda a, b: ((a - 0.5) * 0.24, (b - 0.5) * 0.10), (X + 1, side * (W / 2 - 0.36), 0.40), (0, side, 0), (0, 0, 1), (-1, 0, 0), tr, 0.004, 6, 3)
    # calandre, prise d'air basse, bouclier arrière, plaques
    patch(lambda a, b: ((a - 0.5) * W * 0.50 * (0.90 + 0.10 * b), (b - 0.5) * 0.115), (X + 1, 0, zh - 0.02), (0, 1, 0), (0, 0, 1), (-1, 0, 0), tr, 0.004, 16, 4)
    for k in (-1, 1):
        patch(lambda a, b: ((a - 0.5) * W * 0.49, (b - 0.5) * 0.010 + k * 0.028), (X + 1, 0, zh - 0.02), (0, 1, 0), (0, 0, 1), (-1, 0, 0), ch, 0.010, 16, 1)
    patch(lambda a, b: ((a - 0.5) * 0.10, (b - 0.5) * 0.075), (X + 1, 0, zh - 0.02), (0, 1, 0), (0, 0, 1), (-1, 0, 0), ch, 0.014, 4, 3)
    patch(lambda a, b: ((a - 0.5) * W * 0.62 * (1 - 0.14 * b), (b - 0.5) * 0.13), (X + 1, 0, 0.37), (0, 1, 0), (0, 0, 1), (-1, 0, 0), tr, 0.004, 16, 4)
    patch(lambda a, b: ((a - 0.5) * W * 0.74, (b - 0.5) * 0.15), (-X - 1, 0, 0.37), (0, 1, 0), (0, 0, 1), (1, 0, 0), tr, 0.004, 16, 4)
    patch(lambda a, b: ((a - 0.5) * 0.50, (b - 0.5) * 0.105), (X + 1, 0, 0.475), (0, 1, 0), (0, 0, 1), (-1, 0, 0), pl, 0.013, 4, 2)
    patch(lambda a, b: ((a - 0.5) * 0.50, (b - 0.5) * 0.105), (-X - 1, 0, 0.66 if t['hatch'] else 0.56), (0, 1, 0), (0, 0, 1), (1, 0, 0), pl, 0.013, 4, 2)
    # portes, ailes, capot : jeux de 5 mm ; poignées ; baguette
    zc = lambda x: curve(t['top'], x) - 0.03
    q = t['pillars']; xa = cab['front'][0] - 0.12; xz = q[0] - 0.62 if len(q) > 1 else None
    for x0 in [xa] + list(q[1:]) + ([q[0]] if van else []):
        ribbon([(x0, zc(x0)), (x0 + 0.01, 0.62), (x0 - 0.02, 0.34)], 0.006, tr)
    if xz:
        ribbon([(xz, zc(xz)), (xz + 0.08, 0.72), (xz + 0.30, 0.52), (xz + 0.34, 0.34)], 0.006, tr)
    ribbon([((q[0] if van else xz + 0.34), 0.335), (xa - 0.02, 0.335)], 0.006, tr)
    ribbon([(X - 0.24, zh + 0.075), (cab['front'][0] + 0.10, zc(cab['front'][0]) - 0.02)], 0.006, tr)
    for hx in [c - 0.0 for c in ([xa - (xa - q[-1]) + 0.13] + ([xz + 0.16] if xz else []))]:
        for side in (-1, 1):
            hit, nn = cast((hx, side * 2, t['belt'] - 0.13), (0, -side, 0))
            if hit:
                obj(lambda b2: box(b2, hit + nn * 0.018, (0.17, 0.022, 0.026), 0), name + '_poignee')
    # rétroviseurs : coque galbée, miroir, pied
    for side in (-1, 1):
        c = Vector((cab['front'][0] - 0.32, side * (W / 2 + 0.045), t['belt'] + 0.10))
        def build(b2):
            r = bmesh.ops.create_uvsphere(b2, u_segments=16, v_segments=10, radius=1.0)
            for v in r['verts']:
                v.co = Vector((v.co.x * (0.075 if v.co.x > 0 else 0.03), v.co.y * 0.115, v.co.z * 0.075)) + c
            for f in b2.faces:
                f.material_index = ch if f.calc_center_median().x < c.x - 0.02 else 0
            box(b2, c + Vector((0.02, -side * 0.12, -0.06)), (0.07, 0.17, 0.03), tr)
        obj(build, name + '_retro')
    # essuie-glaces et antenne
    for s in (-0.42, 0.12):
        a, _, _ = ringpt(0.03, 0); 
        obj(lambda b2: box(b2, Vector((cab['front'][0] + 0.055, s + 0.15, curve(t['top'], cab['front'][0]) + 0.03)), (0.02, 0.56, 0.012), tr), name + '_essuie')
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    # arêtes vives gardées, le reste lissé
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    body.name = 'voiture_' + name
    if not body.data.uv_layers:
        body.data.uv_layers.new(name='UVMap')
    print('VOITURE', name, len(body.data.polygons), 'faces')
    return body


for n, t in TYPES.items():
    car(n, t)

# ---------------------------------------------------------------- roue : pneu et jante à cinq branches
from mathutils import Matrix
bm = bmesh.new()
seg = 40


def ring(r, y):
    return [bm.verts.new((r * math.cos(i / seg * math.tau), y, r * math.sin(i / seg * math.tau))) for i in range(seg)]


def loft(prof, mi, close=False):
    rs = [ring(r, y) for (r, y) in prof]
    for a, b in zip(rs, rs[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((a[i], a[j], b[j], b[i])); f.material_index = mi; f.smooth = True
    if close:
        f = bm.faces.new(rs[-1]); f.material_index = mi


# pneu à flancs bombés et épaulement ; jante creuse à dix rayons en Y ; disque et étrier au fond
loft([(0.205, -0.092), (0.225, -0.104), (0.265, -0.108), (0.293, -0.098), (0.307, -0.078), (0.312, -0.03), (0.312, 0.03), (0.307, 0.078), (0.293, 0.098), (0.265, 0.108), (0.225, 0.104), (0.208, 0.092)], 0)
loft([(0.210, 0.094), (0.206, 0.098), (0.198, 0.096), (0.194, 0.084), (0.186, 0.05), (0.180, -0.05)], 1)
loft([(0.180, -0.02), (0.02, -0.02)], 0, True)
loft([(0.135, -0.012), (0.135, 0.004), (0.05, 0.004)], 1)
loft([(0.040, 0.0), (0.040, 0.066), (0.034, 0.074), (0.012, 0.078)], 1, True)
for k in range(5):
    a = k / 5 * math.tau
    for s_ in (-1, 1):
        hub, rim = 0.026 * s_, 0.052 * s_
        # rayon effilé, bombé vers l'extérieur
        pts = [(0.034, hub * 0.6, 0.066), (0.10, hub, 0.074), (0.196, rim, 0.088)]
        vs = []
        for (r, o, y) in pts:
            w = 0.011 + 0.006 * (0.2 - r)
            for (dy, dw) in ((0, -w), (0, w), (-0.022, w), (-0.022, -w)):
                vs.append(bm.verts.new(Matrix.Rotation(a, 3, 'Y') @ Vector((r, y + dy, o + dw))))
        for q in range(2):
            for m_ in range(4):
                n_ = (m_ + 1) % 4
                f = bm.faces.new((vs[q * 4 + m_], vs[q * 4 + n_], vs[q * 4 + 4 + n_], vs[q * 4 + 4 + m_])); f.material_index = 1
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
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

if A.planche:
    sc = scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.6, .7, .85, 1)
    Ls = bpy.data.lights.new('s', 'SUN'); Ls.energy = 4; Ls.angle = .05; so = bpy.data.objects.new('s', Ls); so.rotation_euler = (.8, .2, .9); sc.collection.objects.link(so)
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(mat('sol', '#5a5a5c', 0.8))
    cols = ['#9c1c1c', '#1f3f6e', '#b9bcbf', '#e8e6e0']
    for i, (n, t) in enumerate(TYPES.items()):
        o = bpy.data.objects['voiture_' + n]; m = o.data.materials[0].copy(); m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*lin(cols[i]), 1); o.data.materials[0] = m
        P = Vector(((i % 2) * 5.6 - 2.8, -(i // 2) * 4.4 + 2.2, 0)); o.location = P; o.rotation_euler = (0, 0, math.radians(-35 if i % 2 == 0 else 145))
        M = Matrix.Translation(P) @ o.rotation_euler.to_matrix().to_4x4()
        for sx in (-1, 1):
            for sy in (-1, 1):
                k = wo.copy(); sc.collection.objects.link(k); k.matrix_world = M @ Matrix.Translation((sx * t['wb'] / 2, sy * (t['W'] / 2 - 0.12), t['r'])) @ (Matrix.Identity(4) if sy > 0 else Matrix.Rotation(math.pi, 4, 'Z')) @ Matrix.Scale(t['r'] / 0.312, 4)
    wo.hide_render = True
    cd = bpy.data.cameras.new('c'); cd.lens = 42; co = bpy.data.objects.new('c', cd); co.location = (0, -13, 5.2); co.rotation_euler = (math.radians(70), 0, 0); sc.collection.objects.link(co); sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = 1500, 850; sc.render.filepath = A.planche; bpy.ops.render.render(write_still=True)

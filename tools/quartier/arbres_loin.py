"""Photographie des arbres scannés (Poly Haven) sur fond transparent, deux côtés, pour la ville
lointaine : python tools/quartier/arbres_loin.py <dossier glTF> /tmp/arbre (module bpy).
Quatre vues sont ensuite rangées en ligne dans public/quartier/arbres-loin.webp."""
import bpy,sys,os,math,mathutils,time
name,out=sys.argv[1],sys.argv[2]  # dossier du glTF Poly Haven, préfixe des images; t=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
d=name; bpy.ops.import_scene.gltf(filepath=os.path.join(d,[f for f in os.listdir(d) if f.endswith('.gltf')][0]))
obs=[o for o in sc.objects if o.type=='MESH']; print(name,[(o.name,len(o.data.polygons),tuple(round(v,1) for v in o.dimensions)) for o in obs][:12])
sc.render.engine='CYCLES'; sc.cycles.samples=40; sc.cycles.use_denoising=False; sc.render.film_transparent=True; sc.cycles.max_bounces=6; sc.cycles.transparent_max_bounces=24
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.0
L=bpy.data.lights.new('s','SUN'); L.energy=3; L.angle=.1; L.color=(1,.93,.82); s=bpy.data.objects.new('s',L); s.rotation_euler=(math.radians(50),0,math.radians(35)); sc.collection.objects.link(s)
sc.view_settings.view_transform='Standard'
groups=[obs] if len(sys.argv)<4 else [[o] for o in obs]
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
sc.render.resolution_x=sc.render.resolution_y=512; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
for gi,g in enumerate(groups):
    for o in obs: o.hide_render=o not in g
    P=[o.matrix_world@mathutils.Vector(c) for o in g for c in o.bound_box]; lo=[min(p[i] for p in P) for i in range(3)]; hi=[max(p[i] for p in P) for i in range(3)]
    S=max(hi[2]-lo[2],hi[0]-lo[0],hi[1]-lo[1]); cam.ortho_scale=S*1.02; c=mathutils.Vector(((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]+S*.5))
    for k,a in enumerate((0,90)):
        r=math.radians(a); co.location=c+mathutils.Vector((math.sin(r)*200,-math.cos(r)*200,0)); co.rotation_euler=(math.pi/2,0,r); cam.clip_end=1000
        sc.render.filepath=f'{out}_{gi}_{k}.png'; bpy.ops.render.render(write_still=True)
    print(name,gi,'h',round(hi[2]-lo[2],1),'S',round(S,1),round(time.time()-t),'s',flush=True)

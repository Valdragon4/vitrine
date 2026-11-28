"""Redimensionne des images et les enregistre en JPEG : blender -b -P redimensionner.py -- <dossier> <image>:<largeur> …"""
import bpy, sys, os
argv = sys.argv[sys.argv.index('--') + 1:]
out = argv[0]
for spec in argv[1:]:
    src, w = spec.split(':')
    img = bpy.data.images.load(src)
    W, H = img.size
    nw = int(w); nh = round(H * nw / W)
    img.scale(nw, nh)
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 84
    path = os.path.join(out, os.path.splitext(os.path.basename(src))[0] + '.jpg')
    img.save_render(path, scene=sc)
    print('ÉCRIT', path, nw, nh, os.path.getsize(path) // 1024, 'Ko')

"""blender -b -P webp.py -- <quality> <in> <out> [<in> <out> ...] [w=1280]"""
import bpy, sys
A = sys.argv[sys.argv.index('--') + 1:]; W = next((int(a[2:]) for a in A if a.startswith('w=')), 0); A = [a for a in A if not a.startswith('w=')]
for a, b in zip(A[1::2], A[2::2]):
    im = bpy.data.images.load(a); im.colorspace_settings.name = 'Non-Color'
    im.pixels[0]
    if W: im.scale(W, round(im.size[1] * W / im.size[0]))
    im.file_format = 'WEBP'; im.filepath_raw = b; im.save(quality=int(A[0]))

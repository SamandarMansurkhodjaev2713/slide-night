"""The slide itself, pressed flat out of its own layers, so that the picture on the screen and the place behind it
are the same light to the last pixel.
blender -b -P art/flat.py -- <folder with the EXR layers> <where to> <place> [<place> ...]
Writes <place>.png, 1536 wide; art/webp.py makes the page's copies from it."""
import json, os, sys
import bpy
import numpy as np
import OpenImageIO as oiio

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import melt

SRC, OUT, *NAMES = sys.argv[sys.argv.index('--') + 1:]
ORDER = dict(snow='back ground trees house glow step door', lake='back water heads jetty boat', washing='back line sheets0 sheets1 sheets2 sheets3 sheets4 grass')


def read(name, layer):
    path = os.path.join(SRC, '%s-%s.exr' % (name, layer))
    if not os.path.exists(path): return None
    i = oiio.ImageInput.open(path); n = i.spec().channelnames; a = i.read_image(0, 0, 0, len(n), 'float'); i.close()
    if layer in ('step', 'door'): k = melt(layer, np.ones(a.shape[:2]), a[..., n.index('Z')])[..., None]; return a[..., [n.index(c) for c in 'RGBA']] * k
    return a[..., [n.index(c) for c in 'RGBA']] if 'A' in n else a


def resize(a, w, h):
    b = oiio.ImageBuf(a.astype('f').copy()); return oiio.ImageBufAlgo.resize(b, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, a.shape[2])).get_pixels(oiio.FLOAT).reshape(h, w, a.shape[2])


for name in NAMES:
    info = json.load(open(os.path.join(SRC, name + '.json'))); W, H = info['size']; out = np.zeros((H, W, 3))
    for layer in ORDER[name].split():
        a = read(name, layer)
        if a is None: continue
        box = info['layers'].get(layer, {}).get('box')
        if box:
            x, y, w, h = round(box[0] * W), round(box[1] * H), round(box[2] * W), round(box[3] * H); part = resize(a, w, h); a = np.zeros((H, W, 4)); a[y:y + h, x:x + w] = part
        elif a.shape[1] != W: a = resize(a, W, H)
        if layer == 'glow': out = out + a[..., :3]; continue
        rgb = a[..., :3]
        if name == 'washing' and layer in ('sheets1', 'sheets2'):
            x, y, w, h = info['shadow']['box']; m = resize(read(name, 'shadow')[..., :1], w, h)
            rgb = rgb.copy(); rgb[y:y + h, x:x + w] *= 1 - np.clip(m, 0, 1) * (1 - np.array([.36, .37, .43]))
        out = out * (1 - a[..., 3:4]) + rgb
    l, r = info['slide_in_frame']; s = resize(np.clip(out[round(l * H):round(r * H), round(l * W):round(r * W)], 0, 1), 1536, 1024)
    yy, xx = np.mgrid[-1:1:1024j, -1:1:1536j]; s = s * (1 - .13 * (xx ** 2 + yy ** 2) ** 1.4)[..., None]
    im = bpy.data.images.new(name, 1536, 1024); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([np.clip(s, 0, 1), np.ones((1024, 1536))])[::-1].astype('f').ravel())
    im.filepath_raw = os.path.join(OUT, name + '.png'); im.file_format = 'PNG'; im.save(); print('FLAT', name)

"""Layers of a slide -> what the browser walks into.
blender -b -P art/places.py -- <folder with the EXR layers> <place> [<place> ...]
Writes public/places/<place>/{wide,tall}/: one WebP a layer, cut to what it covers, and depth.bin with a coarse
grid of inverse distances for each. The upright set holds only the part of the film an upright screen can reach."""
import json, math, os, sys
import bpy
import numpy as np
import OpenImageIO as oiio

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import blur, melt

A = sys.argv[sys.argv.index('--') + 1:]
SRC, NAMES = A[0], A[1:]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'places')
# back to front, and how good each one has to be
ORDER = dict(
    snow=(('back', 80), ('ground', 82), ('trees', 80), ('house', 86), ('glow', 80), ('step', 84), ('door', 88)),
    lake=(('back', 82), ('water', 84), ('heads', 84), ('jetty', 86), ('boat', 84)),
    washing=(('back', 82), ('line', 84), ('sheets0', 84), ('sheets1', 84), ('sheets2', 84), ('sheets3', 84), ('sheets4', 84), ('grass', 80)))
# the sky hangs at a distance where a few steps no longer move it
SKY = dict(lake=170, washing=90, snow=75)
FLAT = dict(washing=42)
FOCAL = dict(lake=.5, washing=.5, snow=.45)
WIDER = 1.36
PAD = (WIDER - 1) / 2


def read(path):
    i = oiio.ImageInput.open(path); n = i.spec().channelnames; a = i.read_image(0, 0, 0, len(n), 'float'); i.close()
    return a[..., [n.index(c) for c in 'RGBA']], a[..., n.index('Z')]


# what the pieces rendered closer may cost in the graphics card, pixels across
CAP = {('wide', 'house'): 1400, ('wide', 'door'): 1800, ('wide', 'step'): 1800, ('tall', 'house'): 900, ('tall', 'door'): 1200, ('tall', 'step'): 1000}


def fit(a, most):
    h, w = a.shape[:2]
    if w <= most: return a
    b = oiio.ImageBuf(a.astype('f').copy()); n = round(h * most / w); return oiio.ImageBufAlgo.resize(b, roi=oiio.ROI(0, most, 0, n, 0, 1, 0, a.shape[2])).get_pixels(oiio.FLOAT).reshape(n, most, a.shape[2])


def half(a): h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2; a = a[:h, :w]; return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def fill(v, m):
    """Carry the values under the mask out over everything that has none: coarse first, then finer."""
    v = v * m[..., None]; steps = [(v, m)]
    while min(steps[-1][1].shape) > 3: p, q = steps[-1]; steps.append((half(p), half(q)))
    p, q = steps[-1]; out = np.where(q[..., None] > 1e-6, p / np.maximum(q, 1e-6)[..., None], (p.sum((0, 1)) / max(q.sum(), 1e-6)))
    for p, q in reversed(steps[:-1]):
        up = np.repeat(np.repeat(out, 2, 0), 2, 1); h, w = q.shape; up = np.pad(up, ((0, max(0, h - up.shape[0])), (0, max(0, w - up.shape[1])), (0, 0)), 'edge')[:h, :w]
        up = blur(up)
        k = np.clip(q, 0, 1)[..., None]; out = p / np.maximum(q, 1e-6)[..., None] * k + up * (1 - k)
    return out


def spread(a, r, f):
    """The largest (or smallest) value within r pixels, one axis after the other."""
    for axis in (0, 1):
        k = 1
        while k <= r:
            a = f(a, f(np.concatenate([np.take(a, range(k, a.shape[axis]), axis), np.repeat(np.take(a, [-1], axis), k, axis)], axis), np.concatenate([np.repeat(np.take(a, [0], axis), k, axis), np.take(a, range(a.shape[axis] - k), axis)], axis))); k *= 2
    return a


def closed(a, r): return spread(spread(a, r, np.maximum), r, np.minimum)


def save(a, path, quality):
    h, w = a.shape[:2]; im = bpy.data.images.new('o', w, h, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'STRAIGHT'
    im.pixels.foreach_set(np.clip(a[::-1], 0, 1).astype('f').ravel()); im.filepath_raw = path; im.file_format = 'WEBP'; im.save(quality=quality); bpy.data.images.remove(im)


def lin(v): return np.where(v < .04045, v / 12.92, ((np.maximum(v, 0) + .055) / 1.055) ** 2.4)
def dis(v): return np.where(v < .0031308, v * 12.92, 1.055 * np.maximum(v, 0) ** (1 / 2.4) - .055)


def lamps(name, info, glow):
    """The lamps were added to the finished picture; the page adds light to light. The same result, said its way."""
    H, W = glow.shape[:2]; base = np.zeros((H, W, 3))
    for layer, _ in ORDER[name]:
        if layer == 'glow': break
        path = os.path.join(SRC, '%s-%s.exr' % (name, layer))
        if not os.path.exists(path): continue
        a, _z = read(path); x, y, w, h = info['layers'].get(layer, {}).get('box', (0, 0, 1, 1))
        if w < 1:
            x, y, w, h = round(x * W), round(y * H), round(w * W), round(h * H); b = oiio.ImageBuf(a.astype('f').copy()); part = oiio.ImageBufAlgo.resize(b, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, 4)).get_pixels(oiio.FLOAT).reshape(h, w, 4); a = np.zeros((H, W, 4)); a[y:y + h, x:x + w] = part
        base = base * (1 - a[..., 3:4]) + a[..., :3]
    base = np.clip(base, 0, 1); return dis(lin(np.clip(base + glow, 0, 1)) - lin(base))


for name in NAMES:
    info = json.load(open(os.path.join(SRC, name + '.json'))); cam = info['camera']; tan = cam['sensor_width_mm'] / 2 / cam['slide_focal_mm'] / 1.5
    up = [cam['right'][2], cam['up'][2], -cam['direction'][2]]  # the world's up, on the camera's own axes
    cut = 4 / 9; x0 = min(1 - cut, max(0, FOCAL[name] - cut / 2))
    for shape, (lo, hi) in dict(wide=(-PAD, 1 + PAD), tall=(x0 - .17, x0 + cut + .17)).items():
        out = os.path.join(ROOT, name, shape); os.makedirs(out, exist_ok=True); front = None; layers = []; grids = b''; total = 0
        for layer, quality in ORDER[name]:
            path = os.path.join(SRC, '%s-%s.exr' % (name, layer))
            if not os.path.exists(path): print('MISSING', layer); continue
            a, z = read(path); H, W = z.shape; glow = layer == 'glow'; a = np.dstack([lamps(name, info, a[..., :3]), a[..., 3]]) if glow else a; cover = a[..., :3].max(-1) if glow else a[..., 3]
            bx, by, bw, bh = info['layers'].get(layer, {}).get('box', (0, 0, 1, 1)); near_by = bw < 1
            c0, c1 = max(0, min(W, round(((lo + PAD) / WIDER - bx) / bw * W))), max(0, min(W, round(((hi + PAD) / WIDER - bx) / bw * W))); seen = cover[:, c0:c1] > .02
            if not seen.any(): continue
            ys, xs = np.where(seen.any(1))[0], np.where(seen.any(0))[0]; y0, y1 = max(0, ys[0] - 6), min(H, ys[-1] + 7); q0, q1 = max(c0, c0 + xs[0] - 6), min(c1, c0 + xs[-1] + 7)
            a, z = a[y0:y1, q0:q1].astype(float), z[y0:y1, q0:q1]; h, w = z.shape
            alpha = np.ones((h, w)) if glow else a[..., 3]; rgb = a[..., :3] if glow else fill(a[..., :3] / np.maximum(alpha, 1e-3)[..., None], np.where(alpha > .25, alpha, 0))
            if near_by and layer != 'house': alpha = melt(layer, alpha, z)
            solid = alpha.min() > .995 or glow; picked = np.dstack([rgb, np.ones((h, w)) if solid else alpha]); save(half(picked) if glow and w > 1100 else fit(picked, CAP.get((shape, layer), 4096)), os.path.join(out, layer + '.webp'), quality); total += os.path.getsize(os.path.join(out, layer + '.webp'))
            inv = 1 / np.clip(z, .05, SKY[name]); near = (z < 9e3) & (alpha > .5)
            if layer == 'jetty':  # the rod is thinner than the grid: a row that holds nothing wide is one straight thing
                xs_ = [np.where(r)[0] for r in near]; thin = np.array([len(x) > 0 and len(x) < w * .035 for x in xs_]); stop = np.where(~thin & near.any(1))[0]; thin[(stop[0] if len(stop) else 0):] = False
                rows = np.where(thin)[0]
                if len(rows) > 8: line = np.polyval(np.polyfit(rows, [np.median(inv[r][near[r]]) for r in rows], 1), np.arange(h)); inv[:rows[-1] + 1] = line[:rows[-1] + 1, None]; near[:rows[-1] + 1] = True
            inv = fill(inv[..., None], near.astype(float))[..., 0] if layer != 'back' and near.any() else inv
            if layer in ('house', 'door'):  # glass and doors are as flat as the wall they are in
                r = max(3, round(w * .05)); inv = closed(inv, r)
            if layer == 'back' and name in FLAT:  # an orchard in the haze: every tree on its own depth would tear, so a row is a row
                far = np.maximum(np.median(inv, 1), 1 / FLAT[name]); far = np.minimum.accumulate(far[::-1])[::-1]; inv = np.broadcast_to(far[:, None], inv.shape).copy()
            full = np.zeros((341, 512)); fy, fx = np.mgrid[0:341, 0:512]; py_, px_ = ((fy + .5) / 341 - by) / bh * H - y0, ((fx + .5) / 512 - bx) / bw * W - q0; ok = (py_ >= 0) & (py_ < h) & (px_ >= 0) & (px_ < w)
            if glow:  # light lies on whatever is nearest
                yy = np.clip(((np.arange(h) + y0) / H * 341).astype(int), 0, 340); xx = np.clip(((np.arange(w) + q0) / W * 512).astype(int), 0, 511); inv = front[yy[:, None], xx[None]]
            else:
                full[ok] = np.where(alpha > .5, inv, 0)[py_[ok].astype(int), px_[ok].astype(int)]; front = full if front is None else np.maximum(front, full)
            # one point of the grid in nine pixels, no more than the eye can follow
            gx, gy = max(2, min(220, w // 9)), max(2, min(150, h // 9)); px, py = np.linspace(0, w - 1, gx), np.linspace(h - 1, 0, gy)
            soft = blur(blur(inv, 2), 2)
            g = soft[np.round(py).astype(int)[:, None], np.round(px).astype(int)[None]]; a0, a1 = float(g.min()), float(g.max()); code = np.round((g - a0) / max(a1 - a0, 1e-9) * 65535).astype('<u2')
            layers.append(dict(name=layer, box=[round(v, 6) for v in ((bx + q0 / W * bw) * WIDER - PAD, (1 - by - y1 / H * bh) * WIDER - PAD, w / W * bw * WIDER, h / H * bh * WIDER)], grid=[gx, gy], offset=len(grids), range=[a0, a1])); grids += code.tobytes()
            print('%s %s %s %dx%d z %.2f..%.2f' % (name, shape, layer, w, h, 1 / a1, 1 / max(a0, 1e-9)))
        json.dump(dict(tan=round(tan, 6), up=[round(v, 6) for v in up], layers=layers), open(os.path.join(out, 'place.json'), 'w'), separators=(',', ':')); open(os.path.join(out, 'depth.bin'), 'wb').write(grids)
        print(name, shape, 'pictures', total // 1024, 'KB, depth', len(grids) // 1024, 'KB')
    if 'shadow' in info:  # eight poses, four to a row; the first one is top left
        x, y, w, h = info['shadow']['box']; W, H = info['size']; tw, th = 256, 384; sheet = np.zeros((th * 2, tw * 4, 4)); sheet[..., 3] = 1
        for i, f in enumerate(info['shadow']['files'][1:9]):
            m = read(os.path.join(SRC, f))[0][..., 0]; ys, xs = np.linspace(0, m.shape[0] - 1, th), np.linspace(0, m.shape[1] - 1, tw)
            m = blur(blur(m))
            r, c = divmod(i, 4); sheet[r * th:(r + 1) * th, c * tw:(c + 1) * tw, :3] = m[np.round(ys).astype(int)[:, None], np.round(xs).astype(int)[None]][..., None]
        save(sheet, os.path.join(ROOT, name, 'shade.webp'), 88)
        print('SHADE box', [round(v, 5) for v in (x / W * WIDER - PAD, (1 - (y + h) / H) * WIDER - PAD, w / W * WIDER, h / H * WIDER)])

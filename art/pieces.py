"""Pieces of a place that were rendered from closer: how they melt into the wider picture under them."""
import numpy as np


def blur(a, k=1):
    """Five points, and no wrapping round: the far edge must not borrow anything from the near one."""
    p = np.pad(a, ((k, k), (k, k)) + ((0, 0),) * (a.ndim - 2), 'edge'); return (a + p[2 * k:, k:-k] + p[:-2 * k, k:-k] + p[k:-k, 2 * k:] + p[k:-k, :-2 * k]) / 5


def melt(layer, alpha, z):
    h, w = alpha.shape; e = min(h, w) * .045; ramp = lambda n: np.clip(np.minimum(np.arange(n) + .5, n - np.arange(n) - .5) / e, 0, 1); alpha = alpha * (ramp(h)[:, None] * ramp(w)[None])
    if layer == 'step':  # the snow by the threshold ends where the wall stands on it; the dark behind that is under the house
        near = (z < 14.05).astype(float)
        for k in (4, 2, 1): near = blur(near, k)
        alpha = alpha * np.clip(near * 2 - 1, 0, 1)
    return alpha

"""Surface a continuous forearm and hand from the palm, thumb and finger volumes."""

import numpy as np


def hand_surface(side):
    step = 0.006
    axes = [np.arange(a, b + step, step) for a, b in [(-0.104, 0.104), (-0.164, 0.249), (-0.090, 0.091)]]
    position = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)

    def ellipsoid(center, rad):
        return (np.linalg.norm((position - center) / rad, axis=-1) - 1) * min(rad)

    def capsule(a, b, r1, r2, depth=1):
        scale = np.array([1.0, 1.0, 1 / depth])
        p = (position - a) * scale
        axis = (np.asarray(b) - a) * scale
        f = np.clip(np.sum(p * axis, axis=-1) / np.dot(axis, axis), 0, 1)
        return np.linalg.norm(p - f[..., None] * axis, axis=-1) - r1 - (r2 - r1) * f

    def join(a, b, k):
        h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b + (a - b) * h - k * h * (1 - h)

    field = ellipsoid([0, -0.038, 0.001], [0.056, 0.071, 0.043])
    forearm = capsule([0, 0.159, -0.002], [0, 0.078, 0.001], 0.068, 0.060, 0.91)
    forearm = join(forearm, capsule([0, 0.083, 0.001], [0, -0.011, 0.002], 0.060, 0.042, 0.88), 0.008)
    field = join(field, forearm, 0.021)
    for i in range(4):
        x = side * (-0.034 + i * 0.023)
        tip = [-0.115, -0.121, -0.114, -0.103][i]
        a = [x, -0.060, 0.001]
        b = [x + side * 0.003, tip + 0.014, 0.006]
        c = [x + side * 0.001, tip, 0.021]
        d = [x, tip + 0.004, 0.030]
        finger = join(capsule(a, b, 0.017, 0.016, 0.95), capsule(b, c, 0.016, 0.014), 0.004)
        finger = join(finger, capsule(c, d, 0.014, 0.011), 0.004)
        field = join(field, finger, 0.0065)
    thumb = join(
        capsule([-side * 0.036, -0.030, 0.013], [-side * 0.053, -0.063, 0.029], 0.022, 0.020),
        capsule([-side * 0.053, -0.063, 0.029], [-side * 0.050, -0.083, 0.045], 0.020, 0.015),
        0.008,
    )
    field = join(field, thumb, 0.010)
    gradient = np.stack(np.gradient(field, step, step, step), axis=-1)
    corners = np.array(
        [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]
    )
    corners_field = np.stack(
        [
            field[i : field.shape[0] - 1 + i, j : field.shape[1] - 1 + j, k : field.shape[2] - 1 + k]
            for i, j, k in corners
        ],
        -1,
    )
    active = np.argwhere((corners_field.min(axis=-1) < 0) & (corners_field.max(axis=-1) >= 0))
    shape = field.shape
    stride = np.array([shape[1] * shape[2], shape[2], 1])
    flat = field.ravel()
    pos = position.reshape(-1, 3)
    grad = gradient.reshape(-1, 3)
    points = []
    ns = []
    tri = []
    crossings = {}

    def cross(a, b):
        key = (min(a, b), max(a, b))
        if key in crossings:
            return crossings[key]
        t = flat[a] / (flat[a] - flat[b])
        p = pos[a] + (pos[b] - pos[a]) * t
        n = grad[a] + (grad[b] - grad[a]) * t
        index = len(points)
        points.append(p)
        ns.append(n / max(0.00001, np.linalg.norm(n)))
        crossings[key] = index
        return index

    tet = [(0, 5, 1, 6), (0, 1, 2, 6), (0, 2, 3, 6), (0, 3, 7, 6), (0, 7, 4, 6), (0, 4, 5, 6)]
    for coord in active:
        ids = (coord + corners) @ stride
        for seg in tet:
            inner = [ids[j] for j in seg if flat[ids[j]] < 0]
            if not inner or len(inner) == 4:
                continue
            outer = [ids[j] for j in seg if flat[ids[j]] >= 0]
            if len(inner) == 1 or len(outer) == 1:
                tip, row = (inner[0], outer) if len(inner) == 1 else (outer[0], inner)
                tri.append([cross(tip, val) for val in row])
            else:
                a, b = inner
                c, d = outer
                p, q, r, s = cross(a, c), cross(a, d), cross(b, c), cross(b, d)
                tri.extend([(p, r, q), (q, r, s)])
    p = np.array(points, np.float32)
    n = np.array(ns, np.float32)
    f = np.array(tri, np.uint32)
    fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    flipped = np.sum(fn * n[f[:, 0]], axis=1) < 0
    f[flipped] = f[flipped][:, [0, 2, 1]]
    return {"p": p, "n": n, "f": f}

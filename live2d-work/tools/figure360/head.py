"""Closed skull and ears, facial relief, and continuous eyelid and mouth shapes."""

import math
import numpy as np
from geometry import TAU, surface, sweep, unit

S = 1.34 / 818
V = [92, 113, 145, 215, 314, 410, 475, 535, 583, 635, 678, 714, 752, 784, 803, 811]
W = [0, 73, 151, 231, 260, 260, 249, 239, 231, 217, 204, 181, 135, 80, 32, 0]
F = [0, 0.09, 0.20, 0.30, 0.334, 0.35, 0.347, 0.333, 0.34, 0.35, 0.337, 0.33, 0.315, 0.292, 0.271, 0.254]
B = [
    0,
    -0.15,
    -0.27,
    -0.39,
    -0.426,
    -0.441,
    -0.44,
    -0.42,
    -0.401,
    -0.35,
    -0.30,
    -0.22,
    -0.11,
    0.064,
    0.18,
    0.254,
]


def width(v):
    return np.interp(v, V, W)


def height(v):
    return (818 - v) * S - 0.183


def face_depth(px, py, c=None):
    rx = max(0.01, float(width(py)))
    if c is None:
        c = math.sqrt(max(0.001, 1 - min(0.999, abs(px - 419) / rx) ** 2))
    f = np.interp(py, V, F)
    b = np.interp(py, V, B)
    z = (f + b) * 0.5 + (f - b) * 0.5 * math.copysign(abs(c) ** 0.64, c)
    if c < 0:
        return z
    x = px - 419

    def mound(cx, cy, wx, wy):
        return math.exp(-(((x - cx) / wx) ** 2) - ((py - cy) / wy) ** 2)

    bridge = np.interp(
        py,
        [450, 492, 530, 573, 608, 622, 629, 638, 650],
        [0, 0.012, 0.034, 0.060, 0.087, 0.101, 0.096, 0.048, 0],
        left=0,
        right=0,
    )
    z += bridge * math.exp(-(((x - 2) / np.interp(py, [450, 600, 628, 650], [13, 20, 24, 17])) ** 2))
    z += 0.026 * (mound(-21, 627, 12, 12) + mound(24, 627, 12, 12)) + 0.016 * mound(0, 674, 89, 37)
    z += 0.027 * (mound(-144, 593, 71, 48) + mound(144, 593, 71, 48))
    z += 0.018 * (mound(-105, 476, 75, 38) + mound(105, 476, 75, 38))
    z -= 0.025 * (mound(-103, 527, 69, 32) + mound(103, 527, 69, 32))
    z += 0.015 * mound(0, 753, 75, 44)
    return z


def fp(x, y, z=0):
    return np.array([(x - 419) * S, height(y), face_depth(x, y) + z])


def eye_edges(t):
    knots = [0, 0.08, 0.18, 0.32, 0.48, 0.63, 0.80, 1]
    return (
        np.interp(t, knots, [505, 514, 513, 511, 512, 517, 524, 538]),
        np.interp(t, knots, [505.4, 524, 537, 545, 549, 549, 547, 538.4]),
    )


def eye_point(t, v, sign, lift=0):
    top, bottom = eye_edges(t)
    x = 419 + sign * (180 - 145 * t)
    y = bottom + (top - bottom) * v
    d = 0.007 + 0.024 * max(0, math.sin(math.pi * t)) ** 0.72 * max(0, 1 - (2 * v - 1) ** 2) ** 0.65
    return fp(x, y, d + lift)


def on_eye(x, y, sign):
    t = np.clip((180 - (x - 419) * sign) / 145, 0.001, 0.999)
    top, bottom = eye_edges(t)
    v = np.clip((bottom - y) / max(0.02, bottom - top), 0, 1)
    return eye_point(t, v, sign)[2]


def panel(nu, nv, fun):
    g = surface(nu, nv, fun, wrap=False)
    valid = np.linalg.norm(g["n"], axis=1) > 0.90
    if not np.all(valid):
        points = g["p"][valid]
        ns = g["n"][valid]
        for i in np.flatnonzero(~valid):
            g["n"][i] = ns[np.argmin(np.sum((points - g["p"][i]) ** 2, axis=1))]
    if np.mean(g["n"][:, 2]) < 0:
        g["f"] = g["f"][:, [0, 2, 1]]
        g["n"] *= -1
    return g


def eye(model, head, sg, side, mat, paint):
    group = model.node("Eye_" + side, head)

    def white(u, v):
        p = eye_point(u, v, sg)
        shade = 1 - 0.17 * max(0, (v - 0.68) / 0.32)
        return p, (u, 1 - v), (shade, shade * 0.985 + 0.015, shade * 0.92 + 0.08)

    model.mesh("Sclera_" + side, panel(40, 14, white), mat["white"], group)
    # The iris follows the curvature of the eyeball. The eyeball and its lids share an aperture.
    px = 419 + sg * (97 if sg < 0 else 102)
    py = 524
    iris = model.node("Iris_" + side, group)

    def iris_surface(dx=0, dy=0):
        def disk(u, v):
            x = px + dx + 32.3 * (2 * u - 1)
            t = np.clip((180 - (x - 419) * sg) / 145, 0, 1)
            top, bottom = eye_edges(t)
            radius = 35.5 * math.sqrt(max(0, 1 - (2 * u - 1) ** 2))
            y0 = np.clip(py + dy - radius, top, bottom)
            y1 = np.clip(py + dy + radius, top, bottom)
            y = y1 * (1 - v) + y0 * v
            p = fp(x, y)
            p[2] = on_eye(x, y, sg) + 0.002
            return p, ((x - dx) / 837, (y - dy) / 817)

        return panel(38, 16, disk)

    model.mesh(
        "Amber_iris_" + side,
        iris_surface(),
        mat["portrait"],
        iris,
        {
            k: iris_surface(x, y)
            for k, x, y in [("LookLeft", -17, 0), ("LookRight", 17, 0), ("LookUp", 0, -7), ("LookDown", 0, 7)]
        },
    )

    def lidpart(closed):
        def upper(u, v):
            xt = 419 + sg * (180 - 145 * u)
            top, bottom = eye_edges(u)
            arch = max(0, math.sin(math.pi * u)) ** 0.6
            boundary = top + (bottom - top) * closed
            py0 = top - 2 - 20 * arch
            py = boundary + (py0 - boundary) * v
            p = fp(xt, py)
            p[2] = (
                max(p[2] + 0.009, on_eye(xt, py, sg) + 0.006) if py >= top - 1 and v < 0.98 else p[2] + 0.007
            )
            return p, (u, 1 - v)

        return panel(40, 12, upper)

    model.mesh("Upper_lid_" + side, lidpart(0), mat["lid"], group, {"Blink": lidpart(1.035)})

    def liner(closed):
        def edge(u, v):
            x = 419 + sg * (182 - 147 * u)
            top, bottom = eye_edges(u)
            bottomY = top + (bottom - top) * closed + 1.5
            thickness = np.interp(u, [0, 0.08, 0.22, 0.43, 0.67, 0.85, 1], [3.5, 14, 13, 10, 8, 4, 0.6])
            y = bottomY - thickness * (1 - 0.55 * closed) * v
            p = fp(x, y)
            p[2] = max(p[2] + 0.014, on_eye(x, y, sg) + 0.010)
            return p, (u, 1 - v)

        return panel(42, 3, edge)

    model.mesh("Upper_lash_" + side, liner(0), mat["ink"], group, {"Blink": liner(1)})

    def lower(u, v):
        x = 419 + sg * (180 - 145 * u)
        top, bottom = eye_edges(u)
        y = bottom + (1 + 2.1 * max(0, math.sin(math.pi * u))) * (1 - v)
        p = fp(x, y, 0.010)
        return p, (u, 1 - v)

    model.mesh("Lower_lash_" + side, panel(38, 3, lower), mat["rim"], group)
    brow = model.node("Brow_" + side, head)

    def eyebrow(u, v):
        x = 419 + sg * (183 - 154 * u)
        knots = [0, 0.12, 0.29, 0.49, 0.68, 0.84, 1]
        top = np.interp(u, knots, [477, 466, 464, 468, 475, 484, 511])
        bottom = np.interp(u, knots, [478, 480, 480, 484, 491, 500, 512])
        y = bottom + (top - bottom) * v
        p = fp(x, y, 0.014 + 0.006 * math.sin(math.pi * v) * math.sin(math.pi * u))
        return p, (x / 837, y / 817)

    model.mesh("Eyebrow_" + side, panel(44, 6, eyebrow), mat["brow"], brow)


def ears(model, head, sg, side, mat):
    center = np.array([sg * 0.409, height(580), 0.044])
    n = unit([sg * 0.70, 0.02, 0.715])
    across = unit([0.715, 0, -sg * 0.70])
    up = unit(np.cross(n, across))

    def p(rad, angle, depth):
        xx = math.cos(angle) * rad
        yy = math.sin(angle) * rad
        return center + across * (0.108 * xx + sg * 0.022 * yy) + up * (0.143 * yy) + n * depth

    def shell(u, v):
        ang = u * TAU
        r = math.sin(math.pi * v)
        if v > 0.5:
            z = np.interp(r, [0, 0.31, 0.54, 0.73, 0.84, 1], [0.026, 0.014, 0.030, 0.059, 0.062, 0.010])
        else:
            z = 0.010 - 0.055 * math.sqrt(max(0, 1 - r * r))
        tint = np.interp(r, [0, 0.29, 0.57, 0.8, 1], [0.68, 0.71, 0.90, 1, 0.95]) if v > 0.5 else 0.92
        uv = (0.5 + sg * 0.495 * r * math.cos(ang), 0.5 - 0.495 * r * math.sin(ang))
        return p(r, ang, z), uv, (0.90 + 0.10 * tint, 0.88 + 0.12 * tint, 0.88 + 0.12 * tint)

    geo = surface(46, 32, shell)
    if np.dot(geo["n"][26 * 47], n) < 0:
        geo["f"] = geo["f"][:, [0, 2, 1]]
        geo["n"] *= -1
    model.mesh("Ear_shell_" + side, geo, mat["auricle"], head)
    places = [(-0.47, 0.17), (-0.26, 0.44), (0.13, 0.41), (0.34, 0.16), (0.09, -0.26), (-0.15, -0.56)]
    pts = [center + across * (sg * x * 0.10) + up * (y * 0.125) + n * 0.037 for x, y in places]
    model.mesh(
        "Ear_cartilage_" + side,
        sweep(pts, [0.001, 0.003, 0.004, 0.005, 0.004, 0.001], segments=20, sides=8),
        mat["ear"],
        head,
    )


def mouth(model, head, mat):
    def outline(u):
        return 340 + 166 * u, 676 - 11 * (2 * u - 1) ** 4 - 4 * u**4

    def lips(opening, kind):
        def patch(u, v):
            x, line = outline(u)
            arch = max(0.002, math.sin(u * math.pi)) ** 0.70
            top = line - (3.0 + 7 * opening) * arch
            bottom = line + (2.5 + 32 * opening) * arch
            if kind == "cavity":
                y = bottom * (1 - v) + top * v
                off = 0.0017 + 0.0006 * (2 * v - 1) ** 2
            elif kind == "tongue":
                y = bottom - (bottom - top) * v * 0.25
                off = 0.0029
            elif kind == "lower":
                y = bottom + (1 - v) * (1 + 4 * arch)
                off = 0.0004 + v * 0.0031 + 0.0011 * arch
            else:
                y = top - v * (0.5 + 2.8 * arch)
                off = 0.0004 + (1 - v) * 0.0031 + 0.0009 * arch
            return fp(x, y, off), (u, 1 - v)

        return panel(46, 8, patch)

    for name, key in [("cavity", "mouth"), ("tongue", "tongue"), ("upper", "rim"), ("lower", "lip")]:
        if name == "tongue":
            # Rest below the narrow lip opening so there is no colored line in the closed mouth.
            g = lips(0, name)
            g["p"][:, 2] -= 0.004
        else:
            g = lips(0, name)
        model.mesh("Mouth_" + name, g, mat[key], head, {"Speak": lips(1, name)})
    for sg in [-1, 1]:
        pts = [fp(419 + sg * x, y, 0.004) for x, y in [(8, 636), (14, 635), (21, 630), (27, 629)]]
        model.mesh(
            "Nostril_" + str(sg),
            sweep(pts, [0.0004, 0.0015, 0.0018, 0.0003], segments=12, sides=6),
            mat["nose"],
            head,
        )


def make_face(model, head, paint):
    colors = {
        "white": "#fff6ea",
        "lid": "#f1b188",
        "skin": "#f7b88e",
        "ear": "#d99371",
        "ink": "#281514",
        "rim": "#573226",
        "brow": "#472521",
        "lip": "#d89a79",
        "mouth": "#421f25",
        "tongue": "#b85e65",
        "nose": "#a96851",
    }
    mat = {
        key: model.mat(
            key, val, double=key in ["white", "lid", "rim", "ink", "brow", "lip", "mouth", "tongue"]
        )
        for key, val in colors.items()
    }
    from PIL import Image

    mat["portrait"] = model.mat(
        "Amber eyes from selected portrait",
        tex=model.texture("Original iris enamel", Image.fromarray(paint.open)),
        rough=0.45,
        double=True,
    )
    mat["auricle"] = paint.ear_material(model)

    def skull(u, v):
        a = (u - 0.5) * TAU
        py = 811 - (811 - 92) * v
        px = 419 + width(py) * math.sin(a)
        return [(px - 419) * S, height(py), face_depth(px, py, math.cos(a))], (u, 1 - v)

    model.mesh("Head_Sculpt", surface(132, 108, skull), paint.skin(model, width), head)
    for sg, side in [(-1, "L"), (1, "R")]:
        ears(model, head, sg, side, mat)
        eye(model, head, sg, side, mat, paint)
    mouth(model, head, mat)

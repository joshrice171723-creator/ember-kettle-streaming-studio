"""Continuous scalp, sculpted fringe, swept crown locks and a tied ponytail."""

import math
import numpy as np
from PIL import Image
from geometry import TAU, surface, sweep, combine, curve, unit
from artwork import sample
from head import S, height, face_depth

HV = [32, 52, 84, 135, 205, 280, 360, 432, 515, 590, 653, 699, 725]
HW = [0, 89, 161, 225, 275, 300, 309, 304, 287, 259, 215, 143, 0]
HF = [-0.035, 0.075, 0.18, 0.269, 0.34, 0.381, 0.405, 0.391, 0.34, 0.263, 0.168, 0.072, -0.08]
HB = [-0.035, -0.19, -0.31, -0.40, -0.476, -0.51, -0.528, -0.51, -0.475, -0.422, -0.34, -0.255, -0.08]


def radius(y):
    return float(np.interp(y, HV, HW))


def edge(theta):
    c = math.cos(theta)
    base = np.interp(
        c, [-1, -0.55, -0.15, 0.12, 0.44, 0.69, 0.84, 0.97, 1], [688, 694, 680, 640, 535, 443, 387, 359, 365]
    )
    part = max(0, min(1, (c - 0.74) / 0.18))
    return float(
        base
        + part
        * (6 * math.sin(theta * 35) + 3 * math.cos(theta * 52) + 12 * math.exp(-((theta / 0.065) ** 2)))
    )


def scalp(x, y, front=True):
    w = max(0.01, radius(y))
    r = min(0.995, abs(x - 419) / w)
    f = np.interp(y, HV, HF)
    b = np.interp(y, HV, HB)
    return (f + b) * 0.5 + (1 if front else -1) * (f - b) * 0.5 * (1 - r * r) ** 0.42


def cap_point(a, y):
    w = radius(y)
    f = np.interp(y, HV, HF)
    b = np.interp(y, HV, HB)
    c = math.cos(a)
    return np.array(
        [w * S * math.sin(a), height(y), (f + b) * 0.5 + (f - b) * 0.5 * math.copysign(abs(c) ** 0.80, c)]
    )


class HairAtlas:
    """Bake a single stationary paint field across neighboring sculpted locks."""

    def __init__(self, model, paint):
        self.model = model
        self.paint = paint
        self.used = 0
        self.pixels = np.empty((2480, 2400, 3), np.uint8)
        self.pixels[:] = [63, 32, 29]
        self.material = model.mat("Chestnut • sculpted crown, fringe and nape", rough=0.78)

    def colors(self, pos):
        x, up, z = pos.transpose(2, 0, 1)
        y = 818 - (up + 0.183) / S
        f = np.interp(y, HV, HF)
        b = np.interp(y, HV, HB)
        nz = (z - (f + b) * 0.5) / np.maximum(0.045, (f - b) * 0.5)
        nx = x / np.maximum(0.075, np.interp(y, HV, HW) * S)
        c = nz / np.maximum(0.001, np.sqrt(nz * nz + nx * nx))
        front = sample(self.paint.hair, 419 + x / S, y)
        sh, sw = self.paint.sideHair.shape[:2]
        side = sample(self.paint.sideHair, (0.448 + 0.66 * z) * sw, (0.028 + y * 0.00112) * sh)
        bh, bw = self.paint.rearHair.shape[:2]
        back = sample(self.paint.rearHair, (0.49 - x / (860 * S)) * bw, (0.036 + y * 0.00125) * bh)

        def smooth(q):
            q = np.clip(q, 0, 1)
            return q * q * (3 - 2 * q)

        wf = smooth((c - 0.055) / 0.61)
        wb = smooth((-0.03 - c) / 0.65)
        return np.uint8(
            np.clip(front * wf[:, :, None] + back * wb[:, :, None] + side * (1 - wf - wb)[:, :, None], 0, 255)
        )

    def assign(self, g, nu, nv, crown=False):
        import cv2

        if crown:
            x0, y0, w, h = 0, 0, 2400, 684
        else:
            i = self.used
            self.used += 1
            x0, y0, w, h = (i % 5) * 480, 684 + (i // 5) * 140, 480, 140
        pad = 4
        pw = w - pad * 2
        ph = h - pad * 2
        u, v = np.meshgrid(np.linspace(0, 1, pw, dtype=np.float32), np.linspace(0, 1, ph, dtype=np.float32))
        if crown:
            pos = cv2.remap(
                g["p"].reshape(nv + 1, nu + 1, 3),
                u * nu,
                (1 - v) * nv,
                cv2.INTER_LINEAR,
                borderMode=cv2.BORDER_REPLICATE,
            )
        else:
            pos = cv2.remap(
                g["p"].reshape(nv + 1, nu + 1, 3),
                v * nu,
                u * nv,
                cv2.INTER_LINEAR,
                borderMode=cv2.BORDER_REPLICATE,
            )
        block = np.pad(self.colors(pos), ((pad, pad), (pad, pad), (0, 0)), mode="edge")
        self.pixels[y0 : y0 + h, x0 : x0 + w] = block
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
        s, t = (u, 1 - v) if crown else (v, u)
        g["uv"] = np.stack(
            [
                (x0 + pad + 0.5 + s.flatten() * (pw - 1)) / 2400,
                (y0 + pad + 0.5 + t.flatten() * (ph - 1)) / 2480,
            ],
            1,
        )
        return g

    def finish(self):
        index = self.model.texture("Continuous chestnut paint", Image.fromarray(self.pixels))
        self.model.doc["materials"][self.material]["pbrMetallicRoughness"]["baseColorTexture"] = {
            "index": index
        }


def front_lock(coords, thick=1, depth_sweep=0):
    # Each lock has two sides and a central crest. Its tip joins the outline of the painted lock.
    path = np.array(coords, float)

    def point(t):
        x, y, w = curve(path, t)
        z = scalp(x, y)
        if y > 340 and abs(x - 419) < 270:
            z = max(z, face_depth(x, y) + 0.014)
        return np.array([(x - 419) * S, height(y), z + 0.013 - depth_sweep * t**1.28])

    def make(u, t):
        x, y, wr = curve(path, t)
        d = unit(point(min(1, t + 0.003)) - point(max(0, t - 0.003)))
        wide = unit(np.cross(d, [0, 0, 1]))
        # Keep the edge near the scalp even where the curve crosses a steep temple.
        a = TAU * u
        lateral = math.cos(a) * max(0, wr) * S
        px = x + wide[0] * lateral / S
        py = y - wide[1] * lateral / S
        base = scalp(px, py)
        if py > 340 and abs(px - 419) < 270:
            base = max(base, face_depth(px, py) + 0.014)
        fac = max(0, min(1, wr / 22))
        z = (
            base
            + 0.011
            - depth_sweep * t**1.28
            + fac * (0.004 + math.sin(a) * (0.027 if math.sin(a) > 0 else 0.020)) * thick
        )
        return [(px - 419) * S, height(py), z], (np.clip(px / 837, 0, 1), np.clip(py / 817, 0, 1))

    g = surface(12, 29, make)
    k = 14 * 13 + 3
    if g["n"][k, 2] < 0:
        g["f"] = g["f"][:, [0, 2, 1]]
        g["n"] *= -1
    return g


def make_hair(model, head, paint):
    atlas = HairAtlas(model, paint)
    mat = atlas.material

    def cap(u, v):
        a = (u - 0.5) * TAU
        py = edge(a) + (32 - edge(a)) * v
        return cap_point(a, py), (u, 1 - v)

    model.mesh("Hair_Crown", atlas.assign(surface(112, 65, cap), 112, 65, crown=True), mat, head)

    def under(u, v):
        a = (u - 0.5) * TAU
        p = cap_point(a, edge(a))
        p[[0, 2]] *= v
        p[1] += (1 - v) * 0.012
        return p, (u, 1)

    model.mesh("Hair_underside", atlas.assign(surface(96, 9, under, flip=True), 96, 9), mat, head)
    # The front locks trace the selected portrait from roots to tips.
    fringe = [
        [(393, 212, 0), (329, 208, 32), (258, 291, 44), (240, 394, 34), (239, 476, 22), (270, 532, 0)],
        [(407, 216, 0), (349, 242, 37), (309, 314, 38), (286, 418, 19), (296, 493, 12), (313, 523, 0)],
        [
            (395, 201, 0),
            (327, 178, 35),
            (246, 205, 48),
            (187, 304, 47),
            (171, 424, 37),
            (185, 513, 24),
            (187, 573, 0),
        ],
        [(289, 225, 0), (220, 263, 30), (194, 365, 42), (208, 473, 26), (218, 535, 14), (256, 601, 0)],
        [(442, 211, 0), (478, 215, 37), (526, 281, 45), (535, 377, 37), (521, 464, 19), (486, 527, 0)],
        [
            (457, 186, 0),
            (536, 178, 36),
            (602, 248, 47),
            (637, 355, 43),
            (638, 453, 33),
            (613, 533, 19),
            (583, 602, 0),
        ],
        [(534, 197, 0), (616, 232, 30), (667, 332, 38), (682, 429, 28), (669, 489, 15), (690, 534, 0)],
    ]
    outline = [
        [(322, 204, 0), (275, 143, 33), (274, 78, 34), (296, 40, 19), (325, 23, 0)],
        [(359, 202, 0), (332, 133, 32), (359, 79, 37), (405, 61, 21), (428, 54, 0)],
        [(394, 191, 0), (392, 132, 44), (438, 88, 42), (466, 60, 23), (464, 7, 0)],
        [(437, 170, 0), (471, 116, 35), (527, 97, 38), (570, 66, 22), (580, 13, 0)],
        [(477, 153, 0), (540, 125, 32), (600, 126, 39), (653, 151, 19), (676, 170, 0)],
        [(495, 146, 0), (554, 117, 34), (628, 142, 37), (697, 179, 26), (731, 146, 0)],
        [(508, 158, 0), (594, 174, 37), (650, 220, 43), (709, 250, 25), (746, 209, 0)],
        [(549, 204, 0), (627, 228, 43), (687, 281, 41), (744, 289, 30), (792, 264, 0)],
        [(594, 256, 0), (645, 306, 40), (696, 353, 39), (751, 363, 24), (696, 378, 0)],
        [(610, 304, 0), (667, 344, 40), (720, 403, 44), (777, 426, 28), (817, 406, 0)],
        [(636, 373, 0), (668, 422, 37), (714, 469, 35), (754, 490, 22), (728, 458, 0)],
        [(632, 434, 0), (666, 478, 31), (698, 520, 28), (730, 548, 15), (757, 551, 0)],
        [(659, 487, 0), (677, 530, 26), (692, 576, 20), (715, 595, 0)],
        [(315, 191, 0), (251, 158, 34), (199, 171, 45), (148, 199, 32), (101, 159, 0)],
        [(289, 218, 0), (226, 209, 35), (167, 230, 43), (105, 275, 34), (62, 305, 19), (27, 272, 0)],
        [(272, 240, 0), (199, 252, 40), (143, 312, 36), (87, 362, 33), (55, 408, 0)],
        [(250, 303, 0), (188, 341, 37), (132, 406, 42), (72, 447, 29), (19, 436, 0)],
        [(207, 354, 0), (163, 408, 39), (128, 470, 38), (99, 515, 22), (80, 532, 0)],
        [(192, 426, 0), (149, 478, 26), (132, 544, 33), (114, 584, 18), (93, 607, 0)],
        [(189, 493, 0), (160, 535, 25), (145, 595, 24), (142, 623, 13), (158, 646, 0)],
    ]
    sweep_depths = [
        0.025,
        0.002,
        0.015,
        0.070,
        0.048,
        0.15,
        0.11,
        0.225,
        0.105,
        0.230,
        0.160,
        0.215,
        0.155,
        0.075,
        0.175,
        0.105,
        0.205,
        0.125,
        0.195,
        0.15,
    ]
    crown = [atlas.assign(front_lock(p, 1.03, d), 12, 29) for p, d in zip(outline[:5], sweep_depths[:5])]
    for i in [5, 6, 7, 9, 11, 13, 14, 16, 18]:
        path = outline[i]
        dep = sweep_depths[i]
        centers = []
        widths = []
        for j, (x, y, w) in enumerate(path):
            t = j / (len(path) - 1)
            centers.append([(x - 419) * S, height(y), scalp(x, y) + 0.012 - dep * t**1.24])
            widths.append(max(0.00025, w * S))
        outward = unit([math.copysign(0.83, path[-1][0] - 419), 0.16, 0.53])
        item = sweep(centers, widths, [v * 0.43 for v in widths], segments=32, sides=14, reference=outward)
        crown.append(atlas.assign(item, 14, 32))
    model.mesh("Hair_Crown_Locks", combine(crown), mat, head)
    model.mesh(
        "Hair_Parted_Fringe", combine([atlas.assign(front_lock(p, 1.22), 12, 29) for p in fringe]), mat, head
    )
    rear = []
    sides = []
    for i in range(24):
        a = (i + 0.35) / 24 * TAU - math.pi
        if abs(a) < 0.86:
            continue
        y0 = 101 + 28 * math.sin(3 * a) ** 2
        y1 = edge(a) + 14 + 23 * math.sin(4 * a + 0.5)
        angles = [a - 0.36, a - 0.22, a - 0.10, a + 0.026, a + 0.105]
        ys = [y0, 0.62 * y0 + 0.38 * y1, 0.32 * y0 + 0.68 * y1, y1 - 30, y1 + 23]
        widths = [0.004, 0.069, 0.087, 0.045, 0.0002]
        if math.cos(a) < -0.65:
            widths = [0.002, 0.077, 0.087, 0.050, 0.0002]
        pts = []
        for j, (ang, y) in enumerate(zip(angles, ys)):
            p = cap_point(ang, min(y, 705))
            out = unit([math.sin(ang), 0, math.cos(ang)])
            p += out * [0.005, 0.020, 0.032, 0.040, 0.070][j]
            if j == 4:
                p[1] -= 0.025
            pts.append(p)
        g = sweep(
            pts,
            widths,
            [0.001, 0.020, 0.035, 0.020, 0.001],
            segments=23,
            sides=10,
            reference=[math.sin(a), 0.03, math.cos(a)],
        )
        if math.cos(a) < -0.48:
            rear.append(atlas.assign(g, 10, 23))
        else:
            sides.append(atlas.assign(g, 10, 23))
    model.mesh("Hair_Rear_Locks", combine(rear), mat, head)
    model.mesh("Hair_Temple_Locks", combine(sides), mat, head)
    atlas.finish()
    pony = model.node("Ponytail", head, (0.129, height(610), -0.365))
    band = model.mat("Ponytail tie", "#503239", rough=0.6)
    model.mesh(
        "Hair_tie",
        sweep(
            [[0, 0.035, 0], [0.028, 0, -0.045], [0.040, -0.040, -0.068]], [0.068, 0.078, 0.060], segments=15
        ),
        band,
        pony,
    )
    plumes = []
    for i in range(9):
        angle = i * TAU / 9
        dx = math.cos(angle) * 0.056
        dz = math.sin(angle) * 0.042
        coords = [
            [dx * 0.5, 0.008, dz * 0.4],
            [0.047 + dx, -0.080, -0.072 + dz],
            [0.102 + dx, -0.183, -0.092 + dz],
            [0.095 + dx, -0.283, -0.070 + dz],
            [0.033 + dx * 0.5, -0.377 + dz, -0.023 + dz * 0.4],
            [0.035 + dx * 0.25, -0.424 + dz * 0.5, 0.021 + dz * 0.5],
        ]
        g = sweep(
            coords,
            [0.015, 0.044, 0.051, 0.039, 0.019, 0.0003],
            [0.009, 0.028, 0.034, 0.022, 0.012, 0.0003],
            segments=26,
            sides=11,
        )
        t = np.repeat(np.linspace(0, 1, 27), 12)
        u = g["uv"][:, 0]
        g["uv"] = np.stack([0.12 + 0.74 * u + 0.031 * math.sin(i), 0.04 + 0.92 * t], 1)
        plumes.append(g)
    model.mesh("Hair_Tied_Ponytail", combine(plumes), paint.strandMat, pony)

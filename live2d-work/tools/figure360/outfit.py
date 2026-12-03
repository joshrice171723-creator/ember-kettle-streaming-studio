"""Tailored waistcoat, short trousers, leather boots and articulated arms."""

import math
import numpy as np
from geometry import TAU, surface, sweep, ellipsoid, combine
from artwork import Garment
from hands import hand_surface


def section(rows, y):
    values = np.asarray(rows)
    return [np.interp(y, values[:, 0], values[:, i]) for i in (1, 2, 3)]


def loft(rows, detail=48, level=36, shape=1, hem=None):
    low, high = rows[0][0], rows[-1][0]

    def sample(u, v):
        ang = (u - 0.5) * TAU
        # Duplicate a ring before each end. The end rings close to the axis within one section.
        s = np.clip((v - 0.028) / 0.944, 0, 1)
        y = low + (high - low) * s
        rx, rz, cz = section(rows, y)
        cap = min(1, v / 0.028, (1 - v) / 0.028)
        sa, ca = math.sin(ang), math.cos(ang)
        if hem:
            y += hem(ang) * (1 - s) ** 9 * cap
        return [
            rx * math.copysign(abs(sa) ** shape, sa) * cap,
            y,
            cz + rz * math.copysign(abs(ca) ** shape, ca) * cap,
        ], (u, 1 - s)

    return surface(detail, level, sample)


def raised_panel(rows, xy, offset=0.011):
    # Mesh for a raised piece of fabric, using the same UV registration as its tailoring below.
    pts = np.asarray(xy)
    center = pts.mean(axis=0)
    verts = []
    uv = []
    faces = []
    for shrink, d in [(0.0, 0.002), (0.075, offset), (1.0, offset + 0.002)]:
        for px, py in pts * (1 - shrink) + center * shrink:
            y = 0.665 - 0.699 * py
            rx, rz, cz = section(rows, y)
            sx = np.clip(px, -0.988, 0.988)
            theta = math.asin(sx)
            verts.append([rx * sx, y, cz + rz * math.cos(theta) + d])
            uv.append([0.5 + theta / TAU, py])
    n = len(pts)
    for j in range(2):
        for i in range(n):
            k = (i + 1) % n
            a = j * n + i
            b = j * n + k
            c = (j + 1) * n + i
            e = (j + 1) * n + k
            faces.extend([(a, b, c), (b, e, c)])
    from geometry import normals

    p = np.array(verts, dtype=np.float32)
    f = np.array(faces, dtype=np.uint32)
    ns = normals(p, f)
    if np.mean(ns[:, 2]) < 0:
        f = f[:, [0, 2, 1]]
        ns *= -1
    return {"p": p, "n": ns, "uv": np.array(uv), "f": f}


def build_body(m, root, hips, spine, paint):
    outfit = Garment(paint.front, paint.back, [46, 164, 540, 718], [60, 159, 503, 733])
    pants = Garment(paint.front, paint.back, [649, 193, 516, 751], [642, 185, 501, 760])
    sleeves = Garment(paint.front, paint.back, [1241, 185, 218, 706], [1224, 181, 222, 723])
    fabric = outfit.uvpaint(m, "Burgundy waistcoat • silk shirt and rear strap", size=(1152, 960))
    slmat = sleeves.uvpaint(m, "Charcoal sleeves • rolled blue cuff", portion=(0.008, 0.516), size=(576, 640))
    leather = m.mat("Brown welt leather", "#52382f")
    sole = m.mat("Dark leather boot sole", "#30252a")
    tan = m.mat("Leather edge stitching", "#b28462")
    palm = m.mat("Hand complexion", "#f1b38a")
    gold = m.mat("Antique brass", "#b98750", rough=0.39, metal=0.37)
    amber = m.mat("Cut amber", "#ff9f36", rough=0.29, metal=0.10)
    silver = m.mat("Lapel pin silver", "#d4c6b6", rough=0.37, metal=0.42)
    throat = m.mat("Neck complexion", "#e8a780")
    rows = [
        [-0.034, 0.256, 0.138, -0.004],
        [0.012, 0.285, 0.148, 0],
        [0.080, 0.279, 0.148, 0],
        [0.18, 0.272, 0.150, 0.001],
        [0.30, 0.300, 0.164, 0.003],
        [0.415, 0.317, 0.164, 0.001],
        [0.48, 0.309, 0.152, -0.004],
        [0.531, 0.267, 0.132, -0.009],
        [0.574, 0.170, 0.108, -0.014],
        [0.610, 0.102, 0.093, -0.017],
        [0.665, 0.082, 0.082, -0.025],
    ]

    def hem(a):
        return -0.015 * (math.sin(a * 2) ** 2) + 0.018 * max(0, -math.cos(a)) ** 12

    m.mesh("Tailored_waistcoat", loft(rows, 76, 64, hem=hem), fabric, spine)
    for sg, side in [(-1, "L"), (1, "R")]:
        outline = [
            (0.40, 0.072),
            (0.815, 0.145),
            (0.685, 0.218),
            (0.80, 0.241),
            (0.23, 0.502),
            (0.086, 0.530),
            (0.24, 0.340),
        ]
        m.mesh("Turned_lapel_" + side, raised_panel(rows, [(sg * x, y) for x, y in outline]), fabric, spine)
    m.mesh(
        "Pocket_square_fold",
        raised_panel(
            rows, [(0.46, 0.447), (0.73, 0.402), (0.82, 0.457), (0.72, 0.467), (0.46, 0.476)], 0.008
        ),
        fabric,
        spine,
    )
    m.mesh("Neck", ellipsoid([0, 0.641, -0.025], [0.097, 0.120, 0.088], 32, 24), throat, spine)

    def frontz(y, x=0):
        rx, rz, cz = section(rows, y)
        return cz + rz * math.sqrt(max(0, 1 - (x / rx) ** 2))

    y = 0.450
    m.mesh("Amber_setting", ellipsoid([0, y, frontz(y) + 0.008], [0.017, 0.027, 0.009], 16, 12), gold, spine)
    m.mesh("Amber_pendant", ellipsoid([0, y, frontz(y) + 0.015], [0.0105, 0.020, 0.007], 8, 8), amber, spine)
    for i, py in enumerate([0.523, 0.625, 0.722]):
        y = 0.665 - 0.699 * py
        x = 0.002 if i == 0 else 0
        m.mesh(
            "Waistcoat_button_" + str(i + 1),
            ellipsoid([x, y, frontz(y, x) + 0.005], [0.009, 0.010, 0.005], 10, 8),
            silver,
            spine,
        )
    # Rear buckle has a separate solid frame on the adjustment strap.
    y = 0.185
    z = section(rows, y)[2] - section(rows, y)[1]
    ends = [
        [-0.022, y + 0.012, z],
        [0.023, y + 0.012, z],
        [0.023, y - 0.012, z],
        [-0.022, y - 0.012, z],
        [-0.022, y + 0.012, z],
    ]
    m.mesh(
        "Rear_strap_buckle",
        combine(
            [sweep([a, b], [0.0028, 0.0028], segments=5, sides=6, tip=0) for a, b in zip(ends, ends[1:])]
        ),
        gold,
        spine,
    )
    seatmat = pants.uvpaint(m, "Waistband and trouser seat", portion=(0, 0.395), size=(576, 320))
    m.mesh(
        "Trouser_seat",
        loft(
            [
                [0.335, 0.135, 0.103, -0.002],
                [0.380, 0.211, 0.128, -0.008],
                [0.474, 0.224, 0.129, -0.005],
                [0.545, 0.200, 0.109, 0],
            ],
            56,
            30,
        ),
        seatmat,
        hips,
    )
    for sg, side in [(-1, "L"), (1, "R")]:
        leg = m.node("Hip_" + side, hips, (sg * 0.121, 0.449, -0.001))
        ankle = m.node("Ankle_" + side, leg, (0, -0.306, 0.001))
        half = (0, 0.50) if sg < 0 else (0.5, 1)
        trouser = pants.uvpaint(
            m, "Trouser leg " + side, portion=(0.246, 0.779), horizontal=half, size=(520, 480)
        )
        shoe = pants.uvpaint(m, "Boot upper " + side, portion=(0.746, 1), horizontal=half, size=(592, 400))
        legrows = [
            [-0.307, 0.084, 0.088, -0.006],
            [-0.285, 0.093, 0.090, -0.002],
            [-0.245, 0.096, 0.102, 0.003],
            [-0.217, 0.111, 0.111, 0.001],
            [-0.193, 0.104, 0.104, -0.004],
            [-0.153, 0.123, 0.119, -0.012],
            [-0.078, 0.125, 0.122, -0.011],
            [0.0, 0.124, 0.118, -0.010],
            [0.038, 0.109, 0.111, -0.012],
        ]
        m.mesh("Pleated_trousers_" + side, loft(legrows, 48, 38), trouser, leg)
        boots = [
            [-0.125, 0.117, 0.166, 0.035],
            [-0.106, 0.124, 0.169, 0.036],
            [-0.072, 0.126, 0.170, 0.039],
            [-0.049, 0.120, 0.147, 0.025],
            [-0.026, 0.105, 0.122, 0.006],
            [0.004, 0.094, 0.103, -0.008],
            [0.044, 0.090, 0.094, -0.012],
            [0.063, 0.087, 0.090, -0.012],
        ]
        m.mesh("Laced_boot_" + side, loft(boots, 56, 40, shape=0.77), shoe, ankle)
        m.mesh(
            "Boot_welt_" + side,
            loft(
                [
                    [-0.134, 0.117, 0.162, 0.035],
                    [-0.125, 0.128, 0.173, 0.035],
                    [-0.116, 0.127, 0.174, 0.035],
                    [-0.108, 0.123, 0.171, 0.035],
                ],
                52,
                16,
                shape=0.76,
            ),
            leather,
            ankle,
        )
        m.mesh(
            "Outsole_" + side,
            loft(
                [[-0.141, 0.119, 0.163, 0.036], [-0.138, 0.125, 0.170, 0.036], [-0.126, 0.127, 0.172, 0.035]],
                52,
                15,
                shape=0.76,
            ),
            sole,
            ankle,
        )
        # Stitch marks follow the entire welt. The sole has a heel and shallow tread bars.
        details = []
        for i in range(36):
            a = i * TAU / 36
            b = a + 0.072

            def sp(t):
                return [
                    0.1275 * math.copysign(abs(math.sin(t)) ** 0.76, math.sin(t)),
                    -0.119,
                    0.035 + 0.174 * math.copysign(abs(math.cos(t)) ** 0.76, math.cos(t)),
                ]

            details.append(sweep([sp(a), sp(b)], [0.0011, 0.0011], segments=3, sides=5, tip=0))
        m.mesh("Welt_stitches_" + side, combine(details), tan, ankle)
        m.mesh("Heel_" + side, ellipsoid([0, -0.136, -0.058], [0.107, 0.013, 0.071], 28, 10), sole, ankle)
    for sg, side in [(-1, "L"), (1, "R")]:
        shoulder = m.node("Shoulder_" + side, spine, (sg * 0.306, 0.449, -0.025))
        elbow = m.node("Elbow_" + side, shoulder, (0, -0.203, 0))
        wrist = m.node("Wrist_" + side, elbow, (0, -0.168, 0))
        armrows = [
            [-0.382, 0.049, 0.045, 0],
            [-0.347, 0.054, 0.049, 0.003],
            [-0.303, 0.063, 0.060, 0.002],
            [-0.263, 0.070, 0.064, 0],
            [-0.218, 0.081, 0.080, -0.002],
            [-0.207, 0.087, 0.085, -0.003],
            [-0.192, 0.085, 0.084, -0.002],
            [-0.167, 0.087, 0.085, 0.001],
            [-0.142, 0.084, 0.078, -0.002],
            [-0.116, 0.089, 0.085, -0.005],
            [-0.069, 0.087, 0.084, -0.003],
            [-0.017, 0.088, 0.085, -0.004],
            [0.023, 0.072, 0.071, -0.003],
            [0.045, 0.040, 0.041, -0.003],
            [0.055, 0.009, 0.012, -0.003],
        ]
        binding = m.skin("Armature_" + side, [shoulder, elbow, wrist], shoulder)
        hand_mesh = hand_surface(sg)
        hand_mesh["p"] += m.world[wrist] - m.world[shoulder]
        for label, geo, material in [
            ("Sleeve_and_cuff", loft(armrows[4:], 44, 38), slmat),
            ("Forearm_and_hand", hand_mesh, palm),
        ]:
            ys = -geo["p"][:, 1].copy()
            bl = np.clip((ys - 0.158) / 0.082, 0, 1)
            bl = bl * bl * (3 - 2 * bl)
            hand = np.clip((ys - 0.337) / 0.062, 0, 1)
            hand = hand * hand * (3 - 2 * hand)
            geo["w"] = np.stack([1 - bl, bl * (1 - hand), bl * hand, np.zeros(len(bl))], 1)
            geo["j"] = np.tile(np.array([0, 1, 2, 0]), (len(bl), 1))
            geo["p"] += m.world[shoulder]
            m.mesh(label + "_" + side, geo, material, root, skin=binding)

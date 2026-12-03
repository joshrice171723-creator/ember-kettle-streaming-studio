"""Prepare front, rear and side paint for fixed UV surfaces on the sculpt."""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
BASE = HERE.parent.parent / "preview" / "figure"
ART = HERE / "art"


def read(path):
    return np.array(Image.open(path).convert("RGBA"))


def nearest(rgb, mask):
    mask = np.asarray(mask, bool)
    if not np.any(mask):
        raise ValueError("Empty artwork mask")
    _, ids = cv2.distanceTransformWithLabels(
        (~mask).astype("uint8"), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL
    )
    colors = np.zeros((ids.max() + 1, 3), np.uint8)
    colors[ids[mask]] = rgb[mask, :3]
    return colors[ids]


def sample(im, x, y):
    x, y = np.broadcast_arrays(x, y)
    return cv2.remap(
        im, x.astype("float32"), y.astype("float32"), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    ).astype(float)


def strand_paint(u, v):
    phase = 2 * np.pi * (u + 0.043 * np.sin(v * 5.8) + 0.018 * np.sin(v * 9.1 + u * 6))
    light = 0.49 + 0.15 * np.cos(phase) + 0.08 * np.cos(4 * phase + 0.55) + 0.055 * np.cos(9 * phase - 1.1)
    light += 0.065 * np.cos(21 * phase + 0.6) * (0.4 + 0.6 * np.sin(v * np.pi))
    light += 0.17 * np.exp(-(((v - 0.32 - 0.10 * np.sin(phase)) / 0.15) ** 2))
    return np.stack([42 + 111 * light, 22 + 61 * light, 23 + 49 * light], axis=-1)


def hair_only(im, panel):
    # Keep the exposed temples, ear and eye out of the scalp texture at every camera angle.
    h, w = im.shape[:2]
    yy, xx = np.indices((h, w))
    mask = (im[:, :, 3] > 150).astype("uint8")
    if panel == "front":
        outline = [
            (91, 697),
            (130, 584),
            (135, 514),
            (176, 491),
            (190, 523),
            (211, 574),
            (240, 595),
            (221, 541),
            (216, 467),
            (235, 391),
            (258, 338),
            (291, 331),
            (298, 352),
            (282, 422),
            (284, 490),
            (312, 526),
            (304, 476),
            (306, 421),
            (330, 369),
            (390, 354),
            (419, 364),
            (471, 352),
            (503, 365),
            (512, 418),
            (505, 483),
            (485, 530),
            (541, 457),
            (550, 380),
            (561, 354),
            (588, 415),
            (598, 488),
            (580, 563),
            (573, 607),
            (615, 567),
            (645, 503),
            (673, 493),
            (704, 519),
            (723, 659),
            (766, 747),
            (760, 820),
            (88, 820),
        ]
        ref = np.array([838, 818])
    else:
        outline = [
            (171, 264),
            (190, 235),
            (218, 232),
            (235, 247),
            (239, 223),
            (261, 241),
            (280, 263),
            (295, 281),
            (286, 251),
            (287, 218),
            (294, 196),
            (302, 173),
            (326, 170),
            (354, 187),
            (377, 235),
            (430, 264),
            (455, 413),
            (180, 421),
            (176, 289),
        ]
        ref = np.array([460, 421])
    polygon = np.rint(np.array(outline) * [w, h] / ref).astype("int32")
    cv2.fillPoly(mask, [polygon], 0)
    # Hair highlights are copper. Skin has more green relative to red in these paintings.
    r, g, b = im[:, :, :3].astype(float).transpose(2, 0, 1)
    mask &= ~((g > 0.665 * r + 1) & (r > 112))
    mask &= ~((r > 188) & (g > 110))
    distance = cv2.distanceTransform(1 - mask, cv2.DIST_L2, 5)
    real = nearest(im, mask)
    fade = np.clip(1 - distance / 17, 0, 1)[:, :, None]
    synthetic = strand_paint(xx / w + np.sin(yy / h * 4) * 0.12, yy / h)
    return np.uint8(np.clip(real * fade + synthetic * (1 - fade), 0, 255))


class Paint:
    def __init__(self, model):
        a = read(BASE / "head-atlas.webp")
        self.clean = a[:, 838:, :]
        self.open = a[:, :838, :]
        self.hair = hair_only(self.clean, "front")
        self.sideRaw = read(ART / "head-profile.webp")
        self.sideHair = hair_only(self.sideRaw, "side")
        rear = read(ART / "hair-back.webp")
        self.rearHair = nearest(rear, rear[:, :, 3] > 110)
        self.front = read(BASE / "body-atlas.webp")
        self.back = read(ART / "outfit-back.webp")
        v, u = np.indices((480, 384), dtype=float)
        silky = np.uint8(np.clip(strand_paint(u / 384, v / 480), 0, 255))
        self.strandMat = model.mat(
            "Chestnut • strand highlights",
            tex=model.texture("Directional chestnut", Image.fromarray(silky)),
            rough=0.76,
        )

    def ear_material(self, model):
        y, x = np.indices((320, 320), dtype=float)
        a = (x + 0.5) / 160 - 1
        b = 1 - (y + 0.5) / 160
        rad = np.sqrt(a * a + b * b)
        h, w = self.sideRaw.shape[:2]
        color = sample(self.sideRaw[:, :, :3], (0.445 + 0.055 * a) * (w - 1), (0.677 - 0.077 * b) * (h - 1))
        rim = np.clip((1.00 - rad) / 0.31, 0, 1)
        # Hair covers the edge of the reference ear. Reconstruct the exposed outer helix.
        rim *= np.clip((color[:, :, 1] - 45) / 31, 0, 1)
        plain = np.array([237, 171, 135])[None, None, :] - np.maximum(0, -b)[:, :, None] * [5, 9, 8]
        art = plain * (1 - rim[:, :, None]) + color * rim[:, :, None]
        return model.mat(
            "Ear cartilage",
            tex=model.texture("Outer helix and concha", Image.fromarray(np.uint8(art))),
            rough=0.88,
        )

    def skin(self, model, widthAt):
        w, h = 1280, 768
        u, v = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
        ang = (u - 0.5) * 2 * np.pi
        py = 92 + v * (811 - 92)
        px = 419 + widthAt(py) * np.sin(ang)
        projected = sample(self.clean[:, :, :3], px, py)
        # Use original skin and jaw ink inside the face. The skull has an opaque skin color on every side.
        src = self.clean
        yy, xx = np.indices(src.shape[:2])
        r, g, b = src[:, :, :3].astype(float).transpose(2, 0, 1)
        skin = (r > 140) & (g > 80) & (r < 2.20 * g) & (src[:, :, 3] > 165)
        inside = (
            np.abs(xx - 420)
            < np.interp(
                yy[:, 0],
                [0, 470, 580, 641, 680, 720, 755, 780, 800, 818],
                [55, 145, 180, 191, 183, 154, 119, 80, 42, 5],
            )[:, None]
        )
        allowed = (skin | ((yy > 625) & inside)) & (src[:, :, 3] > 170)
        allowed &= ~((yy < 620) & ~skin)
        # Disallow the neighboring ear and fringe from being printed on the face.
        allowed &= (
            np.abs(xx - 420)
            < np.interp(
                yy[:, 0], [0, 455, 550, 616, 680, 730, 790, 818], [90, 190, 196, 201, 203, 182, 86, 8]
            )[:, None]
        )
        mask = cv2.GaussianBlur(allowed.astype(np.float32), (0, 0), 2.2)
        t = np.clip(sample(mask, px, py), 0, 1) * np.clip((np.cos(ang) - 0.12) / 0.56, 0, 1)
        base = np.zeros((h, w, 3), float) + [241, 177, 140]
        side = np.abs(np.sin(ang))
        base -= side[:, :, None] * [8, 7, 8]
        jaw = np.clip((py - 654) / 67, 0, 1) * np.clip((np.cos(ang) + 0.65) / 0.55, 0, 1)
        base -= jaw[:, :, None] * [28, 32, 28]
        c = np.cos(ang)
        jaw_start = np.interp(
            c, [-1, -0.65, -0.27, 0.02, 0.35, 0.65, 0.85, 1], [775, 722, 663, 628, 650, 692, 727, 724]
        )
        whiskers = np.clip((py - jaw_start) / 36, 0, 1) * np.clip((c + 0.58) / 0.45, 0, 1)
        base -= whiskers[:, :, None] * [26, 30, 24]
        stroke = np.zeros((h, w), dtype=np.uint8)
        rng = np.random.default_rng(531)
        for x, y in zip(rng.integers(0, w, 13500), rng.integers(int(h * 0.72), h, 13500)):
            weight = whiskers[y, x]
            if weight < 0.1 or rng.random() > weight * 0.64:
                continue
            l = rng.uniform(3, 10) * weight
            shift = 3 * np.sin(ang[y, x]) + rng.uniform(-1.3, 1.3)
            cv2.line(
                stroke,
                (int(x), int(y)),
                (int(x + shift), int(y - l)),
                int(rng.uniform(40, 104)),
                1,
                cv2.LINE_AA,
            )
        fade = stroke.astype(float)[:, :, None] / 255
        base = base * (1 - fade) + np.array([75, 42, 34]) * fade
        lower = np.clip((py - 602) / 48, 0, 1)
        t *= 1 - lower + lower * np.clip((c - 0.45) / 0.44, 0, 1)
        color = base * (1 - t[:, :, None]) + projected * t[:, :, None]
        return model.mat(
            "Skin • warm complexion and beard",
            tex=model.texture("Sculpted skin", Image.fromarray(np.uint8(np.clip(color, 0, 255)))),
            rough=0.91,
        )


class Garment:
    def __init__(self, front, back, fb, bb):
        self.data = []
        for image, (x, y, w, h) in [(front, fb), (back, bb)]:
            crop = image[y : y + h, x : x + w].copy()
            alpha = crop[:, :, 3] > 128
            rgb = nearest(crop, alpha)
            rows = []
            for row in alpha:
                xx = np.flatnonzero(row)
                rows.append([xx.min() / (w - 1), xx.max() / (w - 1)] if len(xx) else [np.nan, np.nan])
            rows = np.array(rows)
            ok = np.isfinite(rows[:, 0])
            ys = np.arange(h)
            for j in [0, 1]:
                rows[:, j] = np.interp(ys, ys[ok], rows[ok, j])
            self.data.append((rgb, rows, w, h))
        self.fb = fb

    def uvpaint(self, model, name, portion=(0, 1), horizontal=(0, 1), size=(840, 720)):
        w, h = size
        a, v = np.meshgrid(((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi, (np.arange(h) + 0.5) / h)
        v = portion[0] + (portion[1] - portion[0]) * v
        paints = []
        for k, (rgb, rows, rw, rh) in enumerate(self.data):
            row = np.clip(np.rint(v * (rh - 1)).astype(int), 0, rh - 1)
            lo = np.maximum(horizontal[0], rows[row, 0])
            hi = np.minimum(horizontal[1], rows[row, 1])
            if k and horizontal != (0, 1):
                lo = np.maximum(1 - horizontal[1], rows[row, 0])
                hi = np.minimum(1 - horizontal[0], rows[row, 1])
            side = np.sin(a) * (-1 if k else 1)
            px = (lo + hi) * 0.5 + (hi - lo) * 0.5 * side
            inset = np.minimum((hi - lo) * 0.085, 0.065)
            px -= np.sign(side) * inset * np.clip((np.abs(side) - 0.74) / 0.22, 0, 1)
            paints.append(sample(rgb, px * (rw - 1), v * (rh - 1)))
        f = np.clip((np.cos(a) + 0.25) / 0.50, 0, 1)
        f = f * f * (3 - 2 * f)
        out = paints[1] * (1 - f[:, :, None]) + paints[0] * f[:, :, None]
        return model.mat(
            name, tex=model.texture(name, Image.fromarray(np.uint8(np.clip(out, 0, 255)))), rough=0.86
        )

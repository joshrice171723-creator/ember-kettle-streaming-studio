"""Pack Boromar's aligned layer export and interpolate the painted eyelid and mouth poses."""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

GUTTER = 6
ATLAS_WIDTH = 3072
STEPS = 16


def combined(sprites, ids):
    x = min(sprites[i][1][0] for i in ids)
    y = min(sprites[i][1][1] for i in ids)
    r = max(sprites[i][1][0] + sprites[i][0].width for i in ids)
    b = max(sprites[i][1][1] + sprites[i][0].height for i in ids)
    art = Image.new("RGBA", (r - x, b - y))
    for i in ids:
        img, (sx, sy), _ = sprites[i]
        art.alpha_composite(img, (sx - x, sy - y))
    return art, (x, y)


def column_edges(rgba):
    opaque = rgba[:, :, 3] > 0.12
    valid = np.where(opaque.any(axis=0))[0]
    cols = np.arange(opaque.shape[1])
    first = opaque.argmax(axis=0)
    last = opaque.shape[0] - 1 - opaque[::-1].argmax(axis=0)
    return [np.interp(cols, valid, edge[valid]).astype("float32") for edge in (first, last)]


def underpaint_wrist(sprites, forearm, hand):
    # Give both sides of the painted wrist some common skin under the joint before texture filtering.
    joined, pos = combined(sprites, (forearm, hand))

    def aligned(key):
        art, (x, y), _ = sprites[key]
        canvas = Image.new("RGBA", joined.size)
        canvas.paste(art, (x - pos[0], y - pos[1]))
        return np.array(canvas)

    exposed = aligned(forearm)
    palm = aligned(hand)
    source = np.array(joined)
    distance = cv2.distanceTransform((exposed[:, :, 3] < 40).astype("uint8"), cv2.DIST_L2, 5)
    common = (distance < 6) & (palm[:, :, 3] > 0) & (source[:, :, 3] >= 250)
    exposed[common] = source[common]
    full = Image.fromarray(exposed)
    box = full.getchannel("A").getbbox()
    sprites[forearm] = full.crop(box), (pos[0] + box[0], pos[1] + box[1]), sprites[forearm][2]


def warp_columns(frame, xx, yy, top, bottom, within):
    rgba, first, last = frame
    source_y = first + within * (last - first)
    source_y = np.where(yy < top, first + yy - top, source_y)
    source_y = np.where(yy > bottom, last + yy - bottom, source_y)
    return cv2.remap(rgba, xx, source_y.astype("float32"), cv2.INTER_LINEAR)


def inbetweens(sprites, prefix, keys, label, indices=range(1, STEPS)):
    groups = [combined(sprites, ids) for ids in keys]
    x = min(pos[0] for _, pos in groups) - 2
    y = min(pos[1] for _, pos in groups) - 2
    w = max(pos[0] + im.width for im, pos in groups) - x + 2
    h = max(pos[1] + im.height for im, pos in groups) - y + 2
    yy, xx = np.indices((h, w), dtype="float32")
    frames = []
    for art, (left, top) in groups:
        frame = np.zeros((h, w, 4), dtype="float32")
        tile = np.array(art, dtype="float32") / 255
        tile[:, :, :3] *= tile[:, :, 3:]
        frame[top - y : top - y + art.height, left - x : left - x + art.width] = tile
        frames.append((frame, *column_edges(frame)))
    interval = STEPS // (len(keys) - 1)
    for index in indices:
        if index % interval == 0:
            continue
        key, part = divmod(index, interval)
        t = part / interval
        a, b = frames[key : key + 2]
        top = a[1] * (1 - t) + b[1] * t
        bottom = a[2] * (1 - t) + b[2] * t
        within = (yy - top) / np.maximum(1, bottom - top)

        mix = (1 - t) * warp_columns(a, xx, yy, top, bottom, within) + t * warp_columns(
            b, xx, yy, top, bottom, within
        )
        mix[:, :, :3] /= np.maximum(mix[:, :, 3:], 1e-8)
        art = Image.fromarray(np.uint8(np.clip(np.rint(mix * 255), 0, 255)))
        sprites[prefix + str(index)] = art, (x, y), label


def repair_half_lid(sprites, prefix, lid, lash, half, closed):
    # The 3D half-blink raster has holes where the original eyeball passed through its upper lid.
    # Warp the two complete painted contours to halfway, then restore the original half-lid shading.
    middle = STEPS // 2
    inbetweens(sprites, prefix, [(lid, lash), (closed,)], prefix + " eyelid in-between", (middle,))
    clean, pos, _ = sprites.pop(prefix + str(middle))
    base = np.array(clean, dtype="float32")
    original, xy, name = sprites[half]
    aligned = Image.new("RGBA", clean.size)
    aligned.paste(original, (xy[0] - pos[0], xy[1] - pos[1]))
    src = np.array(aligned, dtype="float32")
    skin = (
        (src[:, :, 3] > 230)
        & (src[:, :, 0] > 124)
        & (src[:, :, 1] > 64)
        & (src[:, :, 0] > 1.13 * src[:, :, 1])
    )
    depth = cv2.distanceTransform(skin.astype("uint8"), cv2.DIST_L2, 5)
    inside = np.clip((depth - 1) / 5, 0, 1)[:, :, None]
    base[:, :, :3] += (src[:, :, :3] - base[:, :, :3]) * inside
    sprites[half] = Image.fromarray(np.uint8(np.rint(base))), pos, name


def make_atlas(folder, output):
    spec = json.loads((folder / "layers.json").read_text(encoding="utf-8"))
    if spec["canvas_px"] != [2048, 2048] or len(spec["layers"]) != 100:
        raise ValueError("Expected Boromar's 100-layer front export on a 2048 pixel canvas")
    sprites = {}
    for layer in spec["layers"]:
        with Image.open(folder / layer["file"]) as image:
            box = image.getchannel("A").getbbox()
            if box is None or tuple(image.size) != (2048, 2048):
                raise ValueError(layer["name"])
            sprites[layer["number"]] = image.convert("RGBA").crop(box), box[:2], layer["name"]
    underpaint_wrist(sprites, 25, 26)
    underpaint_wrist(sprites, 29, 30)
    for prefix, ids in [("left", [63, 64, 65, 66]), ("right", [73, 74, 75, 76])]:
        lid, lash, half, closed = ids
        repair_half_lid(sprites, prefix, lid, lash, half, closed)
        inbetweens(sprites, prefix, [(lid, lash), (half,), (closed,)], prefix + " eyelid in-between")
        # Protect the outer eye contour when the three pieces of each iris move together.
        art, pos = combined(sprites, (lid - 5, lid - 4, lid - 3, lid - 2))
        sprites[prefix + "Mask"] = art, pos, prefix + " eye boundary"
    inbetweens(sprites, "mouth", [(54, 55, 56), (57,)], "Mouth in-between")
    # Largest pieces occupy the first shelves. A clear gutter protects texture filtering at shared edges.
    shelves, positions = [], {}
    height = 0
    for key, (art, _, _) in sorted(sprites.items(), key=lambda item: -item[1][0].height):
        width, tall = art.width + 2 * GUTTER, art.height + 2 * GUTTER
        shelf = next((row for row in shelves if row[2] + width <= ATLAS_WIDTH), None)
        if shelf is None:
            shelf = [height, tall, 0]
            shelves.append(shelf)
            height += tall
        positions[key] = (shelf[2] + GUTTER, shelf[0] + GUTTER)
        shelf[2] += width
    if height > 4096:
        raise ValueError("The layer atlas exceeds 4096 pixels")
    atlas = Image.new("RGBA", (ATLAS_WIDTH, height))
    info = {}
    for key, (art, pos, name) in sprites.items():
        ax, ay = positions[key]
        atlas.paste(art, (ax, ay))
        info[key] = {"name": name, "origin": list(pos), "atlas": [ax, ay, art.width, art.height]}
    output.mkdir(parents=True, exist_ok=True)
    atlas.save(output / "art.png", compress_level=8)
    result = {
        "canvas": spec["canvas_px"],
        "sourceLayers": len(spec["layers"]),
        "expressionSteps": STEPS,
        "atlas": list(atlas.size),
        "sprites": info,
    }
    (output / "art.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Packed {len(spec['layers'])} source layers into {atlas.width} × {atlas.height} pixels.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("layers", type=Path, help="Directory containing layers.json and the PNG folder.")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "preview/layers")
    args = parser.parse_args()
    make_atlas(args.layers, args.output)

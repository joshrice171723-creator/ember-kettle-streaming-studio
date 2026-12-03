"""Geometry and glTF 2.0 export for the Boromar model. Coordinates are Y up, +Z forward."""

import io
import json
import math
import struct

import numpy as np

TAU = 2 * math.pi


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-10)


def mix(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(points, t):
    pts = np.asarray(points, float)
    f = min(max(float(t), 0), 1) * (len(pts) - 1)
    i = min(int(f), len(pts) - 2)
    a, b = pts[i], pts[i + 1]
    p, q = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 2)]
    w = f - i
    return 0.5 * (
        (2 * a) + (-p + b) * w + (2 * p - 5 * a + 4 * b - q) * w * w + (-p + 3 * a - 3 * b + q) * w**3
    )


def normals(pos, faces):
    pos = np.array(pos, dtype=np.float32)
    f = np.asarray(faces, dtype=np.int32)
    n = np.zeros_like(pos)
    v = np.cross(pos[f[:, 1]] - pos[f[:, 0]], pos[f[:, 2]] - pos[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], v)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return n


def surface(nu, nv, sample, flip=False, wrap=True):
    """Sample row from bottom to top. The callback returns position and UV, plus optional RGB."""
    pos, uv, col, tri = [], [], [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            v = sample(i / nu, j / nv)
            pos.append(v[0])
            uv.append(v[1])
            col.append(v[2] if len(v) > 2 else (1, 1, 1))
            if j == nv or i == nu:
                continue
            a = j * (nu + 1) + i
            b = a + nu + 1
            tri.extend([(a, b, a + 1), (a + 1, b, b + 1)] if flip else [(a, a + 1, b), (a + 1, b + 1, b)])
    pos = np.asarray(pos, np.float32)
    tri = np.asarray(tri, np.uint32)
    n = normals(pos, tri)
    if wrap:
        for j in range(nv + 1):
            a = j * (nu + 1)
            b = a + nu
            n[a] = n[b] = unit(n[a] + n[b])
    return {"p": pos, "n": n, "uv": np.asarray(uv, np.float32), "c": np.asarray(col, np.float32), "f": tri}


def ellipsoid(center, scale, nu=32, nv=18):
    def sample(u, v):
        a = (u - 0.5) * TAU
        k = (v - 0.5) * math.pi
        pt = (
            scale[0] * math.cos(k) * math.sin(a),
            scale[1] * math.sin(k),
            scale[2] * math.cos(k) * math.cos(a),
        )
        return np.asarray(center) + pt, (u, 1 - v)

    return surface(nu, nv, sample)


def sweep(points, radii, depth=None, segments=24, sides=10, reference=(0, 0, 1), tip=0.018):
    """A closed tapered elliptical tube along a 3-D spline. Width and thickness are independent."""
    pts = np.asarray(points, float)
    radii = np.array(radii if hasattr(radii, "__len__") else [radii] * len(pts))
    depths = np.array(
        depth if hasattr(depth, "__len__") else ([depth] * len(pts) if depth is not None else radii)
    )

    def sample(u, t):
        c = curve(pts, t)
        direction = unit(curve(pts, min(1, t + 0.003)) - curve(pts, max(0, t - 0.003)))
        ref = np.array(reference)
        if abs(np.dot(ref, direction)) > 0.96:
            ref = np.array([1, 0, 0])
        wide = unit(np.cross(direction, ref))
        out = unit(np.cross(wide, direction))
        a = u * TAU
        wr = max(0.00015, float(curve(radii, t)))
        dr = max(0.00012, float(curve(depths, t)))
        if tip:
            cap = min(1, math.sin(min(t, 1 - t) / tip * math.pi * 0.5)) if min(t, 1 - t) < tip else 1
            wr *= cap
            dr *= cap
        return c + wide * (wr * math.cos(a)) + out * (dr * math.sin(a)), (u, t)

    # The tube frame starts at its width axis. Reverse the winding to face outward.
    geo = surface(sides, segments, sample, flip=False)
    k = (segments // 2) * (sides + 1)
    if np.dot(geo["n"][k], geo["p"][k] - curve(pts, 0.5)) < 0:
        geo["f"] = geo["f"][:, [0, 2, 1]]
        geo["n"] *= -1
    return geo


def combine(items):
    out = {k: [] for k in ["p", "n", "uv", "c", "f"]}
    offset = 0
    for g in items:
        for k in ["p", "n", "uv", "c"]:
            out[k].append(g[k])
        out["f"].append(g["f"] + offset)
        offset += len(g["p"])
    return {k: np.concatenate(v, axis=0) for k, v in out.items()}


class Model:
    def __init__(self):
        self.doc = {
            "asset": {"version": "2.0", "generator": "Boromar full-volume character builder"},
            "scene": 0,
            "scenes": [{"name": "Boromar", "nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "textures": [],
            "images": [],
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
            "accessors": [],
            "bufferViews": [],
            "skins": [],
        }
        self.data = bytearray()
        self.parents = {}
        self.world = {}

    def buffer(self, raw, target=None):
        while len(self.data) % 4:
            self.data.append(0)
        index = len(self.doc["bufferViews"])
        item = {"buffer": 0, "byteOffset": len(self.data), "byteLength": len(raw)}
        if target:
            item["target"] = target
        self.doc["bufferViews"].append(item)
        self.data.extend(raw)
        return index

    def acc(self, data, kind, dtype=np.float32, bounds=False, target=None):
        arr = np.ascontiguousarray(data, dtype=dtype)
        shape = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[kind]
        arr = arr.reshape(-1, shape)
        typ = {np.dtype("float32"): 5126, np.dtype("uint16"): 5123, np.dtype("uint32"): 5125}[arr.dtype]
        item = {
            "bufferView": self.buffer(arr.tobytes(), target),
            "componentType": typ,
            "count": len(arr),
            "type": kind,
        }
        if bounds:
            item.update(min=arr.min(axis=0).tolist(), max=arr.max(axis=0).tolist())
        self.doc["accessors"].append(item)
        return len(self.doc["accessors"]) - 1

    def texture(self, name, im, transparent=False):
        io_ = io.BytesIO()
        if transparent:
            im.convert("RGBA").save(io_, format="PNG", optimize=True)
        else:
            im.convert("RGB").save(io_, format="JPEG", quality=94, subsampling=0, optimize=True)
        images = self.doc["images"]
        images.append(
            {
                "name": name,
                "mimeType": "image/png" if transparent else "image/jpeg",
                "bufferView": self.buffer(io_.getvalue()),
            }
        )
        self.doc["textures"].append({"sampler": 0, "source": len(images) - 1})
        return len(self.doc["textures"]) - 1

    def mat(self, name, color="#ffffff", tex=None, rough=0.85, metal=0, double=False):
        srgb = np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])
        lin = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
        m = {
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": [*lin.tolist(), 1],
                "metallicFactor": metal,
                "roughnessFactor": rough,
            },
        }
        if tex is not None:
            m["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex}
        if double:
            m["doubleSided"] = True
        self.doc["materials"].append(m)
        return len(self.doc["materials"]) - 1

    def node(self, name, parent=None, loc=(0, 0, 0)):
        idx = len(self.doc["nodes"])
        n = {"name": name}
        if any(loc):
            n["translation"] = list(map(float, loc))
        self.doc["nodes"].append(n)
        self.parents[idx] = parent
        self.world[idx] = np.asarray(loc, float) + (self.world[parent] if parent is not None else 0)
        if parent is None:
            self.doc["scenes"][0]["nodes"].append(idx)
        else:
            self.doc["nodes"][parent].setdefault("children", []).append(idx)
        return idx

    def mesh(self, name, g, mat, parent, targets=None, skin=None):
        attrs = {
            "POSITION": self.acc(g["p"], "VEC3", bounds=True, target=34962),
            "NORMAL": self.acc(g["n"], "VEC3", target=34962),
        }
        if "uv" in g:
            attrs["TEXCOORD_0"] = self.acc(g["uv"], "VEC2", target=34962)
        if "c" in g and np.min(g["c"]) < 0.999:
            attrs["COLOR_0"] = self.acc(g["c"], "VEC3", target=34962)
        if skin is not None:
            attrs["JOINTS_0"] = self.acc(g["j"], "VEC4", np.uint16, target=34962)
            attrs["WEIGHTS_0"] = self.acc(g["w"], "VEC4", target=34962)
        dtype = np.uint16 if len(g["p"]) < 65536 else np.uint32
        prim = {
            "attributes": attrs,
            "indices": self.acc(g["f"], "SCALAR", dtype, target=34963),
            "material": mat,
        }
        mesh = {"name": name, "primitives": [prim]}
        if targets:
            mesh["weights"] = [0.0] * len(targets)
            mesh["extras"] = {"targetNames": list(targets)}
            prim["targets"] = [
                {
                    "POSITION": self.acc(t["p"] - g["p"], "VEC3", bounds=True, target=34962),
                    "NORMAL": self.acc(t["n"] - g["n"], "VEC3", target=34962),
                }
                for t in targets.values()
            ]
        idx = self.node(name, parent)
        self.doc["nodes"][idx]["mesh"] = len(self.doc["meshes"])
        self.doc["meshes"].append(mesh)
        if skin is not None:
            self.doc["nodes"][idx]["skin"] = skin
        return idx

    def skin(self, name, joints, root):
        matrices = []
        for j in joints:
            inv = np.eye(4)
            inv[:3, 3] = -self.world[j]
            matrices.append(inv.T.flatten())
        self.doc["skins"].append(
            {
                "name": name,
                "joints": joints,
                "skeleton": root,
                "inverseBindMatrices": self.acc(matrices, "MAT4"),
            }
        )
        return len(self.doc["skins"]) - 1

    def write(self, dest):
        while len(self.data) % 4:
            self.data.append(0)
        self.doc["buffers"] = [{"byteLength": len(self.data)}]
        js = json.dumps(self.doc, separators=(",", ":")).encode()
        js += b" " * ((-len(js)) % 4)
        total = 28 + len(js) + len(self.data)
        with open(dest, "wb") as f:
            f.write(struct.pack("<4sII", "glTF".encode(), 2, total))
            f.write(struct.pack("<I4s", len(js), b"JSON"))
            f.write(js)
            f.write(struct.pack("<I4s", len(self.data), b"BIN\0"))
            f.write(self.data)

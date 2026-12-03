"""Build the portable, textured Boromar model. Requires numpy, Pillow and opencv-python."""

import sys
from pathlib import Path
from geometry import Model
from artwork import Paint
from head import make_face
from hair import make_hair
from outfit import build_body


def build(dest):
    model = Model()
    paint = Paint(model)
    root = model.node("Boromar")
    hips = model.node("Hips", root)
    spine = model.node("Spine", hips, (0, 0.44, 0))
    head = model.node("Head", spine, (0, 0.690, -0.040))
    build_body(model, root, hips, spine, paint)
    print("Wardrobe and articulated body built", flush=True)
    make_face(model, head, paint)
    print("Facial sculpt and expressions built", flush=True)
    make_hair(model, head, paint)
    dest.parent.mkdir(parents=True, exist_ok=True)
    model.write(dest)
    print(
        f"{dest.name}: {len(model.doc['meshes'])} meshes, {len(model.doc['skins'])} armatures, {dest.stat().st_size:,} bytes",
        flush=True,
    )


if __name__ == "__main__":
    target = (
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else Path(__file__).resolve().parents[2] / "preview" / "figure360" / "Boromar.glb"
    )
    build(target)

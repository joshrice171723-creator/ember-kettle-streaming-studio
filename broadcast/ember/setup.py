import argparse
import copy
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import uuid

here = Path(__file__).resolve().parent
studio = Path(os.environ["LOCALAPPDATA"], "WoW Broadcast")
runtime = studio / "Ember Rig"
collection = Path(os.environ["APPDATA"], "obs-studio/basic/scenes/WoW_Forge.json")
config_path = runtime / "rig.json"


def stage():
    for name in ["track.py", "Ember-rig.lua"]:
        shutil.copy2(here / name, runtime / name)
    shutil.copy2(studio / "Artwork/resting.png", runtime / "poster.png")
    if config_path.is_file():
        config = json.loads(config_path.read_text(encoding="utf-8"))
    else:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as candidate:
            candidate.bind(("127.0.0.1", 0))
            config = {"port": candidate.getsockname()[1], "token": secrets.token_urlsafe(24)}
        config_path.write_text(json.dumps(config), encoding="utf-8")
    location = f"http://127.0.0.1:{config['port']}/motion/{config['token']}"
    (runtime / "avatar.html").write_text(page(location), encoding="utf-8")


def page(location):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Ember Kettle 3D</title>
<style>
html,body,main{{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}}
main{{position:relative}}
img,canvas{{display:block;width:100%;height:100%;object-fit:contain;position:absolute;inset:0}}
img{{width:89%;height:90%;inset:5.5% 5.5% auto}}
canvas{{visibility:hidden}}
.rendering canvas{{visibility:visible}}
.rendering img{{visibility:hidden}}
</style></head>
<body data-pose="{location}"><main><img src="poster.png" alt="Ember Kettle"></main>
<script src="ember.js"></script></body></html>
"""


def source(name, kind, settings):
    return {
        "name": name, "uuid": str(uuid.uuid4()), "id": kind, "versioned_id": kind,
        "settings": settings, "enabled": True, "volume": 1, "mixers": 0,
    }


def avatar_source(name, file):
    return source(name, "browser_source", {
        "is_local_file": True, "local_file": str(file), "width": 360, "height": 407,
        "fps": 30, "fps_custom": True, "shutdown": True,
        "css": "body { margin: 0; background: transparent; overflow: hidden; }",
    })


def item(media, number, x, y, width, height):
    return {
        "name": media["name"], "source_uuid": media["uuid"], "id": number,
        "visible": True, "locked": True, "rot": 0, "align": 5,
        "pos": {"x": x, "y": y}, "scale": {"x": 1, "y": 1},
        "bounds_type": 2, "bounds_align": 0, "bounds": {"x": width, "y": height},
        "scale_filter": "bicubic",
    }


def save(data):
    text = json.dumps(data, indent=2)
    temp = collection.with_suffix(".ember-tmp")
    temp.write_text(text, encoding="utf-8")
    temp.replace(collection)


def apply(qa=None):
    for name in ["avatar.html", "ember.js", "voice-meter.dll", "Ember-rig.lua", "face_landmarker.task",
                 "pose_landmarker_lite.task"]:
        if not (runtime / name).is_file():
            raise FileNotFoundError(runtime / name)
    if not (studio / "Tracking/.venv/Scripts/pythonw.exe").is_file():
        raise FileNotFoundError("The MediaPipe runtime is missing.")
    data = json.loads(collection.read_text(encoding="utf-8-sig"))
    scene = next(s for s in data["sources"] if s["name"] == "Forge live")
    if any(s["name"] == "Ember Kettle 3D" for s in data["sources"]):
        raise RuntimeError("The Ember Kettle rig already exists.")
    backup = runtime / "WoW Forge before 3D.json"
    if not backup.exists():
        shutil.copy2(collection, backup)
    avatar = avatar_source("Ember Kettle 3D", runtime / "avatar.html")
    data["sources"].append(avatar)
    settings = scene["settings"]
    legacy = {"Ember resting", "Ember talking", "Ember mouth soft", "Ember mouth open",
              "Ember left eyelid", "Ember right eyelid"}
    settings["items"] = [i for i in settings["items"] if i["name"] not in legacy]
    used = {i["name"] for s in data["sources"] if s["id"] == "scene" for i in s["settings"]["items"]}
    data["sources"] = [s for s in data["sources"] if s["name"] not in legacy - used]
    settings["id_counter"] += 1
    settings["items"].append(item(avatar, settings["id_counter"], 1040, 71, 222, 254))
    scripts = data["modules"]["scripts-tool"]
    scripts = [entry for entry in scripts if not Path(entry["path"]).name in {"Forge-avatar.lua", "Ember-rig.lua"}]
    scripts.append({"path": (runtime / "Ember-rig.lua").as_posix(), "settings": {}})
    data["modules"]["scripts-tool"] = scripts
    data["current_scene"] = data["current_program_scene"] = "Forge live"
    if qa:
        source_qa = avatar_source("Ember QA browser", runtime / "qa.html")
        scene_qa = source("Ember QA", "scene", {
            "id_counter": 1, "items": [item(source_qa, 1, 335, 25, 610, 670)],
        })
        data["sources"].extend([source_qa, scene_qa])
        data["scene_order"].append({"name": scene_qa["name"]})
        scripts.append({"path": qa.resolve().as_posix(), "settings": {}})
    save(data)


def finish():
    data = json.loads(collection.read_text(encoding="utf-8-sig"))
    QA = {"Ember QA", "Ember QA browser"}
    data["sources"] = [s for s in data["sources"] if s["name"] not in QA]
    data["scene_order"] = [s for s in data["scene_order"] if s["name"] not in QA]
    scripts = data["modules"]["scripts-tool"]
    data["modules"]["scripts-tool"] = [s for s in scripts if Path(s["path"]).name != "ember-qa.lua"]
    data["current_scene"] = data["current_program_scene"] = "Forge live"
    save(data)
    shutil.copy2(collection, collection.with_suffix(".json.bak"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["stage", "apply", "finish"])
    parser.add_argument("--qa", type=Path)
    args = parser.parse_args()
    if args.action == "stage":
        stage()
    elif args.action == "apply":
        apply(args.qa)
    else:
        finish()

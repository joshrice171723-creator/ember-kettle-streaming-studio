import copy
import json
import os
from pathlib import Path
import sys
import uuid

root = Path(os.environ["APPDATA"], "obs-studio")
path = root / "basic/scenes/WoW_Forge.json"
artwork = Path(os.environ["LOCALAPPDATA"], "WoW Broadcast/Artwork")
data = json.loads(path.read_text(encoding="utf-8-sig"))
scene = next(s for s in data["sources"] if s["name"] == "Forge live")
settings = scene["settings"]
idle = next(item for item in settings["items"] if item["name"] == "Ember resting")
idle["visible"] = True
layers = {
    "Ember mouth soft": "mouth-soft",
    "Ember mouth open": "mouth-open",
    "Ember left eyelid": "eyelid-left",
    "Ember right eyelid": "eyelid-right",
}
replaced = {"Ember talking", *layers}
settings["items"] = [item for item in settings["items"] if item["name"] not in replaced]
data["sources"] = [source for source in data["sources"] if source["name"] not in replaced]
for name, sprite in layers.items():
    file = artwork / (sprite + ".png")
    if not file.is_file():
        raise FileNotFoundError(file)
    identifier = str(uuid.uuid4())
    data["sources"].append({
        "name": name, "uuid": identifier, "id": "image_source", "versioned_id": "image_source",
        "enabled": True, "settings": {"file": str(file), "unload": False},
    })
    settings["id_counter"] += 1
    item = copy.deepcopy(idle)
    item.update(name=name, source_uuid=identifier, id=settings["id_counter"], visible=False)
    settings["items"].append(item)
if len(sys.argv) > 1:
    script = Path(sys.argv[1]).resolve()
    data["modules"]["scripts-tool"].append({"path": script.as_posix(), "settings": {}})
path.write_text(json.dumps(data), encoding="utf-8")

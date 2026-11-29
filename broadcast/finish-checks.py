import json
import os
from pathlib import Path
import re
import shutil
import uuid

root = Path(os.environ["APPDATA"]) / "obs-studio"
path = root / "basic/scenes/WoW_Forge.json"
data = json.loads(path.read_text(encoding="utf-8-sig"))
temporary = {"Local routing check", "Local raw microphone", "Local reference tone"}
data["sources"] = [s for s in data["sources"] if s["name"] not in temporary]
data["scene_order"] = [s for s in data["scene_order"] if s["name"] not in temporary]
scripts = data["modules"]["scripts-tool"]
data["modules"]["scripts-tool"] = [s for s in scripts if not s["path"].endswith("/verify.lua")]
data["current_scene"] = data["current_program_scene"] = "Forge live"
for source in data["sources"]:
    if source["name"] in ("Boss total","Wipe total"):
        source["settings"]["text"] = "00"
    if source["id"] == "scene":
        for item in source["settings"]["items"]:
            if item["name"] in ("Boss defeated","Ember talking","Ember resting"):
                item["visible"] = item["name"] == "Ember resting"
path.write_text(json.dumps(data,indent=2),encoding="utf-8")
shutil.copy2(path,path.with_suffix(".json.bak"))
user = root / "user.ini"
ini = user.read_text(encoding="utf-8-sig")
match = re.search(r"(?m)^ExtraBrowserDocks=(.*)$",ini)
if match:
    docks = json.loads(match[1])
    url = "https://www.twitch.tv/popout/joshriceplays171723/chat"
    if not any(d.get("url") == url for d in docks):
        docks.append(dict(title="Forge Twitch chat",url=url,uuid=uuid.uuid4().hex))
        user.write_text(ini[:match.start(1)] + json.dumps(docks,separators=(",",":")) + ini[match.end(1):],encoding="utf-8-sig")
print([s["name"] for s in data["scene_order"]])

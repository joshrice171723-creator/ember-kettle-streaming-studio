import copy
import json
import os
from pathlib import Path
import uuid

assets = Path(os.environ["LOCALAPPDATA"]) / "WoW Broadcast/Artwork"
root = Path(os.environ["APPDATA"]) / "obs-studio"
path = root / "basic/scenes/WoW_Forge.json"
data = json.loads(path.read_text(encoding="utf-8-sig"))
sources = {src["name"]:src for src in data["sources"]}
def new(name,kind,settings):
    src = dict(name=name,uuid=str(uuid.uuid4()),id=kind,versioned_id=kind,
               enabled=True,volume=1.0,mixers=0,settings=settings)
    data["sources"].append(src)
    return src
def add_item(scene,src,x,y,width,height,visible=True):
    settings = scene["settings"]
    settings["id_counter"] += 1
    settings["items"].append(dict(name=src["name"],source_uuid=src["uuid"],id=settings["id_counter"],
        pos=dict(x=x,y=y),scale=dict(x=1,y=1),align=5,bounds_type=2,bounds_align=0,
        bounds=dict(x=width,y=height),locked=True,visible=visible))
if "Forge live" in sources:
    raise SystemExit("Forge live already installed.")
forge = copy.deepcopy(sources["Raid desk"])
forge.update(name="Forge live",uuid=str(uuid.uuid4()))
forge["hotkeys"]={"OBSBasic.SelectScene":[dict(control=True,alt=True,key="OBS_KEY_F7")]}
graphics = copy.deepcopy(sources["Raid desk and Twitch chat"]["settings"])
graphics["local_file"] = str(assets / "forge.html")
frame = new("Forge desk and Twitch chat","browser_source",graphics)
forge["settings"]["items"][0].update(name=frame["name"],source_uuid=frame["uuid"])
for pose in ["resting","talking"]:
    image = new("Ember "+pose,"image_source",dict(file=str(assets/(pose+".png")),unload=False))
    add_item(forge,image,1042,70,218,256,pose=="resting")
award = new("Boss defeated","image_source",dict(file=str(assets/"boss-defeated.png"),unload=False))
for scene in [forge,sources["Raid desk"],sources["Raid desk + camera"]]:
    add_item(scene,award,308,82,370,64,False)
data["sources"].append(forge)
data["scene_order"].insert(1,{"name":"Forge live"})
data["current_scene"]=data["current_program_scene"]="Forge live"
data["modules"]["scripts-tool"].insert(1,dict(path=(assets/"Forge-avatar.lua").as_posix(),settings={}))
path.write_text(json.dumps(data,indent=2),encoding="utf-8")

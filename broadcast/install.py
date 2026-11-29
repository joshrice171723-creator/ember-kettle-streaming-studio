import configparser
import ctypes
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import uuid

root = Path(os.environ["APPDATA"]) / "obs-studio" / "basic"
assets = Path(os.environ["LOCALAPPDATA"]) / "WoW Broadcast" / "Artwork"
here = Path(__file__).resolve().parent
profile = root / "profiles" / "WoW_Forge"
collection = root / "scenes" / "WoW_Forge.json"
recordings = Path.home() / "Videos" / "WoW Broadcast"
if profile.exists() or collection.exists():
    raise SystemExit("WoW Forge already exists. Existing setup preserved.")
recordings.mkdir(parents=True, exist_ok=True)
assert (assets / 'citadel.jpg').is_file()
for name in ["desk.html", "chat.js", "Raid-counters.lua"]:
    shutil.copy2(here / name, assets / name)
for name in ["starting", "break", "ending"]:
    shutil.copy2(here / "card.html", assets / (name + ".html"))
base = root / "profiles" / "Twitch_Gaming"
cfg = configparser.RawConfigParser()
cfg.optionxform = str
cfg.read(base / "basic.ini", encoding="utf-8-sig")
cfg["General"]["Name"] = "WoW Forge"
cfg["Video"].update(BaseCX="1280", BaseCY="720", OutputCX="1280", OutputCY="720", FPSCommon="30")
cfg["Output"]["Mode"] = "Advanced"
cfg["AdvOut"].update(Encoder="obs_x264", RecEncoder="none", RecTracks="7",
    RecFormat2="mkv",RecRB="true",RecRBTime="45",RecRBSize="128", RecRBPrefix="Highlight",
    RecFilePath=recordings.as_posix(), Track1Name="Stream mix", Track2Name="WoW", Track3Name="Microphone")
def bind(key, **mods):
    return dict(key="OBS_KEY_" + key, control=True, alt=True, **mods)
cfg["Hotkeys"] = {"ReplayBuffer":json.dumps({"ReplayBuffer.Save":[bind("F9")]})}
profile.mkdir()
with (profile / "basic.ini").open("w",encoding="utf-8") as file:
    cfg.write(file,space_around_delimiters=False)
shutil.copy2(base / "service.json",profile / "service.json")
(profile / "streamEncoder.json").write_text(json.dumps(dict(rate_control="CBR",bitrate=3500,keyint_sec=2,preset="ultrafast",profile="high",tune="zerolatency")),encoding="utf-8")
sources = []
def source(name, kind, settings, **props):
    obj = dict(name=name,id=kind,versioned_id=kind,uuid=str(uuid.uuid4()),settings=settings,
               volume=1.0,mixers=0,muted=False,enabled=True,**{})
    obj.update(props)
    sources.append(obj)
    return obj
def browser(label,file):
    return source(label,"browser_source",dict(is_local_file=True,local_file=str(assets / file),
        width=1280,height=720,fps=15,fps_custom=True,shutdown=True,restart_when_active=False,
        css="body { margin: 0; overflow: hidden; }"))
def item(src,x=0,y=0,w=0,h=0):
    return dict(name=src["name"],source_uuid=src["uuid"],visible=True,locked=True,rot=0.0,
        pos=dict(x=x,y=y),scale=dict(x=1.0,y=1.0),align=5,bounds_type=2 if w else 0,
        bounds_align=0,bounds=dict(x=w,y=h),scale_filter="bicubic")
def scene(name,items,key):
    for i,obj in enumerate(items,1): obj["id"]=i
    return source(name,"scene",dict(items=items,id_counter=len(items)),mixers=63,hotkeys={"OBSBasic.SelectScene":[bind(key)]})
win = ctypes.windll.user32.FindWindowW(None,"World of Warcraft")
cls = ctypes.create_unicode_buffer(256)
ctypes.windll.user32.GetClassNameW(win,cls,256)
if not cls.value: raise RuntimeError("World of Warcraft window missing.")
game = source("World of Warcraft","game_capture",dict(window="World of Warcraft:"+cls.value+":Wow.exe",
    capture_mode="window",priority=2,capture_audio=True,limit_framerate=True,capture_cursor=True),volume=.64,mixers=3)
def filt(name,kind,settings,version=None):
    return dict(name=name,id=kind,versioned_id=version or kind,uuid=str(uuid.uuid4()),enabled=True,settings=settings)
mic = source("Voice","wasapi_input_capture",dict(device_id="default"),mixers=5,filters=[
    filt("Room noise","noise_suppress_filter",dict(method="speex",suppress_level=-18),"noise_suppress_filter_v2"),
    filt("Voice compression","compressor_filter",dict(ratio=3.0,threshold=-16.0,attack_time=8,release_time=110,output_gain=1.0)),
    filt("Peak limiter","limiter_filter",dict(threshold=-2.0,release_time=60))],
    hotkeys={"libobs.mute":[bind("M")],"libobs.unmute":[bind("M",shift=True)]})
devices = subprocess.run(["ffmpeg","-hide_banner","-list_devices","true","-f","dshow","-i","dummy"],
    capture_output=True,encoding="utf-8",errors="replace").stderr
match = re.search(r'"720p HD Camera" \(video\).*?Alternative name "@device_pnp_(.*?)"',devices,re.S)
if not match: raise RuntimeError("Camera identifier missing.")
cam_id = "720p HD Camera:"+match[1].replace("#","#22").replace(":","#3A")
cam = source("Face camera","dshow_input",dict(video_device_id=cam_id,last_video_device_id=cam_id,
    active=True,deactivate_when_not_showing=True),muted=True)
desk = browser("Raid desk and Twitch chat","desk.html")
def counter(name):
    return source(name,"text_gdiplus",dict(text="00",font=dict(face="Georgia",size=33,flags=0),
        color=0xffe6efff),versioned_id="text_gdiplus_v2")
boss,wipe = counter("Boss total"),counter("Wipe total")
def desk_items(camera=False):
    items = [item(desk),item(game,14,70,1008,567),item(mic),item(boss,125,652),item(wipe,300,652)]
    if camera: items.append(item(cam,1036,70,230,130))
    return items
scenes = [
    scene("Starting soon",[item(browser("Opening countdown","starting.html"))],"F1"),
    scene("Raid desk",desk_items(),"F2"),
    scene("Raid desk + camera",desk_items(True),"F3"),
    scene("Full gameplay",[item(game,0,0,1280,720),item(mic)],"F4"),
    scene("Be right back",[item(browser("Break artwork","break.html"))],"F5"),
    scene("Stream ended",[item(browser("Closing artwork","ending.html"))],"F6")]
template=json.loads((root / "scenes" / "Twitch_Gaming.json").read_text(encoding="utf-8-sig"))
template.update(name="WoW Forge",sources=sources,scene_order=[{"name":s["name"]} for s in scenes],
    current_scene="Starting soon",current_program_scene="Starting soon",current_transition="Fade",transition_duration=400,
    modules={"scripts-tool":[dict(path=(assets/"Raid-counters.lua").as_posix(),settings={})]})
collection.write_text(json.dumps(template,indent=2),encoding="utf-8")
print(f"Installed {len(scenes)} scenes in WoW Forge.")

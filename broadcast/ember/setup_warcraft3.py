"""Create a separate Warcraft III scene collection from the existing OBS setup."""

import copy
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import subprocess


HERO_NIGHT_CSS = """
body{background:#000 url("hero-wars-night.png") center/cover no-repeat}
.portrait{border:0;background:transparent}
"""

GOAL_WIDGET_CSS = """
body { background: transparent !important; margin: 0 !important; overflow: hidden !important; font-family: Georgia, 'Times New Roman', serif !important; color: #f4e7c4 !important; }
.goal_widget_v2__container { position: relative !important; box-sizing: border-box !important; width: 100% !important; height: 100% !important; min-height: 0 !important; padding: 7px 11px !important; background: linear-gradient(135deg, #071219 0%, #112328 54%, #071319 100%) !important; border: 1px solid #bd904d !important; border-radius: 0 !important; clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px) !important; filter: drop-shadow(0 0 5px rgba(37, 215, 202, .2)) !important; box-shadow: inset 0 0 0 2px rgba(255, 225, 170, .18), inset 0 0 16px rgba(0,0,0,.85) !important; color: #f4e7c4 !important; }
.goal_widget_v2__container::before { content: "" !important; position: absolute !important; inset: 2px !important; z-index: 2 !important; pointer-events: none !important; background: linear-gradient(#fff0d0,#fff0d0) left top/16px 2px no-repeat, linear-gradient(#fff0d0,#fff0d0) left top/2px 13px no-repeat, linear-gradient(#f3d090,#f3d090) right top/16px 2px no-repeat, linear-gradient(#f3d090,#f3d090) right top/2px 13px no-repeat, linear-gradient(#c89c5b,#c89c5b) left bottom/16px 2px no-repeat, linear-gradient(#c89c5b,#c89c5b) left bottom/2px 13px no-repeat, linear-gradient(#c89c5b,#c89c5b) right bottom/16px 2px no-repeat, linear-gradient(#c89c5b,#c89c5b) right bottom/2px 13px no-repeat; filter: drop-shadow(0 0 3px rgba(255, 226, 170, .42)) !important; }
.goal_widget_v2__description { color: #e7c477 !important; font: 700 16px Georgia, 'Times New Roman', serif !important; text-shadow: 0 1px 2px #000 !important; }
.goal_widget_v2__progress { color: #fff0cf !important; font: 700 16px Georgia, 'Times New Roman', serif !important; text-shadow: 0 1px 2px #000 !important; }
.goal_widget_v2__contribution_type { display: none !important; }
.goal_widget_v2__container svg, .goal_widget_v2__container svg path { color: #e7c477 !important; fill: #e7c477 !important; filter: drop-shadow(0 0 4px rgba(39,229,210,.32)) !important; }
[role='progressbar'] { box-sizing: border-box !important; height: 13px !important; border: 1px solid #9f773d !important; border-radius: 8px !important; background: linear-gradient(180deg,#071014,#0b1a1d) !important; box-shadow: inset 0 2px 4px rgba(0,0,0,.8), 0 0 8px rgba(34,219,199,.2) !important; overflow: hidden !important; }
[role='progressbar'] > *, [role='progressbar'] > * > * { background: linear-gradient(90deg,#087e76,#19d9c0) !important; border-radius: 8px !important; box-shadow: inset 0 1px 2px rgba(255,255,255,.35), 0 0 8px rgba(37,226,206,.55) !important; }
.goal_widget_v2__description { font-size: 0 !important; line-height: 1.2 !important; }
.goal_widget_v2__description::after { content: 'Follower Goal'; color: #e7c477; font: 700 16px Georgia, 'Times New Roman', serif; }
"""


REFERENCE_TRANSFORMS = {
    "Warcraft 3 Hero Wars": {
        # Fit the full game capture inside the overlay's 978x487 game aperture.
        "pos": {"x": 24.0, "y": 96.0},
        "bounds": {"x": 978.0, "y": 487.0},
        "bounds_type": 2,
        "bounds_align": 0,
        "align": 5,
    },
    "Ember Kettle Live2D": {
        "pos": {"x": 1146.0, "y": 148.0},
        "bounds": {"x": 265.0, "y": 235.0},
        "bounds_type": 2,
        "bounds_align": 0,
        "align": 0,
    },
    "Twitch Follower Goal": {
        "pos": {"x": 1022.0, "y": 256.0},
        "scale": {"x": 0.708571434, "y": 0.773333333},
        "bounds": {"x": 1.0, "y": 1.0},
        "bounds_type": 0,
        "bounds_align": 0,
        "align": 5,
    },
}


def apply_reference_transforms(data):
    scenes = [
        source for source in data["sources"]
        if source.get("id") == "scene" and source.get("name") == "Hero Wars Raid Desk + Ember"
    ]
    if len(scenes) != 1:
        raise ValueError("Expected one Hero Wars Raid Desk + Ember scene.")

    items = {item["name"]: item for item in scenes[0]["settings"]["items"]}
    required = set(REFERENCE_TRANSFORMS) - {"Twitch Follower Goal"}
    missing = required - set(items)
    if missing:
        raise ValueError("Missing layout items: " + ", ".join(sorted(missing)))

    for name, transform in REFERENCE_TRANSFORMS.items():
        if name not in items:
            continue
        item = items[name]
        for key, value in transform.items():
            item[key] = copy.deepcopy(value)
        for edge in ("left", "top", "right", "bottom"):
            item[f"crop_{edge}"] = 0

    goal_source = next(
        (source for source in data["sources"] if source.get("name") == "Twitch Follower Goal"),
        None,
    )
    if goal_source is not None and goal_source.get("id") == "browser_source":
        goal_source.setdefault("settings", {})["css"] = GOAL_WIDGET_CSS


def obs_is_running():
    if os.name != "nt":
        return False
    result = subprocess.run(
        ["tasklist", "/FI", "IMAGENAME eq obs64.exe", "/FO", "CSV"],
        check=True,
        capture_output=True,
        text=True,
    )
    return "obs64.exe" in result.stdout.lower()


def timestamp():
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def backup_file(path):
    backup = path.with_name(f"{path.stem}.before-layout-{timestamp()}{path.suffix}")
    if backup.exists():
        raise FileExistsError(f"Refusing to overwrite {backup}")
    shutil.copy2(path, backup)
    return backup


def update_existing_collection(target):
    if obs_is_running():
        raise RuntimeError("Close OBS before updating its saved collection file.")
    if not target.is_file():
        raise FileNotFoundError(f"OBS collection not found: {target}")

    data = json.loads(target.read_text(encoding="utf-8-sig"))
    if data.get("name") != "Warcraft 3 Hero Wars":
        raise ValueError("Refusing to update a collection that is not Warcraft 3 Hero Wars.")
    apply_reference_transforms(data)
    backup = backup_file(target)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    temporary.replace(target)
    print(f"Updated {target}")
    print(f"Backup: {backup}")


def refresh_artwork(artwork):
    source_root = Path(__file__).resolve().parents[1]
    assets = {
        artwork / "warcraft3-forge.html": source_root / "forge.html",
        artwork / "chat.js": source_root / "chat.js",
        artwork / "overlay-config.js": source_root / "overlay-config.js",
        artwork / "hero-wars-night.png": source_root / "ember" / "hero-wars-night.png",
        artwork / "hero-wars-city.svg": Path(__file__).with_name("hero-wars-city.svg"),
    }
    missing = [source for source in assets.values() if not source.is_file()]
    if missing:
        raise FileNotFoundError("Missing source assets: " + ", ".join(str(path) for path in missing))

    existing = [destination for destination in assets if destination.exists()]
    backup_dir = artwork / f"before-boromar-refresh-{timestamp()}"
    if existing:
        if backup_dir.exists():
            raise FileExistsError(f"Refusing to overwrite {backup_dir}")
        backup_dir.mkdir(parents=True)
        for destination in existing:
            shutil.copy2(destination, backup_dir / destination.name)

    artwork.mkdir(parents=True, exist_ok=True)
    for destination, source in assets.items():
        shutil.copy2(source, destination)
    print(f"Refreshed artwork in {artwork}")
    if existing:
        print(f"Backup: {backup_dir}")
    print("Refresh the OBS browser source after the game is safe to interrupt.")


def make_collection(original, artwork):
    data = copy.deepcopy(original)
    names = {
        "World of Warcraft": "Warcraft 3 Hero Wars",
        "Raid desk and Twitch chat": "Hero Wars desk and Twitch chat",
        "Forge desk and Twitch chat": "Hero Wars forge and Twitch chat",
        "Raid desk": "Hero Wars Raid Desk",
        "Raid desk + camera": "Hero Wars Raid Desk + Camera",
        "Forge live": "Hero Wars Raid Desk + Ember",
        "Full gameplay": "Hero Wars Gameplay",
        "WoW + Ember Kettle": "Hero Wars + Ember Kettle",
    }
    found = {source["name"] for source in data["sources"]}
    missing = set(names) - found
    if missing:
        raise ValueError("Missing OBS sources or scenes: " + ", ".join(sorted(missing)))

    for source in data["sources"]:
        old_name = source["name"]
        source["name"] = names.get(old_name, old_name)
        if old_name == "World of Warcraft":
            source["settings"].pop("window", None)
            source["settings"]["capture_mode"] = "any_fullscreen"
        elif old_name == "Raid desk and Twitch chat":
            source["settings"]["local_file"] = str(artwork / "warcraft3-desk.html")
        elif old_name == "Forge desk and Twitch chat":
            source["settings"]["local_file"] = str(artwork / "warcraft3-forge.html")
        if source["id"] == "scene":
            for item in source["settings"]["items"]:
                item["name"] = names.get(item["name"], item["name"])

    for item in data["scene_order"]:
        item["name"] = names.get(item["name"], item["name"])
    data["name"] = "Warcraft 3 Hero Wars"
    data["current_scene"] = data["current_program_scene"] = "Hero Wars Raid Desk + Ember"
    apply_reference_transforms(data)

    sources = {source["uuid"]: source["name"] for source in data["sources"]}
    if len(sources) != len(data["sources"]):
        raise ValueError("OBS source IDs are not unique.")
    for source in data["sources"]:
        if source["id"] == "scene":
            for item in source["settings"]["items"]:
                if sources.get(item["source_uuid"]) != item["name"]:
                    raise ValueError("Invalid OBS scene item: " + item["name"])
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh-artwork", action="store_true", help="Back up and refresh the local overlay artwork.")
    parser.add_argument("--update-existing", action="store_true", help="Back up and update the saved OBS layout after OBS closes.")
    args = parser.parse_args()
    if args.refresh_artwork and args.update_existing:
        parser.error("Choose one operation.")

    artwork = Path(os.environ["LOCALAPPDATA"]) / "WoW Broadcast" / "Artwork"
    scenes = Path(os.environ["APPDATA"]) / "obs-studio" / "basic" / "scenes"
    original = scenes / "WoW_Forge.json"
    target = scenes / "Warcraft_III_Reforged.json"
    if args.refresh_artwork:
        refresh_artwork(artwork)
        return
    if args.update_existing:
        update_existing_collection(target)
        return

    night_art = artwork / "hero-wars-night.png"
    original_night_art = Path(__file__).with_name("hero-wars-night.png")
    city_art = artwork / "hero-wars-city.svg"
    original_city_art = Path(__file__).with_name("hero-wars-city.svg")
    copies = [(artwork / "desk.html", artwork / "warcraft3-desk.html"),
              (artwork / "forge.html", artwork / "warcraft3-forge.html")]
    for path in [target, night_art, city_art, *(destination for _, destination in copies)]:
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite {path}")

    data = make_collection(json.loads(original.read_text(encoding="utf-8-sig")), artwork)
    new_art = []
    for source, destination in copies:
        text = source.read_text(encoding="utf-8")
        if not any(label in text for label in ("WORLD OF WARCRAFT", "WARCRAFT 3: HERO WARS")):
            raise ValueError(f"Expected game label missing from {source}")
        if not any(label in text for label in ("<h1>Ember Kettle</h1>", "Boromar")):
            raise ValueError(f"Expected streamer label missing from {source}")
        text = text.replace("WORLD OF WARCRAFT", "WARCRAFT 3: HERO WARS")
        text = text.replace("<h1>Ember Kettle</h1>", "<h1>Boromar</h1>")
        text = text.replace("Raid chat", "Twitch chat").replace("Raid desk", "Hero Wars desk")
        if text.count("</style>") != 1:
            raise ValueError(f"Expected one style block in {source}")
        if "hero-wars-night.png" not in text:
            text = text.replace("</style>", HERO_NIGHT_CSS + "</style>", 1)
        new_art.append((destination, text))

    (artwork / "chat.js").write_text(
        (Path(__file__).resolve().parents[1] / "chat.js").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    (artwork / "overlay-config.js").write_text(
        (Path(__file__).resolve().parents[1] / "overlay-config.js").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    night_art.write_bytes(original_night_art.read_bytes())
    city_art.write_bytes(original_city_art.read_bytes())
    for destination, text in new_art:
        destination.write_text(text, encoding="utf-8")
    target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Created {target}")
    print("Select Scene Collection > Warcraft 3 Hero Wars in OBS.")
    print("Use a full-screen game for automatic game capture.")


if __name__ == "__main__":
    main()

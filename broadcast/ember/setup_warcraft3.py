"""Create a separate Warcraft III scene collection from the existing OBS setup."""

import copy
import json
import os
from pathlib import Path


HERO_NIGHT_CSS = """
body{background:#000 url("hero-wars-night.png") center/cover no-repeat}
.portrait{border:0;background:#000}
"""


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
    artwork = Path(os.environ["LOCALAPPDATA"]) / "WoW Broadcast" / "Artwork"
    scenes = Path(os.environ["APPDATA"]) / "obs-studio" / "basic" / "scenes"
    original = scenes / "WoW_Forge.json"
    target = scenes / "Warcraft_III_Reforged.json"
    night_art = artwork / "hero-wars-night.png"
    original_night_art = Path(__file__).with_name("hero-wars-night.png")
    copies = [(artwork / "desk.html", artwork / "warcraft3-desk.html"),
              (artwork / "forge.html", artwork / "warcraft3-forge.html")]
    for path in [target, night_art, *(destination for _, destination in copies)]:
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite {path}")

    data = make_collection(json.loads(original.read_text(encoding="utf-8-sig")), artwork)
    new_art = []
    for source, destination in copies:
        text = source.read_text(encoding="utf-8")
        if "WORLD OF WARCRAFT" not in text:
            raise ValueError(f"Expected game label missing from {source}")
        if "<h1>Ember Kettle</h1>" not in text:
            raise ValueError(f"Expected streamer label missing from {source}")
        text = text.replace("WORLD OF WARCRAFT", "WARCRAFT 3: HERO WARS")
        text = text.replace("<h1>Ember Kettle</h1>", "<h1>Boromar</h1>")
        text = text.replace("Raid chat", "Twitch chat").replace("Raid desk", "Hero Wars desk")
        if text.count("</style>") != 1:
            raise ValueError(f"Expected one style block in {source}")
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
    for destination, text in new_art:
        destination.write_text(text, encoding="utf-8")
    target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Created {target}")
    print("Select Scene Collection > Warcraft 3 Hero Wars in OBS.")
    print("Use a full-screen game for automatic game capture.")


if __name__ == "__main__":
    main()

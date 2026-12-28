"""Read the selected kitchen and prepare one source edit. Python 3, standard library only."""
import json
from pathlib import Path
import sys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def receive(record):
    row = record["with"]
    source = Path(__file__).with_name("with.arch").read_text(encoding="utf-8")
    require(row["source"] == source, "different draft")
    plan, geo = row["plan"], row["geo"]
    require(plan["version"] == 1 and plan["units"] == "mm", "expected Plan JSON v1 in mm")
    require(geo["type"] == "FeatureCollection" and geo["units"] == "m", "expected local metres")
    require(len(plan["furniture"]) == 4 and len(plan["openings"]) == 2, "wrong inventory")
    require(len(geo["features"]) == 7, "wrong feature count")

    features = {}
    for item in geo["features"]:
        props = item["properties"]
        key = (props["layer"], props["id"])
        require(key not in features, "repeated feature")
        features[key] = item

    # This converter writes closed, counter-clockwise rectangles in metres, y up.
    for piece in plan["furniture"]:
        item = features.pop(("furniture", piece["id"]))
        props = item["properties"]
        require(props["category"] == piece["category"] and props["room"] == piece["room"], "wrong piece")
        left, top = piece["x"] / 1000, -piece["y"] / 1000
        right = (piece["x"] + piece["width"]) / 1000
        bottom = -(piece["y"] + piece["height"]) / 1000
        ring = [[left, top], [left, bottom], [right, bottom], [right, top], [left, top]]
        require(item["geometry"] == {"type": "Polygon", "coordinates": [ring]}, "wrong footprint")

    doors = [o for o in plan["openings"] if o["id"] == "entry"]
    require(len(doors) == 1 and doors[0]["kind"] == "door", "wrong entry")
    door = doors[0]
    item = features[("opening", "entry")]
    props = item["properties"]
    # The point uses metres. The width property is still in millimetres.
    require(props["kind"] == "door" and props["width_mm"] == door["width"] == 900, "wrong width")
    point = [door["x"] / 1000, -door["y"] / 1000]
    require(item["geometry"] == {"type": "Point", "coordinates": point}, "wrong entry point")

    old = "let entry_w = 900"
    require(source.count(old) == 1, "ambiguous edit")
    return {
        "version": record["version"],
        "pieces": len(plan["furniture"]),
        "entryMm": door["width"],
        "pointMetres": point,
        "draft": source.replace(old, "let entry_w = 1000"),
    }


if __name__ == "__main__":
    if len(sys.argv) != 1:
        sys.exit("Usage: python3 read.py < record.json")
    try:
        data = sys.stdin.buffer.read(32769)
        require(len(data) <= 32768, "record too large")
        print(json.dumps(receive(json.loads(data))))
    except (KeyError, ValueError, TypeError, RecursionError) as error:
        sys.exit(f"Cannot read kitchen ({type(error).__name__})" if isinstance(error, KeyError) else str(error))

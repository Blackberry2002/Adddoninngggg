#!/usr/bin/env python3
"""Validate the generated Chisels & Bits addon before shipping it.

Everything here mirrors a rule the Bedrock client actually enforces, so a green
run means the pack will load instead of silently dropping content.

Run: python3 tools/validate_addon.py
"""
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BP = ROOT / "addon" / "ChiselsAndBitsBP"
RP = ROOT / "addon" / "ChiselsAndBitsRP"
PACK = ROOT / "ChiselsAndBits.mcaddon"
NS = "chiselsandbits"
INDEX = json.loads((ROOT / "tools" / "data" / "vanilla_index.json").read_text())

errors = []
warnings = []


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def load(path):
    return json.loads(path.read_text())


# ---------------------------------------------------------------- json loads
json_files = sorted(list(BP.rglob("*.json")) + list(RP.rglob("*.json")))
for path in json_files:
    try:
        load(path)
    except Exception as exc:
        err(f"invalid JSON: {path.relative_to(ROOT)}: {exc}")

# ---------------------------------------------------------------- manifests
bp_manifest = load(BP / "manifest.json")
rp_manifest = load(RP / "manifest.json")
SCRIPT_DEP = "2.0.0"
VALID_CATEGORIES = ("construction", "equipment", "items", "nature")

for pack, manifest in (("BP", bp_manifest), ("RP", rp_manifest)):
    header = manifest["header"]
    if not re.fullmatch(r"[0-9a-f-]{36}", header["uuid"]):
        err(f"{pack}: bad header uuid")
    if manifest["format_version"] != 2:
        err(f"{pack}: format_version must be 2")
    ids = [m["uuid"] for m in manifest["modules"]]
    if len(set(ids)) != len(ids):
        err(f"{pack}: duplicate module uuids")
    if header["uuid"] in ids:
        err(f"{pack}: module uuid collides with header uuid")

if bp_manifest["header"]["uuid"] == rp_manifest["header"]["uuid"]:
    err("BP and RP share a header uuid")

script_modules = [m for m in bp_manifest["modules"] if m["type"] == "script"]
if not script_modules:
    err("BP has no script module")
else:
    mod = script_modules[0]
    if not (BP / mod["entry"]).exists():
        err(f"script entry missing: {mod['entry']}")
    deps = {d["module_name"]: d["version"] for d in bp_manifest.get("dependencies", [])}
    for name in ("@minecraft/server", "@minecraft/server-ui"):
        if name not in deps:
            err(f"missing dependency {name}")
    if deps.get("@minecraft/server") != SCRIPT_DEP:
        err(f"@minecraft/server dependency should be {SCRIPT_DEP}")

# ---------------------------------------------------------------- blocks
block_ids, item_ids = set(), set()
for path in sorted((BP / "blocks").glob("*.json")):
    block = load(path).get("minecraft:block")
    if not block:
        err(f"{path.name}: no minecraft:block")
        continue
    desc = block["description"]
    ident = desc["identifier"]
    if not ident.startswith(f"{NS}:"):
        err(f"{path.name}: identifier namespace")
    if ident in block_ids:
        err(f"duplicate block identifier {ident}")
    block_ids.add(ident)
    menu = desc.get("menu_category")
    if not menu or menu.get("category") not in VALID_CATEGORIES:
        err(f"{path.name}: invalid/missing menu_category")
    states = desc.get("states", {})
    for name, values in states.items():
        if ":" not in name:
            err(f"{path.name}: state {name} must be namespaced")
        if not isinstance(values, list) or not values:
            err(f"{path.name}: state {name} must be a non-empty list")
        if len(values) > 16:
            err(f"{path.name}: state {name} has {len(values)} values (max 16)")
    declared = set(states)
    for perm in block.get("permutations", []):
        for ref in re.findall(r"q(?:uery)?\.block_state\('([^']+)'\)", perm["condition"]):
            if ref not in declared:
                err(f"{path.name}: condition references undeclared state {ref}")
    geoms = set()
    g = block.get("components", {}).get("minecraft:geometry")
    if isinstance(g, str):
        geoms.add(g)
    for perm in block.get("permutations", []):
        g = perm["components"].get("minecraft:geometry")
        if isinstance(g, str):
            geoms.add(g)
    needed = set()
    for g in geoms:
        geo_path = RP / "models" / "blocks" / f"{g.replace('geometry.', '')}.geo.json"
        if not geo_path.exists():
            err(f"{path.name}: geometry {g} has no file")
            continue
        for bone in load(geo_path)["minecraft:geometry"][0]["bones"]:
            for cube in bone.get("cubes", []):
                for face in cube.get("uv", {}).values():
                    if "material_instance" in face:
                        needed.add(face["material_instance"])
    comps = [block.get("components", {})] + [p["components"] for p in block.get("permutations", [])]
    for comp in comps:
        mi = comp.get("minecraft:material_instances")
        if mi is None:
            continue
        missing = needed - set(mi)
        if missing:
            err(f"{path.name}: material_instances missing {sorted(missing)}")

# ---------------------------------------------------------------- items
for path in sorted((BP / "items").glob("*.json")):
    item = load(path).get("minecraft:item")
    if not item:
        err(f"{path.name}: no minecraft:item")
        continue
    ident = item["description"]["identifier"]
    if not ident.startswith(f"{NS}:"):
        err(f"{path.name}: identifier namespace")
    if ident in item_ids:
        err(f"duplicate item identifier {ident}")
    item_ids.add(ident)
    menu = item["description"].get("menu_category")
    if not menu or menu.get("category") not in VALID_CATEGORIES:
        err(f"{path.name}: invalid/missing menu_category")
    if not item["components"].get("minecraft:icon"):
        err(f"{path.name}: missing minecraft:icon")
    stack = item["components"].get("minecraft:max_stack_size", 64)
    if not isinstance(stack, int) or not 1 <= stack <= 64:
        err(f"{path.name}: bad max_stack_size {stack}")
    if "minecraft:durability" in item["components"] and stack != 1:
        err(f"{path.name}: durable items must not stack")

# ---------------------------------------------------------------- textures
item_tex = load(RP / "textures" / "item_texture.json")["texture_data"]
terrain = load(RP / "textures" / "terrain_texture.json")["texture_data"]
shortnames = set(INDEX["shortnames"])

for ident in item_ids:
    if ident not in item_tex:
        err(f"item_texture missing entry for {ident}")
        continue
    if not (RP / f"{item_tex[ident]['textures']}.png").exists():
        err(f"item texture file missing: {item_tex[ident]['textures']}.png")

for key, entry in terrain.items():
    tex = entry["textures"]
    if tex in shortnames:
        continue
    if not (RP / f"{tex}.png").exists():
        err(f"terrain texture missing: {key} -> {tex}")

# ---------------------------------------------------------------- catalog
catalog = load(BP / "item_catalog" / "crafting_item_catalog.json")
cats = catalog["minecraft:crafting_items_catalog"]["categories"]
catalogued, lang_keys = set(), set()
for cat in cats:
    for group in cat["groups"]:
        gid = group.get("group_identifier")
        if gid:
            if ":" not in gid["name"]:
                err(f"catalog group name not namespaced: {gid['name']}")
            if gid["icon"] not in group["items"]:
                warn(f"catalog icon {gid['icon']} is not one of its own items")
            lang_keys.add(gid["name"])
        for item in group["items"]:
            if item in catalogued:
                err(f"catalog lists {item} twice")
            catalogued.add(item)
            if item not in block_ids | item_ids:
                err(f"catalog references unknown id {item}")

for ident in block_ids | item_ids:
    if ident not in catalogued:
        err(f"{ident} is not in the creative catalog")

# ---------------------------------------------------------------- lang
lang = {}
for line in (RP / "texts" / "en_US.lang").read_text().splitlines():
    if "=" in line and not line.strip().startswith("#"):
        k, v = line.split("=", 1)
        lang[k.strip()] = v.strip()

for ident in block_ids:
    if f"tile.{ident}.name" not in lang:
        err(f"lang missing tile.{ident}.name")
for ident in item_ids:
    if f"item.{ident}.name" not in lang:
        err(f"lang missing item.{ident}.name")
for group in lang_keys:
    if group not in lang:
        err(f"lang missing catalog group label {group}")
for key in list(lang):
    if key.startswith("tile.") and key[5:-5] not in block_ids:
        warn(f"stale lang key {key}")
    if key.startswith("item.") and key.endswith(".name") and key[5:-5] not in item_ids:
        warn(f"stale lang key {key}")

# ---------------------------------------------------------------- recipes
valid_result_ids = block_ids | item_ids
recipe_ids = set()
for path in sorted((BP / "recipes").glob("*.json")):
    data = load(path)
    kinds = [k for k in data if k.startswith("minecraft:recipe_")]
    if len(kinds) != 1:
        err(f"{path.name}: expected exactly one recipe type")
        continue
    recipe = data[kinds[0]]
    rid = recipe["description"]["identifier"]
    if rid in recipe_ids:
        err(f"duplicate recipe {rid}")
    recipe_ids.add(rid)
    result = recipe["result"]
    result_item = result[0]["item"] if isinstance(result, list) else result["item"]
    if result_item.startswith(f"{NS}:") and result_item not in valid_result_ids:
        err(f"{path.name}: result {result_item} does not exist")
    ingredients = []
    if "ingredients" in recipe:
        ingredients = [i["item"] for i in recipe["ingredients"]]
    if "key" in recipe:
        ingredients = [v["item"] for v in recipe["key"].values()]
    for ing in ingredients:
        if ing.startswith(f"{NS}:") and ing not in valid_result_ids:
            err(f"{path.name}: ingredient {ing} does not exist")
    if "pattern" in recipe:
        for row in recipe["pattern"]:
            if len(row) > 3:
                err(f"{path.name}: pattern row wider than 3")
        if len(recipe["pattern"]) > 3:
            err(f"{path.name}: pattern taller than 3")
        used = {c for row in recipe["pattern"] for c in row if c != " "}
        if not used <= set(recipe["key"]):
            err(f"{path.name}: pattern uses keys not in key map")

# ---------------------------------------------------------------- loot
for path in sorted((BP / "loot_tables" / "blocks").glob("*.json")):
    for pool in load(path).get("pools", []):
        for entry in pool.get("entries", []):
            name = entry.get("name", "")
            if name.startswith(f"{NS}:") and name not in valid_result_ids:
                err(f"{path.name}: loot {name} does not exist")

# ---------------------------------------------------------------- script API
main_js = (BP / "scripts" / "main.js").read_text()
materials_js = (BP / "scripts" / "materials.js").read_text()
for banned in ('deleteItem(', 'GameMode.CREATIVE', 'response.result[', 'inv.selectedSlotIndex'):
    if banned in main_js:
        err(f"main.js uses removed/incorrect API: {banned}")
if "beforeEvents.playerInteractWithBlock" not in main_js:
    err("main.js is not subscribed to playerInteractWithBlock")
if "system.run" not in main_js:
    err("main.js never defers work with system.run (before-events are read-only)")
for cat in ("wood", "rock", "iron", "cloth", "glass", "ice", "packed_ice", "clay", "sand",
            "ground", "grass", "snow", "fluid", "leaves", "nether_wood"):
    if cat not in materials_js:
        err(f"materials.js missing category {cat}")

# ---------------------------------------------------------------- package
if not PACK.exists():
    err("ChiselsAndBits.mcaddon was not produced")
else:
    with zipfile.ZipFile(PACK) as z:
        names = z.namelist()
        if not any(n.endswith("ChiselsAndBitsBP/manifest.json") for n in names):
            err("mcaddon is missing the behavior pack manifest")
        if not any(n.endswith("ChiselsAndBitsRP/manifest.json") for n in names):
            err("mcaddon is missing the resource pack manifest")
        bad = z.testzip()
        if bad:
            err(f"corrupt zip entry {bad}")

# ---------------------------------------------------------------- report
print(f"blocks: {len(block_ids)}  items: {len(item_ids)}  recipes: {len(recipe_ids)}")
print(f"json files: {len(json_files)}  terrain entries: {len(terrain)}  "
      f"item textures: {len(item_tex)}")
if warnings:
    print(f"\n{len(warnings)} warning(s):")
    for w in warnings:
        print("  ~", w)
if errors:
    print(f"\n{len(errors)} ERROR(s):")
    for e in errors:
        print("  x", e)
    sys.exit(1)
print("\nAll checks passed.")

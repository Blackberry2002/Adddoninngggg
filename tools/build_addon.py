#!/usr/bin/env python3
"""
Builds the Chisels & Bits Bedrock addon (.mcaddon) from the Java Forge mod jar.

Outputs:
  addon/ChiselsAndBitsBP/   behavior pack (source)
  addon/ChiselsAndBitsRP/   resource pack (source)
  ChiselsAndBits.mcaddon    zipped deliverable

Run:  python3 tools/build_addon.py
"""
import json
import shutil
import uuid
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ADDON = ROOT / "addon"
BP = ADDON / "ChiselsAndBitsBP"
RP = ADDON / "ChiselsAndBitsRP"
JAR_ZIP = ROOT / "chisels-and-bits-forge-20.1.20.zip"
WORK = ROOT / "tools" / "_work"
NS = "chiselsandbits"
BP_FORMAT = "1.21.0"
MIN_ENGINE = [1, 20, 20]
# format_version for the creative catalog + item/block definitions. 1.21.60 is the
# version where custom creative groups (item_catalog) became stable; it is below the
# user's client (1.26.20) so the game never has to up-convert the file.
CATALOG_FORMAT = "1.21.60"

DATA = Path(__file__).resolve().parent / "data" / "vanilla_index.json"
_VANILLA = json.loads(DATA.read_text())
VANILLA_BLOCK_IDS = set(_VANILLA["block_ids"])
VANILLA_SHORTNAMES = set(_VANILLA["shortnames"])
VANILLA_TEXTURES = _VANILLA["block_textures"]

# Blocks whose Bedrock id differs from their `blocks.json` texture key.
TEXTURE_KEY_OVERRIDE = {
    "grass_block": "grass",
    "snow": "snow",
    "sea_lantern": "sea_lantern",
    "magma": "magma",
    "nether_brick": "nether_brick",
    "red_nether_brick": "red_nether_brick",
    "end_bricks": "end_bricks",
    "quartz_block": "quartz_block",
    "dirt_with_roots": "dirt_with_roots",
}
# Per-block sound overrides where Bedrock's own entry is missing/odd.
SOUND_OVERRIDE = {"grass_block": "grass", "snow": "snow"}


def faces_to_shortnames(block: str) -> dict:
    """Return {face: shortname} for a vanilla block, using Mojang's own index."""
    bare = block.replace("minecraft:", "")
    key = bare if bare in VANILLA_TEXTURES else TEXTURE_KEY_OVERRIDE.get(bare, bare)
    tex = VANILLA_TEXTURES.get(key)
    if tex is None:
        raise KeyError(f"no texture entry for {block}")
    if isinstance(tex, dict):
        # normalise Bedrock face names -> geometry face names
        return {face: tex.get(face) or tex.get("side") or tex.get("up")
                for face in ("north", "east", "south", "west", "up", "down")}
    return {face: tex for face in ("north", "east", "south", "west", "up", "down")}


def validate_materials():
    errors = []
    for cat, blocks in MATERIAL_BLOCKS.items():
        for b in blocks:
            if b not in VANILLA_BLOCK_IDS:
                errors.append(f"{cat}: unknown block id minecraft:{b}")
                continue
            try:
                shorts = faces_to_shortnames(b)
            except KeyError as exc:
                errors.append(str(exc))
                continue
            for face, short in shorts.items():
                if short is None:
                    errors.append(f"{cat}: {b} has no texture for {face}")
        if len(blocks) > 16:
            errors.append(f"{cat}: {len(blocks)} blocks exceeds the 16 block states")
    if errors:
        raise SystemExit("material validation failed:\n  " + "\n  ".join(errors))
    return True


# ----------------------------------------------------------------------------
# Category data: key, display name, chiseled block, bit item, representative
# vanilla block, material-instance textures, sound, map color, destroy time,
# explosion resistance, light dampening, render method, bit texture color.
# ----------------------------------------------------------------------------
CATEGORIES = [
    ("wood", "Wood", "chiseled_wood", "bit_wood", "minecraft:oak_planks",
     {"*": "minecraft:oak_planks"}, "wood", "#b09a5f", 1.5, 3, 15, "opaque", (168, 138, 82)),
    ("rock", "Rock", "chiseled_rock", "bit_rock", "minecraft:stone",
     {"*": "minecraft:stone"}, "stone", "#7d7d7d", 1.5, 6, 15, "opaque", (125, 125, 125)),
    ("iron", "Iron", "chiseled_iron", "bit_iron", "minecraft:iron_block",
     {"*": "minecraft:iron_block"}, "anvil", "#d8d8d8", 3.0, 6, 15, "opaque", (216, 216, 216)),
    ("cloth", "Cloth", "chiseled_cloth", "bit_cloth", "minecraft:white_wool",
     {"*": "minecraft:white_wool"}, "cloth", "#e9ecec", 0.5, 1, 15, "opaque", (233, 236, 236)),
    ("glass", "Glass", "chiseled_glass", "bit_glass", "minecraft:glass",
     {"*": "minecraft:glass"}, "glass", "#d6f0f5", 0.3, 0.3, 0, "alpha_test", (207, 232, 239)),
    ("ice", "Ice", "chiseled_ice", "bit_ice", "minecraft:ice",
     {"*": "minecraft:ice"}, "glass", "#a8d8f0", 0.5, 0.5, 15, "opaque", (168, 216, 240)),
    ("packed_ice", "Packed Ice", "chiseled_packed_ice", "bit_packed_ice", "minecraft:packed_ice",
     {"*": "minecraft:packed_ice"}, "glass", "#b8e0f8", 0.5, 0.5, 15, "opaque", (127, 184, 232)),
    ("clay", "Clay", "chiseled_clay", "bit_clay", "minecraft:clay",
     {"*": "minecraft:clay"}, "stone", "#9aa3b2", 0.6, 1, 15, "opaque", (154, 163, 178)),
    ("sand", "Sand", "chiseled_sand", "bit_sand", "minecraft:sand",
     {"*": "minecraft:sand"}, "sand", "#dcd29b", 0.5, 1, 15, "opaque", (220, 210, 155)),
    ("ground", "Ground", "chiseled_ground", "bit_ground", "minecraft:dirt",
     {"*": "minecraft:dirt"}, "gravel", "#8a5f3c", 0.5, 1, 15, "opaque", (138, 95, 60)),
    ("grass", "Grass", "chiseled_grass", "bit_grass", "minecraft:grass_block",
     {"*": "minecraft:grass_block_side", "up": "minecraft:grass_block_top",
      "down": "minecraft:dirt", "north": "minecraft:grass_block_side",
      "east": "minecraft:grass_block_side", "south": "minecraft:grass_block_side",
      "west": "minecraft:grass_block_side"},
     "grass", "#7cbd51", 0.6, 1, 15, "opaque", (124, 189, 81)),
    ("snow", "Snow", "chiseled_snow", "bit_snow", "minecraft:snow_block",
     {"*": "minecraft:snow"}, "snow", "#f0fbfb", 0.5, 1, 15, "opaque", (240, 251, 251)),
    ("fluid", "Fluid", "chiseled_fluid", "bit_fluid", "minecraft:water",
     {"*": "minecraft:water"}, "glass", "#3f76e4", 0.1, 0.1, 2, "blend", (63, 118, 228)),
    ("leaves", "Leaves", "chiseled_leaves", "bit_leaves", "minecraft:oak_leaves",
     {"*": "minecraft:oak_leaves"}, "grass", "#3e8f2f", 0.2, 1, 2, "alpha_test", (62, 143, 47)),
    ("resin", "Resin", "chiseled_resin", "bit_resin", "minecraft:resin_block",
     {"*": "minecraft:resin_block"}, "wood", "#c96f2a", 1.2, 3, 15, "opaque", (201, 111, 42)),
    ("nether_wood", "Nether Wood", "chiseled_nether_wood", "bit_nether_wood", "minecraft:crimson_planks",
     {"*": "minecraft:crimson_planks"}, "wood", "#8a3a4a", 1.5, 3, 15, "opaque", (138, 58, 74)),
]
CAT = {c[0]: c for c in CATEGORIES}
CAT_KEYS = [c[0] for c in CATEGORIES]

# ----------------------------------------------------------------------------
# Vanilla blocks -> material category (covers 1.20 through 1.26 blocks).
# Only full-cube, non-container blocks are included.
# ----------------------------------------------------------------------------
WOOL = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
        "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"]
MATERIAL_BLOCKS = {
    "wood": [
        "oak_planks", "spruce_planks", "birch_planks", "jungle_planks", "acacia_planks",
        "dark_oak_planks", "mangrove_planks", "cherry_planks", "pale_oak_planks", "bamboo_planks",
        "oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log", "dark_oak_log",
    ],
    "nether_wood": [
        "crimson_planks", "warped_planks", "crimson_stem", "warped_stem", "stripped_crimson_stem",
        "stripped_warped_stem", "crimson_hyphae", "warped_hyphae", "stripped_crimson_hyphae",
        "stripped_warped_hyphae", "crimson_nylium", "warped_nylium", "nether_wart_block",
        "warped_wart_block",
    ],
    "rock": [
        "stone", "cobblestone", "stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks",
        "smooth_stone", "andesite", "diorite", "granite", "deepslate", "cobbled_deepslate",
        "polished_deepslate", "tuff", "blackstone", "deepslate_bricks", "resin_bricks",
    ],
    "iron": [
        "iron_block", "gold_block", "netherite_block", "copper_block", "exposed_copper",
        "weathered_copper", "oxidized_copper", "chiseled_copper", "waxed_copper",
        "raw_iron_block", "raw_gold_block", "redstone_block", "lapis_block", "diamond_block",
        "emerald_block", "coal_block",
    ],
    "cloth": [
        "white_wool", "black_wool", "red_wool", "blue_wool", "green_wool", "yellow_wool",
        "orange_wool", "purple_wool", "white_concrete", "black_concrete", "red_concrete",
        "blue_concrete", "green_concrete", "yellow_concrete", "orange_concrete", "purple_concrete",
    ],
    "glass": [
        "glass", "tinted_glass", "white_stained_glass", "orange_stained_glass",
        "magenta_stained_glass", "light_blue_stained_glass", "yellow_stained_glass",
        "lime_stained_glass", "pink_stained_glass", "gray_stained_glass",
        "light_gray_stained_glass", "cyan_stained_glass", "purple_stained_glass",
        "blue_stained_glass", "brown_stained_glass", "green_stained_glass",
    ],
    "ice": ["ice", "packed_ice", "blue_ice", "frosted_ice"],
    "packed_ice": ["packed_ice", "blue_ice"],
    "clay": [
        "clay", "hardened_clay", "white_terracotta", "black_terracotta", "red_terracotta",
        "blue_terracotta", "green_terracotta", "yellow_terracotta", "orange_terracotta",
        "brown_terracotta", "white_glazed_terracotta", "black_glazed_terracotta",
        "red_glazed_terracotta", "blue_glazed_terracotta", "green_glazed_terracotta",
        "yellow_glazed_terracotta",
    ],
    "sand": [
        "sand", "red_sand", "sandstone", "chiseled_sandstone", "cut_sandstone",
        "smooth_sandstone", "red_sandstone", "chiseled_red_sandstone", "cut_red_sandstone",
        "smooth_red_sandstone", "gravel", "soul_sand", "end_stone", "end_bricks",
    ],
    "ground": [
        "dirt", "coarse_dirt", "dirt_with_roots", "podzol", "mycelium", "farmland", "soul_soil",
        "mud", "packed_mud", "mud_bricks", "moss_block", "grass_path", "dripstone_block", "magma",
    ],
    "resin": ["resin_block", "resin_bricks", "chiseled_resin_bricks", "resin_clump", "quartz_block",
              "chiseled_quartz_block", "quartz_bricks", "smooth_quartz"],
    "grass": ["grass_block"],
    "snow": ["snow", "powder_snow"],
    "fluid": ["water", "lava"],
    "leaves": [
        "oak_leaves", "spruce_leaves", "birch_leaves", "jungle_leaves", "acacia_leaves",
        "dark_oak_leaves", "mangrove_leaves", "cherry_leaves", "pale_oak_leaves", "azalea_leaves",
        "azalea_leaves_flowered",
    ],
}
MATERIAL_MAP = {f"minecraft:{b}": cat for cat, blocks in MATERIAL_BLOCKS.items() for b in blocks}
# category -> ordered list of vanilla block ids, used for the chiseled block's states.
MATERIAL_LIST = {cat: [f"minecraft:{b}" for b in blocks]
                 for cat, blocks in MATERIAL_BLOCKS.items()}

# Vanilla block -> vanilla slab (used by the Bit Saw).
SLAB_MAP = {
    "oak_planks": "oak_slab", "spruce_planks": "spruce_slab", "birch_planks": "birch_slab",
    "jungle_planks": "jungle_slab", "acacia_planks": "acacia_slab",
    "dark_oak_planks": "dark_oak_slab", "mangrove_planks": "mangrove_slab",
    "cherry_planks": "cherry_slab", "pale_oak_planks": "pale_oak_slab",
    "bamboo_planks": "bamboo_slab", "crimson_planks": "crimson_slab",
    "warped_planks": "warped_slab", "stone": "stone_slab",
    "cobblestone": "cobblestone_slab", "stone_bricks": "stone_brick_slab",
    "andesite": "andesite_slab", "diorite": "diorite_slab", "granite": "granite_slab",
    "deepslate": "deepslate_slab", "cobbled_deepslate": "cobbled_deepslate_slab",
    "tuff": "tuff_slab", "blackstone": "blackstone_slab",
    "polished_blackstone": "polished_blackstone_slab",
    "nether_brick": "nether_brick_slab", "red_nether_brick": "red_nether_brick_slab",
    "sandstone": "sandstone_slab", "red_sandstone": "red_sandstone_slab",
    "prismarine": "prismarine_slab", "prismarine_bricks": "prismarine_brick_slab",
    "dark_prismarine": "dark_prismarine_slab", "purpur_block": "purpur_slab",
    "quartz_block": "quartz_slab", "smooth_quartz": "smooth_quartz_slab",
    "end_stone_bricks": "end_stone_brick_slab", "mud_bricks": "mud_brick_slab",
    "resin_bricks": "resin_brick_slab", "brick_block": "brick_slab",
}
SLAB_MAP = {f"minecraft:{k}": f"minecraft:{v}" for k, v in SLAB_MAP.items()}

CHISEL_TIERS = {"stone": 131, "iron": 250, "gold": 32, "diamond": 1561, "netherite": 2031}
SAW_TIERS = {"stone": 500, "iron": 1000, "gold": 200, "diamond": 7980, "netherite": 10000}
TIER_NAMES = {"stone": "Stone", "iron": "Iron", "gold": "Golden", "diamond": "Diamond",
              "netherite": "Netherite"}

SHAPES = ["full", "slab_bottom", "slab_top", "slab_north", "slab_south", "slab_east", "slab_west"]
SHAPE_STATE = f"{NS}:shape"
MATERIAL_STATE = f"{NS}:material"

# Glass/fluid/leaves need a transparent render method; everything else is opaque.
RENDER_OVERRIDE = {
    "glass": ("alpha_test", 0),
    "ice": ("blend", 15),
    "leaves": ("alpha_test", 15),
    "fluid": ("blend", 0),
}
SOUND_BY_CATEGORY = {
    "wood": "wood", "nether_wood": "nether_wood", "resin": "wood", "rock": "stone", "iron": "metal",
    "cloth": "cloth", "glass": "glass", "ice": "glass", "packed_ice": "glass",
    "clay": "stone", "sand": "sand", "ground": "gravel", "grass": "grass",
    "snow": "snow", "fluid": "stone", "leaves": "grass",
}

# shape -> (origin, size, collision origin, collision size)
SHAPE_BOXES = {
    "full": ([-8, -8, -8], [16, 16, 16], None, None),
    "slab_bottom": ([-8, -8, -8], [16, 8, 16], [-8, -8, -8], [16, 8, 16]),
    "slab_top": ([-8, 0, -8], [16, 8, 16], [-8, 0, -8], [16, 8, 16]),
    "slab_north": ([-8, -8, -8], [16, 16, 8], [-8, -8, -8], [16, 16, 8]),
    "slab_south": ([-8, -8, 0], [16, 16, 8], [-8, -8, 0], [16, 16, 8]),
    "slab_east": ([0, -8, -8], [8, 16, 16], [0, -8, -8], [8, 16, 16]),
    "slab_west": ([-8, -8, -8], [8, 16, 16], [-8, -8, -8], [8, 16, 16]),
}

# shape -> per-face (uv, uv_size). Faces: north, east, south, west, up, down.
def _full_uv():
    return {f: ([0, 0], [16, 16]) for f in ("north", "east", "south", "west", "up", "down")}

SHAPE_UVS = {
    "full": _full_uv(),
    "slab_bottom": {"north": ([0, 8], [16, 8]), "south": ([0, 8], [16, 8]),
                    "east": ([0, 8], [16, 8]), "west": ([0, 8], [16, 8]),
                    "up": ([0, 0], [16, 16]), "down": ([0, 0], [16, 16])},
    "slab_top": {"north": ([0, 0], [16, 8]), "south": ([0, 0], [16, 8]),
                 "east": ([0, 0], [16, 8]), "west": ([0, 0], [16, 8]),
                 "up": ([0, 0], [16, 16]), "down": ([0, 0], [16, 16])},
    "slab_north": {"north": ([0, 0], [16, 16]), "south": ([0, 0], [16, 16]),
                   "east": ([0, 0], [8, 16]), "west": ([0, 0], [8, 16]),
                   "up": ([0, 0], [16, 8]), "down": ([0, 0], [16, 8])},
    "slab_south": {"north": ([0, 0], [16, 16]), "south": ([0, 0], [16, 16]),
                   "east": ([0, 0], [8, 16]), "west": ([0, 0], [8, 16]),
                   "up": ([0, 0], [16, 8]), "down": ([0, 0], [16, 8])},
    "slab_east": {"east": ([0, 0], [16, 16]), "west": ([0, 0], [16, 16]),
                  "north": ([0, 0], [8, 16]), "south": ([0, 0], [8, 16]),
                  "up": ([0, 0], [8, 16]), "down": ([0, 0], [8, 16])},
    "slab_west": {"east": ([0, 0], [16, 16]), "west": ([0, 0], [16, 16]),
                  "north": ([0, 0], [8, 16]), "south": ([0, 0], [8, 16]),
                  "up": ([0, 0], [8, 16]), "down": ([0, 0], [8, 16])},
}

# Machine blocks: id, display name, java model, java texture, sound, map color.
MACHINES = [
    ("bit_storage", "Chiseled Bit Storage", "bit_storage", "bit_tank", "stone", "#8a8a8a"),
    ("chiseled_printer", "Chisel Station", "chiseled_printer", "bit_printer", "stone", "#b09a5f"),
    ("pattern_scanner", "Pattern Scanner and Printer", "pattern_scanner", "pattern_scanner", "stone", "#7fb8e8"),
    ("modification_table", "Modification Table", "modification_table", "modification_table", "wood", "#d8c9a3"),
]

# Tools: id, display name, texture file (in jar), max stack, hand equipped.
TOOLS = []
for tier in ("stone", "iron", "gold", "diamond", "netherite"):
    TOOLS.append((f"chisel_{tier}", f"{TIER_NAMES[tier]} Chisel", f"chisel_{tier}.png", 1, True))
for tier in ("stone", "iron", "gold", "diamond", "netherite"):
    TOOLS.append((f"bitsaw_{tier}", f"{TIER_NAMES[tier]} Bit Saw", f"bitsaw_{tier}.png", 1, True))
TOOLS += [
    ("wrench", "Wrench", "wrench_wood.png", 1, True),
    ("wrench_wood", "Wooden Wrench", "wrench_wood.png", 1, True),
    ("tape_measure", "Tape Measure", "tape_measure.png", 1, True),
    ("magnifying_glass", "Magnifying Glass", "magnifying_glass.png", 1, True),
    ("monocle", "Monocle", "monocle.png", 1, True),
    ("quill", "Quill", "quill.png", 1, True),
]

# Other items: id, display name, texture file (None = generated), max stack.
ITEMS = [
    ("bit_bag", "Chiseled Bit Bag", "bit_bag.png", 1),
    ("pattern_single_use", "Simple Pattern", "pattern_single_use.png", 64),
    ("pattern_multi_use", "Sealed Pattern", "pattern_multi_use.png", 64),
    ("positiveprint", "Positive Chisel Design", None, 64),
    ("negativeprint", "Negative Chisel Design", None, 64),
    ("mirrorprint", "Mirror Chisel Design", None, 64),
    ("sealant", "Sealant", "sealant.png", 64),
    ("unseal", "Sealant Remover", "unseal.png", 64),
    ("guide", "Chisels & Bits Guide", "guide.png", 1),
]

GROUP_TOOLS = "chiselsandbits:itemGroup.name.chiselsandbits_tools"
GROUP_ITEMS = "chiselsandbits:itemGroup.name.chiselsandbits_items"
GROUP_BLOCKS = "chiselsandbits:itemGroup.name.chiselsandbits_blocks"


# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------
def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


def extract_jar():
    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True)
    with zipfile.ZipFile(JAR_ZIP) as z:
        z.extractall(WORK)
    # The repo zip wraps the actual Forge jar — extract that too.
    inner = WORK / "chisels-and-bits-forge-20.1.20.jar"
    if inner.exists():
        with zipfile.ZipFile(inner) as z:
            z.extractall(WORK / "jar")
    return WORK / "jar" / "assets" / NS


def jar_tex(assets: Path, kind: str, name: str) -> Path:
    return assets / "textures" / kind / name


def make_geometry(identifier, cubes, tex_w=16, tex_h=16, bone=None):
    return {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": identifier,
                "texture_width": tex_w,
                "texture_height": tex_h,
            },
            "bones": [{
                "name": bone or identifier.replace("geometry.", ""),
                "pivot": [0, 0, 0],
                "cubes": cubes,
            }],
        }],
    }


def convert_machine_model(model_path: Path):
    """Convert a Java element-based block model to Bedrock geometry cubes."""
    model = json.loads(model_path.read_text())
    cubes = []
    for el in model.get("elements", []):
        frm, to = el["from"], el["to"]
        size = [to[0] - frm[0], to[1] - frm[1], to[2] - frm[2]]
        if any(s <= 0 for s in size):
            continue
        origin = [frm[0] - 8, frm[1] - 8, frm[2] - 8]
        uvs = {}
        for face_name, face in el.get("faces", {}).items():
            uv = face.get("uv")
            if uv is None:
                continue
            w, h = uv[2] - uv[0], uv[3] - uv[1]
            if w == 0 or h == 0:
                continue
            entry = {"uv": [uv[0], uv[1]], "uv_size": [abs(w), abs(h)]}
            if face.get("rotation"):
                entry["uv_rotation"] = face["rotation"]
            uvs[face_name] = entry
        if not uvs:
            continue
        cubes.append({"origin": origin, "size": size, "uv": uvs})
    return cubes


def lighten(rgb, f):
    return tuple(min(255, int(c * f)) for c in rgb)


def darken(rgb, f):
    return tuple(int(c * f) for c in rgb)


def make_bit_texture(path: Path, base, alpha=255):
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    top = lighten(base, 1.3) + (alpha,)
    left = base + (alpha,)
    right = darken(base, 0.72) + (alpha,)
    d.polygon([(8, 1), (15, 5), (8, 9), (1, 5)], fill=top)
    d.polygon([(1, 5), (8, 9), (8, 15), (1, 11)], fill=left)
    d.polygon([(8, 9), (15, 5), (15, 11), (8, 15)], fill=right)
    outline = (0, 0, 0, alpha)
    d.polygon([(8, 1), (15, 5), (8, 9), (1, 5)], outline=outline)
    d.polygon([(1, 5), (8, 9), (8, 15), (1, 11)], outline=outline)
    d.polygon([(8, 9), (15, 5), (15, 11), (8, 15)], outline=outline)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def make_guide_texture(path: Path):
    """A small chisel-on-a-book icon for the in-game guide."""
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([1, 2, 14, 14], fill=(126, 88, 48, 255), outline=(74, 50, 26, 255))
    d.rectangle([2, 3, 13, 13], fill=(238, 232, 214, 255))
    d.rectangle([3, 4, 12, 4], fill=(196, 188, 168, 255))
    d.line([8, 4, 8, 13], fill=(206, 198, 180, 255))
    # chisel blade + handle
    d.line([4, 11, 9, 6], fill=(150, 152, 158, 255), width=2)
    d.line([9, 6, 11, 4], fill=(120, 90, 52, 255), width=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def make_print_texture(path: Path, accent):
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([2, 1, 13, 14], fill=(240, 236, 220, 255), outline=(120, 110, 90, 255))
    d.rectangle([4, 3, 11, 12], outline=accent + (255,), width=1)
    d.rectangle([6, 5, 9, 10], fill=accent + (255,))
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


# ----------------------------------------------------------------------------
# Build steps
# ----------------------------------------------------------------------------
def build_manifests():
    bp_uuid, bp_data_uuid, bp_script_uuid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rp_uuid, rp_data_uuid = uuid.uuid4(), uuid.uuid4()
    write_json(BP / "manifest.json", {
        "format_version": 2,
        "header": {
            "name": "Chisels & Bits BP",
            "description": "Bedrock port of the Chisels & Bits Java mod (Forge 1.20.1).",
            "uuid": str(bp_uuid),
            "version": [1, 0, 0],
            "min_engine_version": MIN_ENGINE,
        },
        "modules": [
            {"type": "data", "uuid": str(bp_data_uuid), "version": [1, 0, 0]},
            {"type": "script", "language": "javascript", "entry": "scripts/main.js",
             "uuid": str(bp_script_uuid), "version": [1, 0, 0]},
        ],
        "dependencies": [
            {"module_name": "@minecraft/server", "version": "2.0.0"},
            {"module_name": "@minecraft/server-ui", "version": "2.0.0"},
        ],
    })
    write_json(RP / "manifest.json", {
        "format_version": 2,
        "header": {
            "name": "Chisels & Bits RP",
            "description": "Resources for the Chisels & Bits Bedrock port.",
            "uuid": str(rp_uuid),
            "version": [1, 0, 0],
            "min_engine_version": MIN_ENGINE,
        },
        "modules": [
            {"type": "resources", "uuid": str(rp_data_uuid), "version": [1, 0, 0]},
        ],
    })


CAT_MATERIALS = {}
TERRAIN_SHORTNAMES = set()
# Material instance names double as face roles so a permutation can re-texture a
# block without touching its geometry (a permutation replaces the whole
# material_instances component, so every instance must be present in each one).
ROLE_FACES = {
    "side": ("north", "east", "south", "west"),
    "top": ("up",),
    "bottom": ("down",),
}


def material_instances_for(block: str, render: str) -> dict:
    shorts = faces_to_shortnames(block)
    instances = {}
    for role, faces in ROLE_FACES.items():
        instances[role] = {
            "texture": f"{NS}:{shorts[faces[0]]}",
            "render_method": render,
            "face_dimming": render != "blend",
            "ambient_occlusion": render != "blend",
        }
    return instances


def geometry_cube(shape: str) -> dict:
    origin, size, _, _ = SHAPE_BOXES[shape]
    uv = SHAPE_UVS[shape]
    faces = {}
    for role, face_list in ROLE_FACES.items():
        for face in face_list:
            u, sz = uv[face]
            faces[face] = {"uv": u, "uv_size": sz, "material_instance": role}
    return {"origin": origin, "size": size, "uv": faces}


def build_chiseled_blocks():
    validate_materials()
    for key, name, block_id, bit_id, rep, _old_tex, _sound, color, *_rest in CATEGORIES:
        blocks = MATERIAL_LIST[key]
        render, damp = RENDER_OVERRIDE.get(key, ("opaque", 15))

        # Collect every material instance this block needs (union over materials).
        per_material = {b: material_instances_for(b, render) for b in blocks}
        all_instances = per_material[blocks[0]]

        # --- geometries: one per shape, textured through material instances.
        for shape in SHAPES:
            geo = make_geometry(f"geometry.{block_id}_{shape}", [geometry_cube(shape)])
            write_json(RP / "models" / "blocks" / f"{block_id}_{shape}.geo.json", geo)

        # Default material = the category's representative block.
        default_idx = blocks.index(rep) if rep in blocks else 0
        components = {
            "minecraft:geometry": f"geometry.{block_id}_full",
            "minecraft:material_instances": all_instances,
            "minecraft:destructible_by_mining": {"base_time_to_destroy": 1.5},
            "minecraft:destructible_by_explosion": {"explosion_resistance": 3},
            "minecraft:map_color": color,
            "minecraft:light_dampening": damp,
            "minecraft:sound": {"sound": SOUND_BY_CATEGORY.get(key, "stone")},
            "minecraft:loot": f"loot_tables/blocks/{block_id}.json",
        }

        # --- permutations: material state picks the texture set, shape state the model.
        permutations = []
        for idx, b in enumerate(blocks):
            for shape in SHAPES:
                cond = [f"q.block_state('{MATERIAL_STATE}') == {idx}"]
                if shape != "full":
                    cond.append(f"q.block_state('{SHAPE_STATE}') == '{shape}'")
                comp = {
                    "minecraft:geometry": f"geometry.{block_id}_{shape}",
                    "minecraft:material_instances": per_material[b],
                }
                if shape != "full":
                    _, _, c_origin, c_size = SHAPE_BOXES[shape]
                    comp["minecraft:collision_box"] = {"origin": c_origin, "size": c_size}
                    comp["minecraft:selection_box"] = {"origin": c_origin, "size": c_size}
                permutations.append({"condition": " && ".join(cond), "components": comp})

        write_json(BP / "blocks" / f"{block_id}.json", {
            "format_version": BP_FORMAT,
            "minecraft:block": {
                "description": {
                    "identifier": f"{NS}:{block_id}",
                    "states": {
                        MATERIAL_STATE: list(range(len(blocks))),
                        SHAPE_STATE: SHAPES,
                    },
                    "menu_category": {"category": "construction", "group": GROUP_BLOCKS},
                },
                "components": components,
                "permutations": permutations,
            },
        })

        # --- loot: full shape gives the vanilla block, slab shapes give bits.
        write_json(BP / "loot_tables" / "blocks" / f"{block_id}.json", {
            "pools": [{"rolls": 1, "entries": [{"type": "item", "name": blocks[0]}]}],
        })
        write_json(BP / "loot_tables" / "blocks" / f"{block_id}_slab.json", {
            "pools": [{"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:{bit_id}"}]}],
        })
        CAT_MATERIALS[key] = blocks


def build_machines(assets: Path):
    for block_id, name, model_name, tex_name, sound, color in MACHINES:
        model_path = assets / "models" / "block" / f"{model_name}.json"
        tex_path = jar_tex(assets, "block", f"{tex_name}.png")
        with Image.open(tex_path) as im:
            tex_w, tex_h = im.size
        cubes = convert_machine_model(model_path)
        geo = make_geometry(f"geometry.{block_id}", cubes, tex_w, tex_h, bone=block_id)
        write_json(RP / "models" / "blocks" / f"{block_id}.geo.json", geo)

        write_json(BP / "blocks" / f"{block_id}.json", {
            "format_version": BP_FORMAT,
            "minecraft:block": {
                "description": {
                    "identifier": f"{NS}:{block_id}",
                    "menu_category": {"category": "construction", "group": GROUP_BLOCKS},
                },
                "components": {
                    "minecraft:geometry": f"geometry.{block_id}",
                    "minecraft:material_instances": {
                        "*": {"texture": f"{NS}:{block_id}", "render_method": "opaque"}
                    },
                    "minecraft:destructible_by_mining": {"base_time_to_destroy": 2.0},
                    "minecraft:destructible_by_explosion": {"explosion_resistance": 3},
                    "minecraft:map_color": color,
                    "minecraft:light_dampening": 15,
                    "minecraft:loot": f"loot_tables/blocks/{block_id}.json",
                    "minecraft:sound": {"sound": sound},
                },
            },
        })
        write_json(BP / "loot_tables" / "blocks" / f"{block_id}.json", {
            "pools": [{"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:{block_id}"}]}],
        })

        # copy texture into the resource pack
        dest = RP / "textures" / "blocks" / f"{tex_name}.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(tex_path, dest)


def build_items(assets: Path):
    # --- tools (chisels + bit saws) get a real durability component so the game
    #     itself tracks wear, and damageable items render their durability bar.
    for item_id, name, tex_file, stack, hand in TOOLS:
        tier = item_id.split("_")[-1]
        max_dur = None
        if item_id.startswith("chisel_"):
            max_dur = CHISEL_TIERS.get(tier)
        elif item_id.startswith("bitsaw_"):
            max_dur = SAW_TIERS.get(tier)
        components = {
            "minecraft:icon": f"{NS}:{item_id}",
            "minecraft:display_name": {"value": name},
            "minecraft:max_stack_size": 1 if max_dur else stack,
            "minecraft:hand_equipped": hand,
        }
        if max_dur:
            components["minecraft:durability"] = {"max_durability": max_dur}
        write_json(BP / "items" / f"{item_id}.json", {
            "format_version": CATALOG_FORMAT,
            "minecraft:item": {
                "description": {
                    "identifier": f"{NS}:{item_id}",
                    "menu_category": {"category": "equipment", "group": GROUP_TOOLS},
                },
                "components": components,
            },
        })
        dest = RP / "textures" / "items" / f"{item_id}.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(jar_tex(assets, "item", tex_file), dest)

    # --- bits
    for key, name, block_id, bit_id, rep, *_rest in CATEGORIES:
        bit_color = _rest[-1]
        write_json(BP / "items" / f"{bit_id}.json", {
            "format_version": CATALOG_FORMAT,
            "minecraft:item": {
                "description": {
                    "identifier": f"{NS}:{bit_id}",
                    "menu_category": {"category": "items", "group": GROUP_ITEMS},
                },
                "components": {
                    "minecraft:icon": f"{NS}:{bit_id}",
                    "minecraft:display_name": {"value": f"{name} Bit"},
                    "minecraft:max_stack_size": 64,
                },
            },
        })
        alpha = 200 if key == "fluid" else (190 if key == "glass" else 255)
        make_bit_texture(RP / "textures" / "items" / f"{bit_id}.png", bit_color, alpha)

    # --- other items
    print_accents = {"positiveprint": (80, 180, 80), "negativeprint": (200, 60, 60),
                     "mirrorprint": (80, 140, 220)}
    for item_id, name, tex_file, stack in ITEMS:
        write_json(BP / "items" / f"{item_id}.json", {
            "format_version": CATALOG_FORMAT,
            "minecraft:item": {
                "description": {
                    "identifier": f"{NS}:{item_id}",
                    "menu_category": {"category": "items", "group": GROUP_ITEMS},
                },
                "components": {
                    "minecraft:icon": f"{NS}:{item_id}",
                    "minecraft:display_name": {"value": name},
                    "minecraft:max_stack_size": stack,
                },
            },
        })
        dest = RP / "textures" / "items" / f"{item_id}.png"
        if item_id == "guide":
            make_guide_texture(dest)
        elif tex_file:
            shutil.copy(jar_tex(assets, "item", tex_file), dest)
        else:
            make_print_texture(dest, print_accents[item_id])


def build_textures_index():
    terrain = {}
    # Register the vanilla shortnames we borrow under our own namespace so the
    # material instances resolve, without overriding Mojang's own entries.
    used = set()
    for key, blocks in MATERIAL_LIST.items():
        for b in blocks:
            used.update(faces_to_shortnames(b).values())
    for short in sorted(used):
        terrain[f"{NS}:{short}"] = {"textures": short}
    for block_id, name, model_name, tex_name, sound, color in MACHINES:
        terrain[f"{NS}:{block_id}"] = {"textures": f"textures/blocks/{tex_name}"}
    write_json(RP / "textures" / "terrain_texture.json", {
        "resource_pack_name": "Chisels & Bits RP",
        "texture_name": "atlas.terrain",
        "texture_data": terrain,
    })
    TERRAIN_SHORTNAMES.update(used)

    item_tex = {}
    for item_id, *_ in TOOLS:
        item_tex[f"{NS}:{item_id}"] = {"textures": f"textures/items/{item_id}"}
    for _, _, _, bit_id, *_ in CATEGORIES:
        item_tex[f"{NS}:{bit_id}"] = {"textures": f"textures/items/{bit_id}"}
    for item_id, *_ in ITEMS:
        item_tex[f"{NS}:{item_id}"] = {"textures": f"textures/items/{item_id}"}
    write_json(RP / "textures" / "item_texture.json", {
        "resource_pack_name": "Chisels & Bits RP",
        "texture_name": "atlas.items",
        "texture_data": item_tex,
    })


def build_lang():
    lines = []
    for item_id, name, *_ in TOOLS:
        lines.append(f"item.{NS}:{item_id}.name={name}")
    for key, name, block_id, bit_id, *_ in CATEGORIES:
        lines.append(f"item.{NS}:{bit_id}.name={name} Bit")
        lines.append(f"tile.{NS}:{block_id}.name=Chiseled {name}")
    for item_id, name, *_ in ITEMS:
        lines.append(f"item.{NS}:{item_id}.name={name}")
    for block_id, name, *_ in MACHINES:
        lines.append(f"tile.{NS}:{block_id}.name={name}")
    lines.append(f"{GROUP_TOOLS}=Chisels & Bits Tools")
    lines.append(f"{GROUP_ITEMS}=Chisels & Bits Items")
    lines.append(f"{GROUP_BLOCKS}=Chiseled Blocks")
    dest = RP / "texts" / "en_US.lang"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("\n".join(lines) + "\n")


def build_catalog():
    write_json(BP / "item_catalog" / "crafting_item_catalog.json", {
        "format_version": CATALOG_FORMAT,
        "minecraft:crafting_items_catalog": {
            "categories": [
                {"category_name": "construction", "groups": [{
                    "group_identifier": {"icon": f"{NS}:chiseled_wood", "name": GROUP_BLOCKS},
                    "items": [f"{NS}:{c[2]}" for c in CATEGORIES]
                             + [f"{NS}:{m[0]}" for m in MACHINES],
                }]},
                {"category_name": "equipment", "groups": [{
                    "group_identifier": {"icon": f"{NS}:chisel_iron", "name": GROUP_TOOLS},
                    "items": [f"{NS}:{t[0]}" for t in TOOLS],
                }]},
                {"category_name": "items", "groups": [{
                    "group_identifier": {"icon": f"{NS}:bit_bag", "name": GROUP_ITEMS},
                    "items": [f"{NS}:{c[3]}" for c in CATEGORIES]
                             + [f"{NS}:{i[0]}" for i in ITEMS],
                }]},
            ],
        },
    })


def build_recipes():
    def shaped(recipe_id, pattern, key, result, count=1):
        write_json(BP / "recipes" / f"{recipe_id}.json", {
            "format_version": "1.12",
            "minecraft:recipe_shaped": {
                "description": {"identifier": f"{NS}:{recipe_id}"},
                "pattern": pattern,
                "key": key,
                "result": {"item": f"{NS}:{result}", "count": count},
            },
        })

    def shapeless(recipe_id, ingredients, result, count=1):
        write_json(BP / "recipes" / f"{recipe_id}.json", {
            "format_version": "1.12",
            "minecraft:recipe_shapeless": {
                "description": {"identifier": f"{NS}:{recipe_id}"},
                "ingredients": [{"item": i} for i in ingredients],
                "result": {"item": f"{NS}:{result}", "count": count},
            },
        })

    mats = {"stone": "minecraft:cobblestone", "iron": "minecraft:iron_ingot",
            "gold": "minecraft:gold_ingot", "diamond": "minecraft:diamond",
            "netherite": "minecraft:netherite_ingot"}
    for tier, mat in mats.items():
        shaped(f"chisel_{tier}", ["M", "S"],
               {"M": {"item": mat}, "S": {"item": "minecraft:stick"}}, f"chisel_{tier}")
        shaped(f"bitsaw_{tier}", ["M", "M", "S"],
               {"M": {"item": mat}, "S": {"item": "minecraft:stick"}}, f"bitsaw_{tier}")
    shapeless("bit_bag", ["minecraft:leather"] * 3 + ["minecraft:string"], "bit_bag")
    shaped("wrench", ["I", "S"], {"I": {"item": "minecraft:iron_ingot"},
                                  "S": {"item": "minecraft:stick"}}, "wrench")
    shaped("wrench_wood", ["P", "S"], {"P": {"item": "minecraft:oak_planks"},
                                       "S": {"item": "minecraft:stick"}}, "wrench_wood")
    shaped("tape_measure", ["I", "S"], {"I": {"item": "minecraft:iron_ingot"},
                                        "S": {"item": "minecraft:string"}}, "tape_measure")
    shaped("magnifying_glass", ["G", "S"], {"G": {"item": "minecraft:glass"},
                                            "S": {"item": "minecraft:stick"}}, "magnifying_glass")
    shaped("monocle", ["G", "I"], {"G": {"item": "minecraft:glass"},
                                   "I": {"item": "minecraft:gold_ingot"}}, "monocle")
    shaped("quill", ["F", "S"], {"F": {"item": "minecraft:feather"},
                                 "S": {"item": "minecraft:stick"}}, "quill")
    shapeless("sealant", ["minecraft:honeycomb"], "sealant")
    shapeless("guide", ["minecraft:book", f"{NS}:chisel_stone"], "guide")
    shapeless("unseal", ["minecraft:bucket"], "unseal")
    shapeless("pattern_single_use", ["minecraft:paper", f"{NS}:quill"], "pattern_single_use")
    shapeless("pattern_multi_use", [f"{NS}:pattern_single_use", f"{NS}:sealant"], "pattern_multi_use")
    for p in ("positiveprint", "negativeprint", "mirrorprint"):
        shapeless(p, ["minecraft:paper", f"{NS}:quill"], p)
    shaped("bit_storage", ["C", "I"], {"C": {"item": "minecraft:chest"},
                                       "I": {"item": "minecraft:iron_ingot"}}, "bit_storage")
    shaped("chiseled_printer", ["P", "I"], {"P": {"item": "minecraft:piston"},
                                            "I": {"item": "minecraft:iron_ingot"}},
           "chiseled_printer")
    shaped("pattern_scanner", ["O", "G"], {"O": {"item": "minecraft:observer"},
                                           "G": {"item": "minecraft:glass"}}, "pattern_scanner")
    shaped("modification_table", ["T", "P"], {"T": {"item": "minecraft:crafting_table"},
                                              "P": {"item": "minecraft:paper"}},
           "modification_table")


def build_materials_js():
    cats_js = {}
    for key, name, block_id, bit_id, rep, *_ in CATEGORIES:
        cats_js[key] = {"name": name, "chiseled": f"{NS}:{block_id}",
                        "bit": f"{NS}:{bit_id}", "rep": rep}
    lines = [
        "// Auto-generated by tools/build_addon.py — do not edit by hand.",
        f"export const CATEGORIES = {json.dumps(cats_js, indent=2)};",
        f"export const CATEGORY_KEYS = {json.dumps(CAT_KEYS)};",
        f"export const SHAPES = {json.dumps(SHAPES)};",
        f"export const MATERIAL_MAP = {json.dumps(MATERIAL_MAP, indent=2)};",
        f"export const MATERIAL_LIST = {json.dumps(MATERIAL_LIST, indent=2)};",
        f"export const SLAB_MAP = {json.dumps(SLAB_MAP, indent=2)};",
        f"export const CHISEL_TIERS = {json.dumps(CHISEL_TIERS)};",
        f"export const SAW_TIERS = {json.dumps(SAW_TIERS)};",
        "",
    ]
    dest = BP / "scripts" / "materials.js"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("\n".join(lines))


def install_scripts():
    """Copy the hand-written scripts into the pack.

    The script sources live in tools/src/ so they survive a clean rebuild; the
    copies inside addon/ are generated output.
    """
    src = Path(__file__).resolve().parent / "src" / "main.js"
    dest = BP / "scripts" / "main.js"
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(src, dest)


def build_pack_icons(assets: Path):
    logo = assets / "textures" / "CnB-Logo.png"
    if not logo.exists():
        logo = assets / "textures" / "logo.png"
    with Image.open(logo) as im:
        im = im.convert("RGBA").resize((256, 256), Image.LANCZOS)
    for pack in (BP, RP):
        im.save(pack / "pack_icon.png")


def main():
    assets = extract_jar()
    # Wipe generated output so stale files (renamed blocks, dropped items) can
    # never leak into the shipped pack. Hand-written scripts/ is kept.
    for folder in (BP, RP):
        if not folder.exists():
            continue
        for child in folder.iterdir():
            if folder is BP and child.name == "scripts":
                continue
            if child.is_dir():
                shutil.rmtree(child)
            else:
                child.unlink()
    for d in (BP / "blocks", BP / "items", BP / "loot_tables", BP / "recipes",
              BP / "item_catalog", RP / "models", RP / "textures", RP / "texts"):
        d.mkdir(parents=True, exist_ok=True)

    build_manifests()
    build_chiseled_blocks()
    build_machines(assets)
    build_items(assets)
    build_textures_index()
    build_lang()
    build_catalog()
    build_recipes()
    build_materials_js()
    install_scripts()
    build_pack_icons(assets)

    # zip into .mcaddon
    out = ROOT / "ChiselsAndBits.mcaddon"
    if out.exists():
        out.unlink()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for folder in (BP, RP):
            for f in sorted(folder.rglob("*")):
                if not f.is_file():
                    continue
                if "node_modules" in f.parts:  # test stubs, never shipped
                    continue
                z.write(f, f.relative_to(ADDON))
    print(f"Built {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

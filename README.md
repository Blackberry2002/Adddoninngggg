# Chisels & Bits — Bedrock Edition port

A playable Bedrock port of the Java mod **Chisels & Bits** (Forge 20.1.20), built as a
single `.mcaddon` for **Minecraft Bedrock 1.26.20.4** on Android.

Everything the Java mod has is here — the 16 material families, every chisel and bit
saw tier, bits, the bit bag, patterns, prints, sealant and all four machines — plus
support for vanilla blocks the 1.20-era Java mod never knew about (pale oak, resin,
tuff, copper variants, deepslate bricks, azalea leaves and more).

## Install on your phone

1. Copy `ChiselsAndBits.mcaddon` to the phone (download, USB, cloud — any way).
2. Tap the file. Minecraft opens and asks to import **two** packs.
3. Create or edit a world -> **Behavior Packs** -> activate *Chisels & Bits BP*.
   The resource pack activates with it.
4. Enable **Beta APIs** if your client lists that toggle (the script module uses
   `@minecraft/server` 2.0.0, which is stable, but some builds gate scripting).

That's it — no experiments required.

## Where everything lives in the creative menu

Items are grouped the way the Java mod organises them, in custom collapsible groups
(they appear at the end of each tab):

| Tab | Group | Contents |
| --- | --- | --- |
| Construction | **Chiseled Blocks** | 16 Chiseled blocks + the 4 machines |
| Equipment | **Chisels & Bits Tools** | 5 chisels, 5 bit saws, wrench, wooden wrench, tape measure, magnifying glass, monocle, quill |
| Items | **Chisels & Bits Items** | 16 bits, bit bag, patterns, prints, sealant, sealant remover, guide |

## Controls (read this first on a phone)

On mobile, **tapping a block mines it** — so the addon intercepts the break instead:

| Device | How to use any Chisels & Bits item |
| --- | --- |
| **Phone / tablet** | Select the item, **tap the block**. The break is cancelled and the action runs. |
| **PC / controller** | **Right-click** (use) the block. |
| **Need to actually mine?** | **Sneak + tap.** Sneaking is never hijacked, so you can still break anything. |

This applies to every tool, so there is no separate "interact" button to hunt for on
a touchscreen. If a tap does nothing, you are aiming at a block that cannot be
chiseled — the action bar tells you why.

Hold the **Chisels & Bits Guide** and tap any block to page through the built-in
manual. The short version:

- **Chisel + any chiselable block** -> that block becomes its *Chiseled* version and
  keeps its exact material (oak stays oak, spruce stays spruce).
- **Chisel a Chiseled block again** -> cycles slab shapes and gives one **Bit** of
  that material per trim.
- **Bit Saw + Chiseled block** -> gives back the exact vanilla block it came from.
- **Bit Saw + plain vanilla block** -> saws it into a slab.
- **Bit** -> tap a Chiseled block of the same material to step the shape back.
- **Bit Bag** -> carry one and bits go into it instead of your inventory. Tap a
  Chiseled block to place a bit, or use it to open the bag menu.
- **Wrench** -> flip a slab to the other side.
- **Quill** -> copy a Chiseled block's shape into a **Pattern**; use the pattern on
  any chiselable block to stamp that shape on.
- **Positive / Negative / Mirror Print** -> copy a design and flip it.
- **Sealant / Sealant Remover** -> turn Simple Patterns into reusable Sealed Patterns
  and back.
- **Machines**:
  - *Chiseled Bit Storage* — hold 64 bits to store a block, or hold a block to get 64 bits.
  - *Chisel Station* — hold a pattern, tap it to stamp the block below.
  - *Pattern Scanner* — reads the block below into a fresh pattern.
  - *Modification Table* — rotates a pattern's shape.

Chisels and bit saws have real durability (chisels stone 131 -> netherite 2031,
saws stone 500 -> netherite 10,000) and are never consumed in creative.

## What "chiselable" covers

16 material families, 168 vanilla blocks. Each Chiseled block has a
`chiselsandbits:material` state (up to 16 values) so one block type renders every
material in its family, plus a `chiselsandbits:shape` state with 7 shapes
(full + 6 slab orientations).

| Family | Example blocks | Count |
| --- | --- | --- |
| Wood | all planks, six log types | 16 |
| Rock | stone, cobblestone, bricks, deepslate, tuff, blackstone | 16 |
| Iron | iron/gold/copper/netherite blocks, mineral blocks | 16 |
| Cloth | 8 wools + 8 concretes | 16 |
| Glass | glass, tinted glass, 14 stained glass | 16 |
| Clay | clay, terracotta, glazed terracotta | 16 |
| Sand | sand, sandstone family, gravel, end stone | 14 |
| Ground | dirt, podzol, mycelium, mud, moss | 14 |
| Nether Wood | crimson/warped planks, stems, hyphae, nylium | 14 |
| Resin | resin, resin bricks, quartz family | 8 |
| Leaves | 11 leaf types incl. pale oak and azalea | 11 |
| Ice | ice, packed ice, blue ice, frosted ice | 4 |
| Packed Ice | packed ice, blue ice | 2 |
| Snow | snow, powder snow | 2 |
| Fluid | water, lava | 2 |
| Grass | grass block | 1 |

## Rebuilding from source

The pack is generated; nothing in `addon/` is hand-edited except `scripts/main.js`.

```bash
python3 tools/build_addon.py     # reads the Java jar, writes addon/ + .mcaddon
python3 tools/validate_addon.py  # game-rule checks: manifests, states, textures, lang, recipes
bash tools/sim/run.sh            # 37 gameplay tests against a stubbed @minecraft/server
```

- `tools/build_addon.py` extracts `chisels-and-bits-forge-20.1.20.zip`, converts the
  Java machine models to Bedrock geometry, resolves every vanilla texture through
  `tools/data/vanilla_index.json` (Mojang's own `blocks.json` + `terrain_texture.json`),
  and packs everything.
- `tools/data/vanilla_index.json` holds the official block IDs, shortnames and
  block->texture map used to validate the material table, so no texture name is guessed.
- `tools/sim/` stubs the script API and exercises the real `main.js`; that harness is
  how the material-loss and vanilla-item routing bugs were caught.

## Notes about the port

- Bedrock cannot do the Java mod's micro-voxels, so the port models edits as
  **chiseled material blocks with 7 trim shapes** instead of per-bit geometry.
  Material, tool behaviour, progression, machines and creative organisation match.
- Bits stack to 64 (Java uses 1 bit per block face); the Bit Storage machine converts
  64 bits <-> 1 vanilla block to keep that loop intact.
- Checked against the real `@minecraft/server` 2.0.0 type definitions, and block
  component usage mirrors Mojang's own `bedrock-samples` vanilla pack.

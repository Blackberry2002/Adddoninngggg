// Chisels & Bits — Bedrock port of the Java mod (Forge 1.20.1).
// Chiseling, bit saws, the bit bag, patterns, prints and the four machines.
//
// IMPORTANT: world.beforeEvents.* callbacks run in a read-only context. Nothing
// here mutates the world, the inventory or the screen inside the callback — we
// decide *whether* to handle the interaction, cancel the vanilla one, and then
// do the real work in system.run() on the next tick.
import { world, system, ItemStack, GameMode } from "@minecraft/server";
import { ModalFormData, ActionFormData } from "@minecraft/server-ui";
import {
    CATEGORIES, CATEGORY_KEYS, SHAPES, MATERIAL_LIST, MATERIAL_MAP,
    SLAB_MAP, CHISEL_TIERS, SAW_TIERS,
} from "./materials.js";

const NS = "chiselsandbits";
const SHAPE_STATE = `${NS}:shape`;
const MATERIAL_STATE = `${NS}:material`;

// ---------------------------------------------------------------------------
// Lookup tables
// ---------------------------------------------------------------------------
const CHISELED_TO_CAT = {};
const CAT_TO_CHISELED = {};
for (const key of CATEGORY_KEYS) {
    CHISELED_TO_CAT[CATEGORIES[key].chiseled] = key;
    CAT_TO_CHISELED[key] = CATEGORIES[key].chiseled;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function containerOf(player) {
    return player.getComponent("minecraft:inventory").container;
}

function giveItem(player, typeId, count = 1) {
    containerOf(player).addItem(new ItemStack(typeId, count));
}

function heldSlot(player) {
    return player.selectedSlotIndex;
}

function consumeHeld(player, count = 1) {
    const container = containerOf(player);
    const slot = heldSlot(player);
    const item = container.getItem(slot);
    if (!item) return;
    if (player.getGameMode() === GameMode.Creative) {
        if (item.amount > 1) {
            item.amount -= count;
            container.setItem(slot, item);
        }
        return;
    }
    if (item.amount <= count) container.setItem(slot, undefined);
    else {
        item.amount -= count;
        container.setItem(slot, item);
    }
}

function hasBitBag(player) {
    const container = containerOf(player);
    for (let i = 0; i < container.size; i++) {
        const item = container.getItem(i);
        if (item && item.typeId === `${NS}:bit_bag`) return true;
    }
    return false;
}

function bagCount(player, category) {
    const value = player.getDynamicProperty(`cb_bag_${category}`);
    return typeof value === "number" ? value : 0;
}

function setBagCount(player, category, n) {
    player.setDynamicProperty(`cb_bag_${category}`, Math.max(0, Math.floor(n)));
}

/** Give bits to the bag when the player owns one, otherwise as items. */
function giveBits(player, category, count) {
    if (hasBitBag(player)) setBagCount(player, category, bagCount(player, category) + count);
    else giveItem(player, CATEGORIES[category].bit, count);
}

function bar(player, text) {
    player.onScreenDisplay.setActionBar(text);
}

function sound(player, id, pitch = 1) {
    player.playSound(id, { volume: 0.8, pitch });
}

// ---------------------------------------------------------------------------
// Durability (real minecraft:durability component, tracked by the game)
// ---------------------------------------------------------------------------
function damageTool(player, toolName) {
    if (player.getGameMode() === GameMode.Creative) return;
    const container = containerOf(player);
    const slot = heldSlot(player);
    const item = container.getItem(slot);
    if (!item) return;
    const durability = item.getComponent("minecraft:durability");
    if (!durability) return;
    durability.damage += 1;
    if (durability.damage >= durability.maxDurability) {
        container.setItem(slot, undefined);
        player.sendMessage(`§cYour ${toolName} broke!`);
        sound(player, "random.break", 0.8);
        return;
    }
    container.setItem(slot, item);
}

// ---------------------------------------------------------------------------
// Shape helpers
// ---------------------------------------------------------------------------
function shapeOf(block) {
    try {
        return block.permutation.getState(SHAPE_STATE) || "full";
    } catch {
        return "full";
    }
}

function setShape(block, shape) {
    block.setPermutation(block.permutation.withState(SHAPE_STATE, shape));
}

function materialIndexOf(category, vanillaBlock) {
    const index = MATERIAL_LIST[category].indexOf(vanillaBlock);
    return index >= 0 ? index : 0;
}

function cycleShape(block, step) {
    const index = SHAPES.indexOf(shapeOf(block));
    const next = SHAPES[(index + step + SHAPES.length) % SHAPES.length];
    setShape(block, next);
    return next;
}

const INVERT = {
    full: "slab_bottom", slab_bottom: "full",
    slab_top: "full", slab_north: "slab_south", slab_south: "slab_north",
    slab_east: "slab_west", slab_west: "slab_east",
};
const MIRROR = {
    full: "full", slab_bottom: "slab_bottom", slab_top: "slab_top",
    slab_north: "slab_south", slab_south: "slab_north",
    slab_east: "slab_west", slab_west: "slab_east",
};
const ROTATE = {
    full: "full", slab_bottom: "slab_bottom", slab_top: "slab_top",
    slab_north: "slab_east", slab_east: "slab_south",
    slab_south: "slab_west", slab_west: "slab_north",
};
const FLIP = {
    full: "full", slab_bottom: "slab_top", slab_top: "slab_bottom",
    slab_north: "slab_north", slab_south: "slab_south",
    slab_east: "slab_east", slab_west: "slab_west",
};

function readShapeFromLore(itemStack) {
    if (!itemStack) return null;
    for (const line of itemStack.getLore()) {
        const match = line.match(/§7Shape: (\w+)/);
        if (match && SHAPES.includes(match[1])) return match[1];
    }
    return null;
}

function writeShapeLore(itemStack, shape) {
    itemStack.setLore([`§7Shape: ${shape}`]);
}

function makePattern(shape) {
    const item = new ItemStack(`${NS}:pattern_single_use`, 1);
    writeShapeLore(item, shape);
    return item;
}

/** Turn (or re-texture) any chiselable block into the right chiseled block.
 *
 * NOTE: block.typeId changes as soon as setType() runs, so the original id is
 * captured up front — reading it afterwards silently resets the material.
 */
function applyShape(block, shape, vanillaBlock) {
    const originalId = block.typeId;

    const chiseledFor = CHISELED_TO_CAT[originalId];
    if (chiseledFor) {
        setShape(block, shape);
        if (vanillaBlock) {
            const index = materialIndexOf(chiseledFor, vanillaBlock);
            block.setPermutation(block.permutation.withState(MATERIAL_STATE, index));
        }
        return chiseledFor;
    }

    const category = MATERIAL_MAP[originalId];
    if (!category) return null;
    const index = materialIndexOf(category, vanillaBlock || originalId);
    block.setType(CAT_TO_CHISELED[category]);
    block.setPermutation(block.permutation
        .withState(MATERIAL_STATE, index)
        .withState(SHAPE_STATE, shape));
    return category;
}

// ---------------------------------------------------------------------------
// Handlers (all run inside system.run, never in the read-only callback)
// ---------------------------------------------------------------------------
function doChisel(player, block, heldId) {
    const tier = heldId.replace(`${NS}:chisel_`, "");
    const toolName = `${tier[0].toUpperCase()}${tier.slice(1)} Chisel`;
    const target = block.typeId;

    if (MATERIAL_MAP[target]) {
        const category = applyShape(block, "full");
        sound(player, "random.click", 1.1);
        bar(player, `§fChiseled into §a${CATEGORIES[category].name}§f!`);
        damageTool(player, toolName);
        return;
    }
    const category = CHISELED_TO_CAT[target];
    if (category) {
        const next = cycleShape(block, 1);
        giveBits(player, category, 1);
        sound(player, "random.orb", 1.2);
        bar(player, `§f${CATEGORIES[category].name} Bit §a+1§r §7(${next})`);
        damageTool(player, toolName);
        return;
    }
    bar(player, "§cThat block cannot be chiseled.");
}

function doSaw(player, block, heldId) {
    const tier = heldId.replace(`${NS}:bitsaw_`, "");
    const toolName = `${tier[0].toUpperCase()}${tier.slice(1)} Bit Saw`;
    const category = CHISELED_TO_CAT[block.typeId];

    if (category) {
        const index = block.permutation.getState(MATERIAL_STATE) ?? 0;
        const vanilla = MATERIAL_LIST[category][index] || MATERIAL_LIST[category][0];
        block.setType(vanilla);
        giveBits(player, category, 1);
        sound(player, "random.break", 1.1);
        bar(player, `§fSawed back into §a${vanilla.replace("minecraft:", "")}§f!`);
        damageTool(player, toolName);
        return;
    }
    if (SLAB_MAP[block.typeId]) {
        block.setType(SLAB_MAP[block.typeId]);
        sound(player, "random.break", 1.1);
        bar(player, "§fSawed into a slab!");
        damageTool(player, toolName);
        return;
    }
    bar(player, "§cNothing to saw here.");
}

function doPlaceBit(player, block, heldId) {
    const category = heldId.replace(`${NS}:bit_`, "");
    const targetCategory = CHISELED_TO_CAT[block.typeId];
    if (!targetCategory) {
        bar(player, "§cBits only go on Chiseled blocks.");
        return;
    }
    if (targetCategory !== category) {
        bar(player, `§cWrong bit — this is ${CATEGORIES[targetCategory].name}.`);
        return;
    }
    const placed = cycleShape(block, -1);
    consumeHeld(player, 1);
    sound(player, "random.orb", 0.9);
    bar(player, `§fPlaced bit §7(${placed})`);
}

function doWrench(player, block) {
    if (!CHISELED_TO_CAT[block.typeId]) {
        bar(player, "§cThe Wrench works on Chiseled blocks.");
        return;
    }
    const current = shapeOf(block);
    const next = FLIP[current];
    if (!next || next === current) {
        bar(player, "§cThis shape cannot be flipped.");
        return;
    }
    setShape(block, next);
    sound(player, "random.click", 1.3);
    bar(player, `§fFlipped §7(${next})`);
}

function doTape(player, block) {
    const dx = player.location.x - (block.location.x + 0.5);
    const dy = player.location.y - (block.location.y + 0.5);
    const dz = player.location.z - (block.location.z + 0.5);
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    bar(player, player.isSneaking
        ? `§f${Math.round(distance * 16)} bits`
        : `§f${distance.toFixed(2)} blocks`);
}

function doInspect(player, block) {
    const chiseled = CHISELED_TO_CAT[block.typeId];
    if (chiseled) {
        const index = block.permutation.getState(MATERIAL_STATE) ?? 0;
        const material = MATERIAL_LIST[chiseled][index] || "?";
        player.sendMessage(`§7${CATEGORIES[chiseled].name} of ` +
            `§f${material.replace("minecraft:", "")}§7, shape §f${shapeOf(block)}`);
        return;
    }
    const category = MATERIAL_MAP[block.typeId];
    if (category) {
        player.sendMessage(`§7${block.typeId.replace("minecraft:", "")} can be ` +
            `chiseled: §f${CATEGORIES[category].name}§7.`);
    } else {
        player.sendMessage(`§7${block.typeId.replace("minecraft:", "")} cannot be chiseled.`);
    }
}

function doQuill(player, block) {
    const category = CHISELED_TO_CAT[block.typeId];
    if (!category) {
        bar(player, "§cThe Quill copies Chiseled block shapes.");
        return;
    }
    const shape = shapeOf(block);
    giveItem(player, `${NS}:pattern_single_use`, 1);
    // addItem cannot carry lore, so patch the stack we just created.
    const container = containerOf(player);
    for (let i = container.size - 1; i >= 0; i--) {
        const item = container.getItem(i);
        if (item && item.typeId === `${NS}:pattern_single_use`) {
            writeShapeLore(item, shape);
            container.setItem(i, item);
            break;
        }
    }
    sound(player, "random.levelup", 1.2);
    player.sendMessage(`§7Pattern written §7(shape: ${shape}).`);
}

function doPattern(player, block, itemStack, heldId) {
    const shape = readShapeFromLore(itemStack) || "full";
    if (!applyShape(block, shape)) {
        bar(player, "§cPatterns only work on chiselable blocks.");
        return;
    }
    if (heldId === `${NS}:pattern_single_use`) consumeHeld(player, 1);
    sound(player, "random.levelup", 1.1);
    bar(player, `§fApplied pattern §7(${shape})`);
}

function doPrint(player, block, itemStack, heldId) {
    const transform = heldId === `${NS}:positiveprint` ? (s) => s
        : heldId === `${NS}:negativeprint` ? (s) => INVERT[s] || s
            : (s) => MIRROR[s] || s;

    if (CHISELED_TO_CAT[block.typeId]) {
        const shape = transform(shapeOf(block));
        const container = containerOf(player);
        const item = container.getItem(heldSlot(player));
        if (item) {
            writeShapeLore(item, shape);
            container.setItem(heldSlot(player), item);
        }
        sound(player, "random.levelup", 1.2);
        player.sendMessage(`§7Design saved §7(shape: ${shape}).`);
        return;
    }
    const shape = transform(readShapeFromLore(itemStack) || "full");
    if (!applyShape(block, shape)) {
        bar(player, "§cDesigns only work on chiselable blocks.");
        return;
    }
    sound(player, "random.levelup", 1.1);
    bar(player, `§fApplied design §7(${shape})`);
}

function doConvertPattern(player, fromId, toId, verb) {
    const container = containerOf(player);
    for (let i = 0; i < container.size; i++) {
        const item = container.getItem(i);
        if (item && item.typeId === fromId) {
            const converted = new ItemStack(toId, 1);
            converted.setLore(item.getLore());
            container.setItem(i, converted);
            consumeHeld(player, 1);
            player.sendMessage(`§7Pattern ${verb}.`);
            sound(player, "random.levelup", 1.1);
            return;
        }
    }
    bar(player, "§cNo matching pattern in your inventory.");
}

// --- bit bag ---------------------------------------------------------------
function depositBits(player) {
    const container = containerOf(player);
    let total = 0;
    for (let i = 0; i < container.size; i++) {
        const item = container.getItem(i);
        if (!item || !item.typeId.startsWith(`${NS}:bit_`)) continue;
        const category = item.typeId.replace(`${NS}:bit_`, "");
        if (!CATEGORIES[category]) continue;
        setBagCount(player, category, bagCount(player, category) + item.amount);
        total += item.amount;
        container.setItem(i, undefined);
    }
    if (total > 0) player.sendMessage(`§7Deposited ${total} bits.`);
    else bar(player, "§cNo loose bits to deposit.");
}

function openBag(player) {
    const options = CATEGORY_KEYS.map(
        (k) => `${CATEGORIES[k].name} (${bagCount(player, k)})`);
    new ModalFormData()
        .title("Chiseled Bit Bag")
        .body("Withdraw bits, deposit loose bits, or empty the bag.")
        .dropdown("Material", options, { defaultValueIndex: 0 })
        .slider("Withdraw how many", 1, 64, { defaultValue: 8, valueStep: 1 })
        .toggle("Deposit all loose bits", { defaultValue: false })
        .toggle("Empty the bag", { defaultValue: false })
        .submitButton("Confirm")
        .show(player)
        .then((response) => {
            if (response.canceled || !response.formValues) return;
            system.run(() => {
                const values = response.formValues;
                const category = CATEGORY_KEYS[values[1]];
                const amount = values[2];
                if (values[4]) {
                    for (const k of CATEGORY_KEYS) setBagCount(player, k, 0);
                    player.sendMessage("§cThe bag is now empty.");
                    return;
                }
                if (values[3]) depositBits(player);
                const stored = bagCount(player, category);
                const take = Math.min(amount, stored);
                if (take <= 0) {
                    if (!values[3]) bar(player, "§cNo bits of that type in the bag.");
                    return;
                }
                setBagCount(player, category, stored - take);
                giveItem(player, CATEGORIES[category].bit, take);
                player.sendMessage(`§7Withdrew ${take} ${CATEGORIES[category].name} Bits.`);
            });
        });
}

function doBag(player, block) {
    const category = CHISELED_TO_CAT[block.typeId];
    if (category && !player.isSneaking) {
        const stored = bagCount(player, category);
        if (stored > 0) {
            setBagCount(player, category, stored - 1);
            const placed = cycleShape(block, -1);
            sound(player, "random.orb", 0.9);
            bar(player, `§fBit from bag §7(${placed}) §7left: ${stored - 1}`);
        } else {
            bar(player, `§cNo ${CATEGORIES[category].name} bits in the bag.`);
        }
        return;
    }
    openBag(player);
}

// --- machines --------------------------------------------------------------
function blockBelow(block) {
    return block.dimension.getBlock({
        x: block.location.x, y: block.location.y - 1, z: block.location.z,
    });
}

function doBitStorage(player, block, itemStack, heldId) {
    if (heldId.startsWith(`${NS}:bit_`) && CATEGORIES[heldId.replace(`${NS}:bit_`, "")]) {
        const category = heldId.replace(`${NS}:bit_`, "");
        if (!itemStack || itemStack.amount < 64) {
            player.sendMessage("§cStorage needs a full stack of 64 bits.");
            return;
        }
        const vanilla = MATERIAL_LIST[category][0];
        consumeHeld(player, 64);
        giveItem(player, vanilla, 1);
        sound(player, "random.orb", 1.1);
        player.sendMessage(`§764 bits §7→ 1 §f${vanilla.replace("minecraft:", "")}`);
        return;
    }
    const category = MATERIAL_MAP[heldId];
    if (category) {
        const vanilla = heldId === "minecraft:oak_planks" ? heldId : heldId;
        consumeHeld(player, 1);
        giveBits(player, category, 64);
        sound(player, "random.orb", 0.9);
        player.sendMessage(`§7Withdrew 64 ${CATEGORIES[category].name} Bits §7of ` +
            `${vanilla.replace("minecraft:", "")}.`);
        return;
    }
    player.sendMessage("§7Bit Storage: hold 64 bits to store a block, or hold " +
        "any chiselable block to withdraw 64 bits of it.");
}

function doPrinter(player, block, itemStack, heldId) {
    const isPattern = heldId === `${NS}:pattern_single_use`
        || heldId === `${NS}:pattern_multi_use`;
    if (!isPattern) {
        player.sendMessage("§7Chisel Station: hold a pattern and use it here to " +
            "stamp that shape onto the block below.");
        return;
    }
    const below = blockBelow(block);
    const shape = readShapeFromLore(itemStack) || "full";
    if (below && applyShape(below, shape)) {
        if (heldId === `${NS}:pattern_single_use`) consumeHeld(player, 1);
        sound(player, "random.levelup", 1.1);
        player.sendMessage(`§7Printed pattern §7(${shape}) §7below.`);
        return;
    }
    player.sendMessage("§cThe block below cannot be chiseled.");
}

function doScanner(player, block) {
    const below = blockBelow(block);
    if (!below) return;
    const chiseled = CHISELED_TO_CAT[below.typeId];
    let shape = "full";
    if (chiseled) shape = shapeOf(below);
    else if (!MATERIAL_MAP[below.typeId]) {
        player.sendMessage("§cThe block below cannot be scanned.");
        return;
    }
    containerOf(player).addItem(makePattern(shape));
    sound(player, "random.levelup", 1.2);
    player.sendMessage(`§7Scanned pattern §7(${shape}).`);
}

function doModTable(player, block, itemStack, heldId) {
    const isPattern = heldId === `${NS}:pattern_single_use`
        || heldId === `${NS}:pattern_multi_use`;
    if (!isPattern) {
        player.sendMessage("§7Modification Table: hold a pattern to rotate which " +
            "side its slab sits on.");
        return;
    }
    const container = containerOf(player);
    const item = container.getItem(heldSlot(player));
    if (!item) return;
    const shape = readShapeFromLore(item) || "full";
    const rotated = ROTATE[shape] || shape;
    writeShapeLore(item, rotated);
    container.setItem(heldSlot(player), item);
    sound(player, "random.click", 1.2);
    player.sendMessage(`§7Rotated pattern: §f${shape} §7-> §f${rotated}`);
}

// ---------------------------------------------------------------------------
// In-game guide
// ---------------------------------------------------------------------------
const GUIDE_PAGES = [
    ["Controls (phones too!)", [
        "\u00a7fHow to use any item:\u00a7r",
        "",
        "\u00a7ePHONE / TABLET:\u00a7r",
        "Tap the block with the item selected.",
        "The game would normally mine it, but our",
        "tools stop the break and do the action.",
        "",
        "\u00a7ePC / CONTROLLER:\u00a7r",
        "Right-click (use) the block.",
        "",
        "\u00a7eNeed to actually mine?\u00a7r",
        "Sneak + tap. Sneaking is never hijacked.",
    ]],
    ["Chiseling", [
        "\u00a7fChisel\u00a7r + any chiselable block turns it",
        "into a \u00a7fChiseled block\u00a7r that keeps the",
        "original material: oak stays oak,",
        "stone stays stone.",
        "",
        "Chisel a Chiseled block again to trim it",
        "through slab shapes and collect a bit",
        "each time.",
    ]],
    ["Bit Saws", [
        "\u00a7fBit Saw\u00a7r on a Chiseled block turns it",
        "back into the exact vanilla block it came from.",
        "",
        "Bit Saw on a plain vanilla block saws it",
        "into its slab.",
        "",
        "Higher tiers last longer: stone 500 uses up",
        "to netherite 10,000 uses.",
    ]],
    ["Bits & the Bit Bag", [
        "Every trim gives one \u00a7fBit\u00a7r of that material.",
        "",
        "Carry a \u00a7fBit Bag\u00a7r and bits go straight into",
        "it instead of filling your inventory.",
        "",
        "Use the bag in the air to open it: withdraw bits,",
        "deposit loose bits, or empty it.",
        "Tap a Chiseled block with the bag to place a bit.",
    ]],
    ["Patterns & Prints", [
        "\u00a7fQuill\u00a7r on a Chiseled block writes a",
        "\u00a7fPattern\u00a7r that remembers its shape.",
        "",
        "Use the pattern on any chiselable block to",
        "stamp that shape onto it.",
        "",
        "\u00a7fPositive / Negative / Mirror Print\u00a7r copy a",
        "design and flip it as you would expect.",
    ]],
    ["Sealing Patterns", [
        "A \u00a7fSimple Pattern\u00a7r is used up when applied.",
        "",
        "\u00a7fSealant\u00a7r turns a Simple Pattern into a",
        "reusable \u00a7fSealed Pattern\u00a7r.",
        "",
        "\u00a7fSealant Remover\u00a7r turns it back.",
    ]],
    ["Machines", [
        "\u00a7fChiseled Bit Storage\u00a7r: hold 64 bits to make",
        "the block, or hold a block to get 64 bits.",
        "",
        "\u00a7fChisel Station\u00a7r: hold a pattern and tap it to",
        "stamp the shape onto the block below.",
        "",
        "\u00a7fPattern Scanner\u00a7r: reads the block below",
        "into a fresh pattern.",
        "",
        "\u00a7fModification Table\u00a7r: rotate a pattern's shape.",
    ]],
    ["Tools", [
        "\u00a7fWrench\u00a7r: flip a shape to its other side.",
        "",
        "\u00a7fTape Measure\u00a7r: distance in blocks; sneak",
        "for bits (1/16 block).",
        "",
        "\u00a7fMagnifying Glass / Monocle\u00a7r: inspect a block's",
        "material and shape.",
        "",
        "Chisels wear out; creative mode never consumes them.",
    ]],
];

function openGuide(player, pageIndex = 0) {
    const index = Math.max(0, Math.min(GUIDE_PAGES.length - 1, pageIndex));
    const [title, lines] = GUIDE_PAGES[index];
    const form = new ActionFormData()
        .title(`${title}  (${index + 1}/${GUIDE_PAGES.length})`)
        .body(lines.join("\n"))
        .button(index > 0 ? "\u2190 Previous" : "Close")
        .button("Close");
    if (index < GUIDE_PAGES.length - 1) form.button("Next \u2192");
    form.show(player).then((response) => {
        if (response.canceled) return;
        system.run(() => {
            if (index > 0 && response.selection === 0) openGuide(player, index - 1);
            else if (index < GUIDE_PAGES.length - 1 && response.selection === 2) {
                openGuide(player, index + 1);
            }
        });
    });
}

// ---------------------------------------------------------------------------
// One place that maps "player holding X on block Y" to an action.
// Shared by every entry point below, so phone taps, long-presses, controller
// use and PC right-clicks all end up doing exactly the same thing.
// ---------------------------------------------------------------------------
function resolveAction(player, block, itemStack) {
    const held = itemStack ? itemStack.typeId : "minecraft:air";
    const machine = block.typeId;
    const ourItem = held.startsWith(`${NS}:`);
    const ourBlock = machine.startsWith(`${NS}:`);
    if (!ourItem && !ourBlock) return null;

    if (machine === `${NS}:bit_storage`) return (p) => doBitStorage(p, block, itemStack, held);
    if (machine === `${NS}:chiseled_printer`) return (p) => doPrinter(p, block, itemStack, held);
    if (machine === `${NS}:pattern_scanner`) return (p) => doScanner(p, block);
    if (machine === `${NS}:modification_table`) return (p) => doModTable(p, block, itemStack, held);

    if (held.startsWith(`${NS}:chisel_`)) return (p) => doChisel(p, block, held);
    if (held.startsWith(`${NS}:bitsaw_`)) return (p) => doSaw(p, block, held);
    if (held.startsWith(`${NS}:bit_`) && held !== `${NS}:bit_bag`) return (p) => doPlaceBit(p, block, held);
    if (held === `${NS}:bit_bag`) return (p) => doBag(p, block);
    if (held === `${NS}:wrench` || held === `${NS}:wrench_wood`) return (p) => doWrench(p, block);
    if (held === `${NS}:tape_measure`) return (p) => doTape(p, block);
    if (held === `${NS}:magnifying_glass` || held === `${NS}:monocle`) return (p) => doInspect(p, block);
    if (held === `${NS}:quill`) return (p) => doQuill(p, block);
    if (held === `${NS}:guide`) return (p) => openGuide(p, 0);
    if (held === `${NS}:pattern_single_use` || held === `${NS}:pattern_multi_use`) {
        return (p) => doPattern(p, block, itemStack, held);
    }
    if (held === `${NS}:positiveprint` || held === `${NS}:negativeprint`
        || held === `${NS}:mirrorprint`) {
        return (p) => doPrint(p, block, itemStack, held);
    }
    if (held === `${NS}:sealant`) {
        return (p) => doConvertPattern(p, `${NS}:pattern_single_use`,
            `${NS}:pattern_multi_use`, "sealed");
    }
    if (held === `${NS}:unseal`) {
        return (p) => doConvertPattern(p, `${NS}:pattern_multi_use`,
            `${NS}:pattern_single_use`, "unsealed");
    }
    return null;
}

function runAction(player, action, source) {
    if (!action) return;
    system.run(() => {
        try {
            action(player);
        } catch (error) {
            console.warn(`Chisels & Bits (${source}): ${error} ` +
                `${error && error.stack ? error.stack : ""}`);
        }
    });
}

// ---------------------------------------------------------------------------
// Mobile: tapping a block MINES it, so this is the main way to chisel on a
// phone. Break events on our tools are cancelled and turned into an action.
// ---------------------------------------------------------------------------
const CHISEL_LIKE = new Set(["chisel_", "bitsaw_", "bit_", "wrench", "tape_measure",
    "magnifying_glass", "monocle", "quill", "pattern_", "positiveprint", "negativeprint",
    "mirrorprint", "sealant", "unseal", "guide"]);

function isOurTool(typeId) {
    if (!typeId || !typeId.startsWith(`${NS}:`)) return false;
    const short = typeId.slice(NS.length + 1);
    for (const prefix of CHISEL_LIKE) {
        if (short === prefix || short.startsWith(prefix)) return true;
    }
    return false;
}

world.beforeEvents.playerBreakBlock.subscribe((event) => {
    const { player, block, itemStack } = event;
    if (!player || !block) return;
    const held = itemStack ? itemStack.typeId : "";
    // Manual override: sneak while tapping still breaks the block for real.
    if (player.isSneaking) return;
    if (!isOurTool(held)) return;
    const action = resolveAction(player, block, itemStack);
    if (!action) return;
    event.cancel = true;
    runAction(player, action, "tap");
});

// ---------------------------------------------------------------------------
// Long-press / right-click / controller "use": raycast to the targeted block.
// ---------------------------------------------------------------------------
world.beforeEvents.itemUse.subscribe((event) => {
    const player = event.source;
    if (!player) return;
    const held = event.itemStack ? event.itemStack.typeId : "";
    if (!isOurTool(held)) return;
    const hit = player.getBlockFromRay(
        player.getHeadLocation(), player.getViewDirection(),
        { maxDistance: 8, includeLiquidBlocks: true, includePassableBlocks: false });
    if (!hit || !hit.block) {
        // Aiming at nothing counts as using the item itself (open the bag/guide).
        const selfAction = resolveAction(player, { typeId: "minecraft:air", location: null,
            permutation: { getState: () => undefined, withState: function () { return this; } } },
            event.itemStack);
        if (selfAction && (held === `${NS}:bit_bag` || held === `${NS}:guide`)) {
            event.cancel = true;
            runAction(player, selfAction, "itemUse");
        }
        return;
    }
    const action = resolveAction(player, hit.block, event.itemStack);
    if (!action) return;
    event.cancel = true;
    runAction(player, action, "itemUse");
});

// ---------------------------------------------------------------------------
// PC / controller: right-click directly on a block.
// ---------------------------------------------------------------------------
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { player, block, itemStack } = event;
    if (!player || !block) return;
    const action = resolveAction(player, block, itemStack);
    if (!action) return;
    event.cancel = true;
    runAction(player, action, "interact");
});

// ---------------------------------------------------------------------------
// Welcome tip so players know how to start.
// ---------------------------------------------------------------------------
world.afterEvents.playerSpawn.subscribe((event) => {
    if (!event.initialSpawn) return;
    const player = event.player;
    system.runTimeout(() => {
        player.sendMessage(
            "§6Chisels & Bits§r §7- hold a §fChisel§7 and tap any block to chisel it; " +
            "a §fBit Saw§7 turns it back. §7Look in the §fChiseled Blocks§7 creative group.");
    }, 60);
});

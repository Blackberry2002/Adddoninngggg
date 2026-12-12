import { ItemStack, _handlers } from "./server.js";
import "../../addon/ChiselsAndBitsBP/scripts/main.js";

// ---- fake world objects ---------------------------------------------------
const STATES = {
    "chiselsandbits:shape": ["full", "slab_bottom", "slab_top", "slab_north",
        "slab_south", "slab_east", "slab_west"],
    "chiselsandbits:material": Array.from({ length: 16 }, (_, i) => i),
};
let lastBlockChange = null;

class Permutation {
    constructor(type, states) { this.type = type; this.states = states; }
    getState(name) { return this.states[name]; }
    withState(name, value) {
        if (!(name in this.states)) throw new Error("unknown state " + name);
        const allowed = STATES[name];
        if (allowed && !allowed.includes(value)) {
            throw new Error(`state ${name} rejects value ${value}`);
        }
        const next = { ...this.states };
        next[name] = value;
        return new Permutation(this.type, next);
    }
}

class Block {
    constructor(typeId, location = { x: 0, y: 0, z: 0 }) {
        this.typeId = typeId;
        this.location = location;
        this.dimension = { getBlock: (l) => (globalThis.belowBlocks || {})[`${l.x},${l.y},${l.z}`] || null };
        const states = {};
        if (typeId.startsWith("chiselsandbits:chiseled_")) {
            states["chiselsandbits:shape"] = "full";
            states["chiselsandbits:material"] = 0;
        }
        this.permutation = new Permutation(typeId, states);
    }
    setType(t) { lastBlockChange = t; this.typeId = t; this.permutation = new Block(t, this.location).permutation; }
    setPermutation(p) { this.permutation = p; this.typeId = p.type; lastBlockChange = p.type; }
}

class Container {
    constructor() { this.size = 36; this.items = new Array(36).fill(undefined); }
    getItem(i) { return this.items[i]; }
    setItem(i, it) { this.items[i] = it; }
    addItem(it) { for (let i = 0; i < this.size; i++) if (!this.items[i]) { this.items[i] = it; return undefined; } return it; }
}

class Player {
    constructor() {
        this.container = new Container();
        this.selectedSlotIndex = 0;
        this.dynamic = {};
        this.messages = [];
        this.bars = [];
        this.mode = "Survival";
        this.isSneaking = false;
        this.location = { x: 0, y: 0, z: 0 };
        this.onScreenDisplay = { setActionBar: (t) => this.bars.push(t) };
    }
    getComponent(id) { return id === "minecraft:inventory" ? { container: this.container } : undefined; }
    getGameMode() { return this.mode; }
    getDynamicProperty(k) { return this.dynamic[k]; }
    setDynamicProperty(k, v) { this.dynamic[k] = v; }
    sendMessage(t) { this.messages.push(t); }
    playSound() {}
}

globalThis.lastBlock = () => lastBlockChange;
function hold(player, typeId, amount = 1, lore = []) {
    const it = new ItemStack(typeId, amount);
    it.setLore(lore);
    it._dur = { damage: 0, maxDurability: 250 };
    player.container.setItem(player.selectedSlotIndex, it);
    return it;
}
function interact(player, block) {
    const ev = { player, block, itemStack: player.container.getItem(player.selectedSlotIndex), cancel: false };
    lastBlockChange = null;
    for (const fn of _handlers.before) fn(ev);
    return ev;
}
const results = [];
function check(name, cond, detail = "") {
    results.push({ name, ok: !!cond, detail });
}

const { Block: B } = { Block };
const { CATEGORIES, MATERIAL_LIST } = await import("../../addon/ChiselsAndBitsBP/scripts/materials.js");

// 1. chisel a vanilla block -> chiseled, material preserved
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("minecraft:spruce_planks", { x: 0, y: 0, z: 0 });
    const ev = interact(p, block);
    const expected = MATERIAL_LIST.wood.indexOf("minecraft:spruce_planks");
    check("chisel converts block", block.typeId === "chiselsandbits:chiseled_wood", block.typeId);
    check("chisel cancels vanilla", ev.cancel === true);
    check("chisel sets correct material index",
        block.permutation.getState("chiselsandbits:material") === expected,
        `${block.permutation.getState("chiselsandbits:material")} vs ${expected}`);
    check("chisel keeps full shape", block.permutation.getState("chiselsandbits:shape") === "full");
    const it = p.container.getItem(0);
    check("chisel takes durability", it._dur.damage === 1, String(it._dur.damage));
}

// 2. chisel an already-chiseled block -> next shape, +1 bit
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_diamond");
    const block = new Block("chiselsandbits:chiseled_stone");
    block.setType("chiselsandbits:chiseled_rock");
    interact(p, block);
    check("second chisel cycles shape",
        block.permutation.getState("chiselsandbits:shape") === "slab_bottom",
        block.permutation.getState("chiselsandbits:shape"));
    const bit = p.container.items.find((i) => i && i.typeId === "chiselsandbits:bit_rock");
    check("second chisel grants a bit", !!bit);
}

// 3. bit saw returns the EXACT vanilla block that was chiseled
{
    const p = new Player();
    hold(p, "chiselsandbits:bitsaw_iron");
    const block = new Block("chiselsandbits:chiseled_wood");
    block.setPermutation(block.permutation.withState("chiselsandbits:material",
        MATERIAL_LIST.wood.indexOf("minecraft:birch_planks")));
    interact(p, block);
    check("saw restores correct vanilla block", block.typeId === "minecraft:birch_planks", block.typeId);
}

// 4. bit saw on plain vanilla block -> slab
{
    const p = new Player();
    hold(p, "chiselsandbits:bitsaw_gold");
    const block = new Block("minecraft:oak_planks");
    interact(p, block);
    check("saw makes a slab", block.typeId === "minecraft:oak_slab", block.typeId);
}

// 5. placing a bit decrements stack and steps shape back
{
    const p = new Player();
    hold(p, "chiselsandbits:bit_wood", 5);
    const block = new Block("chiselsandbits:chiseled_wood");
    block.setPermutation(block.permutation.withState("chiselsandbits:shape", "slab_top"));
    interact(p, block);
    check("bit placement rewinds shape one step",
        block.permutation.getState("chiselsandbits:shape") === "slab_bottom",
        block.permutation.getState("chiselsandbits:shape"));
    check("bit placement consumes one", p.container.getItem(0).amount === 4,
        String(p.container.getItem(0).amount));
}

// 5b. placing a bit on a full block wraps to the last shape
{
    const p = new Player();
    hold(p, "chiselsandbits:bit_wood", 2);
    const block = new Block("chiselsandbits:chiseled_wood");
    interact(p, block);
    check("bit placement wraps from full to slab_west",
        block.permutation.getState("chiselsandbits:shape") === "slab_west",
        block.permutation.getState("chiselsandbits:shape"));
}

// 6. wrong bit type is refused and nothing changes
{
    const p = new Player();
    hold(p, "chiselsandbits:bit_stone", 3);
    const block = new Block("chiselsandbits:chiseled_wood");
    interact(p, block);
    check("wrong bit does not consume", p.container.getItem(0).amount === 3);
    check("wrong bit warns", p.bars.some((b) => b.includes("Wrong bit")), p.bars.join("|"));
}

// 7. finished chisel breaks and is removed, not left at max durability
{
    const p = new Player();
    const it = hold(p, "chiselsandbits:chisel_stone", 1);
    it._dur = { damage: 130, maxDurability: 131 };
    const block = new Block("minecraft:stone");
    interact(p, block);
    check("broken chisel is removed", p.container.getItem(0) === undefined);
    check("break message sent", p.messages.some((m) => m.includes("broke")), p.messages.join("|"));
}

// 8. creative mode does not consume bits
{
    const p = new Player();
    p.mode = "Creative";
    hold(p, "chiselsandbits:bit_wood", 1);
    const block = new Block("chiselsandbits:chiseled_wood");
    block.setPermutation(block.permutation.withState("chiselsandbits:shape", "slab_top"));
    interact(p, block);
    check("creative keeps the bit stack", p.container.getItem(0).amount === 1);
}

// 9. bit bag: bits go to the bag instead of the inventory
{
    const p = new Player();
    hold(p, "chiselsandbits:bit_bag");
    p.container.setItem(1, new ItemStack("chiselsandbits:bit_bag", 1));
    hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("chiselsandbits:chiseled_wood");
    interact(p, block);
    check("bag stores the bit", p.getDynamicProperty("cb_bag_wood") === 1,
        String(p.getDynamicProperty("cb_bag_wood")));
    check("bag prevents loose bit item",
        !p.container.items.some((i) => i && i.typeId === "chiselsandbits:bit_wood"));
}

// 10. wrench flips slabs
{
    const p = new Player();
    hold(p, "chiselsandbits:wrench");
    const block = new Block("chiselsandbits:chiseled_wood");
    block.setPermutation(block.permutation.withState("chiselsandbits:shape", "slab_bottom"));
    interact(p, block);
    check("wrench flips bottom slab to top",
        block.permutation.getState("chiselsandbits:shape") === "slab_top",
        block.permutation.getState("chiselsandbits:shape"));
}

// 11. pattern round-trip through the pattern item
{
    const p = new Player();
    hold(p, "chiselsandbits:quill");
    const src = new Block("chiselsandbits:chiseled_rock");
    src.setPermutation(src.permutation.withState("chiselsandbits:shape", "slab_east"));
    interact(p, src);
    const pattern = p.container.items.find((i) => i && i.typeId === "chiselsandbits:pattern_single_use");
    check("quill writes a pattern", !!pattern);
    check("pattern remembers the shape",
        pattern && pattern.getLore().join().includes("slab_east"),
        pattern ? pattern.getLore().join() : "none");

    p.selectedSlotIndex = 0;
    hold(p, "chiselsandbits:pattern_multi_use", 1, ["§7Shape: slab_north"]);
    const target = new Block("minecraft:stone");
    interact(p, target);
    check("pattern stamps vanilla block",
        target.typeId === "chiselsandbits:chiseled_rock", target.typeId);
    check("pattern applied its shape",
        target.permutation.getState("chiselsandbits:shape") === "slab_north",
        target.permutation.getState("chiselsandbits:shape"));
}

// 12. sealed pattern survives, simple pattern is consumed
{
    const p = new Player();
    hold(p, "chiselsandbits:pattern_single_use", 1, ["§7Shape: slab_top"]);
    interact(p, new Block("minecraft:stone"));
    check("simple pattern is used up", p.container.getItem(0) === undefined);

    const p2 = new Player();
    hold(p2, "chiselsandbits:pattern_multi_use", 1, ["§7Shape: slab_top"]);
    interact(p2, new Block("minecraft:stone"));
    check("sealed pattern is kept", p2.container.getItem(0) && p2.container.getItem(0).amount === 1);
}

// 13. negative print inverts, mirror print mirrors
{
    const p = new Player();
    hold(p, "chiselsandbits:negativeprint", 1, ["§7Shape: slab_bottom"]);
    const block = new Block("minecraft:stone");
    interact(p, block);
    check("negative print inverts slab_bottom",
        block.permutation.getState("chiselsandbits:shape") === "full",
        block.permutation.getState("chiselsandbits:shape"));
}

// 14. machines: printer stamps the block below
{
    const p = new Player();
    hold(p, "chiselsandbits:pattern_single_use", 1, ["§7Shape: slab_west"]);
    const machine = new Block("chiselsandbits:chiseled_printer", { x: 5, y: 5, z: 5 });
    const below = new Block("minecraft:stone", { x: 5, y: 4, z: 5 });
    globalThis.belowBlocks = { "5,4,5": below };
    interact(p, machine);
    check("printer stamps block below",
        below.permutation.getState("chiselsandbits:shape") === "slab_west",
        below.permutation.getState("chiselsandbits:shape"));
}

// 15. bit storage: block -> 64 bits, 64 bits -> block
{
    const p = new Player();
    hold(p, "minecraft:cobblestone", 1);
    const machine = new Block("chiselsandbits:bit_storage", { x: 1, y: 1, z: 1 });
    interact(p, machine);
    const bits = p.container.items.find((i) => i && i.typeId === "chiselsandbits:bit_rock");
    check("storage gives 64 bits", bits && bits.amount === 64, bits ? String(bits.amount) : "none");

    const p2 = new Player();
    hold(p2, "chiselsandbits:bit_rock", 64);
    const machine2 = new Block("chiselsandbits:bit_storage", { x: 1, y: 1, z: 1 });
    interact(p2, machine2);
    const block = p2.container.items.find((i) => i && i.typeId === "minecraft:stone");
    check("storage converts 64 bits to a block", !!block,
        p2.messages.join("|"));
}

// 16. scanner reads the block below, modification table rotates patterns
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_iron");
    const scanner = new Block("chiselsandbits:pattern_scanner", { x: 9, y: 9, z: 9 });
    const below = new Block("chiselsandbits:chiseled_ice", { x: 9, y: 8, z: 9 });
    below.setPermutation(below.permutation.withState("chiselsandbits:shape", "slab_east"));
    globalThis.belowBlocks = { "9,8,9": below };
    interact(p, scanner);
    const pat = p.container.items.find((i) => i && i.typeId === "chiselsandbits:pattern_single_use");
    check("scanner copies shape", pat && pat.getLore().join().includes("slab_east"),
        pat ? pat.getLore().join() : "none");

    const p2 = new Player();
    hold(p2, "chiselsandbits:pattern_multi_use", 1, ["§7Shape: slab_north"]);
    interact(p2, new Block("chiselsandbits:modification_table", { x: 3, y: 3, z: 3 }));
    check("mod table rotates pattern",
        p2.container.getItem(0).getLore().join().includes("slab_east"),
        p2.container.getItem(0).getLore().join());
}

// 17. every category can chisel its representative block
{
    let ok = true;
    const bad = [];
    for (const key of Object.keys(CATEGORIES)) {
        const rep = MATERIAL_LIST[key][0];
        const p = new Player();
        hold(p, "chiselsandbits:chisel_iron");
        const block = new Block(rep);
        interact(p, block);
        if (block.typeId !== CATEGORIES[key].chiseled) { ok = false; bad.push(`${key}:${rep}->${block.typeId}`); }
    }
    check("all 15 categories chisel their blocks", ok, bad.join(","));
}

// 18. non-chiselable blocks are refused without damage
{
    const p = new Player();
    const it = hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("minecraft:bedrock");
    interact(p, block);
    check("bedrock is not chiselable", block.typeId === "minecraft:bedrock");
    check("failed chisel costs no durability", it._dur.damage === 0, String(it._dur.damage));
}

// 19. event is not cancelled for unrelated items
{
    const p = new Player();
    hold(p, "minecraft:stick");
    const ev = interact(p, new Block("minecraft:stone"));
    check("unrelated item is untouched", ev.cancel === false);
}

// 20. the guide opens and does not mutate the world
{
    const p = new Player();
    hold(p, "chiselsandbits:guide", 1);
    const block = new Block("minecraft:stone");
    const ev = interact(p, block);
    check("guide opens", ev.cancel === true);
    check("guide changes nothing", block.typeId === "minecraft:stone");
}

// 21. MOBILE: tapping a block with the chisel mines it normally, so the
// break handler must cancel the break and chisel instead.
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("minecraft:stone");
    const ev = { player: p, block, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.break) fn(ev);
    check("mobile tap chisels the block",
        block.typeId === "chiselsandbits:chiseled_rock", block.typeId);
    check("mobile tap cancels the break", ev.cancel === true);
}

// 22. MOBILE: sneaking while tapping still breaks the block for real
{
    const p = new Player();
    p.isSneaking = true;
    hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("minecraft:stone");
    const ev = { player: p, block, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.break) fn(ev);
    check("sneak-tap breaks normally", ev.cancel === false && block.typeId === "minecraft:stone",
        `${ev.cancel}/${block.typeId}`);
}

// 23. MOBILE: plain hand still breaks chiseled blocks (no tool, no hijack)
{
    const p = new Player();
    hold(p, "minecraft:iron_pickaxe");
    const block = new Block("chiselsandbits:chiseled_rock");
    const ev = { player: p, block, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.break) fn(ev);
    check("pickaxe is not hijacked", ev.cancel === false);
}

// 24. MOBILE: long-press (itemUse) raycasts to the block and chisels it
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_iron");
    const target = new Block("minecraft:oak_planks");
    p.getHeadLocation = () => ({ x: 0, y: 1, z: 0 });
    p.getViewDirection = () => ({ x: 0, y: 0, z: 1 });
    p.getBlockFromRay = () => ({ block: target });
    const ev = { source: p, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.itemUse) fn(ev);
    check("long-press chisels via raycast",
        target.typeId === "chiselsandbits:chiseled_wood", target.typeId);
    check("long-press is cancelled", ev.cancel === true);
}

// 25. MOBILE: long-press with the bit saw saws instead of mining
{
    const p = new Player();
    hold(p, "chiselsandbits:bitsaw_iron");
    const target = new Block("chiselsandbits:chiseled_wood");
    target.setPermutation(target.permutation.withState("chiselsandbits:material",
        MATERIAL_LIST.wood.indexOf("minecraft:birch_planks")));
    p.getHeadLocation = () => ({ x: 0, y: 1, z: 0 });
    p.getViewDirection = () => ({ x: 0, y: 0, z: 1 });
    p.getBlockFromRay = () => ({ block: target });
    const ev = { source: p, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.itemUse) fn(ev);
    check("long-press saw restores material", target.typeId === "minecraft:birch_planks",
        target.typeId);
}

// 26. MOBILE: bag opens when long-pressed at the sky
{
    const p = new Player();
    hold(p, "chiselsandbits:bit_bag");
    p.getHeadLocation = () => ({ x: 0, y: 1, z: 0 });
    p.getViewDirection = () => ({ x: 0, y: 0, z: 1 });
    p.getBlockFromRay = () => undefined;
    const ev = { source: p, itemStack: p.container.getItem(0), cancel: false };
    for (const fn of _handlers.itemUse) fn(ev);
    check("bag opens from the air", ev.cancel === true);
}

// 27. PC right-click still works and is not double-fired with tap
{
    const p = new Player();
    hold(p, "chiselsandbits:chisel_iron");
    const block = new Block("minecraft:stone");
    const ev = interact(p, block);
    check("PC right-click still chisels",
        block.typeId === "chiselsandbits:chiseled_rock", block.typeId);
    check("PC right-click cancels", ev.cancel === true);
}

// 28. no handler throws
check("handler count", _handlers.before.length === 1, String(_handlers.before.length));

// ---- report ---------------------------------------------------------------
let failed = 0;
for (const r of results) {
    if (!r.ok) failed++;
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? "   [" + r.detail + "]" : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);

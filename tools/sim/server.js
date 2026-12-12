export const GameMode = { Creative: "Creative", Survival: "Survival", Adventure: "Adventure" };

export class ItemStack {
    constructor(typeId, amount = 1) {
        this.typeId = typeId;
        this.amount = amount;
        this.lore = [];
    }
    getLore() { return [...this.lore]; }
    setLore(list) { this.lore = [...list]; }
    getComponent(id) {
        if (id === "minecraft:durability") return this._dur;
        return undefined;
    }
    clone() { return this; }
}

export const _handlers = { before: [], spawn: [], break: [], itemUse: [] };

export const world = {
    beforeEvents: {
        playerInteractWithBlock: { subscribe: (fn) => _handlers.before.push(fn) },
        playerBreakBlock: { subscribe: (fn) => _handlers.break.push(fn) },
        itemUse: { subscribe: (fn) => _handlers.itemUse.push(fn) },
    },
    afterEvents: {
        playerSpawn: { subscribe: (fn) => _handlers.spawn.push(fn) },
    },
};

export const system = {
    run: (fn) => { fn(); return 1; },
    runTimeout: (fn) => { fn(); return 1; },
};

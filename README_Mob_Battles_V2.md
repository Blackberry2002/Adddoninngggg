# Mob Battles V2 — quick guide

## What changed

- Combines the behavior pack and resource pack into one `.mcaddon` import.
- Keeps the original six items: five team tokens (red, blue, green, yellow, purple) and the Start / Pause Battle token. No new tools were added.
- Supports repeated instances of the same entity type on opposing teams. Team membership is stored per entity, not by entity type.
- Removes the old floating `[HP]` name suffix. Assigned mobs show their current name in their team's color.
- Uses the stable `@minecraft/server` 2.7.0 API dependency for Bedrock 26.20; it does not request Beta APIs.
- Has new V2 pack/module UUIDs so it installs as a separate pack from the old Mob Battles pack.

## Install

1. Make a backup of the world you plan to test in.
2. Open `Mob_Battles_V2.mcaddon` with Minecraft once. It imports both packs. This compatibility refresh is pack version 2.0.1; it should update the earlier V2 installation because the pack UUIDs are unchanged.
3. Create or edit a world and activate **Mob Battles V2 — Behavior** and **Mob Battles V2 — Resources**.
4. Add the items from Creative inventory (search for `Red Team`, `Blue Team`, `Green Team`, `Yellow Team`, `Purple Team`, and `Start / Pause Battle`).
5. Test in a disposable Survival world first. This is a custom external behavior pack, so the game may disable achievements for that world.

## Assign teams and start a fight

1. Put a color token in your main hand and hit a living mob once. The mob gets that team and a colored name label.
2. You can tag two Wardens, two Creepers, or any other same-type mobs differently—for example, hit one Warden with the Blue token and another with the Red token.
3. Put **Start / Pause Battle** in your main hand and use it near the tagged mobs. It starts a local battle within 32 blocks. Use it again to pause.
4. Reassign any mob by hitting it with a different team's token. The name changes color and the old team is removed.

## What “supports modded mobs” means

The addon no longer relies on a hard-coded list of Minecraft entity identifiers. It finds any nearby entity with a health component and can apply normal entity-attack damage to it, so identical and many modded entity types can be assigned to opposing teams. Existing custom names are retained; unnamed mobs use a readable name based on their type identifier (for example, `example:stone_beast` becomes `Stone Beast`).

A mod can still make an entity invulnerable, omit normal health/damage components, or give it AI that refuses to target other entities. The addon can assign a team and apply damage to compatible entities, but it cannot universally rewrite every mod's AI or guarantee that every custom mob will walk toward/fight every other custom mob. Those cases need a compatibility patch for that specific entity pack. If a tagged modded mob only loses health but does not move/attack, its own target filters likely exclude other mobs; the battle system is still applying damage, but the mod's AI is not accepting the enemy as a target.

## Troubleshooting

- **No team color/name:** Confirm both packs are active and hit the mob with the token in your main hand. Non-living entities, players, or entities without health are ignored.
- **Battle says it needs two teams:** There must be at least two living tagged mobs from different teams within 32 blocks of the player holding the Start / Pause token.
- **One modded mob ignores another:** This is an AI compatibility limitation, not a team assignment issue. Check that the modded mob has ordinary damageable health and its target filters allow other entities. Send the entity identifiers and the source add-on if a specific compatibility patch is wanted.
- **Achievements:** Because this is a third-party behavior pack, do not activate it in a world where preserving achievements is essential. A behavior pack cannot promise achievement-safe use outside Marketplace distribution.

## Credits and version

Original Mob Battles pack by **QuantumBE**. This is a user-requested compatibility/remix build; original art and team item assets are retained. V2 targets Bedrock 26.20 and uses the stable `@minecraft/server` 2.7.0 module.

# The Knocker — Mobile Companion v2

**[Download the mobile companion add-on](The_Knocker_Mobile_Companion_v2.mcaddon)**

A separate, offline expansion of the English edition: an intensely attached, gently jealous companion instead of a hostile stalker. This is a scripted companion, **not generative AI**. No external server, internet connection, API key, or experiment toggle is introduced.

## What's new

- **Compact phone dialogue:** small action-bar text near the bottom instead of large centre-screen titles/subtitles. Up to two lines per page, five seconds to read a page, refreshed once per second. No letter-by-letter screen spam.
- **Full chat transcript:** long lines aren't thrown away just to fit the HUD. The queue is bounded; if lots of dialogue arrives, older queued HUD pages may be skipped, while the complete text remains in chat.
- **Mobile settings:** narrow (28 characters), balanced (34, default), wide (40), or chat only. Toggle recorded dialogue clips, gentle check-ins, and romantic teasing. Settings persist per player in the world.
- **100+ new topic lines:** devotion, playful jealousy, comfort, little secrets, dreams, a shared hideout, adventures, silly conversations, getting to know each other, nighttime, praise, and romantic teasing. Say `tell me more` for another line from the last new topic.
- **Six short stories** and a **Would you rather...?** conversation game. No wrong answers or timers.
- **A memory notebook:** an optional nickname, something you like, and a short note. Read, edit, or erase them. This is a small stored notebook, not human-like or AI memory.
- **Small gifts:** one poppy per player per Minecraft day. No chest stealing; a full inventory does not consume the day's flower.
- **Wait / follow:** ask him to wait at his current spot for up to five minutes, then invite him to follow again. After the wait expires he stops actively holding the spot, but following remains off until invited back.
- **Affection menu:** opt-in hugs, head pats, scratching under his head, a ground-level hand-holding animation, and optional non-graphic romantic teasing.
- **Fewer interruptions:** the old surprise question popups and silence nagging are gone. Gentle, contextual check-ins happen roughly every 2–3 minutes when he's nearby and you aren't busy talking. Manual questions remain available.
- **Less repetitive selection:** both the new dialogue and old response arrays avoid recently selected entries where possible.

## Gentle, not dangerous

This edition deliberately changes gameplay, unlike the earlier translation-only release:

- Native melee attacks, player-target acquisition, and retaliation targets are removed. Native attack damage is zero.
- Axe/rage escalation and punitive jealousy are replaced with harmless dialogue. Saying no, not knowing an answer, or closing a question does not trigger punishment.
- Existing protection against monsters still uses the original script's player-target exclusion. It cannot intentionally target players through that helper.
- No player teleporting, input locks, forced camera turns, or player blindness/darkness effects from the add-on.
- Carrying is replaced by a **ground-level invitation** rather than lifting/teleporting you into unsafe terrain.
- Chest stealing is disabled, including the old raid commands.
- Romantic teasing is **off by default**, opt-in, non-graphic, and can be switched off again.

**This does not make you invulnerable.** Ordinary mobs, other players, falling, lava, and the rest of Minecraft can still hurt you. It does not modify world difficulty or grant global damage immunity.

### Stop means stop

Say `stop`, `give me space`, `let me go`, `put me down`, or `don't touch me`, or use **Pause company / stop touching** in the Whisper menu.

Following, companion dialogue, and player interaction sequences are paused. The pause persists when you reload the world. Say `come back` or use **Resume company** to invite him back. Passive world ambience may still be audible; the voice setting controls scripted dialogue clips rather than Minecraft's entire sound mix.

## Install on Bedrock / Android

1. **Back up your world.** Keep your original packs as a backup too.
2. Download `The_Knocker_Mobile_Companion_v2.mcaddon` and open it with Minecraft.
3. Activate its **behavior and resource packs** in your world. Don't stack an older aggressive Knocker pack alongside it.
4. Use **The Whisper** wand or `/knocker:menu` to open the companion menu.
5. Under **Mobile settings**, start with Balanced. Try Narrow or Chat only if it feels crowded.

The companion uses the same pack identities with a higher internal version (`61.0.0`) so Minecraft can recognize it as an update to this add-on. If the import is rejected as a duplicate, back up first, remove the older installed pack copies through Minecraft's storage settings, and reimport. **Do not delete your world.**

The original minimum engine/API dependencies remain unchanged. Your actual game version, GUI scale, safe-area settings, language font, and screen layout affect rendering. These are conservative phone-friendly defaults, **not a guarantee of pixel-perfect sizing** on every device. No custom HUD resource override is used, which avoids replacing Minecraft's entire HUD or conflicting with unrelated UI packs.

## Try saying

- `conversation starters`
- `his obsession` or `devotion`
- `tell me more`
- `comfort me`
- `tell me a story`
- `would you rather`
- `hold my hand`
- `give me a flower`
- `stay here` / `follow me`
- `remember I like rainy evenings`
- `call me sunshine`
- `what do you remember`
- `forget everything` — erases the notebook, not the world or settings
- `flirt with me` — requires opting in under settings first
- `stop` / `come back`

If normal chat isn't available with your Bedrock scripting version, use the Whisper's **Write to him** button or `/knocker:di <your message>`. Original command IDs remain for compatibility; descriptions and replies are English.

## What's preserved

The original ZIP and translation-only English `.mcaddon` are untouched. The 75 original `.ogg` files, textures, models, animations, items, and resource assets remain byte-for-byte identical. New dialogue is text-only; it does not synthesize matching spoken audio. Existing voice clips can still play for recognized existing lines.

No device report, installed-app list, account information, or hardware identifiers are bundled or sent anywhere. Memory/settings are stored in the Minecraft world and nowhere external.

## Build and checks

```sh
python tools/build_companion.py
python -m unittest discover -s tests -v
```

The build first reconstructs the English edition, then applies the mobile companion changes. It produces a separate, deterministic archive. Source additions are in `companion/`; the original translation tooling remains intact.

Tests check unchanged audio/resources, archive structure, pack version/dependency pairing, removal of native attack paths and forced player teleport/title code, bounded phone text, memory validation, no-repeat choices, pause/resume, harmless jealousy, gift cooldowns, question refusal/cancellation, and menu routing using mock Bedrock APIs. JavaScript checks require Node.js; Python tests otherwise require no external packages.

**Not play-tested in the actual Minecraft Android client.** Back up first and try a copy of your world. If the text needs adjustment, use the built-in settings; a screenshot with the GUI scale visible would help tune it further.

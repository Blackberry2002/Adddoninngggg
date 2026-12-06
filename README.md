# New: Mobile Companion v2

**[Download the mobile companion edition](The_Knocker_Mobile_Companion_v2.mcaddon)** — compact phone dialogue, harmless obsessive affection, new conversations/stories, memory notebook, gifts, and optional non-graphic romantic teasing.

Read the **[Companion guide](COMPANION_GUIDE.md)** for installation, settings, safety changes, and testing limitations. This is an offline scripted expansion, not AI. The original English translation remains available below, unchanged.

---

# The Knocker OBSSED — English text edition

**Install:** [`The_Knocker_OBSSED_v1_English.mcaddon`](The_Knocker_OBSSED_v1_English.mcaddon)

An English text localization of the supplied Spanish add-on. No gameplay bug fixes are included.

## What was translated

- Knocker dialogue, chat messages, on-screen subtitles, and questions.
- Menus, buttons, instructions, notifications, and command descriptions.
- Pack names and descriptions.
- English equivalents for conversational input, so you can talk to him in English. Existing Spanish input remains supported.

The English voice files are **unchanged**. Text-to-voice lookup keys were translated consistently with the dialogue. The voice-test question selector now uses the English closing question mark rather than the Spanish opening question mark.

All textures, icons, animations, entities, items, sounds, timing, gameplay settings, pack UUIDs, versions, and dependencies are preserved. Developer comments and technical identifiers are not translated. The original ZIP is untouched.

## Import into Minecraft Bedrock

1. Download the `.mcaddon` file above and open it with Minecraft Bedrock.
2. Activate both its behavior pack and resource pack for your world.
3. Use **The Whisper** wand and choose **Write to him** to talk in English. Examples: `hello`, `I love you`, `can I pet you?`, `walk like a dog`, and `hide-and-seek`.

**If the Spanish edition is already installed:** this edition intentionally keeps the same pack identities and versions. Minecraft may report a duplicate pack rather than replace it. Back up your world, remove the previously installed Spanish copies of these two packs in Minecraft's pack/storage settings, then import the English edition. Do not enable both editions together; do not delete your world.

The original minimum Minecraft requirement remains **1.21.90**, with the original stable API dependencies and experiment requirements unchanged.

### Commands keep their original IDs

To avoid changing the existing command interface, command names are still Spanish; their descriptions and responses are English. For example:

| Command | Meaning |
| --- | --- |
| `/knocker:menu` | Open the English menu |
| `/knocker:di hello` | Say something to him in English |
| `/knocker:llamar` | Call him |
| `/knocker:ayuda` | Ask for protection |
| `/knocker:acariciar` | Pet him |
| `/knocker:acariciame` | Have him pat your head |
| `/knocker:escondidas` | Play hide-and-seek |

Original dot commands and script-event IDs are also unchanged.

## Rebuild and verify

No third-party Python packages are required:

```sh
python tools/build_english.py
python -m unittest discover -s tests -v
```

`translation/english.json` records the reviewed text and input-pattern edits against the original script, using UTF-16 source offsets. The build verifies the original archive's SHA-256 before applying edits and preserves every other archive entry byte-for-byte except the two manifests' display text.

Checks cover archive integrity, unchanged assets and pack identities, reproducible translation, and JavaScript syntax (when Node.js is installed). Additional development checks compared script ASTs and exercised English chat and audio lookups with mock Bedrock APIs. **This edition has not been play-tested in Minecraft.**

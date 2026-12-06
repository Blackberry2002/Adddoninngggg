#!/usr/bin/env python3
"""Build a separate mobile, non-hostile companion edition from the English pack."""
from pathlib import Path
import importlib.util
import json
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "The_Knocker_Mobile_Companion_v2.mcaddon"


def replace_function(source, name, replacement):
    match = re.search(r"^(?:async )?function " + re.escape(name) + r"\(", source, re.M)
    if not match:
        raise ValueError(f"Missing function: {name}")
    start = match.start()
    line_end = source.index("\n", start)
    # The baseline uses unindented top-level closing braces; nested ones are indented.
    end = line_end if source[start:line_end].rstrip().endswith("}") else source.index("\n}", line_end) + 2
    return source[:start] + replacement.strip() + source[end:]


def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Expected exactly one anchor: {old[:100]}")
    return source.replace(old, new, 1)


def patch_script(source):
    source = once(source, 'const TAG = ', '''import { compactPages, chooseFresh, cleanMemory, readPreferences, resolveCompanionIntent, GENTLE, TOPICS, STORIES } from "./companion_support.js";
const companionOldPools = new WeakMap();
const TAG = ''')
    source = once(source, 'const pick = (a) => a[Math.floor(Math.random() * a.length)];', '''const pick = (a) => {
    if (!Array.isArray(a) || !a.length) return "...";
    let history = companionOldPools.get(a);
    if (!history) { history = []; companionOldPools.set(a, history); }
    return chooseFresh(a, history);
};''')
    source = replace_function(source, "typeRed", '''function typeRed(p, text, hold) {
    companionQueue(p, companionSafeLine(p, text));
}''')
    source = replace_function(source, "send", '''function send(p, text, delay) {
    const deliver = () => {
        if (!companionAvailable(p)) return;
        const safe = companionSafeLine(p, text);
        try { p.sendMessage("§d<Knocker> §f" + safe); } catch {}
        typeRed(p, safe);
        if (companionState(p).voice) playLineAudio(p, safe);
    };
    if (delay && delay > 0) system.runTimeout(deliver, delay); else deliver();
}''')
    source = replace_function(source, "setTitleRed", '''function setTitleRed(p, text, stay) {
    typeRed(p, text);
}''')
    source = replace_function(source, "sound", '''function sound(k, name, vol, pitch) {
    // Keep existing atmosphere, without loud punishment stingers.
    if (/scare|\.hit$/.test(name)) return;
    try { k.runCommand(`playsound ${name} @a[r=24] ~ ~ ~ ${Math.min(vol ?? 0.6, 0.65)} ${pitch ?? 1}`); } catch {}
}''')
    source = once(source, 'function playVoice(p, ev) {', '''function playVoice(p, ev) {
    if (!companionState(p).voice || companionPaused(p)) return;
    if (/voice\\.(ignore|idle_ignore|idle_now|idle_bothers|cant_flee|look_late|vil_fragile|vil_twosec)$/.test(ev)) return;''')
    source = once(source, 'function talk(p, raw) {', '''function talk(p, raw) {
    if (companionHandleTalk(p, String(raw ?? ""))) return;''')
    source = once(source, 'function onChat(p, rawMsg) {', '''function onChat(p, rawMsg) {
    if (companionPaused(p) && !String(rawMsg || "").startsWith("/")) {
        const text = String(rawMsg || "").replace(/^@?knocker[\\s,:]+/i, "");
        companionHandleTalk(p, text); return;
    }''')
    source = once(source, 'function mirrorOne(k, players, now) {', '''function mirrorOne(k, players, now) {
    if (companionWaiting.has(k.id)) return;''')
    source = once(source, 'function startRaid(k, p) {', '''function startRaid(k, p) {
    // A loving companion never steals from your storage in this edition.
    return;''')
    source = replace_function(source, "toggleSteal", '''function toggleSteal(p) {
    try { p.addTag("k_steal_off"); } catch {}
    send(p, "Your belongings stay yours. Chest stealing is disabled in Companion v2.");
}''')
    source = replace_function(source, "forceRaid", '''function forceRaid(p) {
    send(p, "No stealing from your chests. Ask me for a flower instead.");
}''')
    # Remove all entry points into the axe/punishment behavior, including script events.
    source = replace_function(source, "armAxe", 'function armAxe(k) { companionCalm(k); }')
    source = replace_function(source, "enrage", '''function enrage(k, p) {
    companionCalm(k);
    if (p) companionTopic(p, "jealousy");
}''')
    source = replace_function(source, "jealousFury", '''async function jealousFury(k, p, kind) {
    companionCalm(k);
    if (companionAvailable(p)) companionTopic(p, "jealousy");
}''')
    source = replace_function(source, "resolveAnswer", '''async function resolveAnswer(p, k, st, alive, out, lines, kind) {
    companionCalm(k);
    if (!companionAvailable(p)) return;
    if (out === "sad") { companionPause(p); return; }
    say(p, out === "love" || out === "neutral" ? lines : "You can say no. I'll still be kind to you.");
    playAnim(k, out === "love" ? AN.nod : AN.relax);
}''')
    source = replace_function(source, "runQuestion", '''async function runQuestion(p, mode) {
    // Questions are opt-in; no surprise full-screen forms during phone gameplay.
    if (mode === "auto" || !companionAvailable(p) || encOf.has(p.id)) return;
    const k = nearestKnocker(p, 16);
    if (!k) { callKnocker(p, false); send(p, "I'm on my way. Ask again when I'm nearby."); return; }
    if (enc.has(k.id)) return;
    const st = { pid: p.id, free: false, zoom: false };
    enc.set(k.id, st); encOf.set(p.id, k.id);
    const alive = () => companionAvailable(p) && isAlive(k) && enc.get(k.id) === st;
    try {
        companionCalm(k);
        const q = mode === "hug" ? HUG : pick(QS);
        const form = new ui.ActionFormData().title("A gentle question").body(q.q + "\\nNo wrong answer. You can close this.")
            .button("Yes").button("Not sure").button("I'd like some space").button("No");
        const r = await companionForm(p, form);
        if (!r || r.canceled || !alive()) return;
        const key = BTN_KEYS[r.selection];
        if (key === "go") { companionPause(p); return; }
        if (mode === "hug" && key === "yes") {
            send(p, "Only because you asked. Move away whenever you like.");
            await hugSequence(p, k, st, alive);
        } else {
            const ans = q[key] || ["neutral", ["We can leave that question for another time."]];
            await resolveAnswer(p, k, st, alive, ans[0], ans[1]);
        }
    } finally {
        if (enc.get(k.id) === st) enc.delete(k.id);
        if (encOf.get(p.id) === k.id) encOf.delete(p.id);
        companionCalm(k);
    }
}''')
    source = replace_function(source, "toggleQuestions", '''function toggleQuestions(p) {
    const s = companionState(p); s.checkins = !s.checkins; companionSave(p);
    send(p, s.checkins ? "Gentle check-ins are on. No surprise question popups." : "Check-ins are off. I'll wait for you to start a conversation.");
}''')
    source = replace_function(source, "effect", '''function effect(p, name, ticks, amp) {
    // No blindness, darkness, nausea, freezing, or extreme jump boosts for players.
    if (p.typeId === "minecraft:player" && name !== "regeneration") return;
    try { p.addEffect(name, ticks, { amplifier: amp ?? 0, showParticles: false }); } catch {}
}''')
    source = replace_function(source, "freezePlayer", 'function freezePlayer(p, ticks, useInput = true) { /* Movement is always yours. */ }')
    source = replace_function(source, "lockInput", '''function lockInput(p, on) {
    // Never disable any player control. Also release legacy movement locks after upgrading.
    if (on) return;
    try { const cat = mc.InputPermissionCategory; if (p.inputPermissions && cat) p.inputPermissions.setPermissionCategory(cat.Movement, true); } catch {}
}''')
    source = replace_function(source, "darkOn", 'function darkOn(p) { return 0; }')
    source = replace_function(source, "lookAtK", 'function lookAtK(p, k) { /* No forced player camera rotation. */ }')
    source = replace_function(source, "firstCam", 'function firstCam(p) { return false; }')
    source = replace_function(source, "thirdCam", 'function thirdCam(p) { return false; }')
    source = replace_function(source, "clearCam", 'function clearCam(p) { /* Never take camera ownership. */ }')
    source = replace_function(source, "carrySequence", '''async function carrySequence(p, k) {
    // Do not lift/teleport a player over an unknown block, cliff, liquid, or low ceiling.
    if (!companionAvailable(p) || !isAlive(k)) return;
    companionCalm(k);
    send(p, "I'll stay at ground level with you. No lifting you into danger. May I hold your hand instead?");
    playAnim(k, AN.ask);
}''')
    source = replace_function(source, "giftSequence", '''async function giftSequence(p, k) {
    companionFlower(p, k);
}''')
    source = replace_function(source, "threatSequence", '''async function threatSequence(p, k, kind) {
    companionCalm(k);
    if (kind === "leave") { companionPause(p); return; }
    send(p, "I won't hurt you. If you need space, say 'stop'. If you need to talk, I'm listening.");
}''')
    source = replace_function(source, "tantrumSequence", '''async function tantrumSequence(p, k, lines) {
    companionCalm(k);
    companionTopic(p, "jealousy");
    if (companionAvailable(p)) playAnim(k, AN.shake);
}''')
    source = replace_function(source, "openKnockerMenu", '''async function openKnockerMenu(p, section) {
    if (companionMenus.has(p.id)) return;
    companionMenus.add(p.id);
    try {
        const screens = { settings: companionSettings, topics: companionTopics, memory: companionMemory, game: companionGame };
        if (screens[section]) await screens[section](p); else await companionMenu(p);
    } finally { companionMenus.delete(p.id); }
}''')
    # Honor pause even through original slash commands and animation debug routes.
    for name in ("callKnocker", "doHelp", "startPet", "startPetYou", "startScratch", "startCarry", "startKneel", "startHideSeek", "startReturnGame", "loveDebug", "maybeHair"):
        source, count = re.subn(r"(function " + name + r"\(p(?:,[^)]*)?\) \{)",
                               r"\1\n    if (!companionAvailable(p)) return;", source, count=1)
        if count != 1:
            raise ValueError(f"Missing guarded action: {name}")
    # The companion's slower, optional check-ins replace the original silence nagging.
    idle_start = source.index("// ───────────────────────── si no le hablas")
    idle_end = source.index("// ───────────────────────── si le pegas", idle_start)
    source = source[:idle_start] + "// Mobile edition: optional gentle check-ins live in runtime.js.\n" + source[idle_end:]
    # End every legacy player sequence when company is paused. Helper is appended afterward.
    source = source.replace('isAlive(p)', 'companionAvailable(p)')
    source = once(source, 'ev.player.removeTag("k_steal_off")', 'ev.player.addTag("k_steal_off")')
    source = once(source, 'system.runInterval(() => { try { loveTick(); } catch {} }, 20);', 'system.runInterval(() => { try { loveTick(); } catch {} }, 60);')
    # New and returning players see a short, accurate guide rather than a wall of old commands.
    source = re.sub(r'if \(hooks.length\) p.sendMessage\([^\n]*\);\n            else p.sendMessage\([^\n]*\);',
                    'p.sendMessage("§dKnocker Companion v2 loaded. Use The Whisper or /knocker:menu. Say stop for space. Dialogue is compact; full text stays in chat.");', source, count=1)
    source = source.replace('Turn automatic questions every 3 minutes on or off', 'Toggle gentle check-ins without popup questions')
    # The original source's safe guards for player targets in punish() are deliberately retained.
    return source + "\n\n" + (ROOT / "companion/runtime.js").read_text(encoding="utf-8")


def patch_entity(data):
    entity = json.loads(data)
    body = entity["minecraft:entity"]
    components = body["components"]
    for name in ("minecraft:behavior.melee_attack", "minecraft:behavior.hurt_by_target", "minecraft:behavior.nearest_attackable_target"):
        components.pop(name, None)
    components["minecraft:attack"] = {"damage": 0}
    angry = body["component_groups"]["k_angry"]
    angry.pop("minecraft:behavior.nearest_attackable_target", None)
    body["events"]["k_enrage"] = {"remove": {"component_groups": ["k_angry"]}}
    return (json.dumps(entity, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def build():
    spec = importlib.util.spec_from_file_location("english_builder", ROOT / "tools/build_english.py")
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    english_path = builder.build()
    with zipfile.ZipFile(english_path) as original, zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as out:
        for entry in original.infolist():
            data = original.read(entry.filename)
            if entry.filename == "KNOCKERbeh5/scripts/main.js":
                data = patch_script(data.decode("utf-8")).encode("utf-8")
            elif entry.filename == "KNOCKERbeh5/entities/knocker.json":
                data = patch_entity(data)
            elif entry.filename.endswith("/manifest.json"):
                manifest = json.loads(data)
                manifest["header"]["name"] = "§4The Knocker §dMobile Companion §7v2"
                kind = "Behavior" if "beh" in entry.filename else "Resources"
                manifest["header"]["description"] = f"§7English mobile companion · Gentle obsession, compact dialogue · {kind}"
                manifest["header"]["version"] = [61, 0, 0]
                for module in manifest["modules"]:
                    module["version"] = [61, 0, 0]
                for dep in manifest.get("dependencies", []):
                    if "uuid" in dep:
                        dep["version"] = [61, 0, 0]
                data = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
            out.writestr(entry, data)
        info = zipfile.ZipInfo("KNOCKERbeh5/scripts/companion_support.js", date_time=original.getinfo("KNOCKERbeh5/scripts/main.js").date_time)
        info.compress_type = zipfile.ZIP_DEFLATED
        out.writestr(info, (ROOT / "companion/companion_support.js").read_bytes())
    return OUTPUT


if __name__ == "__main__":
    print(build())

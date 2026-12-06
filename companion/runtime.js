// Appended to the English main script by tools/build_companion.py.
// Everything stays local to the world. No AI or remote service is used.
const companionStates = new Map();
const companionQueues = new Map();
const companionMenus = new Set();
const companionWaiting = new Map();
const companionNextCheck = new Map();
const companionHistories = new Map();
const companionPreferenceKey = "knocker_companion_v2";

function companionState(p) {
    let s = companionStates.get(p.id);
    if (!s) {
        let raw;
        try { raw = p.getDynamicProperty(companionPreferenceKey); } catch {}
        s = readPreferences(raw);
        // Pause survives reload; a discarded world session must not revoke a boundary.
        try { s.paused = p.getDynamicProperty("knocker_companion_paused") === true; } catch { s.paused = false; }
        companionStates.set(p.id, s);
    }
    return s;
}
function companionSave(p) {
    const s = companionState(p);
    try { p.setDynamicProperty(companionPreferenceKey, JSON.stringify({ ...s, lastTopic: undefined, paused: undefined })); } catch {}
    try { p.setDynamicProperty("knocker_companion_paused", !!s.paused); } catch {}
}
function companionPaused(p) { return !!companionState(p).paused; }
function companionAvailable(p) { return isAlive(p) && !companionPaused(p); }
function companionFresh(p, key, values) {
    const id = p.id + ":" + key;
    let history = companionHistories.get(id);
    if (!history) { history = []; companionHistories.set(id, history); }
    return chooseFresh(values, history);
}
function companionSafeLine(p, value) {
    let line = String(value ?? "").replace(/{name}/g, p.name);
    // Old horror dialogue remains in the original English edition, not in this companion's output.
    if (/\b(kill you|hurt you|break you|you die|make you cry|shut up|make you pay|you ll pay|you will pay|you re not leaving|you cannot leave|you can t leave|you can t run|not letting you go|won t let you go|wouldn t let you go|by force|a punishment|i punish|your fear|be afraid|be scared|nobody leaves me|you don t have permission|not a question|hands are trembling|you re lying|you lie|liar|your fault|your excuses|only i can|you don t need (them|friends)|nobody else will have you)\b/i.test(line.replace(/[’']/g, " ")) || /ANSWER ME!|CONTESTA|It hurts, doesn't it/i.test(line)) {
        line = companionFresh(p, "gentle", GENTLE);
    }
    return line;
}
function companionQueue(p, text) {
    if (companionPaused(p) || companionState(p).channel === "chat") return;
    const pages = compactPages(text, companionState(p).columns);
    if (!pages.length) return;
    let q = companionQueues.get(p.id);
    if (!q) { q = { pending: [], page: "", until: 0 }; companionQueues.set(p.id, q); }
    q.pending.push(...pages);
    // Bounded on purpose: chat retains the full transcript, HUD never builds minutes of backlog.
    if (q.pending.length > 8) q.pending.splice(0, q.pending.length - 8);
}
function companionNotice(p, text) {
    try { p.sendMessage("§d<Knocker> §f" + text); } catch {}
}
function companionTopic(p, topic) {
    if (!TOPICS[topic]) topic = "devotion";
    const s = companionState(p);
    if (topic === "flirt" && !s.flirting) { companionNotice(p, "Romantic teasing is off. You can opt in under Mobile settings."); return; }
    s.lastTopic = topic;
    const nickname = s.nickname ? ", " + s.nickname : ", {name}";
    const line = companionFresh(p, "topic:" + topic, TOPICS[topic].lines);
    send(p, line);
    if (topic === "devotion" && Math.random() < 0.25) send(p, "Yes" + nickname + ". I really did wait for you.", 90);
}
function companionCalm(k) {
    if (!k) return;
    let armed = axed.has(k.id);
    try { armed = armed || k.hasTag("k_angry") || k.hasTag("k_jealous"); } catch {}
    if (!armed) return;
    try { k.removeTag("k_angry"); k.removeTag("k_jealous"); k.triggerEvent("k_calm"); } catch {}
    try { axed.delete(k.id); holdItem(k, null); k.setProperty("scary:eye", 0); } catch {}
}
function companionPause(p) {
    const s = companionState(p);
    s.paused = true; companionSave(p);
    companionQueues.delete(p.id);
    try { p.onScreenDisplay.setActionBar(""); } catch {}
    try { p.addTag("k_mirror_off"); p.addTag("k_q_off"); p.addTag("k_steal_off"); } catch {}
    const game = hideGame.get(p.id);
    if (game) game.giveUp = true;
    const kid = encOf.get(p.id);
    if (kid) enc.delete(kid);
    encOf.delete(p.id);
    for (const k of allKnockers()) {
        try {
            const call = calls.get(k.id);
            if (call && call.pid === p.id) calls.delete(k.id);
            if (companionWaiting.get(k.id) === p.id) companionWaiting.delete(k.id);
            const near = k.dimension.id === p.dimension.id && dist3(k.location, p.location) < 16;
            if (!near) continue;
            companionCalm(k); loveEnd(k); busyUntil.delete(k.id); petBusy.delete(k.id);
            k.setProperty("scary:anim", 0); release(k);
        } catch {}
    }
    release(p);
    companionNotice(p, "All right. I'll stop following and touching you. Say 'come back' when you want company again.");
}
function companionResume(p) {
    const s = companionState(p);
    s.paused = false; companionSave(p);
    for (const [kid, pid] of companionWaiting) if (pid === p.id) {
        companionWaiting.delete(kid);
        const k = allKnockers().find(e => e.id === kid);
        if (k) release(k);
    }
    try { p.removeTag("k_mirror_off"); } catch {}
    companionNextCheck.set(p.id, system.currentTick + 1800);
    send(p, "There you are. Company, not a cage. I'll stay gentle.");
}
function companionStay(p) {
    const k = nearestKnocker(p, 12);
    if (!k) { send(p, "Come within twelve blocks and ask again. I'll wait where I am, not pull you to me."); return; }
    calls.delete(k.id);
    companionWaiting.set(k.id, p.id);
    try { p.addTag("k_mirror_off"); } catch {}
    send(p, "I'll guard this spot for five minutes. Say 'follow me' when you're ready.");
    system.runTimeout(() => {
        if (companionWaiting.get(k.id) === p.id) {
            companionWaiting.delete(k.id); release(k);
            // Keep following off until invited back; do not suddenly chase after a timeout.
        }
    }, 6000);
}
function companionFollow(p) {
    for (const [kid, pid] of companionWaiting) if (pid === p.id) {
        companionWaiting.delete(kid);
        const k = allKnockers().find(e => e.id === kid);
        if (k) release(k);
    }
    try { p.removeTag("k_mirror_off"); } catch {}
    callKnocker(p, false);
    send(p, "Lead the way. I'll watch your back, not take over your steps.");
}
function companionFlower(p, k = nearestKnocker(p, 8)) {
    if (!companionAvailable(p)) return;
    if (!k) { send(p, "Ask when I'm a little closer. A flower deserves a proper handover."); return; }
    let day;
    try { day = world.getDay(); } catch { try { day = Math.floor(world.getAbsoluteTime() / 24000); } catch { day = 0; } }
    const s = companionState(p);
    if (s.lastGiftDay === day) { send(p, "One flower per Minecraft day. I can be devoted without burying you in inventory clutter."); return; }
    try {
        const inventory = p.getComponent("minecraft:inventory")?.container;
        if (!inventory) { send(p, "I can't hand it over right now. Let's try again later."); return; }
        const leftover = inventory.addItem(new mc.ItemStack("minecraft:poppy", 1));
        if (leftover) { send(p, "Your pockets are full. I'll keep it safe until you make room."); return; }
        s.lastGiftDay = day; companionSave(p);
        send(p, "A flower. No stolen belongings, no strings attached. I simply thought of you.");
        loveAnim(k, LV.gift, 60); hearts(k, 2);
    } catch { send(p, "The flower can wait. I'm still here."); }
}
async function companionForm(p, form) {
    // Single attempt. Closing a form is a valid answer, not a reason to reopen it.
    try { return await form.show(p); } catch { return null; }
}
async function companionSettings(p) {
    const s = companionState(p);
    const form = new ui.ActionFormData().title("Mobile settings").body(
        "Dialogue uses the smaller action bar, never centre-screen titles.\n" +
        "Mode: " + (s.channel === "chat" ? "chat only" : "compact + chat") +
        "\nWidth: " + s.columns + " characters, at most 2 lines per page" +
        "\nVoice clips: " + (s.voice ? "on" : "off") +
        "\nGentle check-ins: " + (s.checkins ? "on" : "off") +
        "\nRomantic teasing: " + (s.flirting ? "on" : "off")
    ).button("Toggle compact HUD / chat only").button("Narrow: 28 characters").button("Balanced: 34 characters")
        .button("Wide: 40 characters").button("Toggle voice clips").button("Toggle gentle check-ins")
        .button("Toggle romantic teasing (non-graphic)").button("Clear queued HUD text");
    const r = await companionForm(p, form);
    if (!r || r.canceled) return;
    const i = r.selection;
    if (i === 0) s.channel = s.channel === "chat" ? "compact" : "chat";
    else if (i >= 1 && i <= 3) s.columns = [28, 34, 40][i - 1];
    else if (i === 4) s.voice = !s.voice;
    else if (i === 5) s.checkins = !s.checkins;
    else if (i === 6) s.flirting = !s.flirting;
    else if (i !== 7) return;
    companionSave(p); companionQueues.delete(p.id);
    try { p.onScreenDisplay.setActionBar(""); } catch {}
    companionNotice(p, "Saved. If text still feels crowded, choose Narrow or chat only. Minecraft's GUI scale also affects its size.");
}
async function companionMemory(p) {
    const s = companionState(p);
    const form = new ui.ActionFormData().title("His little notebook").body(
        "Saved only in this world. No internet or AI service.\n\n" +
        "Nickname: " + (s.nickname || "not set") + "\nLikes: " + (s.likes || "not set") + "\nNote: " + (s.note || "not set")
    ).button("Tell him what to remember").button("Forget these notes").button("Say something about my likes");
    const r = await companionForm(p, form);
    if (!r || r.canceled) return;
    if (r.selection === 0) {
        const edit = new ui.ModalFormData().title("Remember this")
            .textField("A nickname for you (24 characters)", "e.g. sunshine", { defaultValue: s.nickname })
            .textField("Something you like (64 characters)", "e.g. rainy evenings", { defaultValue: s.likes })
            .textField("One small note (96 characters)", "e.g. I prefer quiet company", { defaultValue: s.note });
        const answer = await companionForm(p, edit);
        if (!answer || answer.canceled || companionPaused(p)) return;
        const v = answer.formValues || [];
        s.nickname = cleanMemory(v[0], 24); s.likes = cleanMemory(v[1]); s.note = cleanMemory(v[2], 96);
        companionSave(p); send(p, "I wrote it down carefully. You can read or erase my notes whenever you want.");
    } else if (r.selection === 1) companionForget(p);
    else if (r.selection === 2) send(p, s.likes ? "You told me you like " + s.likes + ". Tell me what you enjoy about it. I'm listening." : "Tell me one thing you like, and I'll keep a note. Only if you want.");
}
function companionForget(p) {
    const s = companionState(p);
    s.nickname = ""; s.likes = ""; s.note = ""; s.lastTopic = "";
    for (const key of companionHistories.keys()) if (key.startsWith(p.id + ":")) companionHistories.delete(key);
    companionSave(p); companionNotice(p, "The nickname, likes, and note are erased. Settings and your flower cooldown are unchanged.");
}
async function companionTopics(p) {
    const entries = Object.entries(TOPICS).filter(([k]) => k !== "flirt" || companionState(p).flirting);
    const form = new ui.ActionFormData().title("Something new to talk about").body("Pick a topic. Say 'tell me more' afterward for a different line on that topic.");
    for (const [, topic] of entries) form.button(topic.title);
    const r = await companionForm(p, form);
    if (!r || r.canceled || companionPaused(p)) return;
    const selected = entries[r.selection];
    if (selected) companionTopic(p, selected[0]);
}
async function companionGame(p) {
    const pairs = [
        ["A secret garden", "A lantern-lit library"], ["A rainy cabin", "A hill under the stars"],
        ["Build something ridiculous", "Explore somewhere beautiful"], ["A handmade gift", "A little story"],
        ["Quiet company", "Playful teasing"], ["A forest hideout", "A seaside cottage"]
    ];
    const pair = companionFresh(p, "game", pairs);
    const form = new ui.ActionFormData().title("Would you rather...").body("No wrong answers. No timer. No sulking if you close this.").button(pair[0]).button(pair[1]);
    const r = await companionForm(p, form);
    if (!r || r.canceled || companionPaused(p)) return;
    const choice = pair[r.selection];
    if (!choice) return;
    send(p, choice + ". Good choice. I would have chosen whichever included you.");
    send(p, companionFresh(p, "game-after", ["What would you add to make it yours?", "Tell me the first little detail you imagined.", "Would you want me beside you, or keeping watch outside?"]), 100);
}
async function companionAffection(p) {
    const form = new ui.ActionFormData().title("A gentler kind of obsession").body("You can move away at any time. Say 'stop' or use Pause company in the main menu.")
        .button("Ask for a hug").button("Pet his head").button("Have him pat my head")
        .button("Hold hands (ground-level gesture)").button("A flower").button("Romantic teasing").button("Scratch under his head").button("Ground-level cuddle");
    const r = await companionForm(p, form);
    if (!r || r.canceled || companionPaused(p)) return;
    if (r.selection === 0) askNow(p, "hug");
    else if (r.selection === 1) startPet(p);
    else if (r.selection === 2) startPetYou(p);
    else if (r.selection === 3) startKneel(p);
    else if (r.selection === 4) companionFlower(p);
    else if (r.selection === 5) companionTopic(p, "flirt");
    else if (r.selection === 6) startScratch(p);
    else if (r.selection === 7) startCarry(p);
}
async function companionMenu(p) {
    const s = companionState(p);
    const form = new ui.ActionFormData().title("The Knocker · Companion v2").body(
        "Obsessive affection. No attacks on players.\n" + (s.paused ? "Company is PAUSED. Resume when you want." : "Compact dialogue + a full chat transcript.")
    ).button("Write to him").button("Conversation starters").button("Affection & little gifts").button("Comfort me")
        .button("Tell me a little story").button("Would you rather...?").button("His memory notebook")
        .button("Wait here").button(s.paused ? "Resume company" : "Pause company / stop touching")
        .button("Follow me again").button("Mobile settings").button("Ask a gentle question").button("Protect me from monsters").button("Hide-and-seek");
    const r = await companionForm(p, form);
    if (!r || r.canceled) return;
    const i = r.selection;
    if (i === 8) { if (s.paused) companionResume(p); else companionPause(p); return; }
    if (i === 10) { await companionSettings(p); return; }
    if (i === 6) { await companionMemory(p); return; }
    if (i === 0) {
        const text = new ui.ModalFormData().title("Talk to him").textField("What would you like to say?", "tell me more, hold my hand, comfort me...");
        const answer = await companionForm(p, text);
        if (answer && !answer.canceled && answer.formValues?.[0]) talk(p, String(answer.formValues[0]));
        return;
    }
    if (s.paused) { companionNotice(p, "Company is paused. Use Resume company first; I'll respect the space you asked for."); return; }
    if (i === 1) await companionTopics(p);
    else if (i === 2) await companionAffection(p);
    else if (i === 3) companionTopic(p, "comfort");
    else if (i === 4) say(p, companionFresh(p, "story", STORIES));
    else if (i === 5) await companionGame(p);
    else if (i === 7) companionStay(p);
    else if (i === 9) companionFollow(p);
    else if (i === 11) askNow(p, "q");
    else if (i === 12) doHelp(p, callKnocker(p, true));
    else if (i === 13) startHideSeek(p);
}
function companionHandleTalk(p, text) {
    const s = companionState(p), intent = resolveCompanionIntent(text);
    if (intent === "pause") { companionPause(p); return true; }
    if (intent === "resume") { companionResume(p); return true; }
    if (intent === "forget") { companionForget(p); return true; }
    // Crisis messages keep the original out-of-character support response, even while paused.
    if (/(suicid|kill myself|hurt myself|end my life|want to die|don.t want to live)/i.test(text)) {
        companionNotice(p, P.safe[0]); return true;
    }
    if (s.paused) { companionNotice(p, "I'm giving you space. Say 'come back' or use Resume company when you're ready."); return true; }
    touch(p);
    const n = String(text).trim();
    const like = n.match(/^remember (?:that )?i (?:like|love|enjoy)\s+(.+)/i);
    const nick = n.match(/^(?:call me|my nickname is)\s+(.+)/i);
    if (like) { s.likes = cleanMemory(like[1]); companionSave(p); send(p, "Noted: you like " + s.likes + ". You can erase that in my notebook."); return true; }
    if (nick) { s.nickname = cleanMemory(nick[1], 24); companionSave(p); send(p, "All right, " + s.nickname + ". I like having a name you chose for me to use."); return true; }
    if (intent === "more") { companionTopic(p, s.lastTopic || "devotion"); return true; }
    if (intent === "comfort") { companionTopic(p, "comfort"); return true; }
    if (intent === "story") { say(p, companionFresh(p, "story", STORIES)); return true; }
    if (intent === "stay") { companionStay(p); return true; }
    if (intent === "follow") { companionFollow(p); return true; }
    if (intent === "flower") { companionFlower(p); return true; }
    if (intent === "hand") { startKneel(p); return true; }
    if (intent === "hug") { askNow(p, "hug"); return true; }
    if (intent === "flirt") { companionTopic(p, "flirt"); return true; }
    const menus = { settings: companionSettings, topics: companionTopics, memory: companionMemory, game: companionGame };
    if (menus[intent]) { openKnockerMenu(p, intent).catch(() => {}); return true; }
    for (const [key, topic] of Object.entries(TOPICS)) {
        if (n.toLowerCase() === key || n.toLowerCase() === topic.title.toLowerCase()) { companionTopic(p, key); return true; }
    }
    return false;
}

// Old violent escalation is replaced at its entry points in the build, not merely healed afterward.
Object.assign(P, {
    sadic: GENTLE, obsessed: TOPICS.devotion.lines, jealous: TOPICS.jealousy.lines,
    jealousHit: GENTLE, jealousCalm: GENTLE, jealousAttack: TOPICS.jealousy.lines,
    jealousStrikes: GENTLE, jealousLeave: GENTLE, jealousHug: GENTLE,
    threat: ["You don't have to fight me for space. Ask, and I'll step back."],
    hit: ["I'm not going to hit you back. Let me know if you need space."],
    youScareMe: ["Then I'll step back. You deserve to feel safe around me."],
    scared: ["You don't need to be afraid of me. Not in this little corner of the world."],
    fallback: [...TOPICS.devotion.lines, ...TOPICS.secrets.lines, ...TOPICS.questions.lines],
    fallbackQ: ["I don't have an answer for everything. Tell me more, or pick a conversation starter in the Whisper menu."],
    repeat: ["I heard you. Let me find another way to say it.", "Still listening. Try 'tell me more' for another thought on our current topic."],
    no: ["No is enough. You don't need to earn a kind response."],
    goAway: ["Of course. Use 'stop' to pause my following and touches until you invite me back."],
    pleaseLeave: ["I'll give you room. Say 'stop' and I'll pause company."],
    kneelC: ["Your hands are warm. You can pull away whenever you want."]
});
for (const question of QS) {
    question.yes = ["love", ["Thank you for telling me.", "Being close to you matters. So does how you feel."]];
    question.no = ["neutral", ["All right. No punishment, no argument. I heard you."]];
    question.idk = ["neutral", ["You can take your time. There isn't a wrong answer."]];
    question.go = ["sad", ["I'll give you space."]];
}
HUG.no = ["neutral", ["No hug, then. Thank you for telling me what you want."]];
HUG.idk = ["neutral", ["We can leave it for another time. No pressure."]];
HUG.go = ["sad", ["Of course. I'll give you room."]];

// Refresh only a tiny, bounded HUD page; never rewrite a large title letter by letter.
system.runInterval(() => {
    const now = system.currentTick;
    for (const p of world.getAllPlayers()) {
        const q = companionQueues.get(p.id);
        if (!q) continue;
        if (companionPaused(p) || companionState(p).channel === "chat") { companionQueues.delete(p.id); continue; }
        if (now >= q.until) {
            q.page = q.pending.shift() || "";
            if (!q.page) { try { p.onScreenDisplay.setActionBar(""); } catch {} companionQueues.delete(p.id); continue; }
            q.until = now + 100; // five seconds to read each two-line page
        }
        try { p.onScreenDisplay.setActionBar("§d" + q.page); } catch {}
    }
}, 20);

system.runInterval(() => {
    const now = system.currentTick, players = world.getAllPlayers();
    const knockers = allKnockers();
    for (const k of knockers) {
        companionCalm(k);
        const pid = companionWaiting.get(k.id);
        if (pid) {
            const owner = players.find(p => p.id === pid);
            if (!owner || companionPaused(owner)) { companionWaiting.delete(k.id); release(k); }
            else { holdStill(k, 50); faceP(k, owner); }
        }
    }
    for (const p of players) {
        const s = companionState(p);
        if (!s.checkins || s.paused || p.hasTag("k_mirror_off") || companionMenus.has(p.id)) continue;
        if (!companionNextCheck.has(p.id)) { companionNextCheck.set(p.id, now + 1800); continue; }
        if (now < companionNextCheck.get(p.id)) continue;
        companionNextCheck.set(p.id, now + 2400 + Math.floor(Math.random() * 1200));
        if (!nearestKnocker(p, 12) || encOf.has(p.id) || hideGame.has(p.id) || companionQueues.has(p.id)) continue;
        if (now - (lastTalk.get(p.id) ?? 0) < 1000) continue;
        let topic = "devotion";
        try { if (p.getComponent("minecraft:health")?.currentValue < 10) topic = "comfort";
            else if (world.getTimeOfDay() > 13000) topic = "night";
            else topic = companionFresh(p, "checkin-topics", ["devotion", "silly", "secrets", "praise"]);
        } catch {}
        companionTopic(p, topic);
    }
}, 40);
try { world.afterEvents.playerSpawn.subscribe(ev => {
    const p = ev.player;
    system.run(() => {
        companionState(p);
        try { p.addTag("k_steal_off"); p.addTag("k_q_off"); if (companionPaused(p)) p.addTag("k_mirror_off"); } catch {}
    });
}); } catch {}
try { world.afterEvents.playerLeave.subscribe(ev => {
    const id = ev.playerId;
    companionStates.delete(id); companionQueues.delete(id); companionMenus.delete(id); companionNextCheck.delete(id);
    for (const [kid, pid] of companionWaiting) if (pid === id) companionWaiting.delete(kid);
    for (const key of companionHistories.keys()) if (key.startsWith(id + ":")) companionHistories.delete(key);
}); } catch {}

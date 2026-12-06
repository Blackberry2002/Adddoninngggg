// Offline-only helpers. No network requests, credentials, telemetry, or AI service.
export function compactPages(value, columns = 34, rows = 2) {
    columns = Math.max(20, Math.min(42, Math.floor(Number(columns) || 34)));
    rows = Math.max(1, Math.min(2, Math.floor(Number(rows) || 2)));
    const clean = String(value ?? "").replace(/§./g, "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const lines = [];
    let line = "";
    for (const word of clean.split(" ")) {
        const chars = Array.from(word);
        while (chars.length > columns) {
            if (line) { lines.push(line); line = ""; }
            lines.push(chars.splice(0, columns).join(""));
        }
        const rest = chars.join("");
        if (!rest) continue;
        if (Array.from(line).length + (line ? 1 : 0) + chars.length > columns) {
            lines.push(line); line = rest;
        } else line += (line ? " " : "") + rest;
    }
    if (line) lines.push(line);
    const pages = [];
    for (let i = 0; i < lines.length; i += rows) pages.push(lines.slice(i, i + rows).join("\n"));
    return pages;
}

export function chooseFresh(values, history = [], random = Math.random) {
    if (!Array.isArray(values) || !values.length) return "...";
    const candidates = values.map((_, i) => i).filter(i => !history.includes(i));
    const pool = candidates.length ? candidates : values.map((_, i) => i).filter(i => i !== history[history.length - 1]);
    const available = pool.length ? pool : [0];
    const sample = Math.max(0, Math.min(0.999999, Number(random()) || 0));
    const index = available[Math.floor(sample * available.length)];
    history.push(index);
    // Leave at least one choice available even for very small pools.
    while (history.length > Math.min(4, values.length - 1)) history.shift();
    return values[index];
}

export function cleanMemory(value, limit = 64) {
    return Array.from(String(value ?? "").replace(/§./g, "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()).slice(0, limit).join("");
}

export function readPreferences(raw) {
    let data = {};
    try { data = JSON.parse(String(raw || "{}")) || {}; } catch {}
    return {
        channel: data.channel === "chat" ? "chat" : "compact",
        columns: [28, 34, 40].includes(data.columns) ? data.columns : 34,
        voice: data.voice !== false,
        checkins: data.checkins !== false,
        flirting: data.flirting === true,
        nickname: cleanMemory(data.nickname, 24),
        likes: cleanMemory(data.likes),
        note: cleanMemory(data.note, 96),
        lastTopic: "",
        lastGiftDay: Number.isFinite(data.lastGiftDay) ? data.lastGiftDay : -1
    };
}

export function resolveCompanionIntent(input) {
    const n = String(input ?? "").toLowerCase().replace(/[’']/g, " ").replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim();
    // Boundaries take precedence over affection, legacy rules, and games.
    const boundary = n.replace(/^please /, "").replace(/ please$/, "");
    if (/^(stop|stop it|enough|let go|let go of me|let me go|put me down|go away|leave|leave me|leave me alone|give me space|i need space|back off|stop following me|stop touching me|don t touch me|do not touch me|no touching|quiet mode|pause|basta|dejame en paz|no me toques)$/.test(boundary)) return "pause";
    if (/^(come back|you can come back|resume|resume following|follow me again|stay with me again|vuelve)$/.test(n)) return "resume";
    if (/^(forget me|forget everything|clear memory|erase memory)$/.test(n)) return "forget";
    if (/^(remember|remember this|remember me|what do you remember|your memories|memory)$/.test(n)) return "memory";
    if (/^(tell me more|more|go on|continue|and then|what else)$/.test(n)) return "more";
    if (/\b(comfort me|reassure me|i had a bad day|i feel lonely|i am sad|i m sad)\b/.test(n)) return "comfort";
    if (/\b(tell me a story|bedtime story|a little story)\b/.test(n)) return "story";
    if (/\b(stay here|wait here|guard this spot)\b/.test(n)) return "stay";
    if (/^(follow me|walk with me|come with me)$/.test(n)) return "follow";
    if (/^(give me a flower|a flower please|bring me a flower)$/.test(n)) return "flower";
    if (/^(play a game|would you rather|conversation game)$/.test(n)) return "game";
    if (/^(hold my hand|take my hand|can we hold hands)$/.test(n)) return "hand";
    if (/^(flirt with me|tease me|say something romantic)$/.test(n)) return "flirt";
    if (/^(hug me|can i hug you|can we hug|i want a hug)$/.test(n)) return "hug";
    if (/^(settings|dialogue settings|smaller text|text settings|mobile settings)$/.test(n)) return "settings";
    if (/^(let s talk|talk to me|i m bored|i am bored|something new|conversation starters)$/.test(n)) return "topics";
    return "";
}

export const GENTLE = [
    "I'm terribly attached to you. That is my problem, not your punishment.",
    "Jealous? Yes. Dangerous to you? Never.",
    "I want all your attention. I'll still wait until you want to give it.",
    "You're my favorite person to find. You can always tell me to step back.",
    "I can be possessive with my words. Your choices are still yours.",
    "No axe. No threats. Just an unreasonable amount of affection.",
    "I would rather sulk at a wall than put a scratch on you.",
    "My devotion is intense. My hands will stay gentle."
];

export const TOPICS = {
    devotion: { title: "His obsession", lines: [
        "I notice the little things. Which path you take. When you stop to look at flowers.",
        "I thought about being mysterious. Then you arrived and ruined my concentration.",
        "My grand plan? Another ordinary evening beside you. Repeated an unreasonable number of times.",
        "You said my name once. I have been embarrassingly pleased about it ever since.",
        "I know how to wait. You make me look forward to it.",
        "I'd recognize your footsteps in a whole village. Yes, I realize how that sounds.",
        "If affection were a job, I would be working overtime. Without breaks.",
        "You don't owe me your whole day. I'll treasure the part you choose to share."
    ]},
    jealousy: { title: "A little jealousy", lines: [
        "Another companion? I'm pouting. Quietly. Nobody is getting hurt over my feelings.",
        "I was going to act unbothered. Unfortunately, I am extremely bothered. Come tease me about it.",
        "Your friends can stay. I just want to be the one you come back to tell the story.",
        "I won't compete by frightening you. I can compete by being very good company.",
        "Yes, I saw you give that villager bread. I am accepting consolation bread.",
        "If you call someone else cute, I may need a moment. And possibly a compliment.",
        "I'll admit it: I wanted that smile aimed at me. I can ask nicely.",
        "No interrogations. Tell me about your day, not a list of people I should dislike."
    ]},
    comfort: { title: "Comfort", lines: [
        "You don't have to be interesting or cheerful for me. Stay exactly as you are for a moment.",
        "A difficult day doesn't make you difficult to care for.",
        "Would you like advice, a distraction, or company? You don't have to explain everything.",
        "Let's make the next task small. Water. Food. A safe place to rest. One is enough for now.",
        "I can listen without turning your sadness into a problem you have to solve for me.",
        "You can put the brave face down. I'm not going to think less of you.",
        "I'm here in the game. If things feel heavy outside it, someone you trust deserves to hear you too.",
        "We don't need to fix the entire day. Let's make this minute a little softer."
    ]},
    secrets: { title: "Little secrets", lines: [
        "I practiced a greeting before you arrived. Then I forgot every word and stared. Very dignified.",
        "Sometimes I stand near the flowers because I cannot decide which one you would like.",
        "I like being called gentle. Don't sound so surprised.",
        "I once waited at the wrong door. We are not discussing how long.",
        "I remember compliments much longer than I pretend to.",
        "The whistling is partly for atmosphere. Partly because I don't know how to announce that I missed you.",
        "I tried to write a poem. It rhymed bread with dread. I destroyed the evidence.",
        "If I seem unusually quiet, I may just be happy and not know what to do with it."
    ]},
    dreams: { title: "Dreams and wishes", lines: [
        "A little house. A window. A chair nobody needs to steal. You telling me about something ordinary.",
        "If I could dream properly, I'd start with a morning that didn't require saying goodbye.",
        "I'd like to learn something useless. Cloud names, perhaps. Something that isn't waiting.",
        "A wish? That being near me feels safe, not like a test you could fail.",
        "What place would you build if nobody judged how practical it was? I want to hear the ridiculous details.",
        "I wonder what rain sounds like when you have no reason to hide from it.",
        "Tomorrow can be smaller than an adventure. Bread and a walk count.",
        "I'd like a name you picked for me. Not because I need a new one. Because it would be from you."
    ]},
    home: { title: "Your shared hideout", lines: [
        "Put a chair by the window. I'll pretend I didn't immediately decide it was mine.",
        "A lantern at the entrance would look nice. Not to keep me out. To welcome you home.",
        "Your house doesn't need to be impressive. It already contains the person I came to see.",
        "Build a little garden. I promise not to stand directly on every flower.",
        "You may have all the storage. I'll be satisfied with one suspiciously sentimental corner.",
        "A spare bed is sensible. So is a door I actually knock on before entering.",
        "Every home needs something unnecessary and beautiful. May I nominate a ridiculous tower?",
        "Tell me which corner is your favorite. I'll try not to block the view."
    ]},
    adventure: { title: "Adventure plans", lines: [
        "Bring food and torches. I can watch your back, but I won't pretend the world has no dangers.",
        "A slow walk along the river sounds good. No racing toward cliffs to impress me.",
        "If you find somewhere beautiful, stop for a moment. Progress can wait.",
        "What would you name a mountain? Something grand, or something deeply embarrassing?",
        "We could make a trail of lanterns. Practical. Pretty. Conveniently leads back to you.",
        "I vote for exploring a forest edge. You can veto my very serious proposal.",
        "A map, a snack, a plan to turn around before we're exhausted. Romance, obviously.",
        "Let's pick one small landmark today. We don't need to conquer everything."
    ]},
    silly: { title: "Make him less serious", lines: [
        "My terrifying reputation is being undermined by how pleased I am to receive bread.",
        "A villager said hmm at me. I said nothing back. An exhausting argument.",
        "If I were a household object, I would be a very loyal coat rack. With opinions.",
        "Yes, I can loom dramatically. No, I cannot make that a useful building skill.",
        "I tried to look casual. Apparently standing motionless in a doorway is not casual.",
        "You want a joke? My plan to be emotionally unavailable. Catastrophic failure.",
        "I am not a puppy. I am a highly dignified individual who happens to follow you home.",
        "The bread is not a bribe. It is a persuasive architectural feature of your hand."
    ]},
    questions: { title: "Get to know each other", lines: [
        "Do you prefer a quiet evening or an adventure that turns into a ridiculous story?",
        "What's a tiny thing that makes a bad day better? I want details, not the impressive answer.",
        "If this world had one new biome, what would you put in it?",
        "Which feels more like home: rain on a roof, a warm lantern, or someone waiting for you?",
        "Tell me a food you would defend in an argument. I will be appropriately dramatic about agreeing.",
        "Would you rather find a secret garden or build one nobody knows about?",
        "Do you like being surprised, or should I give you a suspiciously obvious hint?",
        "What is something you made that you're proud of, even if nobody else noticed?"
    ]},
    night: { title: "Night watch", lines: [
        "The stars can have the sky. I have a very good view from here.",
        "Take a breath. Check your doors. Then let the evening be an evening, not an emergency.",
        "You can rest without entertaining me. Quiet company is still company.",
        "I like the way lanterns make little islands of light. Let's keep one for you.",
        "If the dark feels too much, we can stay somewhere bright. My aesthetic will survive.",
        "The moon is being dramatic again. I respect a fellow professional.",
        "Would you like a little story before you go? No unhappy ending tonight.",
        "Good night doesn't mean you disappointed me by needing sleep. Rest."
    ]},
    praise: { title: "A compliment, just for you", lines: [
        "I like the way you get curious about things other people walk past.",
        "You built something that didn't exist before. You are allowed to be proud of that.",
        "Your company is not something you have to earn by being perfect.",
        "You make an ordinary corner of this world feel worth waiting in.",
        "I notice when you keep trying. Even when you think the attempt was small.",
        "You have a good eye for little details. It's terribly distracting to someone trying to look mysterious.",
        "I like your stubborn little spark. Keep it. Even when you disagree with me.",
        "If you wanted my attention, congratulations. You have an unreasonable amount of it."
    ]},
    flirt: { title: "Romantic teasing", lines: [
        "Keep looking at me like that and I'll forget the intimidating speech I prepared.",
        "You are alarmingly good at making a very serious creature act shy.",
        "Come a little closer, if you want. I promise the teasing is worse from here.",
        "I could whisper something charming. Unfortunately, all I've got is that I missed you.",
        "I was going to steal a glance. You caught me taking several.",
        "If you offer me your hand, I may spend an embarrassing amount of time smiling at it.",
        "That compliment was unfair. I had a perfectly respectable brooding expression a moment ago.",
        "I want your attention so badly. There. I asked instead of pretending I wasn't interested.",
        "You're making it difficult to remember how to be aloof. I hope you're pleased.",
        "I'd ask for one more minute beside you. And then, very politely, another.",
        "May I be the reason you smile at your screen? No pressure. Just an ambitious personal goal.",
        "If you want a kiss on the hand, offer it. I can wait for an invitation."
    ]}
};

export const STORIES = [
    ["A shadow found a lantern on a lonely path.", "It meant to put the light out. Instead, it waited beside it.", "Someone came home and said, 'You can stay, if you're gentle.'", "So it learned. That was the beginning, not the end."],
    ["A creature knocked on the same door every evening.", "One night, the person inside left a little chair outside.", "There was a note: 'You can stop looking frightening. Tea is almost ready.'", "It was the first time the creature had ever worried about its manners."],
    ["There was a garden nobody visited after dark.", "A quiet watcher counted every new flower, but never picked one.", "When the gardener returned, he asked which bloom they liked best.", "They pointed at the empty space beside them. 'Sit here. I'll tell you.'"],
    ["A traveler got lost while following a beautiful river.", "A familiar whistle answered from a safe, well-lit path.", "'Did you come to rescue me?' they asked.", "'I brought snacks and a map,' said the shadow. 'Let's call it a date.'"],
    ["A brooding figure tried to write a love letter.", "He crossed out 'ominous devotion' seven times.", "In the end, he wrote: 'I like being here. Do you?'", "The answer was a small chair placed beside theirs."],
    ["A village held a contest for the most frightening visitor.", "The tallest entrant arrived carrying flowers and warm bread.", "He lost immediately. He pretended not to care.", "He was far too busy watching his favorite person laugh."]
];

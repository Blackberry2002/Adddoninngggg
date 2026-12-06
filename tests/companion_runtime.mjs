import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const [mainPath, supportPath] = process.argv.slice(2);
const helpers = await import('data:text/javascript;base64,' + fs.readFileSync(supportPath).toString('base64'));
const { compactPages, chooseFresh, cleanMemory, readPreferences, resolveCompanionIntent, TOPICS } = helpers;
for (const columns of [28, 34, 40]) {
    for (const text of ['', 'A short sentence.', 'Verylongword'.repeat(100), '😀'.repeat(100), 'hello\nworld\t' + 'a sentence '.repeat(300), ...Object.values(TOPICS).flatMap(t => t.lines)]) {
        for (const page of compactPages(text, columns)) {
            assert(page.split('\n').length <= 2);
            for (const line of page.split('\n')) assert(Array.from(line).length <= columns);
            assert(!/§/.test(page));
        }
    }
}
assert.deepEqual(compactPages('  hello   world  '), ['hello world']);
assert.equal(cleanMemory('§4hi\nthere\u0000'), 'hi there');
assert.equal(Array.from(cleanMemory('😀'.repeat(100), 24)).length, 24);
assert.equal(readPreferences('bad json').columns, 34);
assert.equal(readPreferences('{"columns":2000,"channel":"anything"}').channel, 'compact');
assert.equal(readPreferences('{"columns":28,"flirting":true}').flirting, true);
let history = [], previous;
for (let i = 0; i < 100; i++) {
    const next = chooseFresh(['a', 'b', 'c'], history, () => 0);
    assert.notEqual(next, previous); previous = next;
    assert(history.length <= 2);
}
for (const text of ['stop', 'Stop please!', 'please go away', 'stop touching me please', 'let go of me', 'let me go', 'put me down', "don't touch me", 'give me space', 'pause', 'basta']) assert.equal(resolveCompanionIntent(text), 'pause');
for (const text of ['resume', 'come back', 'follow me again']) assert.equal(resolveCompanionIntent(text), 'resume');
assert.equal(resolveCompanionIntent('please do not stop being kind'), '');
assert.equal(resolveCompanionIntent('hold my hand'), 'hand');
assert.equal(resolveCompanionIntent('flirt with me'), 'flirt');
console.log('PASS compact pagination, memory validation, non-repeating picks, and boundary intents');

const callbacks = {}, intervals = [], timeouts = [], forms = [], answers = [];
function event(name) { return { subscribe(fn) { (callbacks[name] ||= []).push(fn); } }; }
const beforeEvents = new Proxy({}, { get: (_, name) => event('before:' + String(name)) });
const afterEvents = new Proxy({}, { get: (_, name) => event('after:' + String(name)) });
const effects = [], commands = [], movement = [], messages = [], hud = [], stored = new Map(), tags = new Set();
let inventoryFull = false;
const dim = { id: 'overworld', getEntities(query) { return query?.type === 'scary:knocker' ? [k] : []; } };
const kTags = new Set();
const k = { id: 'knocker', typeId: 'scary:knocker', isValid: true, dimension: dim,
    location: {x:2,y:64,z:0}, hasTag(t){return kTags.has(t)}, addTag(t){kTags.add(t)}, removeTag(t){kTags.delete(t)},
    triggerEvent(){}, setProperty(){}, getProperty(){return 0}, getRotation(){return {x:0,y:0}}, setRotation(){},
    getComponent(){return null}, runCommand(c){commands.push(c)}, addEffect(...e){effects.push(['knocker',...e])}, removeEffect(){},
    tryTeleport(){return true}, teleport(){}, applyDamage(){throw Error('unexpected damage')}
};
const p = { id:'player', typeId:'minecraft:player', name:'TestPlayer', isValid:true, dimension:dim,
    location:{x:0,y:64,z:0}, getDynamicProperty(key){return stored.get(key)}, setDynamicProperty(key,value){stored.set(key,value)},
    hasTag(t){return tags.has(t)}, addTag(t){tags.add(t)}, removeTag(t){tags.delete(t)},
    sendMessage(text){messages.push(text)}, runCommand(c){commands.push(c)},
    onScreenDisplay:{setTitle(){throw Error('centre title forbidden')},setActionBar(text){hud.push(text)}},
    inputPermissions:{setPermissionCategory(...args){movement.push(args)}},
    addEffect(...e){effects.push(['player',...e])}, removeEffect(){},
    teleport(){throw Error('player teleport forbidden')}, getViewDirection(){return {x:1,y:0,z:0}},
    getComponent(name){
        if(name==='minecraft:health')return {currentValue:20};
        if(name==='minecraft:inventory')return {container:{addItem(item){return inventoryFull ? item : undefined}}};
    }
};
const world = { beforeEvents, afterEvents, getAllPlayers(){return [p]}, getDimension(name){return name === 'overworld' ? dim : {getEntities(){return []}}},
    getDynamicProperty(){}, setDynamicProperty(){}, getTimeOfDay(){return 6000}, getDay(){return 3} };
const system = {currentTick:10000, beforeEvents, afterEvents,
    run(fn){timeouts.push(fn)}, runTimeout(fn){timeouts.push(fn)},runInterval(fn,ticks){intervals.push({fn,ticks})} };
class Form {
    constructor(){this.buttons=[];forms.push(this)}
    title(text){this.heading=text;return this} body(text){this.text=text;return this}
    button(text){this.buttons.push(text);return this} textField(){return this}
    async show(){return answers.shift() || {canceled:true}}
}
const context = vm.createContext({...helpers, world, system, mc:{InputPermissionCategory:{Movement:'Movement'},ItemStack:class {constructor(id,n){this.typeId=id;this.amount=n}}},
    ui:{ActionFormData:Form,ModalFormData:Form},console});
const source = fs.readFileSync(mainPath,'utf8').replace(/^import .*;$/gm,'');
vm.runInContext(source + `\nglobalThis.testApi = {talk, send, typeRed, setTitleRed, enrage, armAxe, jealousFury, effect, freezePlayer, lockInput,
    carrySequence, companionState, companionSave, companionQueues, companionPause, companionResume, companionHandleTalk, companionFlower, companionStay,
    companionWaiting, companionForget, companionMemory, companionSettings, runQuestion, openKnockerMenu, punish, startPet, callKnocker, P, QS, HUG};`, context);
const a = context.testApi;
a.send(p, 'A reasonably long sentence to display at the bottom, never across the middle of the screen.');
intervals.find(i=>i.ticks===20 && i.fn.toString().includes('companionQueues')).fn();
assert(hud.length); assert(hud.at(-1).replace(/§./g,'').split('\n').every(l=>l.length<=34));
a.companionState(p).channel='chat';
intervals.find(i=>i.ticks===20 && i.fn.toString().includes('companionQueues')).fn();
a.typeRed(p,'Only in chat now');
assert.equal(a.companionQueues.get(p.id)?.pending.length || 0, 0);
a.companionState(p).channel='compact';
answers.push({canceled:false,selection:1});await a.companionSettings(p);
assert.equal(a.companionState(p).columns,28);
answers.push({canceled:false,selection:6});await a.companionSettings(p);
assert.equal(a.companionState(p).flirting,true);
answers.push({canceled:false,selection:6});await a.companionSettings(p);
assert.equal(a.companionState(p).flirting,false);
// No player punishment, hostile axe behavior, movement locks, or unsafe status effects.
a.enrage(k,p);a.armAxe(k);await a.jealousFury(k,p,'strikes');
a.freezePlayer(p,100);a.lockInput(p,true);a.effect(p,'blindness',100,1);a.effect(p,'jump_boost',100,250);
assert(!effects.some(e=>e[0]==='player'));assert(!movement.some(e=>e[1]===false));
assert(!kTags.has('k_angry'));assert(!commands.some(c=>/iron_axe/.test(c)));
await a.carrySequence(p,k); // Throws if it tries to teleport player.
// Player target guards remain in the protective combat helper.
a.punish(k,p,p);assert(!timeouts.some(f=>f.toString().includes('9999')));
// Friendly question decline/close/go-away; no repeated popup or punishment.
answers.push({canceled:false,selection:3}); await a.runQuestion(p,'hug');
assert(messages.at(-1).includes('No hug'));
let formCount=forms.length; answers.push({canceled:true});await a.runQuestion(p,'q');assert.equal(forms.length,formCount+1);
formCount=forms.length;await a.runQuestion(p,'auto');assert.equal(forms.length,formCount);
answers.push({canceled:false,selection:2});await a.runQuestion(p,'q');assert(a.companionState(p).paused);
assert(tags.has('k_mirror_off'));assert.equal(a.callKnocker(p,false),undefined);
a.companionResume(p);assert(!a.companionState(p).paused);
// Main menu can actually launch a manual question (not blocked by its own menu lock).
answers.push({canceled:false,selection:11},{canceled:false,selection:3});await a.openKnockerMenu(p);
assert(forms.at(-1).heading==='A gentle question');
// Pause clears HUD and blocks delayed legacy dialogue/actions until explicitly resumed.
a.companionPause(p);const beforeMessages=messages.length;
a.send(p,'must not be delivered');a.typeRed(p,'must not be displayed');a.startPet(p);assert.equal(messages.length,beforeMessages);
a.companionHandleTalk(p,'come back');assert(!a.companionState(p).paused);
// Persistent player-owned notes; no report or outside device details enter the memory store.
a.companionHandleTalk(p,'remember I like rainy evenings');
a.companionHandleTalk(p,'call me sunshine');
assert.equal(a.companionState(p).likes,'rainy evenings');assert.equal(a.companionState(p).nickname,'sunshine');
assert(JSON.parse(stored.get('knocker_companion_v2')).likes==='rainy evenings');
answers.push({canceled:false,selection:0},{canceled:false,formValues:['Star','gardens','quiet company']});
await a.companionMemory(p);assert.equal(a.companionState(p).nickname,'Star');
a.companionForget(p);assert.equal(a.companionState(p).likes,'');
// Flirting is non-graphic and opt-in, never enabled by a chat request alone.
assert.equal(a.companionState(p).flirting,false);a.companionHandleTalk(p,'flirt with me');assert(messages.at(-1).includes('off'));
// A full inventory never consumes the day's gift; a successful handover does.
inventoryFull=true;a.companionFlower(p,k);assert.equal(a.companionState(p).lastGiftDay,-1);
inventoryFull=false;a.companionFlower(p,k);assert.equal(a.companionState(p).lastGiftDay,3);
a.companionFlower(p,k);assert(messages.at(-1).includes('One flower'));
a.companionStay(p);assert.equal(a.companionWaiting.get(k.id),p.id);
a.companionPause(p);assert(!a.companionWaiting.has(k.id));
console.log('PASS mock Bedrock runtime: compact HUD, settings, harmless anger, consent, menus, memory, and gifts');

/**
 * The README's scene, built and played inside Foundry for screenshots.mjs: dnd5e's own premade
 * characters against a young red dragon, with damage applied through dnd5e as a card would.
 */

import { MODULE } from "./provision.mjs";
import { api, entries, nthEntry, rowOf, sleep, waitFor } from "./harness.mjs";

const GRID = 140;
const SCENE = "Throne Hall";
const TOKENS = "systems/dnd5e/tokens";
const PLAYER = "Player One";

/** name in play → [name in the compendium, token art, column, row, turn, size]. The art faces south at 0. */
const CAST = {
  Krusk: ["Krusk", "heroes/PaladinSword.webp", 12.5, 10, 180, 1],
  Akra: ["Akra", "heroes/ClericDragonborn.webp", 15.5, 11, 180, 1],
  Morthos: ["Morthos", "heroes/SorcererTiefling.webp", 11.5, 12, 190, 1],
  Zanna: ["Zanna", "heroes/WizardTome.webp", 14.5, 13, 180, 1],
  Riswynn: ["Riswynn", "heroes/RogueHuman.webp", 16.5, 9, 140, 1],
  "Young Red Dragon": ["Young Red Dragon", "dragon/YoungRedDragon.webp", 13.5, 6, 0, 2],
  Wight: ["Wight", "undead/Wight.webp", 11.5, 7.5, 330, 1]
};

/** The premade characters are level 1; these are hit points that survive a dragon. */
const HERO_HP = { Krusk: 94, Akra: 83, Morthos: 68, Zanna: 62, Riswynn: 73 };

const actor = name => canvas.scene.tokens.getName(name).actor;
const set = (key, value) => game.settings.set(MODULE, key, value);

/** Build the actors and the scene. @param {{src: string, width: number, height: number}} map */
export async function build(map) {
  if ( !document.getElementById("showcase-style") ) {
    document.head.append(Object.assign(document.createElement("style"), {
      id: "showcase-style", textContent: "#ui-left, #ui-bottom, #hotbar, #ui-top { visibility: hidden !important; }"
    }));
  }
  if ( game.paused ) await game.togglePause(false, { broadcast: true });
  await ChatMessage.implementation.deleteDocuments([], { deleteAll: true });
  for ( const [key, value] of Object.entries({ allowPlayerUndo: true, hideUnknownNames: true }) ) await set(key, value);

  const player = game.users.getName(PLAYER);
  const index = await game.packs.get("dnd5e.actors24").getIndex();
  const wanted = await Promise.all(Object.entries(CAST).map(async ([name, [from, art, , , , size]]) => {
    const found = index.find(e => e.name === from) ?? index.find(e => e.name.startsWith(from));
    if ( !found ) throw new Error(`dnd5e.actors24 has no ${from}`);
    const data = (await fromUuid(found.uuid)).toObject();
    const src = `${TOKENS}/${art}`;
    const hero = data.type === "character";
    foundry.utils.mergeObject(data, {
      name, img: src, folder: null,
      ownership: { default: 0, ...((name === "Krusk") ? { [player.id]: 3 } : {}) },
      prototypeToken: {
        name, actorLink: hero, disposition: hero ? 1 : -1, width: size, height: size,
        // The monsters' names are for the GM: players see "Unknown creature".
        displayName: hero ? CONST.TOKEN_DISPLAY_MODES.ALWAYS : CONST.TOKEN_DISPLAY_MODES.OWNER,
        displayBars: CONST.TOKEN_DISPLAY_MODES.ALWAYS, bar1: { attribute: "attributes.hp" }, bar2: { attribute: null },
        randomImg: false, lockRotation: false, "==ring": { enabled: false }, texture: { src, scaleX: 1, scaleY: 1 }
      }
    });
    if ( hero ) Object.assign(data.system.attributes.hp, { max: HERO_HP[name], value: HERO_HP[name] });
    delete data._id;
    return data;
  }));
  const names = Object.keys(CAST);
  await Actor.implementation.deleteDocuments(game.actors.filter(a => names.includes(a.name)).map(a => a.id));
  await Actor.implementation.createDocuments(wanted);
  const krusk = game.actors.getName("Krusk");
  await player.update({ character: krusk.id });

  await Scene.implementation.deleteDocuments(game.scenes.filter(s => s.name === SCENE).map(s => s.id));
  const scene = await Scene.implementation.create({
    name: SCENE, width: map.width, height: map.height, padding: 0, tokenVision: false, navigation: false,
    grid: { type: 1, size: GRID, distance: 5, units: "ft", alpha: 0 }
  });
  await scene.levels.contents[0].update({ "background.src": map.src });
  await scene.activate();
  await waitFor(() => canvas.ready && (canvas.scene === scene), "the scene to draw", 20_000);
  await scene.createEmbeddedDocuments("Token", await Promise.all(names.map(async name => {
    const [, , col, row, rotation] = CAST[name];
    return (await game.actors.getName(name).getTokenDocument({ x: col * GRID, y: row * GRID, rotation }, { parent: scene })).toObject();
  })));
  return scene.tokens.map(t => `${t.name} ${t.actor.system.attributes.hp.value} HP; `
    + `${t.actor.items.filter(i => i.system.activities?.some(a => a.damage || a.healing)).map(i => i.name).join(", ")}`);
}

/** Point the camera at the fight, leaving room for the sidebar. */
export async function frame({ x = 15.7, y = 10, across = 17 } = {}) {
  ui.sidebar.expand();
  ui.sidebar.changeTab("chat", "primary");
  canvas.tokens.releaseAll();
  await canvas.animatePan({ x: x * GRID, y: y * GRID, scale: innerWidth / (across * GRID), duration: 0 });
  await sleep(1500);
}

/** Put a plain backdrop behind the chat log, for close-ups, or take it away again. */
export function plain(on) {
  document.getElementById("board").style.visibility = on ? "hidden" : "";
  document.body.style.background = on ? "#17171c" : "";
}

/** Everyone to full HP, and an empty log. */
export async function clear() {
  for ( const token of canvas.scene.tokens ) {
    const hp = token.actor.system.attributes.hp;
    await token.actor.update({
      "system.attributes.hp.value": hp.max, "system.attributes.hp.temp": 0, "system.attributes.hp.tempmax": 0
    }, { [MODULE]: { messageId: "showcase" } });
  }
  await ChatMessage.implementation.deleteDocuments([], { deleteAll: true });
}

/** Post a card for an item, as if it had been used, and return it. */
async function card(who, item, damages, { whisper = [] } = {}) {
  const token = canvas.scene.tokens.getName(who);
  const source = token.actor.items.getName(item) ?? token.actor.items.find(i => i.name.startsWith(item));
  if ( !source ) throw new Error(`${who} has no ${item}: ${token.actor.items.map(i => i.name).join(", ")}`);
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token }), whisper,
    content: `<p>${source.name}: ${damages.map(d => `${d.value} ${d.type}`).join(", ")}</p>`,
    flags: { dnd5e: { item: { type: source.type, id: source.id, uuid: source.uuid } } }
  });
}

/** Apply damage the way a card's Apply button does. */
async function hit(target, damages, originatingMessage) {
  const before = entries().length;
  await actor(target).applyDamage(damages, originatingMessage ? { originatingMessage } : {});
  return nthEntry(before + 1, `${target}'s entry`);
}

/** Take the source cards off the screen, not out of the world, so the pictures are all entries. */
function onlyEntries() {
  for ( const li of document.querySelectorAll("#sidebar .chat-log .message:not(.sdl-entry)") ) li.style.display = "none";
  const log = document.querySelector("#sidebar .chat-scroll, #sidebar .chat-log");
  log.scrollTop = log.scrollHeight;
}

/** Play the fight. Returns each entry's message id by a short name. */
export async function fight() {
  await clear();
  const breath = await card("Young Red Dragon", "Fire Breath", [{ value: 42, type: "fire" }]);
  const smite = await card("Krusk", "Longsword", [{ value: 11, type: "slashing" }, { value: 14, type: "radiant" }]);
  const ids = {};
  ids.krusk = (await hit("Krusk", [{ value: 42, type: "fire" }], breath)).id;
  ids.morthos = (await hit("Morthos", [{ value: 42, type: "fire" }], breath)).id;
  ids.dragon = (await hit("Young Red Dragon", [{ value: 11, type: "slashing" }, { value: 14, type: "radiant" }, { value: 7, type: "fire" }], smite)).id;
  ids.heal = (await hit("Krusk", [{ value: 17, type: "healing" }])).id;
  await sleep(3000); // the numbers dnd5e floats over the tokens fade out
  onlyEntries();
  await sleep(300);
  return ids;
}

/** One entry of each kind: temp HP soaking a hit, lost maximum HP, temp HP gained, and one undone. */
export async function kinds() {
  await clear();
  const drain = await card("Wight", "Life Drain", [{ value: 9, type: "necrotic" }]);
  const ids = [];
  ids.push((await hit("Zanna", [{ value: 12, type: "temphp" }])).id);
  ids.push((await hit("Zanna", [{ value: 19, type: "cold" }])).id);
  const before = entries().length;
  const hp = actor("Akra").system.attributes.hp;
  await actor("Akra").update({ "system.attributes.hp.tempmax": -9, "system.attributes.hp.value": hp.value - 9 });
  ids.push((await nthEntry(before + 1)).id);
  const undone = await hit("Riswynn", [{ value: 13, type: "necrotic" }], drain);
  ids.push(undone.id);
  await api().revert(undone);
  await waitFor(() => rowOf(undone)?.classList.contains("sdl-reverted"), "the undone entry");
  await sleep(600);
  onlyEntries();
  return ids;
}

/** The box around some entries' rows, in CSS pixels, with a margin. */
export function boxOf({ ids, margin = 6 }) {
  const boxes = ids.map(id => rowOf({ id }).getBoundingClientRect());
  const x = Math.min(...boxes.map(b => b.left)) - margin;
  const y = Math.min(...boxes.map(b => b.top)) - margin;
  return {
    x, y, width: Math.max(...boxes.map(b => b.right)) + margin - x,
    height: Math.max(...boxes.map(b => b.bottom)) + margin - y
  };
}

/** On the player's client: the same log as they see it. */
export async function playerLog() {
  ui.sidebar.expand();
  ui.sidebar.changeTab("chat", "primary");
  await waitFor(() => document.querySelectorAll("#sidebar .chat-log .sdl-entry").length >= 4, "the player's log");
  onlyEntries();
  await sleep(400);
}

/** The settings window, on this module's page, with its defaults. Returns its selector. */
export async function settings() {
  for ( const key of ["allowPlayerUndo", "hideUnknownNames"] ) await set(key, false);
  const app = new foundry.applications.settings.SettingsConfig();
  await app.render({ force: true });
  await waitFor(() => app.element.querySelector(`[name="${MODULE}.clampToMax"]`), "the settings form");
  app.changeTab?.(MODULE, "categories");
  app.setPosition({ width: 860, height: 960, left: 40, top: 10 });
  await sleep(600);
  return `[id="${app.id}"]`;
}

export async function closeAll() {
  for ( const app of foundry.applications.instances.values() ) if ( app.id === "settings-config" ) await app.close({ animate: false });
}

/** Switch this client's interface between light and dark. */
export async function theme(name) {
  const config = game.settings.get("core", "uiConfig");
  await game.settings.set("core", "uiConfig", { ...config, colorScheme: { applications: name, interface: name } });
  await sleep(600);
}

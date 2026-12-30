/**
 * The README's pictures, into docs/screenshots/ (tracked).
 *
 *   node provision.mjs damage-log-showcase   # once
 *   node screenshots.mjs                     # every picture
 *   node screenshots.mjs --only=hero,undo    # some: hero, types, players, kinds, undo, settings, light
 *
 * Needs ImageMagick's `magick` and `ffmpeg` on the PATH, and the battle map named in config.mjs. The
 * cast is dnd5e's own premade characters and monsters in the token art that comes with it.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAP, PLAYERS } from "./config.mjs";
import { startFoundry } from "./lib/server.mjs";
import { Session } from "./lib/session.mjs";
import { ensureWorld } from "./lib/worlds.mjs";

const WORLD = "damage-log-showcase";
const only = process.argv.find(a => a.startsWith("--only="))?.slice(7).split(",") ?? null;
const wants = name => !only || only.includes(name);

const out = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
fs.mkdirSync(out, { recursive: true });

const { dir } = ensureWorld(WORLD);
const mapFile = path.join(dir, "maps", "throne-hall.webp");
if ( !fs.existsSync(mapFile) ) {
  fs.mkdirSync(path.dirname(mapFile), { recursive: true });
  magick(MAP.file, "-crop", MAP.crop, "+repage", "-quality", "90", mapFile);
}
const [width, height] = MAP.crop.split(/[x+]/).map(Number);

const server = await startFoundry(WORLD);
let gm;
let player;
let failed = false;
try {
  const view = { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 };
  gm = await Session.open({ canvas: true, gpu: true, ...view });
  for ( const line of await show(gm, "build", { src: `worlds/${WORLD}/maps/throne-hall.webp`, width, height }) ) console.log(`  ${line}`);
  await show(gm, "frame");

  if ( ["hero", "types", "players", "light"].some(wants) ) {
    const ids = await show(gm, "fight");
    if ( wants("hero") ) await shoot(gm, "hero", null, 2000);
    await show(gm, "plain", true);
    if ( wants("types") ) await shoot(gm, "types", await show(gm, "boxOf", { ids: [ids.morthos, ids.dragon] }));
    const all = Object.values(ids);
    if ( wants("players") ) {
      await shoot(gm, "gm-view", await show(gm, "boxOf", { ids: all }));
      player = await Session.open({ user: PLAYERS[0].name, ...view });
      await show(player, "playerLog");
      await shoot(player, "player-view", await show(player, "boxOf", { ids: all }));
    }
    if ( wants("light") ) {
      await show(gm, "theme", "light");
      await shoot(gm, "light", await show(gm, "boxOf", { ids: [ids.dragon, ids.heal] }));
      await show(gm, "theme", "dark");
    }
  }
  await show(gm, "plain", true);
  if ( wants("kinds") ) await shoot(gm, "kinds", await show(gm, "boxOf", { ids: await show(gm, "kinds") }));
  if ( wants("settings") ) {
    await gm.page.setViewportSize({ width: 1024, height: 1000 });
    const selector = await show(gm, "settings");
    await shoot(gm, "settings", await gm.page.locator(selector).boundingBox());
    await show(gm, "closeAll");
  }
  await show(gm, "plain", false);
  if ( wants("undo") ) await film();

  for ( const s of [gm, player] ) for ( const line of s?.errors() ?? [] ) console.log(`  ${s.userName}: ${line.slice(0, 300)}`);
} catch ( err ) {
  failed = true;
  console.error(err);
  if ( gm ) console.error(gm.tail(15));
} finally {
  await player?.close().catch(() => {});
  await gm?.close({ returnToSetup: true }).catch(() => {});
  await server.stop();
}
process.exit(failed ? 1 : 0);

function show(session, name, arg) {
  return session.inWorld("showcase.mjs", name, arg);
}

function magick(...args) {
  execFileSync("magick", args, { stdio: "inherit" });
}

/** Save a picture as WebP. `clip` is in CSS pixels; `max` scales a big one down. */
async function shoot(session, name, clip, max) {
  await session.page.mouse.move(300, 5);
  await session.eval(() => ui.notifications.clear());
  await session.page.waitForTimeout(300);
  const png = path.join(os.tmpdir(), `damage-log-${name}.png`);
  await session.page.screenshot({ path: png, ...(clip ? { clip } : {}) });
  magick(png, ...(max ? ["-resize", `${max}x`] : []), "-quality", "88", "-define", "webp:method=6", path.join(out, `${name}.webp`));
  fs.rmSync(png);
  console.log(`  ${name}.webp`);
}

/** Record the right-click undo, and the redo that puts it back, as an animated WebP. */
async function film() {
  await gm.page.setViewportSize({ width: 1024, height: 768 });
  const { krusk } = await show(gm, "fight");
  await show(gm, "frame", { x: 14.8, y: 10, across: 9 });
  // A pointer, since a screencast has none of its own.
  await gm.eval(() => {
    const dot = Object.assign(document.createElement("div"), { id: "film-pointer" });
    dot.style.cssText = "position:fixed;z-index:99999;width:18px;height:18px;margin:-9px;border-radius:50%;"
      + "background:#ffd54acc;border:2px solid #000a;pointer-events:none;left:400px;top:300px";
    document.body.append(dot);
    addEventListener("mousemove", e => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true);
  });
  const row = gm.page.locator(`#sidebar .chat-log .message[data-message-id="${krusk}"]`);
  await row.scrollIntoViewIfNeeded();
  await gm.page.mouse.move(400, 300);

  const frames = fs.mkdtempSync(path.join(os.tmpdir(), "damage-log-"));
  const cdp = await gm.context.newCDPSession(gm.page);
  const taken = [];
  let filming = true;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    if ( !filming ) return; // one can still arrive after the screencast has stopped
    const file = path.join(frames, `${String(taken.length).padStart(4, "0")}.jpg`);
    fs.writeFileSync(file, data, "base64");
    taken.push({ file, at: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 2000, maxHeight: 1500 });
  await gm.page.waitForTimeout(900);
  for ( const label of ["Undo Damage", "Redo Damage"] ) {
    const box = await row.boundingBox();
    await gm.page.mouse.move(box.x + 120, box.y + 30, { steps: 25 });
    await gm.page.waitForTimeout(400);
    await gm.page.mouse.click(box.x + 120, box.y + 30, { button: "right" });
    const item = gm.page.locator("#context-menu .context-item", { hasText: label });
    await item.waitFor();
    await gm.page.waitForTimeout(500);
    const at = await item.boundingBox();
    await gm.page.mouse.move(at.x + 50, at.y + (at.height / 2), { steps: 20 });
    await gm.page.waitForTimeout(700);
    await gm.page.mouse.click(at.x + 50, at.y + (at.height / 2));
    await gm.page.waitForTimeout(400);
    await gm.page.mouse.move(400, 300, { steps: 20 });
    await gm.page.waitForTimeout(1500);
  }
  filming = false;
  await cdp.send("Page.stopScreencast");
  const list = taken.map((f, i) => `file '${path.basename(f.file)}'\nduration ${Math.max(0.01, (taken[i + 1]?.at ?? (f.at + 0.5)) - f.at).toFixed(3)}`);
  fs.writeFileSync(path.join(frames, "list.txt"), list.join("\n"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", path.join(frames, "list.txt"),
    "-vf", "fps=15,crop=iw:iw*0.62:0:0,scale=1000:-2:flags=lanczos", "-c:v", "libwebp_anim", "-quality", "78", "-loop", "0", path.join(out, "undo.webp")],
  { stdio: ["ignore", "inherit", "inherit"] });
  fs.rmSync(frames, { recursive: true });
  console.log(`  undo.webp (${taken.length} frames captured)`);
}

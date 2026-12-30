/**
 * Dressing an entry when Foundry renders it in the chat log, the chat popout or a notification.
 *
 * The stored message is only the flavour line. The Old/Diff/New table is rendered here, from the
 * entry's flags, for each viewer, so who sees it follows the settings as they are now, and labels
 * are in the viewer's language.
 */

import { CSS, SETTINGS, settingsSnapshot, t } from "./config.mjs";
import { trustedView } from "./actions.mjs";
import { shownParts } from "./data/entry.mjs";
import { DISPLAY_ORDER } from "./data/tracked.mjs";
import { canViewTable, hideNameFrom, isHiddenFrom } from "./data/visibility.mjs";
import { damageTypeLabel } from "./logger.mjs";

/**
 * What one viewer may see of an entry, worked out once per render: `renderChatMessageHTML` stores
 * it against the element, and `dnd5e.renderChatMessage`, which fires later on the same element,
 * reads it back rather than resolving the actor and its permissions again.
 * @type {WeakMap<HTMLElement, object>}
 */
const viewed = new WeakMap();

/** The entry, its actor and this viewer's access to it, or null if the message isn't an entry. */
function viewerAccess(message) {
  const view = trustedView(message);
  if ( !view ) return null;
  const settings = settingsSnapshot();
  const canTable = canViewTable({ user: game.user, entry: view.entry, settings, hasPermission: view.hasPermission });
  return { ...view, settings, canTable };
}

/** Hooked on `renderChatMessageHTML`. */
export function onRenderChatMessage(message, html) {
  if ( !(html instanceof HTMLElement) ) return;
  const access = viewerAccess(message);
  if ( !access ) return;
  viewed.set(html, access);
  const { entry, settings, canTable } = access;

  html.classList.add(CSS.entry, entry.kind === "healing" ? CSS.healing : CSS.damage);
  html.classList.toggle(CSS.reverted, !!entry.reverted);
  html.classList.toggle(CSS.hidden, isHiddenFrom({ canTable, entry, settings }));

  const content = html.querySelector(".message-content");
  if ( !content ) return;
  if ( !canTable ) {
    content.replaceChildren(); // the flavour line is all a limited viewer gets
    return;
  }

  content.replaceChildren(buildTable(entry, settings));
}

/**
 * Hooked on `dnd5e.renderChatMessage`, which fires after dnd5e has built the message header
 * (`renderChatMessageHTML` fires before it). Shows "Unknown creature" and a blank portrait to a
 * viewer who shouldn't learn the speaker's name. The name is still in the message data.
 */
export function onDnd5eRenderChatMessage(message, html) {
  if ( !(html instanceof HTMLElement) ) return;
  const access = viewed.get(html) ?? viewerAccess(message);
  viewed.delete(html);
  if ( !access?.entry.anonymous ) return;
  const { entry, settings, canTable, hasPermission } = access;
  if ( !hideNameFrom({ user: game.user, entry, canTable, settings, hasPermission }) ) return;

  const unknown = t("unknownCreature");
  const sender = html.querySelector(".message-sender");
  const title = sender?.querySelector(".title");
  if ( title ) title.textContent = unknown;
  else if ( sender ) sender.textContent = unknown;
  const img = sender?.querySelector(".avatar img, .avatar video");
  if ( img ) img.replaceWith(Object.assign(document.createElement("img"), { src: CONST.DEFAULT_TOKEN, alt: unknown }));
  const avatar = sender?.querySelector(".avatar");
  if ( avatar ) {
    avatar.classList.remove("token");
    delete avatar.dataset.actorUuid;
    delete avatar.dataset.tokenUuid;
  }
}

/**
 * One element, its text set as text: nothing from the entry is ever parsed as HTML.
 * @param {string} tag
 * @param {string} [className]
 * @param {string|number} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if ( className ) node.className = className;
  if ( text !== undefined ) node.textContent = text;
  return node;
}

/**
 * The Old/Diff/New table, its damage parts and its source line.
 *
 * Built node by node rather than from a template: an entry renders on every client each time the
 * chat log loads, and measured in Foundry this takes 10 µs against 26 µs for a Handlebars template
 * set through `innerHTML`, about half of which went on parsing the template's indentation.
 * @param {object} entry
 * @param {object} settings
 * @returns {DocumentFragment}
 */
function buildTable(entry, settings) {
  const frag = document.createDocumentFragment();

  const table = el("table", "sdl-table");
  const head = el("tr");
  head.append(el("th"), el("th", "num", t("table.old")), el("th", "num", t("table.diff")), el("th", "num", t("table.new")));
  table.append(el("thead"));
  table.firstChild.append(head);
  const body = el("tbody");
  const rows = [...entry.changes].sort((a, b) => DISPLAY_ORDER.indexOf(a.id) - DISPLAY_ORDER.indexOf(b.id));
  for ( const c of rows ) {
    const tr = el("tr");
    tr.append(
      el("td", "", t(`field.${c.id}`)),
      el("td", "num", c.old),
      el("td", `num sdl-diff sdl-${c.diff > 0 ? "up" : "down"}`, c.diff > 0 ? `+${c.diff}` : `${c.diff}`),
      el("td", "num", c.new)
    );
    body.append(tr);
  }
  table.append(body);
  frag.append(table);

  const showDetail = !!settings[SETTINGS.showDamageTypes] && !!entry.damage;
  const parts = shownParts(entry, showDetail);
  if ( parts.length ) {
    const list = el("ul", "sdl-parts");
    for ( const p of parts ) {
      const li = el("li");
      li.append(el("span", "sdl-part-value", p.value), ` ${damageTypeLabel(p.type)}`);
      const mods = (p.mods ?? []).map(m => t(`mod.${m}`)).join(", ");
      if ( mods ) li.append(" ", el("span", "sdl-mods", `(${mods})`));
      list.append(li);
    }
    frag.append(list);
  }

  const source = showDetail ? visibleSource(entry.damage.source) : null;
  if ( source ) {
    const line = el("p", "sdl-source");
    const icon = el("i", "fa-solid fa-arrow-turn-up");
    icon.inert = true;
    line.append(icon, ` ${source.item
      ? t("table.sourceItem", { alias: source.alias, item: source.item })
      : t("table.source", { alias: source.alias })}`);
    frag.append(line);
  }
  return frag;
}

/**
 * The card the damage came from, if this viewer can see it. Its alias may name an attacker they
 * shouldn't know, a private or blind roll, so it is shown only to those who can read the card.
 * @param {{messageId: string, alias: string, item?: string}|null} source
 * @returns {object|null}
 */
function visibleSource(source) {
  if ( !source?.messageId ) return null;
  const card = game.messages.get(source.messageId);
  return (card?.visible && card.isContentVisible) ? source : null;
}

/**
 * Re-render the entries on screen, after a setting that changes what viewers see.
 *
 * Only those already rendered: `ChatLog#updateMessage` *posts* a visible message it can't find,
 * taking it for one that has just become visible, so calling it on every entry in the world would
 * push every older entry not yet loaded into the log at once.
 */
export function rerenderEntries() {
  const ids = new Set([...document.querySelectorAll(`.chat-log .message.${CSS.entry}[data-message-id]`)]
    .map(li => li.dataset.messageId));
  for ( const id of ids ) {
    const message = game.messages.get(id);
    if ( message ) ui.chat?.updateMessage(message);
  }
}

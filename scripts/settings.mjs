/**
 * Settings, and the way the settings form greys out the ones that don't apply.
 */

import { DEFAULTS, MODULE_ID, OWNERSHIP, SETTINGS, enableSettingsCache, invalidateSettings } from "./config.mjs";
import { rerenderEntries } from "./render.mjs";

/** World settings, in the order the form lists them. */
const WORLD = [
  [SETTINGS.allowPlayerView, Boolean],
  [SETTINGS.minPlayerPermission, Number],
  [SETTINGS.allowPlayerUndo, Boolean],
  [SETTINGS.showLimitedInfo, Boolean],
  [SETTINGS.hideHealingInLimitedInfo, Boolean],
  [SETTINGS.gmOnlyHiddenTokens, Boolean],
  [SETTINGS.hideUnknownNames, Boolean],
  [SETTINGS.clampToMax, Boolean],
  [SETTINGS.clampToMin, Boolean],
  [SETTINGS.suppressNotify, Boolean],
  [SETTINGS.ignoreRests, Boolean],
  [SETTINGS.showDamageTypes, Boolean]
];

/** Settings that change what a viewer sees on entries already in the log. */
const RERENDER = new Set([
  SETTINGS.allowPlayerView, SETTINGS.minPlayerPermission, SETTINGS.showLimitedInfo,
  SETTINGS.hideHealingInLimitedInfo, SETTINGS.gmOnlyHiddenTokens, SETTINGS.hideUnknownNames,
  SETTINGS.showDamageTypes
]);

/** How long to gather setting changes before re-rendering, in ms. */
const RERENDER_DELAY_MS = 100;

/**
 * Which settings depend on which: a setting is greyed out unless every one it lists is ticked.
 * Player undo, permission and limited info mean nothing unless players can view the log at all.
 */
const DEPENDS_ON = {
  [SETTINGS.minPlayerPermission]: [SETTINGS.allowPlayerView],
  [SETTINGS.allowPlayerUndo]: [SETTINGS.allowPlayerView],
  [SETTINGS.showLimitedInfo]: [SETTINGS.allowPlayerView],
  [SETTINGS.hideHealingInLimitedInfo]: [SETTINGS.allowPlayerView, SETTINGS.showLimitedInfo],
  [SETTINGS.hideUnknownNames]: [SETTINGS.allowPlayerView, SETTINGS.showLimitedInfo]
};

export function registerSettings() {
  // The settings form saves one setting at a time, each firing onChange on every client. Each re-render
  // covers every entry on screen, so a form that changes several does it once, at the end.
  const rerender = foundry.utils.debounce(rerenderEntries, RERENDER_DELAY_MS);
  for ( const [key, type] of WORLD ) {
    const config = {
      name: `${MODULE_ID}.settings.${key}.name`,
      hint: `${MODULE_ID}.settings.${key}.hint`,
      scope: "world",
      config: true,
      type,
      default: DEFAULTS[key]
    };
    if ( key === SETTINGS.minPlayerPermission ) {
      config.choices = Object.fromEntries(Object.entries(OWNERSHIP)
        .map(([name, level]) => [level, `${MODULE_ID}.settings.minPlayerPermission.${name.toLowerCase()}`]));
    }
    // Runs on every client. The cache must be dropped before the re-render reads it.
    config.onChange = RERENDER.has(key) ? () => { invalidateSettings(); rerender(); } : invalidateSettings;
    game.settings.register(MODULE_ID, key, config);
  }

  game.settings.register(MODULE_ID, SETTINGS.debug, {
    name: `${MODULE_ID}.settings.${SETTINGS.debug}.name`,
    hint: `${MODULE_ID}.settings.${SETTINGS.debug}.hint`,
    scope: "client",
    config: true,
    type: Boolean,
    default: DEFAULTS[SETTINGS.debug],
    onChange: invalidateSettings
  });

  // Deleting a world setting's document puts it back to its default without calling onChange.
  Hooks.on("deleteSetting", doc => {
    if ( doc?.key?.startsWith(`${MODULE_ID}.`) ) invalidateSettings();
  });
  enableSettingsCache();
}

/** Hooked on `renderSettingsConfig`: grey out settings whose parent is off, live as the GM ticks. */
export function onRenderSettingsConfig(_app, html) {
  if ( !game.user.isGM || !(html instanceof HTMLElement) ) return;
  const input = key => html.querySelector(`[name="${MODULE_ID}.${key}"]`);
  const checked = key => !!input(key)?.checked;

  const apply = () => {
    for ( const [key, parents] of Object.entries(DEPENDS_ON) ) {
      const field = input(key);
      if ( !field ) continue;
      const enabled = parents.every(checked);
      field.disabled = !enabled;
      field.closest(".form-group")?.classList.toggle("sdl-disabled", !enabled);
    }
  };

  const parents = new Set(Object.values(DEPENDS_ON).flat());
  for ( const key of parents ) input(key)?.addEventListener("change", apply);
  apply();
}

import { describe, expect, it } from "vitest";
import {
  MODULE_ID, SETTINGS, enableSettingsCache, invalidateSettings, setting, settingsSnapshot
} from "../scripts/config.mjs";

// One file, one module instance: these run in order and share the cache's state.
describe("settings cache", () => {
  it("reads live until every setting is registered", () => {
    game.settings.set(MODULE_ID, SETTINGS.allowPlayerUndo, true);
    expect(settingsSnapshot()[SETTINGS.allowPlayerUndo]).toBe(true);
    game.settings.set(MODULE_ID, SETTINGS.allowPlayerUndo, false);
    expect(setting(SETTINGS.allowPlayerUndo)).toBe(false);
  });

  it("serves one frozen snapshot once enabled", () => {
    enableSettingsCache();
    const first = settingsSnapshot();
    expect(Object.isFrozen(first)).toBe(true);
    game.settings.set(MODULE_ID, SETTINGS.allowPlayerUndo, true);
    expect(settingsSnapshot()).toBe(first);
    expect(setting(SETTINGS.allowPlayerUndo)).toBe(false);
  });

  it("re-reads after a change invalidates it", () => {
    invalidateSettings();
    expect(setting(SETTINGS.allowPlayerUndo)).toBe(true);
  });
});

/**
 * The one quiet hint (nudge.ts, card RM9.232): shown once ever, after the third plan switch or the
 * first knob let go; a visitor who opened the editor or the sheet in this load is not given it, and
 * that spends nothing stored, so a later load can still show it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { mountNudge, NUDGE_ACTION, NUDGE_AFTER_SWITCHES, NUDGE_TEXT } from "../src/nudge.js";
import { KEYS } from "../src/storage.js";
import { installLocalStorage } from "./helpers.js";

let store: Map<string, string>;
beforeEach(() => {
  store = installLocalStorage();
});

function mount() {
  const shown: string[] = [];
  const nudge = mountNudge(
    () => {},
    (msg, action) => shown.push(`${msg} | ${action.label}`),
  );
  return { nudge, shown };
}
const switches = (n: { planSwitched(): void }, k: number) => {
  for (let i = 0; i < k; i++) n.planSwitched();
};

describe("the nudge", () => {
  it("shows once after the third plan switch, in plain words, and remembers it", () => {
    const { nudge, shown } = mount();
    switches(nudge, NUDGE_AFTER_SWITCHES - 1);
    expect(shown).toEqual([]);
    nudge.planSwitched();
    expect(shown).toEqual([`${NUDGE_TEXT} | ${NUDGE_ACTION}`]);
    expect(NUDGE_TEXT).toBe("Change a number and watch it redraw");
    expect(store.get(KEYS.nudged)).toBe("1");
    switches(nudge, 5);
    nudge.knobReleased();
    expect(shown).toHaveLength(1);
    // A later load: never again.
    const again = mount();
    switches(again.nudge, 5);
    expect(again.shown).toEqual([]);
  });

  it("is not given in a load that opened the editor, and spends nothing stored", () => {
    const { nudge, shown } = mount();
    nudge.editorOpened();
    switches(nudge, 5);
    nudge.knobReleased();
    expect(shown).toEqual([]);
    expect(store.has(KEYS.nudged), "nothing was shown, so nothing is spent").toBe(false);
    // A later load in view mode still has it.
    const later = mount();
    switches(later.nudge, NUDGE_AFTER_SWITCHES);
    expect(later.shown).toHaveLength(1);
  });

  it("is not given in a load that opened the sheet either, and spends nothing stored", () => {
    const { nudge, shown } = mount();
    nudge.sheetOpened();
    nudge.knobReleased();
    expect(shown).toEqual([]);
    expect(store.has(KEYS.nudged)).toBe(false);
  });
});

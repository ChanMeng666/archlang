/**
 * Share → Export → GLB's note (glb-note.ts, RM9.354): a short lead stays visible; the CLI
 * validator command waits in a disclosure.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { fillGlbNote, GLB_COMMAND, GLB_NOTE_LEAD, GLB_NOTE_TAIL } from "../src/glb-note.js";

describe("fillGlbNote", () => {
  it("writes the lead and tucks the CLI command in a closed disclosure", () => {
    const { document } = new JSDOM("<!doctype html><div id=n></div>").window;
    const el = document.getElementById("n")!;
    fillGlbNote(el);
    expect(el.querySelector(".tools-note-lead")?.textContent).toBe(GLB_NOTE_LEAD);
    const details = el.querySelector("details.tools-tech");
    expect(details).toBeTruthy();
    expect(details?.hasAttribute("open")).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe("Validate with the CLI");
    expect(details?.querySelector("code.tools-code")?.textContent).toBe(GLB_COMMAND);
    expect(details?.textContent).toContain(GLB_NOTE_TAIL.trim());
  });
});

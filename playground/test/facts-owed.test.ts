/**
 * What the page says while `describe()` is owed (it loads after the first drawing): the facts line keeps
 * its row and never says a wrong thing, and the room list says it is reading, not that there are none.
 */
import { JSDOM } from "jsdom";
import { describe } from "archlang";
import { afterEach, beforeEach, describe as suite, expect, it, vi } from "vitest";
import { factsLine } from "../src/facts-line.js";
import { renderFacts, renderFactsOwed } from "../src/facts-strip.js";
import { mountRoomIndex } from "../src/room-index.js";

const SRC = `plan "P" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=main at (0,0) size 6000x4000 label "Main"\n}`;
let doc: Document;
beforeEach(() => {
  const { window } = new JSDOM("<!doctype html><body><div id=f></div><div id=vp></div></body>");
  doc = window.document;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", window);
});
afterEach(() => vi.unstubAllGlobals());

suite("the facts line while describe() is owed", () => {
  const line = () => doc.querySelector<HTMLElement>("#f > .facts-line")!;
  it("keeps the room of a facts line, and gives way to the real one", () => {
    const el = doc.getElementById("f")!;
    renderFactsOwed(el, true, SRC, null, 0, false);
    expect(line().textContent).toBe("Reading the plan facts…");
    const real = factsLine(SRC, describe(SRC), null);
    expect(
      line()
        .dataset.shape!.replace(/[\d.]+/g, "#")
        .replace("rooms", "room"),
    ).toBe(real.replace(/[\d.]+/g, "#"));
    renderFacts(el, describe(SRC), true, SRC, null, undefined);
    expect(el.children).toHaveLength(1);
    expect(line().textContent).toBe(real);
  });
  it("says they did not load, and a broken plan says what it always says", () => {
    const el = doc.getElementById("f")!;
    renderFactsOwed(el, true, SRC, 2, 0, true);
    expect(line().textContent).toContain("did not load; reload the page");
    expect(line().dataset.shape).toContain("level 2");
    renderFactsOwed(el, false, SRC, null, 0, false);
    const owed = el.innerHTML;
    renderFacts(el, describe("plan"), false, "plan", null, undefined);
    expect(owed).toBe(el.innerHTML);
  });
});

suite("the room list opened before the rooms are known", () => {
  it("says so, and fills in place", () => {
    let state: "pending" | "failed" | undefined = "pending";
    let rooms = [] as NonNullable<ReturnType<typeof describe>["rooms"]>;
    const viewport = doc.getElementById("vp")!;
    const index = mountRoomIndex({ viewport, getRooms: () => rooms, factsState: () => state, openCard: () => {} });
    viewport.querySelector("button")!.click();
    expect(viewport.textContent).toContain("Reading the rooms…");
    expect(viewport.textContent).not.toContain("No rooms");
    state = "failed";
    index.refresh();
    expect(viewport.textContent).toContain("The rooms did not load");
    state = undefined;
    rooms = describe(SRC).rooms;
    index.refresh();
    expect(viewport.textContent).toContain("Main");
  });
});

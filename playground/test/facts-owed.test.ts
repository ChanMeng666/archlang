/**
 * What the page says while `describe()` is owed (it loads after the first drawing): the facts line keeps
 * its row and never says a wrong thing, and the room list says it is reading, not that there are none.
 */
import { JSDOM } from "jsdom";
import { describe } from "archlang";
import { afterEach, beforeEach, describe as suite, expect, it, vi } from "vitest";
import { FACTS_LINE, servedFacts } from "../scripts/check-facts.mjs";
import { prerenderFacts } from "../scripts/facts-html.mjs";
import { escapeHtml } from "../src/escape.js";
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

suite("the served and live facts line", () => {
  const split = `plan "Flat" { units mm
    room at (0,0) size 2000x3000 uses kitchen
    room at (2000,0) size 1000x3000 uses hall
  }`;
  const plain = "5 lines of ArchLang → 1 room · 22.52 m² (net)";
  const withHall =
    "4 lines of ArchLang → 1 room · 1 other space (hall) · floor area 9 m² (net, all spaces) · floor area 9 m² (to wall centre lines, all spaces)";
  const row = (html: string) => `<div id="facts" class="facts">${html}</div>`;

  for (const [source, expected] of [
    [SRC, plain],
    [split, withHall],
  ]) {
    it(`serves the same nodes, attributes and words as renderFacts for ${expected}`, () => {
      const summary = describe(source);
      expect(summary.ok).toBe(true);
      const html = prerenderFacts(source, summary, null, escapeHtml);
      expect(servedFacts(row(html))).toBe(expected);
      expect(expected).toMatch(FACTS_LINE);

      const built = doc.createElement("div");
      built.innerHTML = html;
      const line = built.querySelector<HTMLElement>(":scope > .facts-line[data-prerendered]")!;
      line.removeAttribute("data-prerendered");
      const live = doc.createElement("div");
      renderFacts(live, summary, true, source, null);
      expect(live.isEqualNode(built)).toBe(true);
      expect(line.textContent).toBe(expected);
      if (source === SRC) {
        expect(html).toBe(`<span class="facts-line" data-prerendered>${plain}</span>`);
        expect(line.childNodes).toHaveLength(1);
        expect(line.firstChild?.nodeType).toBe(line.TEXT_NODE);
      } else {
        expect(line.tabIndex).toBe(0);
        expect(line.getAttribute("role")).toBe("note");
        expect(line.getAttribute("aria-label")).toBe(expected);
        expect(line.dataset.areas).toBe("all spaces · 9 m² net, 9 m² centreline");
        expect(line.childNodes[1]?.textContent).toBe("1 room · 1 other space");
      }
    });
  }

  it("accepts spaces alone and leaves out a missing net total on a named storey", () => {
    const source = split.replace("uses kitchen", "uses entry");
    const summary = describe(source);
    expect(summary.ok).toBe(true);
    const floor = { ...summary, totals: { ...summary.totals } };
    delete floor.totals.net_floor_area_m2;
    const html = prerenderFacts(source, floor, 2, escapeHtml);
    expect(html).toContain('data-areas="all spaces · 9 m² centreline"');
    const text = servedFacts(row(html));
    expect(text).toBe(
      "4 lines of ArchLang → 2 spaces (hall, entry) · floor area 9 m² (to wall centre lines, all spaces) · level 2",
    );
    expect(text).toMatch(FACTS_LINE);
  });

  it("rejects partial, mislabelled or malformed facts in the smoke and boot checks", () => {
    const html = row(prerenderFacts(split, describe(split), null, escapeHtml));
    for (const bad of [
      html.replace(' role="note"', ""),
      html.replace("1 other space", "2 other spaces"), // plausible label, wrong count
      html.replaceAll("1 other space", "0 other spaces"),
      html.replaceAll("(hall)", "(bedroom)"),
      html.replaceAll("9 m² (net, all spaces)", "9 m² (net)"),
      html.replace("</span><span>", ""),
    ]) {
      expect(() => servedFacts(bad)).toThrow(/malformed/);
    }
    expect(plain.replace("1 room", "0 rooms")).not.toMatch(FACTS_LINE);
    expect(withHall.split(" · floor area")[0]).not.toMatch(FACTS_LINE);
    expect(withHall.replace("9 m²", "unknown")).not.toMatch(FACTS_LINE);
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

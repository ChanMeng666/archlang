/**
 * What the page says while `describe()` is owed (it loads after the first drawing): the facts line keeps
 * its row and never says a wrong thing, and the room list says it is reading, not that there are none.
 */
import { JSDOM } from "jsdom";
import { describe } from "archlang";
import * as cuts from "archlang/text-cuts";
import { afterEach, beforeEach, describe as suite, expect, it, vi } from "vitest";
import { FACTS_LINE, servedFacts } from "../scripts/check-facts.mjs";
import { prerenderFacts } from "../scripts/facts-html.mjs";
import { escapeHtml } from "../src/escape.js";
import { renderFacts, renderFactsOwed } from "../src/facts-strip.js";
import { factsLine } from "../src/room-facts.js";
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
    room at (2000,0) size 1000x3000 label "Entry & \\"hall\\"" uses hall
  }`;
  const plain = "5 lines of ArchLang → 1 room · total floor area 22.52 m² inside the walls";
  const withHall =
    '4 lines of ArchLang → 1 room · 1 other space (Entry & "hall") · total floor area 9 m² inside the walls · Entry & "hall" is a hall, so it is not counted as a room';
  const row = (html: string) => `<div id="facts" class="facts">${html}</div>`;

  for (const [source, expected] of [
    [SRC, plain],
    [split, withHall],
  ]) {
    it(`serves the same nodes, attributes and words as renderFacts for ${expected}`, () => {
      const summary = describe(source);
      expect(summary.ok).toBe(true);
      const html = prerenderFacts(source, summary, null, escapeHtml, cuts);
      expect(servedFacts(row(html))).toBe(escapeHtml(expected));
      expect(expected).toMatch(FACTS_LINE);

      const built = doc.createElement("div");
      built.innerHTML = html;
      const line = built.querySelector<HTMLElement>(":scope > .facts-line[data-prerendered]")!;
      line.removeAttribute("data-prerendered");
      const live = doc.createElement("div");
      renderFacts(live, summary, true, source, null);
      expect(live.isEqualNode(built)).toBe(true);
      expect(line.textContent).toBe(expected);
      expect(line.tabIndex).toBe(0);
      expect(line.getAttribute("role")).toBe("note");
      expect(line.getAttribute("aria-label")).toBe(expected);
      expect(line.dataset.area).toBe(source === SRC ? "22.52 m² inside the walls" : "9 m² inside the walls");
      expect(line.childNodes[1]?.textContent).toBe(source === SRC ? "1 room" : "1 room · 1 other space");
    });
  }

  it("accepts spaces alone, and says so when the area is to the wall centre lines", () => {
    const source = split.replace("uses kitchen", "uses entry");
    const summary = describe(source);
    expect(summary.ok).toBe(true);
    const floor = { ...summary, totals: { ...summary.totals } };
    delete floor.totals.net_floor_area_m2;
    const html = prerenderFacts(source, floor, 2, escapeHtml, cuts);
    expect(html).toContain('data-area="level 2: 9 m² to wall centre lines"');
    const text = servedFacts(row(html));
    expect(text).toBe(
      "4 lines of ArchLang → 2 spaces (entry, Entry &amp; &quot;hall&quot;) · total floor area 9 m² to wall centre lines · level 2 · Entry &amp; &quot;hall&quot; is a hall; entries and halls are not counted as rooms",
    );
    expect(factsLine(source, floor, 2)).toMatch(FACTS_LINE);
  });

  it("rejects partial, mislabelled or malformed facts in the smoke and boot checks", () => {
    const html = row(prerenderFacts(split, describe(split), null, escapeHtml, cuts));
    for (const bad of [
      html.replace(' role="note"', ""),
      html.replace("1 other space", "2 other spaces"), // plausible label, wrong count
      html.replaceAll("1 other space", "0 other spaces"),
      html.replace("<span> (Entry", "<span> (Hall"), // the name on screen is not the name read out
      html.replace('data-area="9 m²', 'data-area="8 m²'),
      html.replaceAll(" inside the walls", ""),
      html.replaceAll("(Entry &amp; &quot;hall&quot;)", "()"),
      html.replace("</span><span>", ""),
      html.replace(/<span> · Entry[^<]*<\/span>/, "<span></span>"), // read out, but not on screen
      html.replaceAll(/ · Entry &amp; &quot;hall&quot; is a[^<"]*/g, ""), // no reason at all
    ]) {
      expect(() => servedFacts(bad)).toThrow(/malformed/);
    }
    expect(plain.replace("1 room", "0 rooms")).not.toMatch(FACTS_LINE);
    expect(withHall.split(" · total floor area")[0]).not.toMatch(FACTS_LINE);
    expect(withHall.split(" · Entry &")[0]).not.toMatch(FACTS_LINE);
    expect(`${plain} · Entry is a hall, so it is not counted as a room`).not.toMatch(FACTS_LINE);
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

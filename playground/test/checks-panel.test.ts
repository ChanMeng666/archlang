/**
 * Card RM9.356: the Checks panel reviews a plan with the library its drawing compiled with, and never
 * keeps the verdict of another library, another plan, or a plan that did not compile. The panel runs
 * for real over the core's review sheet; only the DOM is a double. The page end is
 * `e2e/checks.spec.ts`.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compile } from "archlang";
import { BUNDLED_LIBS } from "../src/bundled-libs.js";
import { type ChecksPanel, type Drawing, mountChecks } from "../src/checks-panel.js";
import { worldOf } from "../src/lib-world.js";

const { failing } = vi.hoisted(() => ({ failing: { on: false } }));
vi.mock("archlang/review", async (load) => {
  const real = await load<typeof import("../../src/cli/review.js")>();
  return {
    ...real,
    reviewSheetAndWarnings: (...args: Parameters<typeof real.reviewSheetAndWarnings>) => {
      if (failing.on) throw new Error("the review stopped");
      return real.reviewSheetAndWarnings(...args);
    },
  };
});

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const KIT = read("examples/showcase/kit-of-parts.arch");
/** Clean, and imports nothing. */
const CLEAN = read("examples/laneway-house.arch");
const NO_WINDOW = KIT.replace(/^ *window casement on r_bed2\.top.*\n/m, "");

/** The slice of an element the panel touches. */
class El {
  hidden = false;
  className = "";
  textContent = "";
  innerHTML = "";
  dataset: Record<string, string> = {};
  classes = new Set<string>();
  classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    contains: (c: string) => this.classes.has(c),
    toggle: (c: string, on: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
  };
  parentElement: El | null = null;
  children: El[] = [];
  append(...els: El[]) {
    for (const e of els) this.appendChild(e);
  }
  appendChild(e: El) {
    e.parentElement = this;
    this.children.push(e);
  }
  setAttribute() {}
  /** The click listener, called with a target of the test's own (`press`). */
  onClick?: (e: { target: unknown }) => void;
  addEventListener(type: string, fn: (e: { target: unknown }) => void) {
    if (type === "click") this.onClick = fn;
  }
  removeAttribute() {}
  focus() {
    focused = this;
  }
  /** The buttons its markup holds, one double each, made again when the markup changes. */
  private buttons: El[] = [];
  private parsed = "";
  parse(): El[] {
    if (this.parsed === this.innerHTML) return this.buttons;
    this.parsed = this.innerHTML;
    this.buttons = [...this.innerHTML.matchAll(/<button [^>]*?(?:data-n="(\d+)"|class="(checks-more)")/g)].map((m) => {
      const b = new El();
      if (m[1]) b.dataset.n = m[1];
      b.className = m[2] ?? "";
      b.parentElement = new El();
      return b;
    });
    return this.buttons;
  }
  /** The stage's group the chosen finding's box is drawn into. */
  highlight: El | null = null;
  querySelector(sel: string) {
    if (sel.includes("pg-checks-hl")) return this.highlight;
    return sel === ".checks-more" ? (this.parse().find((b) => b.className === "checks-more") ?? null) : null;
  }
  querySelectorAll(sel: string) {
    return sel === "button[data-n]" ? this.parse().filter((b) => b.dataset.n) : [];
  }
}

let panel: ChecksPanel;
/** The element the panel last put the keyboard focus on. */
let focused: El | null = null;
let el: El;
let stage: El;
/** The document in the editor (null: view mode), and where findings put its caret. */
let text: string | null;
let jumps: number[];
let reveal: ReturnType<typeof vi.fn>;
let unreveal: ReturnType<typeof vi.fn>;
/** Press a button of the list: `closest` finds it by the selector its own markup answers to. */
const press = (b: El) =>
  el.children[2]!.onClick!({
    target: {
      closest: (sel: string) =>
        (sel === ".checks-more" && b.className === "checks-more") || (sel === "button[data-n]" && b.dataset.n)
          ? b
          : null,
    },
  });
const entries = () => el.children[2]!.querySelectorAll("button[data-n]");
const head = () => el.children[0]!.textContent;
const list = () => el.children[2]!.innerHTML;
const count = () => (list().match(/data-n="/g) ?? []).length;
const FOUND_NOTHING = "Checks · default rules: nothing found";

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => new El(), getElementById: () => null });
  const viewport = new El();
  stage = new El();
  text = null;
  jumps = [];
  reveal = vi.fn(() => true);
  unreveal = vi.fn();
  panel = mountChecks({
    viewport: viewport as unknown as HTMLElement,
    view: { reveal: () => reveal() as boolean, unreveal: () => void unreveal(), forgetReveal: () => {} },
    stage: stage as unknown as HTMLElement,
    isEditing: () => text !== null,
    getSource: () => text ?? "",
    jumpToOffset: (at) => void jumps.push(at),
    lintProfile: () => "",
    openSample: () => {},
  });
  el = viewport.children[0]!;
});
afterEach(() => {
  failing.on = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const drawing = (src: string, files?: typeof BUNDLED_LIBS) => {
  const r = compile(src, { noCache: true, ...worldOf(files) });
  return r.pages?.[0]?.svg ?? r.svg;
};

const of = (source: string, level: number | null, files?: typeof BUNDLED_LIBS): Drawing => ({ source, level, files });
/** Two storeys, each with one bedroom that has no window. */
const storey = (level: number, label: string) => `  level ${level} "S${level}" {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "${label}" uses bedroom
    door at (2000,4000) width 900 wall exterior
  }
`;
const TWO = `plan "Two" {\n  units mm\n${storey(1, "Lower bed")}${storey(2, "Upper bed")}}`;

describe("the Checks panel and the drawing's library (RM9.356)", () => {
  it("shows a cleaned reason as escaped text in the review list", () => {
    const src = 'plan "P" { expect W_ROOM_TOO_SMALL reason "A\u202eB\u2069 <C>" room at (0,0) size 1500x2000 }';
    panel.overlay(drawing(src), src, null, undefined);
    expect(list()).toContain("Expected (AB &lt;C&gt;) — The room is only 3 m²");
  });

  it("a plan that imports its parts is checked, and is clean", () => {
    const svg = drawing(KIT, BUNDLED_LIBS);
    expect(panel.overlay(svg, KIT, 3, BUNDLED_LIBS)).toContain('class="pg-checks"');
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("without the bedroom's window it lists that room alone, and putting it back clears it", {
    timeout: 60_000,
  }, () => {
    expect(NO_WINDOW).not.toBe(KIT);
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    expect(count()).toBe(1);
    expect(list()).toContain("W_BEDROOM_NO_WINDOW");
    expect(list()).toContain("Bedroom 2");
    expect(list()).not.toContain("Not ringed");
    panel.overlay(drawing(KIT, BUNDLED_LIBS), KIT, 3, BUNDLED_LIBS);
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("the same text over another library is checked again, both ways", () => {
    const own = { ...BUNDLED_LIBS };
    // The library's own bathroom gone: the imports no longer all resolve.
    delete (own as Record<string, string>)["lib/bathrooms.arch"];
    const svg = drawing(KIT, BUNDLED_LIBS);
    panel.overlay(svg, KIT, 3, BUNDLED_LIBS);
    expect(head()).toBe(FOUND_NOTHING);
    expect(panel.overlay(svg, KIT, 3, own)).toBe(svg);
    expect(head()).toBe("Checks · default rules");
    expect(list()).toContain("not checked");
    panel.overlay(svg, KIT, 3, undefined);
    expect(head()).toBe("Checks · default rules");
    panel.overlay(svg, KIT, 3, BUNDLED_LIBS);
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("a plan that does not compile never stands under an old clean verdict, and names an unread import", () => {
    panel.overlay(drawing(CLEAN), CLEAN, null, undefined);
    expect(head()).toBe(FOUND_NOTHING);
    panel.broken(of(CLEAN, null), []);
    expect(head()).toBe("Checks · default rules");
    expect(list()).toContain("not checked");
    panel.broken(undefined, ['Cannot resolve imported module "lib/nope.arch"']);
    expect(list()).toContain("lib/nope.arch");
    // The same source, drawn again: checked again.
    panel.overlay(drawing(CLEAN), CLEAN, null, undefined);
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("a half-typed edit keeps the findings, dimmed; another plan does not", () => {
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    panel.broken(of(NO_WINDOW, 3, BUNDLED_LIBS), []);
    expect(count()).toBe(1);
    expect(el.classes.has("checks-pending")).toBe(true);
    panel.broken(undefined, []);
    expect(count()).toBe(0);
    expect(list()).toContain("not checked");
    expect(el.classes.has("checks-pending")).toBe(false);
  });

  it.each([
    ["another plan", of(CLEAN, null)],
    ["the same plan with its finding fixed", of(KIT, 3, BUNDLED_LIBS)],
    ["another storey", of(NO_WINDOW, 4, BUNDLED_LIBS)],
    ["another library", of(NO_WINDOW, 3, { ...BUNDLED_LIBS })],
  ])("beside a drawing of %s, drawn while Checks was off, the list is not kept", (_, drawn) => {
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    expect(count()).toBe(1);
    // Straight to a half-typed edit of the drawing on screen.
    panel.broken(drawn, []);
    expect(count()).toBe(0);
    expect(list()).toContain("not checked");
    // And from the moment that drawing lands: nothing old shows while Checks opens again.
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    panel.unreviewed(of(NO_WINDOW, 3, BUNDLED_LIBS));
    expect(count()).toBe(1);
    panel.unreviewed(drawn);
    expect(count()).toBe(0);
    expect(head()).toBe("Checks · default rules");
  });

  it("each storey lists its own finding", () => {
    for (const [level, own, other] of [
      [1, "Lower bed", "Upper bed"],
      [2, "Upper bed", "Lower bed"],
      [1, "Lower bed", "Upper bed"],
    ] as const) {
      panel.overlay(drawing(TWO), TWO, level, undefined);
      expect(count()).toBe(1);
      expect(list()).toContain(own);
      expect(list()).not.toContain(other);
    }
  });

  it("a library that did not load and a compiler that failed are named, not blamed on the plan", () => {
    for (const [failed, words] of [
      ["library", "The parts library did not load"],
      ["compiler", "The compiler failed on this plan"],
    ] as const) {
      panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
      expect(count()).toBe(1);
      panel.unchecked(failed);
      expect(count()).toBe(0);
      expect(list()).toContain(words);
      expect(list()).not.toContain("does not compile");
    }
  });

  it("a review that throws leaves the drawing as it is and no old verdict", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    expect(count()).toBe(1);
    failing.on = true;
    const svg = drawing(CLEAN);
    expect(panel.overlay(svg, CLEAN, null, undefined)).toBe(svg);
    expect(count()).toBe(0);
    // The drawing compiled: it is the check that failed.
    expect(list()).toContain("The check failed on this plan");
    expect(list()).not.toContain("compiler");
    failing.on = false;
    panel.overlay(svg, CLEAN, null, undefined);
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("a finding puts the caret in the text it was found in, never in another", () => {
    const src = TWO;
    const at = src.indexOf("room id=r");
    text = src;
    panel.overlay(drawing(src), src, 1, undefined);
    press(entries()[0]!);
    expect(jumps).toEqual([at]);
    press(entries()[0]!); // let go: no jump
    expect(jumps).toEqual([at]);
    // The same text with the line endings the editor gives it.
    const crlf = src.replaceAll("\n", "\r\n");
    panel.overlay(drawing(crlf), crlf, 1, undefined);
    press(entries()[0]!);
    expect(jumps).toEqual([at, at]);
    press(entries()[0]!);
    // A line half typed above it, or another text put back by an undo: the list is dimmed, and stays put.
    for (const other of [src.replace("  units mm\n", "  units mm\n  room at (\n"), "plan"]) {
      panel.overlay(drawing(src), src, 1, undefined);
      text = other;
      panel.broken(of(src, 1), []);
      expect(count()).toBe(1);
      press(entries()[0]!);
      expect(jumps).toEqual([at, at]);
      press(entries()[0]!);
      text = src;
    }
  });

  it("the chosen finding's box leaves the drawing with its list", () => {
    stage.highlight = new El();
    panel.overlay(drawing(TWO), TWO, 1, undefined);
    press(entries()[0]!);
    expect(stage.highlight.innerHTML).toContain("<rect");
    panel.broken(undefined, []);
    expect(stage.highlight.innerHTML).toBe("");
  });
});

describe("choosing in the Checks list (RM9.357)", () => {
  const listEl = () => el.children[2]!;
  const more = () => listEl().querySelector(".checks-more")!;
  const shown = () => entries().filter((b) => !b.parentElement!.hidden).length;
  const ROOMS = `plan "Three" {
  units mm
  room id=a at (0,0) size 4000x4000 label "A" uses bedroom
  room id=b at (4000,0) size 4000x4000 label "B" uses bedroom
  room id=c at (8000,0) size 4000x4000 label "C" uses bedroom
  walls from rooms exterior 200 partition 100
}`;

  it("says how many are folded away, whichever finding is chosen", () => {
    panel.overlay(drawing(ROOMS), ROOMS, null, undefined);
    const total = entries().length;
    expect(total).toBeGreaterThan(3);
    expect(shown()).toBe(1);
    expect(more().textContent).toBe(`Show ${total - 1} more`);
    press(more());
    expect(shown()).toBe(total);
    press(
      entries().find((b) => b.parentElement!.hidden === false && b !== entries()[0] && b.dataset.n === String(total))!,
    );
    press(more());
    expect(shown()).toBe(2);
    expect(more().textContent).toBe(`Show ${total - 2} more`);
  });

  it("brings a finding into view on its own drawing only, never one of a plan changed since", () => {
    stage.highlight = new El();
    text = ROOMS;
    panel.overlay(drawing(ROOMS), ROOMS, null, undefined);
    press(entries()[0]!);
    expect(reveal).toHaveBeenCalledTimes(1);
    press(entries()[0]!);
    // A half-typed edit, then a knob mid-drag: the list is of an older plan.
    for (const outdate of [() => panel.broken(of(ROOMS, null), []), () => panel.pending()]) {
      outdate();
      press(entries()[0]!);
      panel.shown();
      expect(reveal).toHaveBeenCalledTimes(1);
      press(entries()[0]!);
    }
  });

  it("with two findings and the second chosen, Show fewer goes and the focus moves to that one", () => {
    const two = ROOMS.replace(/^ *room id=c.*\n/m, "")
      .replace("uses bedroom", "uses living")
      .replace(/\n}$/, "\n  door on a.bottom at center width 900\n  door between a and b at center width 900\n}");
    panel.overlay(drawing(two), two, null, undefined);
    expect(entries()).toHaveLength(2);
    press(more());
    press(entries()[1]!);
    focused = null;
    press(more());
    expect(more().parentElement!.hidden).toBe(true);
    expect(focused).toBe(entries()[1]);
  });

  it("a finding with no ring lets go of the one brought into view before it", () => {
    stage.highlight = new El();
    panel.overlay(drawing(ROOMS), ROOMS, null, undefined);
    press(entries()[0]!);
    expect(unreveal).not.toHaveBeenCalled();
    press(more());
    press(entries().at(-1)!);
    expect(list()).toContain("Not ringed: it is about the whole plan.");
    expect(unreveal).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it("gives the view back when the rings go, the list still on screen or not", () => {
    for (const listed of [true, false]) {
      panel.setVisible(true, true);
      panel.overlay(drawing(ROOMS), ROOMS, null, undefined);
      press(entries()[0]!);
      expect(unreveal).not.toHaveBeenCalled();
      panel.setVisible(listed, false);
      expect(unreveal).toHaveBeenCalledTimes(1);
      // Nothing is chosen any more: there is no view to give back twice.
      panel.setVisible(listed, false);
      expect(unreveal).toHaveBeenCalledTimes(1);
      unreveal.mockClear();
    }
  });
});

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
import { type ChecksPanel, mountChecks } from "../src/checks-panel.js";
import { worldOf } from "../src/lib-world.js";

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
  addEventListener() {}
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
}

let panel: ChecksPanel;
let el: El;
const head = () => el.children[0]!.textContent;
const list = () => el.children[2]!.innerHTML;
const count = () => (list().match(/data-n="/g) ?? []).length;
const FOUND_NOTHING = "Checks · default rules: nothing found";

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => new El(), getElementById: () => null });
  const viewport = new El();
  panel = mountChecks({
    viewport: viewport as unknown as HTMLElement,
    view: { reveal: () => true, unreveal: () => {}, forgetReveal: () => {} },
    stage: new El() as unknown as HTMLElement,
    isEditing: () => false,
    jumpToOffset: () => {},
    lintProfile: () => "",
    openSample: () => {},
  });
  el = viewport.children[0]!;
});
afterEach(() => vi.unstubAllGlobals());

const drawing = (src: string, files?: typeof BUNDLED_LIBS) => {
  const r = compile(src, { noCache: true, ...worldOf(files) });
  return r.pages?.[0]?.svg ?? r.svg;
};

describe("the Checks panel and the drawing's library (RM9.356)", () => {
  it("a plan that imports its parts is checked, and is clean", () => {
    const svg = drawing(KIT, BUNDLED_LIBS);
    expect(panel.overlay(svg, KIT, 3, BUNDLED_LIBS)).toContain('class="pg-checks"');
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("without the bedroom's window it lists that room alone, and putting it back clears it", () => {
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
    panel.broken(false, []);
    expect(head()).toBe("Checks · default rules");
    expect(list()).toContain("not checked");
    panel.broken(true, ['Cannot resolve imported module "lib/nope.arch"']);
    expect(list()).toContain("lib/nope.arch");
    // The same source, drawn again: checked again.
    panel.overlay(drawing(CLEAN), CLEAN, null, undefined);
    expect(head()).toBe(FOUND_NOTHING);
  });

  it("a half-typed edit keeps the findings, dimmed; another plan does not", () => {
    panel.overlay(drawing(NO_WINDOW, BUNDLED_LIBS), NO_WINDOW, 3, BUNDLED_LIBS);
    panel.broken(false, []);
    expect(count()).toBe(1);
    expect(el.classes.has("checks-pending")).toBe(true);
    panel.broken(true, []);
    expect(count()).toBe(0);
    expect(list()).toContain("not checked");
    expect(el.classes.has("checks-pending")).toBe(false);
  });
});

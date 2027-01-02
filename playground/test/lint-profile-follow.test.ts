/**
 * @vitest-environment jsdom
 *
 * The Checks tab as the plan and the lint profile change (card RM9.1017): which faults bring the Suggest button, and a
 * Lint list that is never left judged by another profile than the one the selector names.
 */
import { readFileSync } from "node:fs";
import { describe as facts, describeLevel, lint, suggestTopology } from "archlang";
import { expect, it, vi } from "vitest";

for (const name of ["ResizeObserver", "IntersectionObserver"])
  vi.stubGlobal(
    name,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
const page = new DOMParser().parseFromString(readFileSync("playground/index.html", "utf8"), "text/html");
document.body.innerHTML = page.body.innerHTML;
const { mountEditMode } = await import("../src/edit-mode.js");
const { offersSuggest } = await import("../src/suggest-panel.js");

/** Two rooms and a front door, and no door between them. */
const plan = (a: string, more = "") => `plan "P" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 5000x4000 label "A" uses ${a}
  room id=b at (5000,0) size 4000x4000 label "Staff room"
  door on a.top at center width 900
  ${more}
}`;
const DOOR = "door on a.right at center width 900";
const OFFICE = plan("office");
/** The default rules read the staff room as no home's and leave this kitchen alone: its two lists differ. */
const HOME = plan("kitchen");
/** The facts handed over with {@link HOME}. The editor picks a profile only for a plan those rules read as a home too
 *  (RM9.1056), where the two lists agree and no row could say which was drawn. So the pick is made here from the same
 *  rooms with the staff room under another name, and the lists stay those of the plan itself. */
const factsOf = (source: string) => facts(source.replaceAll("Staff room", "Store"));
const codes = (source: string, profile = "") => lint(source, profile ? { profile } : {}).map((d) => d.code);

const rerender = vi.fn();
let edit: ReturnType<typeof mountEditMode>;
const select = document.getElementById("lintProfile") as HTMLSelectElement;
const button = document.getElementById("suggest")!;
/** What main.ts does with a render's reply: the panels, with the list of the profile the request named. */
const land = (source: string, profile = select.value) => {
  const summary = factsOf(source);
  const list = { diagnostics: lint(source, profile ? { profile } : {}), profile };
  edit.updatePanels(source, true, summary, null, list, summary);
};
const listed = () => [...document.querySelectorAll("#lintOutput .lintrow > code")].map((e) => e.textContent);

const mount = (doc: string, known: ReturnType<typeof facts> | null) => {
  select.replaceChildren();
  edit = mountEditMode({
    doc,
    facts: known,
    inspectAt() {},
    onDocChanged() {},
    loadSource: (source) => edit.replaceDoc(source),
    rerender,
    flash() {},
    mobileViews: { show() {} } as never,
    gutterFor: async () => [],
    sharedSrc: null,
    builtIns: undefined,
    marks: {
      drawnSrc: () => undefined,
      hasImports: () => false,
      localSpans: () => undefined,
      wallPage: () => ({ level: null }),
      currentSource: () => edit?.getDoc() ?? doc,
    },
  });
};

it("selects the profile before the first list is asked for, where the plan's facts are in already", () => {
  localStorage.clear();
  mount(HOME, factsOf(HOME));
  expect(select.value).toBe("residential-basic");
  land(HOME);
  expect(listed()).toEqual(codes(HOME, "residential-basic"));
  expect(rerender).not.toHaveBeenCalled();
});

// The rest are of one editor, in order, opened before the facts.
it("brings Suggest for a room no door leads to, and takes it away once one does", () => {
  mount(OFFICE, null);
  expect(codes(OFFICE)).toEqual(["W_ROOM_DISCONNECTED"]);
  expect(suggestTopology(OFFICE)).toHaveLength(1);
  land(OFFICE);
  expect(button.hidden).toBe(false);
  const open = plan("office", DOOR);
  expect(codes(open)).toEqual([]);
  land(open);
  expect(button.hidden).toBe(true);
  expect(rerender, "nothing was pre-selected").not.toHaveBeenCalled();
});

it("asks for the list again, once, when the editor picks the profile itself", async () => {
  expect(codes(HOME, "residential-basic"), "the two profiles differ here").not.toEqual(codes(HOME));
  edit.replaceDoc(HOME);
  land(HOME);
  expect(select.value).toBe("residential-basic");
  await vi.waitFor(() => expect(rerender).toHaveBeenCalledTimes(1));
  land(HOME); // the reply to that request
  expect(listed()).toEqual(codes(HOME, "residential-basic"));
  await Promise.resolve();
  expect(rerender).toHaveBeenCalledTimes(1);
});

it("asks again for a list made under the profile just left, unless it is of a text the document has left too", async () => {
  // A request sent before the change lands after it.
  select.value = "residential-basic";
  land(HOME, "");
  await vi.waitFor(() => expect(rerender).toHaveBeenCalledTimes(2));
  edit.replaceDoc(OFFICE); // whose own render is on its way
  land(HOME, "");
  await Promise.resolve();
  expect(rerender).toHaveBeenCalledTimes(2);
});

it("offers Suggest for every fault suggestTopology answers, and for no other", () => {
  const yes = [
    "W_ROOM_UNREACHABLE",
    "W_ROOM_DISCONNECTED",
    "W_BEDROOM_NO_WINDOW",
    "W_NO_ENTRANCE",
    "W_BATH_VIA_BEDROOM",
  ];
  for (const code of yes) expect(offersSuggest([{ code }]), code).toBe(true);
  for (const code of ["W_ROOM_NO_FIXTURE", "W_HABITABLE_NO_WINDOW", undefined])
    expect(offersSuggest([{ code }]), code).toBe(false);
  expect(offersSuggest([])).toBe(false);
});

// RM9.1056: the page hands the panels the storey on screen, and the rules read the whole building.
const storeys = (ground: string) => `plan "P" {
  level 1 { ${ground} }
  level 2 {
    walls from rooms exterior 200 partition 100
    room id=k at (0,0) size 5000x4000 label "Kitchen" uses kitchen
    room id=s at (5000,0) size 4000x4000 label "Bedroom"
    door between k and s at center width 900
  }
}`;
it.each([
  [
    "a café under a flat",
    'walls from rooms exterior 200 partition 100\n room id=c at (0,0) size 9000x4000 label "Cafe"',
    "",
    "",
  ],
  [
    "a house",
    'walls from rooms exterior 200 partition 100\n room id=c at (0,0) size 9000x4000 label "Living"',
    "residential-basic",
    "multi-storey",
  ],
])("reads every storey of %s for the profile it picks, whichever is on screen", (_name, ground, profile, caption) => {
  localStorage.clear();
  const source = storeys(ground);
  const whole = facts(source);
  expect(whole.levels).toHaveLength(2);
  for (const level of [1, 2]) {
    mount(source, null);
    const list = { diagnostics: lint(source), profile: "" };
    edit.updatePanels(source, true, describeLevel(whole, level), level, list, whole);
    expect(select.value, `level ${level}`).toBe(profile);
    expect(document.getElementById("lintCaption")!.textContent).toContain(caption);
  }
});

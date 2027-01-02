/**
 * @vitest-environment jsdom
 *
 * What the page does when part of a drawing has not loaded, at each place that reads a plan for itself (card RM9.866):
 * the editor's suggestions, the takeoff, the header's presses, the downloads and the copied prompt. Each fetches what
 * is missing and reads once more; when it does not come, each says so, and none shows or writes what is of another
 * text. The 3D tab's are in preview3d-failure.test.ts.
 *
 * Here the core is whole, so the mock below refuses what the built page's stand-ins would.
 */
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers";
import { completionStatus, currentCompletions, startCompletion } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import type { Scene } from "archlang";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `missing`: how many of the next reads meet a stand-in whose chunk is not in; Infinity: it never comes.
 *  `loading`: the load a reader waits for, when one is under way. */
const net = vi.hoisted(() => ({
  missing: 0,
  refused: 0,
  loading: undefined as Promise<string> | undefined,
  saved: [] as string[],
  need: (): void => {},
}));
vi.mock("../src/opening-reader.js", async (original) => {
  const real = await original<typeof import("../src/opening-reader.js")>();
  net.need = () => {
    if (net.missing <= 0) return;
    net.missing--;
    net.refused++;
    throw real.OPENING_FAILED;
  };
  return real;
});
/** `names` of a module, each refused while something is missing. */
const standIns = (real: Record<string, unknown>, names: string[]) => ({
  ...real,
  ...Object.fromEntries(
    names.map((name) => [
      name,
      (...args: unknown[]) => {
        net.need();
        return (real[name] as (...args: unknown[]) => unknown)(...args);
      },
    ]),
  ),
});
vi.mock("archlang", async (original) =>
  standIns(await original(), [
    "completion",
    "suggestTopology",
    "describe",
    "takeoffSummary",
    "format",
    "finish",
    "repair",
    "validateIntent",
  ]),
);
vi.mock("archlang/compile-path", async (original) => standIns(await original(), ["compileDrawing"]));
vi.mock("../src/site-keeps-page.js", async (original) => ({
  ...(await original<object>()),
  openingReader: () => net.loading ?? "opening.js",
}));
vi.mock("../src/glb-export.js", () => ({
  downloadPlanGlb: async (_plan3d: unknown, source: string) => {
    net.need();
    net.saved.push(`glb ${source}`);
  },
}));
vi.mock("../src/raster-export.js", async (original) => ({
  ...(await original<object>()),
  saveBlob: (blob: Blob, format: string) => net.saved.push(`${format} ${blob.size > 100}`),
}));

// jsdom lays nothing out.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
// Loaded here, they spend no test's time.
const page = new DOMParser().parseFromString(readFileSync("playground/index.html", "utf8"), "text/html");
for (const script of page.querySelectorAll("script")) script.remove();
document.body.innerHTML = page.body.innerHTML;
const { compile: wholeCompile } = await vi.importActual<typeof import("archlang")>("archlang");
const { OPENING_FAILED } = await import("../src/opening-reader.js");
const { mountActions } = await import("../src/actions.js");
const { mountEditMode } = await import("../src/edit-mode.js");
const { mountTakeoff } = await import("../src/takeoff-panel.js");
const { archCompletion } = await import("../src/arch-completion.js");
const { compileDiagnostics } = await import("../src/arch-language.js");
const describes = await import("../src/describe-core.js");
await Promise.all([
  import("../src/tools-page.js").then((m) => m.loadTools()),
  import("../src/press-core.js"),
  import("../src/press-panels.js"),
  import("../src/plan3d.js"),
  import("../src/fix-text.js"),
]);

const FAILED = OPENING_FAILED.message;
/** One room with no way in, and a wardrobe half in its wall. */
const plan = (name: string, width = 4000) => `plan "${name}" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size ${width}x3000 label "${name} room"
  furniture wardrobe at (50,500) size 1200x600
}
`;
const A = plan("First");
const B = plan("Second", 5000);

/** A load under way, and what ends it: it arrives, or fails. */
function underWay() {
  let end = { arrive() {}, fail() {} };
  net.loading = new Promise((resolve, reject) => {
    const over = (then: () => void) => () => {
      net.loading = undefined;
      then();
    };
    end = { arrive: over(() => resolve("opening.js")), fail: over(() => reject(new Error("offline"))) };
  });
  return end;
}
/** The page has answered: every chunk is here, so what it still owes runs before the next turn of the event loop,
 *  and a promise left uncaught is reported by then. For what must not happen; what must is waited for by name. */
const turn = () => new Promise((resolve) => setImmediate(resolve));

/** A promise of the page's that nobody caught: no reader of a plan may leave one. */
const uncaught: unknown[] = [];
const onUncaught = (err: unknown) => void uncaught.push(err);
beforeEach(() => {
  net.missing = 0;
  net.refused = 0;
  net.loading = undefined;
  net.saved.length = 0;
  uncaught.length = 0;
  process.on("unhandledRejection", onUncaught);
});
afterEach(async () => {
  await turn();
  process.off("unhandledRejection", onUncaught);
  expect(uncaught).toEqual([]);
  expect(net.refused, "a read met what was missing").toBeGreaterThan(0);
});

describe("the editor's suggestions", () => {
  const typed = (source: string) => {
    const thrown: unknown[] = [];
    const at = source.indexOf("|");
    const view = new EditorView({
      parent: document.body,
      doc: source.slice(0, at) + source.slice(at + 1),
      selection: { anchor: at },
      extensions: [archCompletion(), EditorView.exceptionSink.of((err) => thrown.push(err))],
    });
    startCompletion(view);
    return { view, thrown };
  };
  const SOURCE = A.replace("furniture wardrobe", "furn|");

  it("as you type: read again once it is in", async () => {
    net.missing = 1;
    const { view, thrown } = typed(SOURCE);
    await vi.waitFor(() => expect(completionStatus(view.state)).toBe("active"));
    expect(currentCompletions(view.state).map((c) => c.label)).toContain("furniture");
    expect(thrown).toEqual([]);
    view.destroy();
  });

  it("as you type: none, and no error, when it does not come", async () => {
    net.missing = Infinity;
    const { view, thrown } = typed(SOURCE);
    await vi.waitFor(() => expect(completionStatus(view.state)).not.toBe("pending"));
    expect(currentCompletions(view.state)).toEqual([]);
    expect(thrown).toEqual([]);
    view.destroy();
  });

  it("the marks in the gutter: read again once it is in, and compile()'s", async () => {
    const end = A.indexOf("}");
    const source = `${A.slice(0, end)}  window on a.top at 9000 from start width 800\n${A.slice(end)}`;
    net.missing = 1;
    const marks = await compileDiagnostics(source);
    expect(marks.map((d) => d.code)).toEqual(wholeCompile(source).diagnostics.map((d) => d.code));
    expect(marks.length).toBeGreaterThan(0);
    net.missing = Infinity;
    await expect(compileDiagnostics(source)).rejects.toBe(OPENING_FAILED);
  });
});

const el = (id: string) => document.getElementById(id)!;

describe("the Checks tab's suggestions and brief", () => {
  const flash = vi.fn<(message: string) => void>();
  let edit: ReturnType<typeof mountEditMode>;
  const brief = () => (el("intentSrc") as HTMLTextAreaElement).value;
  const mount = () => {
    edit = mountEditMode({
      doc: A,
      facts: null,
      inspectAt() {},
      onDocChanged() {},
      loadSource: (source) => edit.replaceDoc(source),
      rerender() {},
      flash,
      mobileViews: { show() {} } as never,
      gutterFor: async () => [],
      sharedSrc: null,
      builtIns: undefined,
      marks: {
        drawnSrc: () => undefined,
        hasImports: () => false,
        localSpans: () => undefined,
        wallPage: () => ({ level: null }),
        currentSource: () => edit?.getDoc() ?? A,
      },
    });
  };
  beforeEach(() => {
    flash.mockClear();
    for (const id of ["editor", "suggestPanel", "intentOutput", "errors"]) el(id).innerHTML = "";
    el("suggestPanel").hidden = true;
  });
  const suggestions = () => [...document.querySelectorAll("#suggestPanel .sug-stmt")].map((e) => e.textContent);

  // One editor for the page, as the page has: the listeners are on its own buttons.
  it("the brief and the suggestions are read again once it is in, are of the newest text, and say when it does not come", async () => {
    // The editor opens while the rest still loads: the brief is the plan's own, never the sample one.
    net.missing = 1;
    mount();
    await vi.waitFor(() => expect(JSON.parse(brief()).totalAreaM2.source).toBe("around 12 m² total"));

    net.missing = 1;
    el("suggest").click();
    await vi.waitFor(() => expect(suggestions().length).toBeGreaterThan(0));
    expect(net.missing).toBe(0);
    const first = suggestions();
    expect(flash).not.toHaveBeenCalled();

    net.missing = Infinity;
    el("suggest").click();
    el("intentRun").click();
    await vi.waitFor(() => expect(flash.mock.calls).toEqual([[FAILED]]));
    await vi.waitFor(() => expect(el("intentOutput").textContent).toBe(FAILED));
    expect(suggestions(), "the list from before stays").toEqual(first);

    // Pressed for one text, which is another by the time the load ends.
    el("suggestPanel").innerHTML = "";
    net.missing = 2;
    const { arrive } = underWay();
    el("suggest").click();
    el("intentFromPlan").click();
    expect(el("intentOutput").textContent).toBe("Loading plan measurements…");
    net.missing = 0;
    edit.replaceDoc(B);
    await vi.waitFor(() => expect(JSON.parse(brief()).totalAreaM2.source).toBe("around 15 m² total"));
    const verdict = el("intentOutput").textContent;
    arrive();
    await turn();
    expect(el("intentOutput").textContent, "the verdict stays the newest text's").toBe(verdict);
    expect(suggestions(), "no list of a text that is gone").toEqual([]);
    expect(JSON.parse(brief()).totalAreaM2.source, "nor its brief").toBe("around 15 m² total");
  });
});

describe("the takeoff", () => {
  const mount = () => {
    const host = document.createElement("div");
    const panel = mountTakeoff(host, { flash() {} });
    return { panel, output: host.querySelector("#takeoffOutput")! };
  };

  it("is read again once it is in, and says when it does not come, until it does", async () => {
    const { panel, output } = mount();
    net.missing = 1;
    panel.update(A, null);
    await vi.waitFor(() => expect(output.textContent).toContain("First room"));
    net.missing = Infinity;
    panel.update(B, null);
    await vi.waitFor(() => expect(output.textContent).toBe(FAILED));
    net.missing = 0;
    panel.update(B, null);
    expect(output.textContent).toContain("Second room");
  });

  it.each(["arrive", "fail"] as const)("a load that ends late (%s) leaves the newer plan's figures", async (end) => {
    const { panel, output } = mount();
    net.missing = 1;
    const load = underWay();
    panel.update(A, null);
    expect(output.textContent).toBe("Loading plan measurements…");
    panel.update(B, null);
    expect(output.textContent).toContain("Second room");
    load[end]();
    await turn();
    expect(output.textContent).toContain("Second room");
  });
});

describe("the header's presses and the downloads", () => {
  let source = A;
  const flash = vi.fn<(message: string) => void>();
  const loadSource = vi.fn<(source: string) => void>();
  const onExportError = vi.fn<(format: string, err: unknown) => void>();
  const writeText = vi.fn(async (_text: string) => {});
  const button = (format?: string) => {
    const b = document.createElement("button");
    if (format) b.dataset.download = format;
    return b;
  };
  const mount = () => {
    const els = {
      formatBtn: button(),
      finishBtn: button(),
      repairBtn: button(),
      finishPanel: document.createElement("div"),
      repairPanel: document.createElement("div"),
      copyLinkBtn: button(),
      savedBtn: button(),
      chatLinks: [],
      downloadBtns: ["dxf", "txt", "glb"].map(button),
    };
    for (const panel of [els.finishPanel, els.repairPanel]) panel.hidden = true;
    const actions = mountActions({
      getSource: () => source,
      loadSource,
      flash,
      onExportError,
      working() {},
      isEditing: () => true,
      is3d: () => false,
      getLevel: () => null,
      getLinkLevel: () => null,
      getShortLinkLevel: () => "",
      showChecksTab() {},
      getThemeOverride: () => "",
      getCleanSvg: () => "<svg/>",
      getScene: () => ({
        source,
        read() {
          net.need();
          return wholeCompile(source).scene as Scene;
        },
      }),
      getCore: () => describes,
      loadCore: async () => describes,
      els,
    } as unknown as Parameters<typeof mountActions>[0]);
    return { els, actions };
  };
  beforeEach(() => {
    source = A;
    for (const fn of [flash, loadSource, onExportError, writeText]) fn.mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  describe.each(["format", "finish", "repair"] as const)("%s", (what) => {
    const press = (source0: string) => {
      source = source0;
      const { els } = mount();
      els[`${what}Btn`].click();
      return els;
    };
    /** What a press that ran did: a new text, or for Repair the list of its changes. */
    const ran = (els: ReturnType<typeof press>) =>
      what === "repair" ? els.repairPanel.textContent!.includes("wardrobe") : loadSource.mock.calls.length === 1;
    const UNTIDY = A.replace("  furniture", "       furniture");

    it("runs once it is in", async () => {
      net.missing = 1;
      const els = press(UNTIDY);
      await vi.waitFor(() => expect(ran(els)).toBe(true));
      expect(net.missing).toBe(0);
      expect(flash.mock.calls.flat()).not.toContain(FAILED);
    });

    it("says when it does not come, and changes nothing", async () => {
      net.missing = Infinity;
      const els = press(UNTIDY);
      await vi.waitFor(() => expect(flash.mock.calls).toEqual([[FAILED]]));
      expect(ran(els)).toBe(false);
    });

    it("does not run on a text typed while it loaded", async () => {
      net.missing = 1;
      const { arrive } = underWay();
      const els = press(UNTIDY);
      await vi.waitFor(() => expect(net.missing).toBe(0));
      source = B;
      arrive();
      await vi.waitFor(() =>
        expect(flash.mock.calls).toEqual([["The plan changed. Press again to use the current plan."]]),
      );
      expect(ran(els)).toBe(false);
    });
  });

  it.each([
    ["dxf", "dxf true"],
    ["txt", "txt true"],
    ["glb", `glb ${A}`],
  ])("a %s download: written once it is in, and its failure told when it does not come", async (format, file) => {
    const { els } = mount();
    const btn = els.downloadBtns.find((b) => b.dataset.download === format)!;
    net.missing = 1;
    btn.click();
    await vi.waitFor(() => expect(net.saved).toEqual([file]));
    expect(onExportError).not.toHaveBeenCalled();
    await turn();
    net.missing = Infinity;
    btn.click();
    await vi.waitFor(() => expect(onExportError.mock.calls).toEqual([[format, OPENING_FAILED]]));
    expect(net.saved).toEqual([file]);
  });

  it("the prompt: copied whole once it is in, and when it does not come the status says why", async () => {
    const { actions } = mount();
    net.missing = 1;
    await actions.copyForLlm();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]![0]).toContain("First room");
    expect(flash.mock.calls).toEqual([["LLM prompt copied"]]);
    flash.mockClear();
    net.missing = Infinity;
    await actions.copyForLlm();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(flash.mock.calls).toEqual([[FAILED]]);
    // The same where the load was under way at the press, so the text was a promise.
    flash.mockClear();
    net.missing = 1;
    const { arrive } = underWay();
    const copied = actions.copyForLlm();
    net.missing = Infinity;
    arrive();
    await copied;
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(flash.mock.calls).toEqual([[FAILED]]);
  });
});

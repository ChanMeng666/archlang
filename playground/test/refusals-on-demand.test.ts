/**
 * Why an opening placed by relation is refused (`src/opening-refusals.ts`) is not in the compiler chunk but in the
 * opening reader's (EMBED-SLIM7). Here the page's forwarders stand in that module's place, as in the build. An
 * opening that stands is drawn without the reader. One that is refused ends the compile with `OPENING_FAILED`, never
 * with a drawing or a diagnostic that lacks something, and gives what `compile()` gives once the reader is in.
 * So do the place a refused `against wall` piece is offered (`src/elements/furniture-beside.ts`) and the soil of a
 * `retaining` wall (`src/elements/soil-band-cuts.ts`).
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("../../src/opening-refusals.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/furniture-beside.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/soil-band-cuts.js", () => import("../src/opening-reader.js"));

import * as core from "../../src/index.js";
import { corpusFiles } from "../../test/helpers/corpus.js";
import { worldFor } from "../../test/helpers/world.js";
import { needsOpenings } from "../src/opening-preflight.js";
import { installOpenings, OPENING_FAILED, withOpeningRetry } from "../src/opening-reader.js";

const WALLS = "walls from rooms exterior 200 partition 100";
const PAIR = `room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000`;
/** An L round a rectangle: the two share two edges. */
const ELL = `room id=a polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)\n  room id=b at (3000,3000) size 3000x3000`;
const TILTED = `${ELL}\n  room id=c polygon (9000,0) (12000,0) (11000,3000) (8000,3000)`;
const plan = (...body: string[]) => `plan "P" {\n  units mm\n  ${body.join("\n  ")}\n}`;

/** A statement refused or chosen by each function of the module, and the code it reports. */
const REFUSED: [called: string, code: string, source: string][] = [
  ["refuseOnRun", "E_OPENING_NIB", plan(PAIR, WALLS, "door between a and b at 500 from start width 800")],
  ["refuseOnRun", "E_OPENING_NO_SHARED_WALL", plan(PAIR, WALLS, "window on a.right width 1200")],
  ["refuseOnRun", "E_OPENING_NO_SHARED_WALL", plan(PAIR, "door between a and b at 1500 from start width 800")],
  ["refusePosition", "E_OPENING_DATUM", plan(PAIR, WALLS, "door between a and b width 800")],
  ["refusePosition", "E_OPENING_DATUM", plan(PAIR, WALLS, "door between a and b at 40% width 800")],
  ["refusePosition", "E_OPENING_DATUM", plan(PAIR, WALLS, "door between a and b at 600 width 800")],
  ["refusePosition", "E_OPENING_DATUM", plan(PAIR, WALLS, "door between a and b at 600 from a.left width 800")],
  [
    "refusePosition",
    "E_OPENING_DATUM",
    plan("axes { x at 0, 9000 }", PAIR, WALLS, "window on a.top at axis 2 width 800"),
  ],
  [
    "refuseAxisLabels",
    "E_OPENING_DATUM",
    plan("axes { x at 0, 2000 }", PAIR, WALLS, "window on a.top at axis.2 + 300 from start width 800"),
  ],
  ["refuseUnseen", "E_UNKNOWN_REF", plan(PAIR, WALLS, "door between a and c at 1500 from start width 800")],
  [
    "pairReadRefusal",
    "E_ROOM_NOT_RECTANGLE",
    plan(PAIR, "room id=c circle at (9000,1500) radius 1000", "door between a and c at 900 from start width 800"),
  ],
  [
    "refuseApart",
    "E_WALL_BETWEEN_NOT_ADJACENT",
    plan(PAIR, "room id=c at (9000,0) size 3000x3000", "door between a and c at 900 from start width 800"),
  ],
  [
    "refuseOverlap",
    "E_ROOMS_OVERLAP",
    plan(ELL.replace("b at (3000,3000)", "b at (2000,2000)"), "door between a and b at 900 from start width 800"),
  ],
  ["refusePick", "E_OPENING_HOST_AMBIGUOUS", plan(ELL, WALLS, "door between a and b at center width 800")],
  ["refusePick", "E_OPENING_DATUM", plan(ELL, WALLS, "door between a and b at 1000 from a.left width 800")],
  // `a` is no rectangle with one line of each name here, so the choices take the place of the datum's own hint.
  ["edgeChoices", "E_ROOM_NOT_RECTANGLE", plan(TILTED, "door between a and b at 1000 from c.left width 800")],
  // The one form this module places as well as refuses: it reports nothing.
  [
    "placeCorner",
    "",
    plan(PAIR, WALLS, "window on a.top at corner a.left width 1200", "window on a.left at corner a.top width 1200"),
  ],
  [
    "cornerOnWall",
    "E_WINDOW_CORNER",
    plan("wall id=w exterior thickness 200 { (0,0) (4000,0) }", "window on w at corner a.left width 800"),
  ],
  [
    "besideRoom",
    "E_FURN_AGAINST",
    plan(PAIR, "wall id=w exterior thickness 200 { (0,0) (7000,0) }", "furniture wc against wall w offset 6000 in a"),
  ],
  // A drawing, not a refusal: without the reader there is none, rather than one with no soil.
  ["bandsOf", "", plan("wall id=w exterior thickness 300 retaining left { (0,0) (4000,0) (4000,3000) }")],
  [
    "bandsOf",
    "",
    plan("wall id=w exterior thickness 300 retaining right { (0,0) (4000,0) arc (4000,3000) radius 2000 }"),
  ],
];

const read = (source: string, world?: core.CompileOptions["world"]) => {
  const opts = world ? { world } : {};
  const { svg, diagnostics } = core.compile(source, opts);
  return JSON.stringify([svg, diagnostics, core.describe(source, opts), core.lint(source, opts)]);
};

// Every function the reader forwards here runs while a plan resolves, before it is drawn.
it("resolves every example without the reader", () => {
  const plans = corpusFiles({ dirs: ["examples"] });
  expect(plans.length).toBeGreaterThan(35);
  for (const name of plans)
    expect(core.resolvePlan(readFileSync(name, "utf8"), { world: worldFor(dirname(name)) }).ir, name).not.toBeNull();
});

it("asks for the reader by the words of a corner window or a retaining wall, and by no other corner", () => {
  expect(needsOpenings(readFileSync("test/fixtures/corner-window/corner-window.arch", "utf8"))).toBe(true);
  expect(needsOpenings("window on a.top at corner\n  a.left width 1200")).toBe(true);
  expect(needsOpenings("wall thickness 300 retaining left {")).toBe(true);
  // A word may stand straight after a number.
  expect(needsOpenings("wall exterior thickness 300retaining left {")).toBe(true);
  expect(needsOpenings("window on a.top width 1200at corner a.left")).toBe(true);
  for (const text of ["furniture sofa corner in a", "let corner = 3\n  door on w1 at corner width 900"])
    expect(needsOpenings(text), text).toBe(false);
});

it("ends with OPENING_FAILED where it needs the reader, and never with a part of the answer", () => {
  for (const [called, code, source] of REFUSED) {
    expect(() => core.compile(source), `${called} ${code}`).toThrow(OPENING_FAILED);
    // The failure is not remembered as an answer.
    expect(() => core.compile(source), `${called} ${code}`).toThrow(OPENING_FAILED);
  }
});

it("gives what compile() gives once the reader is in, through every function it forwards", async () => {
  const real = {
    ...(await vi.importActual<object>("../../src/opening-refusals.js")),
    ...(await vi.importActual<object>("../../src/elements/furniture-beside.js")),
    ...(await vi.importActual<object>("../../src/elements/soil-band-cuts.js")),
  };
  const called = new Set<string>();
  const counted = Object.fromEntries(
    Object.entries(real).map(([name, value]) => [
      name,
      typeof value === "function"
        ? (...args: never[]) => {
            called.add(name);
            return (value as (...a: never[]) => unknown)(...args);
          }
        : value,
    ]),
  );
  const replayed = REFUSED.map(([name, code, source]) => {
    called.clear();
    const { diagnostics } = withOpeningRetry(
      () => core.compile(source),
      () => {
        installOpenings("test", counted as never);
        return core.compile(source);
      },
    );
    expect([...called], source).toContain(name);
    if (code) expect(diagnostics.map((d) => d.code)).toContain(code);
    else expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return read(source);
  });
  vi.doUnmock("../../src/opening-refusals.js");
  vi.doUnmock("../../src/elements/furniture-beside.js");
  vi.doUnmock("../../src/elements/soil-band-cuts.js");
  vi.resetModules();
  const whole = await import("../../src/index.js");
  REFUSED.forEach(([, , source], i) => {
    const { svg, diagnostics } = whole.compile(source);
    expect(JSON.stringify([svg, diagnostics, whole.describe(source), whole.lint(source)]) === replayed[i], source).toBe(
      true,
    );
  });
});

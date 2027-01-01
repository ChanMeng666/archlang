/**
 * Reading which rooms a storey's windows light is counted in evaluator steps (RM9.705, RM9.906). Past the count
 * `describe()`, `lint()`, `taste()` and a brief's check each say it was not read: no room is called dark, and no
 * window is said to serve none.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { compile, describe as describePlan, lint, lintWithCoverage, taste, validateIntent } from "../src/index.js";
import { meteredBuildingLight } from "../src/analyze/storey-light.js";
import { DEFAULT_TOL } from "../src/analyze.js";
import { describeRooms } from "../src/describe/select-rooms.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { resolvePlan } from "../src/resolve-full.js";

/** What each storey's meter has already spent, so that a small plan can meet the real limit. */
const spent = vi.hoisted(() => ({ before: 0, plan: false }));
vi.mock("../src/lint/plan-steps.js", async (original) => {
  const real = await original<typeof import("../src/lint/plan-steps.js")>();
  const drawStorey: typeof real.drawStorey = (plan, used, fn) =>
    real.drawStorey(spent.plan ? { left: 0 } : plan, Math.max(used, spent.before), fn);
  return { ...real, drawStorey };
});
afterEach(() => {
  spent.before = 0;
  spent.plan = false;
});

const PLAN = `plan "P" {
units mm
grid 0
site { hemisphere north }
room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 uses living
room id=s at (6000,0) size 3000x3000 uses bedroom
wall id=n exterior thickness 300 { (0,0) (9000,0) }
window id=w at (1500,0) width 1200 wall n
door glazed_sliding id=d at (4500,0) width 1200 wall n
}`;
const TWO =
  PLAN.replace("site { hemisphere north }\n", "level 0 {\n").replace(/\}$/, "}\nlevel 1 {\n") +
  PLAN.slice(PLAN.indexOf("room id=a"), -1) +
  "}\n}";
const brief = { roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] };
const daylight = /^W_(BEDROOM_NO_WINDOW|HABITABLE_NO_WINDOW|ROOM_NOT_EQUATOR_FACING)$/;
const found = (src: string) => lint(src).filter((d) => daylight.test(d.code!));
const unread = (src: string, family: string) =>
  lintWithCoverage(src)
    .coverage!.families.filter((f) => f.family === family)
    .flatMap((f) => f.skipped ?? [])
    .flatMap((s) => (s.reason === "enclosure-budget" ? (s.roomIds ?? []) : []));

describe("past the step count", () => {
  it("describe() gives no window a room and says why", () => {
    expect(describePlan(PLAN).windows[0]).toMatchObject({ room: "a", facing: "N" });
    expect(describePlan(PLAN).windows[0]).not.toHaveProperty("room_omitted");
    spent.before = MAX_EVAL_STEPS;
    expect(describePlan(PLAN).windows[0]).toMatchObject({ room: null, room_omitted: "budget", facing: "N" });
    const two = describePlan(TWO);
    expect(two.levels!.map((l) => l.windows[0]!.room_omitted)).toEqual(["budget", "budget"]);
    expect(two.windows).toEqual(two.levels![0]!.windows);
  });

  it("a list cut to one room keeps the windows it could not place", () => {
    const one = () => describeRooms(describePlan(PLAN), ["s"]);
    expect(one().windows).toEqual([]);
    spent.before = MAX_EVAL_STEPS;
    expect(one().windows).toMatchObject([{ id: "w", room: null, room_omitted: "budget" }]);
    expect(one().freedom.elements.map((e) => e.id)).toContain("w");
  });

  it("lint() judges no room's daylight and lists the rooms", () => {
    expect(found(PLAN).map((d) => d.code)).toEqual(
      expect.arrayContaining(["W_BEDROOM_NO_WINDOW", "W_ROOM_NOT_EQUATOR_FACING"]),
    );
    expect(unread(PLAN, "daylight")).toEqual([]);
    spent.before = MAX_EVAL_STEPS;
    expect(found(PLAN)).toEqual([]);
    expect([...unread(PLAN, "daylight"), ...unread(PLAN, "rooms")]).toEqual(expect.arrayContaining(["a", "b", "s"]));
    expect(unread(PLAN, "orientation")).toEqual(["a", "b", "s"]);
  });

  it("lint() names the warnings of daylight alone when the plan's total is what ran out", () => {
    const src = TWO.replace("level 0 {", "site { hemisphere north }\nlevel 0 {");
    const stopped = () =>
      lintWithCoverage(src)
        .coverage!.families.flatMap((f) => (f.skipped ?? []).map((s) => ({ ...s, family: f.family })))
        .filter((s) => s.reason === "plan-budget" && s.roomIds)
        .map((s) => `${s.family} ${s.level}: ${s.codes!.join()} ${s.roomIds!.join()}`);
    expect(stopped()).toEqual([]);
    spent.plan = true;
    expect(stopped().sort()).toEqual([
      "daylight 0: W_HABITABLE_NO_WINDOW b",
      "daylight 1: W_HABITABLE_NO_WINDOW b",
      "orientation 0: W_ROOM_NOT_EQUATOR_FACING a,b,s",
      "orientation 1: W_ROOM_NOT_EQUATOR_FACING a,b,s",
      "rooms 0: W_BEDROOM_NO_WINDOW a,s",
      "rooms 1: W_BEDROOM_NO_WINDOW a,s",
    ]);
    expect(found(src)).toEqual([]);
  });

  it("taste() does not judge the two criteria on daylight, and a brief's window is unmeasured", () => {
    const judged = () =>
      taste(PLAN)
        .criteria.filter((c) => c.id === "R7" || c.id === "R12")
        .map((c) => c.reason);
    expect(judged()).toEqual([undefined, undefined]);
    expect(validateIntent(PLAN, brief).ok).toBe(true);
    spent.before = MAX_EVAL_STEPS;
    expect(judged()).toEqual(["taste-budget", "taste-budget"]);
    const check = validateIntent(PLAN, brief);
    expect(check.ok).toBe(false);
    expect(check.violations.map((v) => v.code)).toEqual(["E_INTENT_UNMEASURED"]);
  });

  it("keeps a room lit from the roof, which takes no step", () => {
    const roofed = `plan "P" {
units mm
height 2700
room id=u at (0,0) size 6000x4000 uses bedroom
room id=v at (6000,0) size 2000x4000 uses bedroom
wall id=e exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
window at (7000,0) width 1000 wall e
roof overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500
roof_window at (3000,1000) width 700 length 900
}`;
    const { ir } = resolvePlan(roofed);
    if (!ir) return expect.fail(JSON.stringify(describePlan(roofed).diagnostics));
    const read = () =>
      meteredBuildingLight([ir], DEFAULT_TOL).map((s) => [s.stop, [...s.other.keys()], s.windows.length]);
    expect(read()).toEqual([[undefined, ["u"], 1]]);
    spent.before = MAX_EVAL_STEPS;
    expect(read()).toEqual([["budget", ["u"], 0]]);
    expect(unread(roofed, "rooms")).toEqual(["v"]);
  });
});

describe("a storey of windows past the count by itself", () => {
  // Each pane looks across 100 overlapping floors, all written beside it, each with a far side of 300 corners.
  const far = Array.from({ length: 301 }, (_, i) => `(${6000 - 20 * i},${i % 2 ? 3000 : 2000})`).join(" ");
  const rooms = Array.from({ length: 100 }, (_, i) => `room id=r${i} polygon (0,0) (6000,0) ${far}`);
  const plan = (n: number, head = "") => `plan "P" {
units mm
grid 0
${head}
${rooms.join("\n")}
wall id=n exterior thickness 300 { (0,0) (6000,0) }
${Array.from({ length: n }, () => "window at (3000,0) width 5900 wall n").join("\n")}
}`;

  it("is not read", { timeout: 60_000 }, () => {
    const read = (n: number) => describePlan(plan(n)).windows.map((w) => `${w.room} ${w.room_omitted} ${w.facing}`);
    expect(read(1)).toEqual(["r0 undefined N"]);
    expect(read(180)).toEqual(Array(180).fill("null budget N"));
  });

  it("has no room in the schedule either", { timeout: 60_000 }, () => {
    const cells = (n: number) => {
      const { svg } = compile(plan(n, "schedule openings"));
      const texts = [...svg!.matchAll(/>([^<>]*)<\/text>/g)].map((m) => m[1]!);
      const head = texts.indexOf("ROOM(S)");
      return texts.flatMap((t, i) => (i > head && /^W0*[0-9]+$/.test(t) ? [texts[i + 1]] : [])).slice(0, n);
    };
    expect(cells(1)).toEqual(["r0"]);
    expect(cells(180)).toEqual(Array(180).fill("-"));
  });
});

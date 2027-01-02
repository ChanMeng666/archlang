/** RM9.864: `suggest` tries, sizes and ranks openings by the rules the reader lints with, and never calls an unread place empty. */
import { expect, it } from "vitest";
import { compile, lint, lintWithCoverage, suggestTopology, type SuggestOptions } from "../src/index.js";
import { unjudged } from "../src/suggest.js";
import { call, connect } from "../packages/mcp/test/helpers.js";
import { runArch } from "./helpers/cli.js";

const ACCESS = { profile: "accessibility-advisory" } as const;

function search(source: string, opts: SuggestOptions = {}) {
  let incomplete = false;
  const hints = suggestTopology(source, opts, () => {
    incomplete = true;
  });
  return { hints, incomplete, first: hints[0]?.candidates[0]?.insertText };
}

/** What a reader sees: paste the text, compile, and lint under the same rules. */
function pasted(source: string, text: string, opts: SuggestOptions = {}) {
  const at = source.lastIndexOf("}");
  const edited = `${source.slice(0, at)}\n${text}\n${source.slice(at)}`;
  expect(compile(edited).errors, edited).toEqual([]);
  return lint(edited, opts).map((d) => d.code);
}

const directions = Array.from({ length: 8 }, (_, i) => i);

/** A 5000 × 4000 hall between walls `near` and `far`. A column stands `gap` off `near`'s centreline. Direction
 *  `i` turns and mirrors it. A door swings to one side of its wall's traversal, so a mirrored plan draws the
 *  walls backwards to keep the leaf in the hall, or not, with `outward`. `u` spells a length. */
function hall(i: number, gap: number, u: (mm: number) => string = String, more = "", outward = false) {
  const back = [1, 2, 4, 7].includes(i) !== outward;
  const ends = (y: number) => (back ? [p(5000, y), p(0, y)] : [p(0, y), p(5000, y)]).join(" ");
  const point = (x: number, y: number): [number, number] => {
    const a = i & 1 ? 5000 - x : x;
    const b = i & 2 ? 4000 - y : y;
    return i & 4 ? [b, a] : [a, b];
  };
  const p = (x: number, y: number) => {
    const [a, b] = point(x, y);
    return `(${u(a)},${u(b)})`;
  };
  const box = (x: number, y: number, w: number, h: number) => {
    const [a, b] = [point(x, y), point(x + w, y + h)];
    const size = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])].map(u).join(" x ");
    return `at (${u(Math.min(a[0], b[0]))},${u(Math.min(a[1], b[1]))}) size ${size}`;
  };
  return `plan "P" { ${more}
    wall id=near exterior thickness 200 { ${ends(0)} }
    wall id=far exterior thickness 200 { ${ends(4000)} }
    room id=r ${box(0, 0, 5000, 4000)} uses hall
    column ${box(2250, gap, 500, 500)}
  }`;
}

it.each(directions)("puts the wall the reader's rules pass first, direction %i", (i) => {
  // Equal walls go by id, so `a_wall`, with the column before it, leads under the default rules.
  const source = hall(i, 1050).replaceAll("near", "a_wall");
  const swing = "W_SWING_OBSTRUCTED";
  expect(pasted(source, "door on a_wall at 50% width 900")).not.toContain(swing);
  expect(search(source).first).toBe("door on a_wall at 50% width 900");
  expect(pasted(source, "door on a_wall at 50% width 960", ACCESS)).toContain(swing);
  expect(pasted(source, "door on far at 50% width 960", ACCESS)).not.toContain(swing);
  // Ranked, not withheld: the other wall stays on offer.
  const texts = search(source, ACCESS).hints[0]!.candidates.map((c) => c.insertText);
  expect(texts).toEqual(["door on far at 50% width 960", "door on a_wall at 50% width 960"]);
  // Swinging out of the hall the leaf meets no column, and the order stays.
  const out = hall(i, 1050, String, "", true).replaceAll("near", "a_wall");
  expect(pasted(out, "door on a_wall at 50% width 960", ACCESS)).not.toContain(swing);
  expect(search(out, ACCESS).first).toBe("door on a_wall at 50% width 960");
});

it("turns on the very limit lint does, in whole, decimal and imperial lengths", () => {
  const at = (swingClearanceMm: number): SuggestOptions => ({ ruleset: { swingClearanceMm } });
  const spellings: ((mm: number) => string)[] = [String, (mm) => `${mm / 1000}m`, (mm) => `${mm / 304.8}ft`];
  for (const spell of spellings) {
    const source = hall(0, 1050.5, spell).replaceAll("near", "a_wall");
    let flips = 0;
    let last: string | undefined;
    for (const clearance of [100, 150, 150.4, 150.5, 150.6, 151, 200]) {
      const opts = at(clearance);
      const bad = pasted(source, "door on a_wall at 50% width 900", opts).includes("W_SWING_OBSTRUCTED");
      const { first } = search(source, opts);
      expect(first, String(clearance)).toBe(`door on ${bad ? "far" : "a_wall"} at 50% width 900`);
      if (last !== undefined && last !== first) flips++;
      last = first;
    }
    expect(flips).toBe(1);
  }
});

it("offers a door as wide as the rules ask, to the limit and on the grid", () => {
  const source = (len: number, grid = "") => `plan "P" { ${grid}
    wall id=w exterior thickness 200 { (0,0) (${len},0) }
    room id=r at (0,0) size ${len}x4000 uses hall
  }`;
  const min = (minDoorWidthMm: number): SuggestOptions => ({ ruleset: { minDoorWidthMm } });
  for (const [least, width] of [
    [700, "900"],
    [900, "900"],
    [900.5, "900.5"],
    [914.4, "914.4"],
    [1000, "1000"],
  ] as const) {
    const { first } = search(source(5000), min(least));
    expect(first).toBe(`door on w at 50% width ${width}`);
    expect(pasted(source(5000), first!, min(least))).not.toContain("W_DOOR_CLEARANCE");
  }
  // 920 would snap to 900 on this grid, under the limit again.
  const grid = source(5000, "grid 50");
  expect(pasted(grid, "door on w at 50% width 920", min(920))).toContain("W_DOOR_CLEARANCE");
  expect(search(grid, min(920)).first).toBe("door on w at 50% width 950");
  expect(pasted(grid, "door on w at 50% width 950", min(920))).not.toContain("W_DOOR_CLEARANCE");
  // The clear width through the door counts too: 900 asked, 60 lost to leaf and stop.
  expect(search(source(960), ACCESS).first).toBe("door on w at 50% width 960");
  expect(search(source(959), ACCESS)).toMatchObject({ hints: [], incomplete: false });
  expect(search(source(959)).first).toBe("door on w at 50% width 900");
});

it("reads walls and rooms at the tolerance the rules give", () => {
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,-400) (5000,-400) }
    room id=r at (0,0) size 5000x4000 uses hall
  }`;
  const text = "door on w at 50% width 900";
  for (const tolMm of [200, 399, 400, 401]) {
    const opts = { ruleset: { tolMm } };
    const works = !pasted(source, text, opts).includes("W_NO_ENTRANCE");
    expect(works).toBe(tolMm >= 400);
    expect(search(source, opts).first).toBe(works ? text : undefined);
  }
});

it("says nothing new where no rules are given", () => {
  for (const i of directions) {
    const source = hall(i, 1050);
    const plain = JSON.stringify(search(source));
    for (const opts of [{ profile: "" }, { ruleset: {} }, { profile: undefined, ruleset: undefined }])
      expect(JSON.stringify(search(source, opts))).toBe(plain);
  }
});

it("does not call a refused ruleset an empty answer", () => {
  const source = hall(0, 1050);
  for (const opts of [{ profile: "acessibility" }, { ruleset: { tolMm: Number.NaN } }]) {
    expect(lint(source, opts).map((d) => d.severity)).toEqual(["error"]);
    expect(search(source, opts)).toMatchObject({ hints: [], incomplete: true });
  }
});

it("does not call a plan too large to draw one with no place for a door", async () => {
  const source = hall(0, 1050, String, `paper A3 landscape\n notes "${"y".repeat(20_000)}"\n`);
  expect(
    compile(source)
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code),
  ).toEqual(["E_DRAWING_LIMIT"]);
  expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  expect(search(source)).toMatchObject({ hints: [], incomplete: true });
  const run = await runArch(["suggest", "-"], { input: source });
  expect(run.stdout).toBe("");
  expect(run.stderr).toContain("search incomplete");
});

it("takes lint's silence for a cure only where lint judged the room", () => {
  const source = hall(0, 1050);
  const ran = lintWithCoverage(source).coverage!;
  const codes = ["W_ROOM_UNREACHABLE", "W_BEDROOM_NO_WINDOW", "W_NO_ENTRANCE", "W_BATH_VIA_BEDROOM"] as const;
  const held = (family: "reachability" | "rooms", skip: object, level?: number) => {
    const skipped = [{ why: "", ...skip }] as NonNullable<(typeof ran.families)[number]["skipped"]>;
    const coverage = { ...ran, families: [{ family, status: "partial" as const, skipped }] };
    return codes.filter((c) => unjudged(coverage, c, "a", level));
  };
  expect(codes.filter((c) => unjudged(ran, c, "a") || unjudged(null, c, "a"))).toEqual([]);
  expect(held("reachability", { reason: "open-run-budget" })).toEqual(["W_ROOM_UNREACHABLE", "W_BATH_VIA_BEDROOM"]);
  expect(held("reachability", { reason: "plan-budget", codes: ["W_NO_ENTRANCE"] })).toEqual(["W_NO_ENTRANCE"]);
  expect(held("reachability", { reason: "open-run-budget", levels: [2] }, 1)).toEqual([]);
  expect(held("reachability", { reason: "open-run-budget", levels: [2] }, 2)).toHaveLength(2);
  const window = { reason: "enclosure-budget", roomIds: ["a"] };
  expect(held("rooms", window)).toEqual(["W_BEDROOM_NO_WINDOW"]);
  expect(held("rooms", { ...window, roomIds: ["b"] })).toEqual([]);
  expect(held("rooms", { ...window, level: 1 }, 2)).toEqual([]);
  expect(held("reachability", { reason: "no-uses", roomIds: ["a"] })).toEqual([]);
});

it("gives the same answer from the library, the CLI and MCP, and refuses an unknown profile in both", async () => {
  const source = hall(0, 1050).replaceAll("near", "a_wall");
  const { hints, first } = search(source, ACCESS);
  expect(first).toContain("on far");
  const cli = await runArch(["suggest", "-", "--json", "--profile", ACCESS.profile], { input: source });
  expect(JSON.parse(cli.stdout)).toEqual({ ok: true, suggestions: hints });
  const typo = await runArch(["suggest", "-", "--json", "--profile", "accessibility-advisry"], { input: source });
  expect(typo.status).toBe(3);
  expect(typo.stdout + typo.stderr).toContain(ACCESS.profile);
  const client = await connect();
  try {
    expect((await call(client, "suggest", { source, ...ACCESS })).suggestions).toEqual(hints);
    expect((await call(client, "suggest", { source })).suggestions).toEqual(search(source).hints);
    expect(await call(client, "suggest", { source, profile: "nope" })).toMatchObject({
      ok: false,
      error_kind: "arguments",
      suggestions: [],
    });
  } finally {
    await client.close();
  }
});

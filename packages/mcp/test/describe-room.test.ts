/**
 * The MCP `describe` tool narrowed by `room`, `level` and `select` (card AF33): the CLI's selection,
 * every value the whole reply's own, and `scope` saying what was left out and how to get it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DESCRIBE_FACTS, describe as describePlan, diagnosticToJson } from "@chanmeng666/archlang";
import { beforeAll, describe, expect, it } from "vitest";
import { runArch } from "../../../test/helpers/cli.js";
import { sha256Hex } from "../src/tools.js";
import { call, codes, connect, TWO_ROOMS, TWO_STOREY } from "./helpers.js";
import { inToolWords } from "./tool-words.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../examples");
const example = (name: string) => readFileSync(resolve(EXAMPLES, `${name}.arch`), "utf8");

type Row = Record<string, unknown> & { id: string };
type Reply = Record<string, any>;

let client: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  client = await connect();
});
const ask = (args: Record<string, unknown>): Promise<Reply> => call(client, "describe", args);
const askText = async (args: Record<string, unknown>): Promise<string> =>
  ((await client.callTool({ name: "describe", arguments: args })) as { content: Array<{ text: string }> }).content[0]!
    .text;

/** What `archlang describe <args> --json` prints, without the two things only the MCP reply has. */
const cli = async (source: string, ...args: string[]): Promise<Reply> => {
  const r = await runArch(["describe", "-", ...args, "--json"], { input: source });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout);
};
/** An MCP reply less what it adds to the CLI's: the hash, `scope`, and the storey it names unasked. */
const bare = ({ source_hash: _h, scope: _s, selected_level: _l, ...rest }: Reply): Reply => rest;
const cliBare = ({ levels: _v, selected_level: _l, ...rest }: Reply): Reply => rest;

/** A bath whose pinned label prints over the WC, beside a bedroom whose bed stands before the door between. */
const TWO_FAULTS = `plan "Two faults" {
  units mm
  paper A4 landscape
  scale 1:100
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (3000,0) (3000,4000) }
  room id=bath at (0,0) size 3000x4000 label "Bathroom" at (1000,1650) uses bath
  room id=bed at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
  door id=front at (1500,4000) width 900 wall shell
  door id=inner at (3000,2000) width 900 wall mid hinge left swing in
  window at (4500,0) width 1200 wall shell
  furniture wc at (1000,1300) size 400x700 in bath
  furniture bed at (3300,300) size 1500x2000 in bed
}
`;

/** `bath` on both storeys; `attic` only above; one chair no room claims. */
const REPEATED = `plan "Repeated" {
  level 1 {
    room id=hall at (0,0) size 4000x3000
    room id=bath at (4000,0) size 2000x3000
    furniture chair at (500,500) size 500x500
  }
  level 2 {
    room id=bath at (0,0) size 3000x3000
    room id=attic at (3000,0) size 3000x3000
  }
}
`;

describe("describe without `room`, `level` or `select`", () => {
  it("answers the same bytes as before, on every example", async () => {
    for (const file of readdirSync(EXAMPLES).filter((f) => f.endsWith(".arch"))) {
      const source = readFileSync(resolve(EXAMPLES, file), "utf8");
      const s = describePlan(source, { captionAreaBasis: true });
      const diagnostics = s.diagnostics.map((d) => diagnosticToJson(source, d));
      const { ok, ...facts } = s;
      const before = { ok, ...(ok ? {} : { error_kind: "source" }), ...facts, diagnostics };
      expect(await askText({ source }), file).toBe(
        JSON.stringify(inToolWords({ ...before, source_hash: await sha256Hex(source) })),
      );
    }
  }, 60_000);
});

describe("describe with `room`", () => {
  it("selects what the CLI's --room, --level and --select select, value for value", async () => {
    for (const name of ["studio", "townhouse"]) {
      const source = example(name);
      const whole = await ask({ source });
      const id = (whole.rooms as Row[])[0]!.id;
      expect(bare(await ask({ source, room: id })), name).toEqual(cliBare(await cli(source, "--room", id)));
    }
    const source = example("townhouse");
    const upper = (await ask({ source })).levels[1] as Reply;
    const ids = `${upper.rooms[0].id}, ${upper.rooms[1].id}`;
    const got = await ask({ source, room: ids, level: upper.level });
    expect(bare(got)).toEqual(cliBare(await cli(source, "--room", ids, "--level", String(upper.level))));
    // Each row kept is the whole reply's own row: same units, same values, same missing fields.
    expect(got.rooms).toEqual(upper.rooms.slice(0, 2));
    expect(got.units).toBe("mm");
    const some = "totals,rooms,access";
    const args = ["--room", ids, "--level", String(upper.level), "--select", some];
    expect(bare(await ask({ source, room: ids, level: upper.level, select: some }))).toEqual(
      cliBare(await cli(source, ...args)),
    );
    // `select` alone is the CLI's reply too: it cuts no row, so neither marks it `filtered`.
    expect(bare(await ask({ source, select: "levels,totals" }))).toEqual(
      await cli(source, "--select", "levels,totals"),
    );
  }, 60_000);

  it("counts what it left out, and the whole call returns exactly that many more", async () => {
    const source = example("townhouse");
    const whole = await ask({ source });
    const one = await ask({ source, room: whole.rooms[0].id });
    for (const list of ["rooms", "doors", "windows", "openings", "furniture"])
      expect(one.scope.omitted[list], list).toBe(whole[list].length - one[list].length);
    expect(one.scope.omitted.levels).toBe(whole.levels.length - 1);
    expect(one).not.toHaveProperty("levels");
    // Every field given is counted in `omitted`, named as cut, or named as whole.
    const markers = ["filtered", "selected_rooms", "selected_level", "scope", "source_hash"];
    const envelope = ["ok", "plan", "units", "diagnostics"];
    const { omitted, narrowed, not_narrowed } = one.scope;
    const top = (not_narrowed as string[]).filter((k) => !k.includes("."));
    const counted = Object.keys(omitted).filter((k) => k !== "levels");
    expect(new Set([...counted, ...narrowed, ...top, ...markers, ...envelope])).toEqual(new Set(Object.keys(one)));
    // What is named as whole is the whole reply's, inside a cut block too.
    const at = (o: Reply, path: string) => path.split(".").reduce((v: any, k) => v[k], o);
    for (const path of not_narrowed) expect(at(one, path), path).toEqual(at(whole, path));
    expect(not_narrowed).toEqual(expect.arrayContaining(["totals", "access.hasEntrance", "circulation.cellSizeMm"]));
    expect(not_narrowed).not.toContain("access.entrances");
  });

  it("names the parts of a cut block that stay the storey's: blocked rooms, derived walls", async () => {
    // A room with no door is unmeasured, and `walls from rooms` counts its walls in `freedom`.
    const source = `plan "D" {
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  walls from rooms exterior 200 partition 100
  door id=front on s at 1500 width 900
}
`;
    const whole = await ask({ source });
    const one = await ask({ source, room: "a" });
    expect(whole.circulation.unmeasured.map((r: Reply) => r.roomId)).toContain("b");
    expect(one.circulation.unmeasured).toEqual(whole.circulation.unmeasured);
    expect(one.freedom.walls).toEqual(whole.freedom.walls);
    expect(one.freedom.walls.derived).toBeGreaterThan(0);
    expect(one.scope.not_narrowed).toEqual(expect.arrayContaining(["circulation.unmeasured", "freedom.walls"]));
  });

  it("keeps a window whose room was not read, and does not count it as in no room", async () => {
    // 100 overlapping floors, each with a far side of 300 corners, past the step limit of the reading.
    const far = Array.from({ length: 301 }, (_, i) => `(${6000 - 20 * i},${i % 2 ? 3000 : 2000})`).join(" ");
    const source = `plan "D" {
  grid 0
  ${Array.from({ length: 100 }, (_, i) => `room id=r${i} polygon (0,0) (6000,0) ${far}`).join("\n  ")}
  wall id=n exterior thickness 300 { (0,0) (6000,0) }
  ${Array.from({ length: 180 }, () => "window at (3000,0) width 5900 wall n").join("\n  ")}
}
`;
    const one = await ask({ source, room: "r1", select: "windows" });
    expect(one.windows).toHaveLength(180);
    expect(one.windows[0]).toMatchObject({ room: null, room_omitted: "budget" });
    expect(one.scope.omitted.windows).toBe(0);
    expect(one.scope).not.toHaveProperty("in_no_room");
  }, 60_000);

  it("does not lose a piece no room claims in silence", async () => {
    const hall = await ask({ source: REPEATED, room: "hall" });
    expect(hall.furniture).toEqual([]);
    expect(hall.scope.omitted.furniture).toBe(1);
    expect(hall.scope.in_no_room).toEqual({ windows: 0, furniture: 1 });
    expect((await ask({ source: TWO_FAULTS, room: "bed" })).scope).not.toHaveProperty("in_no_room");
  });

  it("keeps every diagnostic, the neighbour's and an unattributed one too", async () => {
    // The door misses every wall, and the rooms that overlap are the two not asked for.
    const source = `plan "Faults" {
  wall exterior thickness 200 { (0,0) (9000,0) (9000,3000) (0,3000) close }
  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3500x3000
  room id=c at (6000,0) size 3000x3000
  door at (1500,1500) width 900
}
`;
    const whole = await ask({ source });
    expect(codes(whole)).toEqual(expect.arrayContaining(["W_DOOR_OFF_WALL", "W_ROOM_OVERLAP"]));
    const one = await ask({ source, room: "a" });
    expect(one.diagnostics).toEqual(whole.diagnostics);
    expect(one.scope.omitted.diagnostics).toBe(0);
    // Truly nothing found reads differently from nothing looked for: `unchecked` still names lint.
    const clean = await ask({ source: TWO_ROOMS, room: "a" });
    expect([clean.diagnostics, clean.scope.omitted.diagnostics, clean.scope.unchecked]).toEqual([[], 0, ["lint"]]);
  });

  it("sends the reader to lint for a printed label and a blocked doorway, which describe does not check", async () => {
    const linted = await call(client, "lint", { source: TWO_FAULTS });
    expect(codes(linted)).toEqual(expect.arrayContaining(["W_ANNOTATION_OVERLAP", "W_DOORWAY_BLOCKED"]));
    for (const room of ["bath", "bed"]) {
      const one = await ask({ source: TWO_FAULTS, room });
      expect(codes(one)).toEqual([]);
      expect(one.scope.unchecked).toEqual(["lint"]);
      expect(one.scope.more).toMatch(
        /`describe` does not run `lint`, which checks clearances, blocked doorways and printed text/,
      );
      // The shared doorway is read from either side.
      expect(one.doors.map((d: Row) => d.id)).toContain("inner");
    }
  });

  it("tells a wrong storey from an unknown id, and names a repeated id's other storeys", async () => {
    const low = await ask({ source: REPEATED, room: "bath" });
    expect(low).toMatchObject({ selected_level: 1, scope: { also_on_levels: { bath: [2] } } });
    expect(low.rooms[0].area_m2).toBe(6);
    const high = await ask({ source: REPEATED, room: "bath", level: 2 });
    expect(high).toMatchObject({ selected_level: 2, scope: { also_on_levels: { bath: [1] } } });
    expect(high.rooms[0].area_m2).toBe(9);
    expect((await ask({ source: REPEATED, room: "hall" })).scope).not.toHaveProperty("also_on_levels");

    const refusal = async (args: Record<string, unknown>) => {
      const out = await ask({ source: REPEATED, ...args });
      expect(out).toMatchObject({ ok: false, error_kind: "arguments", diagnostics: [] });
      expect(out).not.toHaveProperty("rooms");
      return out.error as string;
    };
    expect(await refusal({ room: "attic" })).toBe('no room "attic" on level 1; it is on level 2: pass `level`');
    expect(await refusal({ room: "hall,nope" })).toBe(
      'no room "nope" on level 1 or any other level (it has 2: hall, bath)',
    );
    expect(await refusal({ room: "bath", level: 7 })).toBe("no level 7 in this plan (it has 1, 2)");
    expect(await refusal({ room: " , " })).toContain("names no room");
    expect((await ask({ source: TWO_ROOMS, level: 1 })).error).toContain("no `level` blocks");
    expect((await ask({ source: TWO_ROOMS, room: "zz" })).error).toBe('no room "zz" in this plan (it has 2: a, b)');
  });

  it("an error stays short whatever was asked and however many rooms there are", async () => {
    const rooms = Array.from({ length: 60 }, (_, i) => `room id=r${i} at (${i * 3000},0) size 3000x3000`).join("\n");
    const out = await ask({ source: `plan "Many" {\n${rooms}\n}`, room: "x".repeat(5000) });
    expect(out.error).toContain("(+40 more)");
    expect(out.error.length).toBeLessThan(600);
  });

  it("an adjacency row cut by the work budget still says so", async () => {
    // As test/describe-adjacency-work.test.ts: the fifth storey runs out of the plan's total.
    const storeys = [1, 2, 3, 4, 5, 6].map(
      (n) => `  level ${n} { for i in 0..91 { room circle at (0,0) radius 3000 } }`,
    );
    const source = `plan "Tower" {\n${storeys.join("\n")}\n}`;
    const top = (await ask({ source, level: 6 })).rooms as Row[];
    const one = await ask({ source, level: 6, room: top[0]!.id });
    expect(one.rooms).toEqual([top[0]]);
    expect(one.rooms[0].adjacent_omitted).toBe("plan-budget");
  }, 30_000);

  it("a plan that does not resolve reports its errors, not an unknown room", async () => {
    const source = 'plan "Bad" { room at (0,0) size 0x0 }';
    expect(await askText({ source, room: "a" })).toBe(await askText({ source }));
  });
});

describe("describe with `select`", () => {
  it("names the fields it left out and the ones this plan does not have", async () => {
    const whole = await ask({ source: TWO_ROOMS });
    const out = await ask({ source: TWO_ROOMS, select: "rooms, zones" });
    expect(out.rooms).toEqual(whole.rooms);
    expect(out).toMatchObject({ ok: true, plan: "Two", units: "mm", diagnostics: [] });
    expect(out.scope.absent).toEqual(["zones"]);
    const { not_selected } = out.scope;
    expect(new Set([...not_selected, ...Object.keys(out)])).toEqual(new Set([...Object.keys(whole), "scope"]));
    expect(out.scope.more).toContain("without `select` returns the rest");
    expect(out.scope).not.toHaveProperty("not_narrowed");
  });

  it("says which storey its fields are, and gives every storey when asked for `levels`", async () => {
    const low = await ask({ source: REPEATED, select: "rooms" });
    expect(low).toMatchObject({ selected_level: 1, scope: { omitted: { levels: 1 } } });
    const all = await ask({ source: REPEATED, select: "levels" });
    expect(all.levels).toEqual((await ask({ source: REPEATED })).levels);
    expect(all).not.toHaveProperty("selected_level");
    expect(all.scope.omitted).toEqual({ diagnostics: 0 });
  });

  it("keeps a diagnostic whatever was selected, and a plan's errors whole", async () => {
    const off = `plan "Off" {
  wall exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
  room id=a at (0,0) size 3000x3000
  door at (1500,1500) width 900
}`;
    const whole = await ask({ source: off });
    expect(whole.diagnostics.length).toBeGreaterThan(0);
    expect((await ask({ source: off, select: "totals" })).diagnostics).toEqual(whole.diagnostics);
    const bad = 'plan "Bad" { room at (0,0) size 0x0 }';
    expect(await askText({ source: bad, select: "totals" })).toBe(await askText({ source: bad }));
  });

  it("refuses an unknown field with every real name, an extra fact, `levels` beside `room`, and an empty list", async () => {
    const refusal = async (args: Record<string, unknown>) => {
      const out = await ask({ source: REPEATED, ...args });
      expect(out).toMatchObject({ ok: false, error_kind: "arguments", diagnostics: [] });
      return out.error as string;
    };
    const unknown = await refusal({ select: "romes" });
    expect(unknown).toContain('unknown field "romes" (did you mean "rooms"?)');
    // `stairs` is the nearest name, and an extra fact this tool refuses: no hint sends the reader there.
    const nearFact = await refusal({ select: "stair" });
    expect(nearFact).toContain('unknown field "stair" (available: ');
    expect(nearFact).not.toContain("did you mean");
    const real = /available: (.*)\)$/.exec(unknown)![1]!.split(", ");
    for (const k of Object.keys(await ask({ source: REPEATED })).filter((k) => k !== "source_hash"))
      expect(real).toContain(k);
    for (const fact of DESCRIBE_FACTS) {
      expect(real).not.toContain(fact);
      expect(await refusal({ select: fact })).toContain("this tool does not compute");
    }
    // `sources` is asked for by an option of its own, which the sentence names.
    expect(real).not.toContain("sources");
    const sources = await refusal({ select: "rooms,sources" });
    expect(sources).toContain("this tool does not compute");
    expect(sources).toContain("the command line's `describe` does");
    expect(await refusal({ select: "source" })).not.toContain("did you mean");
    expect(await refusal({ select: "levels", room: "hall" })).toContain("leave out `room` and `level`");
    for (const select of ["", " , "]) expect(await refusal({ select })).toContain("names no field");
  });
});

describe("describe with `level` alone", () => {
  it("gives that storey at the top level, and counts the others", async () => {
    const two = await ask({ source: TWO_STOREY, level: 2 });
    expect(bare(two)).toEqual(cliBare(await cli(TWO_STOREY, "--level", "2")));
    expect(two).toMatchObject({ filtered: true, selected_level: 2, scope: { omitted: { levels: 1, diagnostics: 0 } } });
    expect(two).not.toHaveProperty("selected_rooms");
  });

  it("gives no storey the lowest one's zones, instances or roof windows", async () => {
    const source = `plan "Z" {
  component unit() { room id=main at (0,0) size 3000x3000 }
  level 1 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    zone core "Core" { room id=a at (0,0) size 8000x6000 }
    place unit() as west at (12000,0)
    roof overhang 600 ridge x pitch 30
    roof_window id=rw at (2000,1500) width 780 length 1180
  }
  level 2 { room id=b at (0,0) size 4000x3000 }
}
`;
    const one = await ask({ source, level: 1 });
    const two = await ask({ source, level: 2, room: "b" });
    for (const key of ["zones", "instances", "roof_windows"]) {
      expect(one, key).toHaveProperty(key);
      expect(two, key).not.toHaveProperty(key);
      expect(two.scope.not_narrowed).not.toContain(key);
    }
  });
});

describe("the bytes of a whole task", () => {
  it("one room and its lint cost fewer reply bytes than the whole plan and its lint, in as many calls", async () => {
    const source = example("townhouse");
    const size = async (calls: [string, Record<string, unknown>][]) => {
      let n = 0;
      for (const [name, args] of calls) {
        const r = (await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }> };
        n += Buffer.byteLength(r.content[0]!.text, "utf8");
      }
      return n;
    };
    const id = (await ask({ source })).rooms[0].id;
    const whole = await size([
      ["describe", { source }],
      ["lint", { source }],
    ]);
    const narrow = await size([
      ["describe", { source, room: id }],
      ["lint", { source }],
    ]);
    expect(narrow).toBeLessThan(whole / 2);
  });
});

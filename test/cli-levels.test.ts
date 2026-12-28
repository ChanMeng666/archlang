/** v1.21 CLI — compile writes one file per storey; v1.21 CLI — describe --level is a display filter; v1.21 CLI — the level-free path is unchanged. */

import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { PER_STOREY_OPTIONAL_KEYS } from "../src/index.js";
import { dxfEntities, dxfStructureProblems } from "./helpers/dxf.js";
import { runArch } from "./helpers/cli.js";

/**
 * The multi-storey CLI surface.
 *
 * A plan with `level` blocks is a drawing SET, so `compile` writes one file per storey
 * (`<stem>.L<level>.<ext>`) and reports `outputs[]`. The properties pinned here:
 *
 *  - the per-level file naming, and that `-o` chooses where the set lands;
 *  - `--level <n>` narrows the render to one storey (and is the only way `-o -` can mean
 *    anything on a multi-storey plan — otherwise it is a usage error, exit 3);
 *  - an unknown `--level`, and `--level` on a single-storey plan, are usage errors (exit
 *    3) with a message that names the levels the plan actually has;
 *  - `describe --level` is a DISPLAY filter: it never changes `ok` or the exit code.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

const HOUSE = readFileSync("examples/two-storey.arch", "utf8");
const STUDIO = "examples/studio.arch";

/** A scratch dir + a copy of the two-storey example inside it. */
function scratch(): { dir: string; plan: string } {
  const dir = mkdtempSync(join(tmpdir(), "archlang-levels-"));
  const plan = join(dir, "house.arch");
  writeFileSync(plan, HOUSE, "utf8");
  return { dir, plan };
}

suite("v1.21 CLI — compile writes one file per storey", () => {
  it.each(["pdf", "png"])("attributes %s warnings to just the affected storeys", async (format) => {
    const room = (label: string) => `room at (0,0) size 4000x3000 label "${label}"`;
    const plan = (upper: string) => `plan "P" { paper A4 level 7 { ${room(upper)} } level 2 { ${room("🦉")} } }`;
    const args = ["compile", "-", "-f", format, "-w", "160", "--json=brief"];
    const warnings = async (input: string, ...flags: string[]) => {
      const r = await run([...args, ...flags], input);
      expect(r.status).toBe(0);
      expect(r.stderr).toBe("");
      return JSON.parse(r.stdout).diagnostics;
    };
    const glyph = { code: "W_GLYPH_UNSUPPORTED" };
    expect(await warnings(plan("A"))).toMatchObject([{ ...glyph, level: 2 }]);
    expect(await warnings(plan("🦉"))).toMatchObject([
      { ...glyph, level: 2 },
      { ...glyph, level: 7 },
    ]);
    expect(await warnings(plan("A"), "--level", "7")).toEqual([]);
    expect(await warnings(plan("🦉"), "--level", "7")).toMatchObject([{ ...glyph, level: 7 }]);
    const single = await warnings(`plan "P" { paper A4 ${room("🦉")} }`);
    expect(single).toMatchObject([glyph]);
    expect(single[0]).not.toHaveProperty("level");
  });

  it.each([1, 2])("replays the PNG size hint across both pages with the tall page at level %i", async (tall) => {
    const level = (n: number) => `level ${n} { room at (0,0) size 1000x${n === tall ? 300000 : 1000} }`;
    const input = `plan "P" { paper A4 scale 1:10 ${level(1)} ${level(2)} }`;
    const args = ["compile", "-", "-f", "png", "--json=brief"];
    const hint = async (...flags: string[]) => {
      const bad = await run([...args, "--width", "50000", ...flags], input);
      expect(bad.status).toBe(3);
      expect(bad.stderr).toBe("");
      const reply = JSON.parse(bad.stdout);
      expect(reply.error_kind).toBe("arguments");
      return /`(--width \d+(?: --scale 1)?)`/.exec(reply.error)![1]!.split(" ");
    };
    const advice = await hint(...(tall === 1 ? ["--scale", "2"] : []));
    if (tall === 1) expect(advice.slice(2)).toEqual(["--scale", "1"]);
    // Bound the replay even on a regression. The grown sheet is 2970 × 300342 mm.
    const width = Number(advice[1]);
    expect(width).toBeGreaterThan(0);
    expect(width * Math.ceil((width * 300342) / 2970)).toBeLessThan(5_000_000);
    const good = await run([...args, ...advice], input);
    expect(good.status).toBe(0);
    expect(good.stderr).toBe("");
    expect(JSON.parse(good.stdout).pages).toMatchObject([{ level: 1 }, { level: 2 }]);
    const selected = await hint("--level", String(3 - tall));
    expect(Number(selected[1])).toBeGreaterThan(width);
  });

  it("keeps a very wide second page at least one pixel high, or recommends separate exports", async () => {
    const plan = (height: number, width: number) => `plan "P" { paper A4 scale 1:10
      level 1 { room at (0,0) size 1000x${height} }
      level 2 { room at (0,0) size ${width}x1000 }
    }`;
    const args = ["compile", "-", "-f", "png", "--json=brief", "-w"];
    const input = plan(30000, 2300000);
    const failure = await run([...args, "50000"], input);
    expect(failure.status).toBe(3);
    const width = /--width (\d+)/.exec(JSON.parse(failure.stdout).error)![1]!;
    expect(Number(width)).toBeLessThan(700); // keep the replay below 5 MP
    const good = await run([...args, width], input);
    expect(good.status).toBe(0);
    expect(good.stderr).toBe("");
    expect(JSON.parse(good.stdout).pages).toHaveLength(2);

    const apart = await run([...args, "50000"], plan(3000000, 15000000));
    expect(apart.status).toBe(3);
    expect(apart.stderr).toBe("");
    expect(JSON.parse(apart.stdout).error).toContain("--level");
  });

  // `-o` is load-bearing here, not decoration: `--json` with no `-o` names no output
  // file and so writes nothing at all (see `test/cli.test.ts`'s side-effect contract).
  // The fan-out this case is about only happens when a target was asked for.
  it("writes <stem>.L<level>.<ext> and reports outputs[] + pages[]", async () => {
    const { dir, plan } = scratch();
    const r = await run(["compile", plan, "-o", join(dir, "house.svg"), "--json"]);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(true);
    expect(out.outputs).toHaveLength(2);
    expect(out.outputs.map((p: string) => p.replace(/^.*[\\/]/, ""))).toEqual(["house.L1.svg", "house.L2.svg"]);
    expect(out.pages.map((p: { level: number; name: string }) => [p.level, p.name])).toEqual([
      [1, "Ground floor"],
      [2, "First floor"],
    ]);
    // There is no single `output` for a set — inventing one would be a lie.
    expect(out.output).toBeUndefined();
    // The whole-plan summary rides along, and its `levels[]` mirrors the pages.
    expect(out.summary.levels.map((l: { level: number }) => l.level)).toEqual([1, 2]);

    const written = readdirSync(dir).sort();
    expect(written).toEqual(["house.L1.svg", "house.L2.svg", "house.arch"]);
    for (const f of ["house.L1.svg", "house.L2.svg"]) {
      expect(readFileSync(join(dir, f), "utf8")).toMatch(/^<svg /);
    }
    // Each page is stamped with its own storey in the title block.
    expect(readFileSync(join(dir, "house.L1.svg"), "utf8")).toContain("1 — Ground floor");
    expect(readFileSync(join(dir, "house.L2.svg"), "utf8")).toContain("2 — First floor");
  });

  it("`-o <file>` decides where the set lands (the level suffix is inserted)", async () => {
    const { dir, plan } = scratch();
    const r = await run(["compile", plan, "-o", join(dir, "sheets/../set.dxf"), "-f", "dxf", "--json"]);
    expect(r.status).toBe(0);
    expect(readdirSync(dir).sort()).toEqual(["house.arch", "set.L1.dxf", "set.L2.dxf"]);
  });

  it("`--level <n>` renders that storey alone, to the plain -o target", async () => {
    const { dir, plan } = scratch();
    const r = await run(["compile", plan, "--level", "2", "-o", join(dir, "upper.svg"), "--json"]);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.output).toMatch(/upper\.svg$/);
    expect(out.outputs).toBeUndefined();
    expect(readFileSync(join(dir, "upper.svg"), "utf8")).toContain("2 — First floor");
  });

  it("`-o -` is a usage error on a multi-storey plan, but streams with --level", async () => {
    const { plan } = scratch();
    const bad = await run(["compile", plan, "-o", "-"]);
    expect(bad.status).toBe(3);
    expect(bad.stderr).toMatch(/2 levels \(1, 2\)/);
    expect(bad.stderr).toMatch(/--level/);
    expect(bad.stdout).toBe("");

    const ok = await run(["compile", plan, "--level", "1", "-o", "-"]);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toMatch(/^<svg /);
    expect(ok.stdout).toContain("1 — Ground floor");
  });

  it("an unknown --level, or --level on a single-storey plan, exits 3 with the real levels", async () => {
    const { plan } = scratch();
    const unknown = await run(["compile", plan, "--level", "9"]);
    expect(unknown.status).toBe(3);
    expect(unknown.stderr).toMatch(/unknown --level 9 \(plan has 1, 2\)/);

    const single = await run(["compile", STUDIO, "--level", "1"]);
    expect(single.status).toBe(3);
    expect(single.stderr).toMatch(/no `level` blocks/);
  });

  it("preview defaults to the lowest storey and honours --level", async () => {
    const { plan } = scratch();
    const first = await run(["preview", plan, "--ascii"]);
    expect(first.status).toBe(0);
    const upper = await run(["preview", plan, "--ascii", "--level", "2"]);
    expect(upper.status).toBe(0);
    expect(upper.stdout).not.toBe(first.stdout);
    const bad = await run(["preview", plan, "--ascii", "--level", "7"]);
    expect(bad.status).toBe(3);
  });
});

suite("v1.21 CLI — describe --level is a display filter", () => {
  it("reports the named storey's facts as the top-level ones, marked filtered", async () => {
    const { plan } = scratch();
    const r = await run(["describe", plan, "--level", "2", "--json"]);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.filtered).toBe(true);
    expect(out.selected_level).toBe(2);
    expect(out.rooms.map((x: { id: string }) => x.id)).toEqual(["landing", "bath", "bed1", "bed2"]);
    expect(out.levels.map((l: { level: number }) => l.level)).toEqual([2]);
    // The envelope is untouched by the narrowing.
    expect(out.ok).toBe(true);
    expect(out.plan).toBe("Two-storey house");
  });

  it("never changes ok/exit: a plan broken on level 2 still fails when read at level 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-levels-"));
    const plan = join(dir, "broken.arch");
    writeFileSync(
      plan,
      `plan "B" {
  level 1 { wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close } room id=r at (0,0) size 4000x3000 }
  level 2 { room id=r at (0,0) size 0x3000 }
}`,
      "utf8",
    );
    const r = await run(["describe", plan, "--level", "1", "--json"]);
    expect(r.status).toBe(2);
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(false);
    expect(
      out.diagnostics.some((d: { code: string; level?: number }) => d.code === "E_ROOM_SIZE" && d.level === 2),
    ).toBe(true);
  });

  it("`--select levels` and `--room` compose with it", async () => {
    const { plan } = scratch();
    const sel = JSON.parse((await run(["describe", plan, "--select", "levels", "--json"])).stdout);
    expect(sel.levels).toHaveLength(2);
    expect(sel.rooms).toBeUndefined();

    const both = JSON.parse((await run(["describe", plan, "--level", "2", "--room", "bath", "--json"])).stdout);
    expect(both.rooms.map((x: { id: string }) => x.id)).toEqual(["bath"]);
    expect(both.selected_level).toBe(2);
    expect(both.selected_rooms).toEqual(["bath"]);
    // A room that exists only on the OTHER storey is a usage error, not an empty result.
    expect((await run(["describe", plan, "--level", "2", "--room", "kitchen"])).status).toBe(3);
  });

  /**
   * The narrowing SPREADS one storey's facts over the whole-plan ones, so an optional key
   * that storey does not have must be DELETED — otherwise the previous spread's value
   * stands and the narrowed read reports another floor's facts under its own name. The
   * list is `PER_STOREY_OPTIONAL_KEYS`, and this drives it rather than naming keys, so a
   * third one added there is checked here for free.
   */
  it("a per-storey key absent from the selected storey is DROPPED, not inherited", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-levels-"));
    const plan = join(dir, "perstorey.arch");
    // Level 1 has every optional per-storey key (`derived_walls` from `walls from rooms`,
    // `outdoor`/`fences`/`routes` from `outdoor`/`fence`/`route`, `retaining` from the shell's
    // marker); level 2 has none.
    writeFileSync(
      plan,
      `plan "P" {
  units mm
  component unit() { room id=main at (0,0) size 3000x3000 }
  level 1 {
    wall id=shell exterior thickness 200 status existing retaining left { (0,0) (8000,0) (8000,6000) (0,6000) close }
    zone core "Core" { room id=r1 at (0,0) size 8000x6000 label "Hall" uses hall }
    door id=front on shell at 4000 width 900
    stair id=s at (500,500) size 900x2600 dir up
    void id=well at (5000,1000) size 1200x1200
    walls from rooms exterior 200 partition 100
    outdoor id=lawn lawn at (9000,0) size 2000x2000
    fence id=edge { (9000,3000) (11000,3000) }
    route id=path ped (9000,4000) (11000,4000)
    place unit() as west at (12000,0)
    roof overhang 600 ridge x pitch 30
    roof_window id=rw at (2000,1500) width 780 length 1180
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r2 at (0,0) size 8000x6000 label "Loft" uses storage
    door id=hatch on shell at 4000 width 900
  }
}`,
      "utf8",
    );
    const one = JSON.parse((await run(["describe", plan, "--level", "1", "--json"])).stdout);
    const two = JSON.parse((await run(["describe", plan, "--level", "2", "--json"])).stdout);
    for (const k of PER_STOREY_OPTIONAL_KEYS) {
      expect(one[k], `level 1 declares a ${k} and the narrowed read lost it`).toBeDefined();
      expect(two[k], `level 2 declares no ${k}, so the narrowed read must not report one`).toBeUndefined();
    }
  });

  /**
   * RM9.101: `outdoor`, `fences` and `routes` NAMED rather than read off the table, so this
   * fails when the table forgets one. Levels 1 and 2 each declare one of every kind under
   * their own ids; level 3 declares none, and must not report level 1's.
   */
  it("--level reports each storey's own outdoor, fences and routes, and none of another storey's", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-levels-"));
    const plan = join(dir, "ground.arch");
    writeFileSync(
      plan,
      `plan "P" {
  units mm
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r1 at (0,0) size 8000x6000 label "Hall" uses hall
    door id=front on shell at 4000 width 900
    outdoor id=lawn1 lawn at (9000,0) size 2000x2000
    fence id=fence1 { (9000,3000) (11000,3000) }
    route id=path1 ped (9000,4000) (11000,4000)
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r2 at (0,0) size 8000x6000 label "Loft" uses storage
    door id=hatch on shell at 4000 width 900
    outdoor id=deck2 deck at (9000,0) size 1500x1500
    fence id=fence2 { (9000,2500) (10500,2500) }
    route id=path2 fire (9000,3500) (10500,3500)
  }
  level 3 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r3 at (0,0) size 8000x6000 label "Attic" uses storage
    door id=hatch3 on shell at 4000 width 900
  }
}`,
      "utf8",
    );
    const own: Record<string, Record<string, string[] | undefined>> = {
      "1": { outdoor: ["lawn1"], fences: ["fence1"], routes: ["path1"] },
      "2": { outdoor: ["deck2"], fences: ["fence2"], routes: ["path2"] },
      "3": { outdoor: undefined, fences: undefined, routes: undefined },
    };
    for (const n of ["1", "2", "3"]) {
      const r = await run(["describe", plan, "--level", n, "--json"]);
      expect(r.status).toBe(0);
      const s = JSON.parse(r.stdout);
      for (const k of ["outdoor", "fences", "routes"]) {
        expect(
          s[k]?.map((x: { id: string }) => x.id),
          `level ${n}'s ${k}`,
        ).toEqual(own[n]![k]);
      }
    }
  });
});

suite("v1.21 CLI — the level-free path is unchanged", () => {
  it("a single-storey compile still reports one `output` and no outputs[]", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-levels-"));
    const target = join(dir, "studio.svg");
    const out = JSON.parse((await run(["compile", STUDIO, "-o", target, "--json"])).stdout);
    expect(out.ok).toBe(true);
    expect(out.output).toMatch(/studio\.svg$/);
    expect(out.outputs).toBeUndefined();
    expect(out.pages).toBeUndefined();
    expect(readdirSync(dir)).toEqual(["studio.svg"]);
  });
});

it("CLI DXF writes one closed A-AREA loop per room on its own storey", async () => {
  const { dir, plan } = scratch();
  const r = await run(["compile", plan, "-o", join(dir, "areas.dxf"), "-f", "dxf"]);
  expect(r.status).toBe(0);
  for (const [level, ids] of [
    [1, ["hall", "living", "kitchen"]],
    [2, ["landing", "bath", "bed1", "bed2"]],
  ] as const) {
    const dxf = readFileSync(join(dir, `areas.L${level}.dxf`), "utf8");
    expect(dxfStructureProblems(dxf)).toEqual([]);
    const loops = dxfEntities(dxf).filter((e) => e.layer === "A-AREA");
    expect(
      loops.map((e) => {
        expect(e.type).toBe("LWPOLYLINE");
        expect(e.body).toContainEqual([70, "1"]);
        return JSON.parse(
          e.body
            .filter(([c]) => c === 1000)
            .map(([, v]) => v)
            .join(""),
        )[0];
      }),
    ).toEqual(ids);
  }
}, 30_000);

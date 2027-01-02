/** Execute the common-mistakes tables through the CLI and check the curve examples on the drawn sheets. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bottomDoor,
  checkReadings,
  checkRows,
  facingDoor,
  freeEnds,
  freeFront,
  imperial,
  measureEnds,
  namedWindows,
  PAGE,
  pairs,
  type Reading,
  readings,
  revision,
  sideDoor,
  sofaPlan,
  swing,
  swingOnly,
} from "../scripts/common-mistakes.js";
import { compile } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const page = readFileSync(PAGE, "utf8").replaceAll("\r\n", "\n");

async function json(status: number, args: string[], input?: string) {
  const run = await runArch([...args, "--json"], { input, uncaught: "throw" });
  expect(run.status, `${args[0]}: ${run.stderr}`).toBe(status);
  const report = JSON.parse(run.stdout);
  expect(report.ok, args[0]).toBe(status === 0);
  return report;
}

// validate includes compiler diagnostics as well as lint findings. Strict mode makes
// even a warning fail, so a broken fix cannot pass by replacing one error with another.
const validate = (input: string, status: number) => json(status, ["validate", "-", "--strict"], input);

async function lock(code: string) {
  await withTmpDir(async (dir) => {
    const old = join(dir, "old.arch");
    const file = join(dir, "plan.arch");
    const args = ["impact", file, "--against", old, "--lock", "window_1"];
    writeFileSync(old, revision(4000));
    writeFileSync(file, revision(5000));
    // Lock a real automatic id. An unknown name gives the same code.
    expect((await json(0, ["describe", file])).windows).toMatchObject([{ id: "window_1" }]);
    expect((await json(2, args)).lock).toMatchObject({
      checked: true,
      refused: [{ id: "window_1", code }],
    });
    writeFileSync(old, revision(4000, true));
    writeFileSync(file, revision(5000, true));
    expect((await json(0, args)).lock).toMatchObject({
      checked: true,
      ok: true,
      locked: ["window_1"],
      refused: [],
    });
  });
}

async function override(code: string) {
  const input = revision(5000);
  const bad = await json(2, ["impact", "-", "--set", "D=6000"], input);
  expect(bad.diagnostics).toMatchObject([{ code, hints: expect.arrayContaining([expect.stringMatching(/\bW\b/)]) }]);
  const good = await json(0, ["impact", "-", "--set", "W=6000"], input);
  expect(good.set).toEqual({ name: "W", before: "5000", after: "6000" });
  expect(good.changed).toContainEqual(expect.objectContaining({ id: "front", kind: "wall", change: "resized" }));
}

async function stale(code: string) {
  await withTmpDir(async (dir) => {
    const file = join(dir, "plan.arch");
    const read = ["fix", file, "--dry-run"];
    writeFileSync(file, revision(4000));
    const before = (await json(0, read)).source_hash;
    writeFileSync(file, revision(5000));
    // repair --json returns the proposed source and has no --dry-run switch.
    const edits = [read, ["repair", file], ["finish", file, "--dry-run"]];
    for (const args of edits) {
      const refused = await json(4, [...args, "--expected-hash", before]);
      expect(refused, args[0]).toMatchObject({ code, expected_hash: before, diagnostics: [{ code }] });
    }
    expect(readFileSync(file, "utf8")).toBe(revision(5000));
    const after = (await json(0, read)).source_hash;
    expect(after).not.toBe(before);
    for (const args of edits) {
      const accepted = await json(0, [...args, "--expected-hash", after]);
      expect(accepted.source_hash, args[0]).toBe(after);
      expect(accepted.code, args[0]).not.toBe(code);
      expect(accepted.diagnostics ?? []).not.toContainEqual(expect.objectContaining({ code }));
    }
  });
}

const commands = [
  { mistake: "Locking an element that has no written id", code: "E_LOCK_UNNAMED", run: lock },
  { mistake: "`--set` with a name that is not a top-level `let`", code: "E_SET_OVERRIDE", run: override },
  { mistake: "Editing a file that changed since you read it", code: "E_STALE_SOURCE", run: stale },
];
const examples = [...pairs, ...commands.map(({ mistake, code }) => ({ mistake, codes: [code] }))];

describe(PAGE, () => {
  it("accounts for each row exactly once and checks all its codes", () => {
    checkRows(page, examples);
    expect(page).toContain("](../test/docs-common-mistakes.test.ts)");
    expect(page).toContain("](../scripts/common-mistakes.ts)");
  });

  it("names the row for each changed code, including the second code and both shared-wall cases", () => {
    const lines = page.split("\n");
    for (const example of examples) {
      const row = lines.find((s) => s.startsWith(`| ${example.mistake} |`))!;
      for (const code of example.codes) {
        const changed = page.replace(row, row.replace(code, "W_OTHER"));
        expect(() => checkRows(changed, examples)).toThrow(example.mistake);
      }
    }
  });

  it("rejects uncovered rows and a repeated row", () => {
    const row = page.split("\n").find((s) => s.includes("E_LOCK_UNNAMED"))!;
    for (const extra of [row, "| New mistake | No diagnostic | Fix |", "| New mistake | `E_LOCK_UNNAMED` | Fix |"]) {
      expect(() => checkRows(page.replace(row, `${row}\n${extra}`), examples)).toThrow(extra.split("|")[1]!.trim());
    }
  });

  it.each(pairs)("$mistake → $codes", async ({ wrong, right, codes }) => {
    const bad = await validate(wrong, 2);
    for (const code of codes) expect(bad.diagnostics).toContainEqual(expect.objectContaining({ code }));
    const good = await validate(right, 0);
    expect(good.diagnostics).toEqual([]);
    if (codes.includes("W_KEEP_VIOLATED")) {
      expect(bad.keeps).toMatchObject([{ holds: false, residual_mm: -100 }]);
      expect(good.keeps).toMatchObject([{ holds: true, residual_mm: 0 }]);
    }
  });

  it.each(commands)("$mistake → $code", ({ code, run }) => run(code));

  it("names both imperial coordinates in the first hint and accepts the room datum too", async () => {
    const bad = await validate(imperial("24ft"), 2);
    expect(bad.diagnostics[0].hints[0]).toMatch(/y 7316.*y 7315/);
    await validate(imperial("b.bottom"), 0);
  });

  it("clears a swing obstruction alone with either suggested change or a door without a swing", async () => {
    expect(page).toContain("If `W_SWING_OBSTRUCTED` is the only warning");
    const bad = await json(0, ["lint", "-"], swingOnly("hinge left swing out"));
    expect(bad.diagnostics).toMatchObject([
      {
        code: "W_SWING_OBSTRUCTED",
        hints: expect.arrayContaining([
          expect.stringContaining("`hinge right`"),
          expect.stringContaining("`swing in`"),
        ]),
      },
    ]);
    for (const kind of ["hinge right swing out", "hinge left swing in", "pocket"]) {
      const fixed = await validate(swingOnly(kind), 0);
      expect(fixed.diagnostics, kind).toEqual([]);
    }
    // One of a sliding door's two panels moves, so it takes a wider doorway (RM9.949).
    const wide = swingOnly("sliding").replace("width 900 sliding", "width 1600 sliding");
    expect((await validate(wide, 0)).diagnostics).toEqual([]);
  });

  it("distinguishes a blocked approach from a blocked swing", async () => {
    expect(page).toContain("A sliding or pocket door still needs a clear approach.");
    for (const [kind, narrow] of [
      ["sliding slide right", ["W_DOOR_CLEARANCE"]], // 900 wide: 450 for its one moving panel, and the piece stands before it
      ["pocket", []],
    ] as const) {
      const result = await validate(swing(1000, kind), 2);
      const codes = result.diagnostics.map((d: { code: string }) => d.code).sort();
      expect(codes, kind).toEqual(["W_DOORWAY_BLOCKED", ...narrow, "W_PATH_TOO_NARROW"]);
    }
    const proposed = await json(0, ["repair", "-"], swing(1000));
    expect(proposed.changed).toBe(true);
    // The approach must be clear. The same move may also have cleared the swing.
    const checked = await json(0, ["validate", "-"], proposed.source);
    expect(checked.diagnostics).toBeInstanceOf(Array);
    expect(checked.diagnostics).not.toContainEqual(expect.objectContaining({ code: "W_DOORWAY_BLOCKED" }));
  });

  it("matches the exit codes for success, I/O, source, usage and the stale edit above", async () => {
    const exits = page.split("## Exit codes\n")[1]!.split("\n## ")[0]!;
    expect(exits.match(/`\d+` [^,.(\n]+/g)?.map((s) => s.trim())).toEqual([
      "`0` ok",
      "`1` internal or I/O error",
      "`2` an error in the source",
      "`3` bad usage",
      "`4` stale source",
    ]);
    await json(0, ["compile", "-"], imperial("2 * H"));
    await withTmpDir(async (dir) => {
      const missing = await json(1, ["lint", join(dir, "missing.arch")]);
      expect(missing.error_kind).toBe("environment");
    });
    expect((await json(2, ["compile", "-"], imperial("24ft"))).error_kind).toBe("source");
    // Usage errors print help on stderr even with --json.
    expect((await runArch(["impact", "-", "--json"], { input: revision(4000) })).status).toBe(3);
    expect(page).toContain("`E_STALE_SOURCE`, exit `4`");
  });
});

describe("It compiles, but it means something else", () => {
  const facts = (plan: string) => json(0, ["describe", "-"], plan);
  const find = (text: string): Reading => {
    const hits = readings.filter((r) => r.write.includes(text));
    expect(hits, text).toHaveLength(1);
    return hits[0]!;
  };
  /** Every word the first sheet prints. */
  const printed = (plan: string) => {
    const out = compile(plan, { annotate: true });
    expect(out.errors).toEqual([]);
    return out.scene!.nodes.flatMap(({ prim }) => (prim.t === "text" ? [prim.value] : []));
  };
  /** The same plan as a component, in each of the eight ways a component can be placed. */
  const placed = (plan: string) =>
    [0, 90, 180, 270].flatMap((turn) =>
      ["", "mirror x"].map(
        (flip) =>
          `plan "Placed" { component c() ${plan.slice(plan.indexOf("{"))} place c() as p at (0,0) rotate ${turn} ${flip} }`,
      ),
    );

  it.each(readings)(
    "$write",
    async ({ write, class: kind, code, wrong, right, probe = (p) => p, read, reads, means }) => {
      // The surprising plan passes. It gets its one named warning or nothing at all.
      const quiet = await json(0, ["validate", "-"], wrong);
      const codes = (quiet.diagnostics ?? []).map((d: { code: string }) => d.code);
      expect(codes, `${write}: the page says "${kind}"; if a check now reports this, update the row`).toEqual(
        code ? [code] : [],
      );
      expect((await validate(right, 0)).diagnostics).toEqual([]);
      expect(reads).not.toEqual(means);
      expect(read(await facts(probe(wrong)))).toEqual(reads);
      expect(read(await facts(probe(right)))).toEqual(means);
    },
  );

  it("keeps the page and the examples in step, 15 rows at most", () => {
    checkReadings(page);
    expect(readings.length).toBeLessThanOrEqual(15);
    const row = (r: Reading) => page.split("\n").find((line) => line.startsWith(`| ${r.write} |`))!;
    for (const r of readings) {
      const text = row(r);
      const other = r.class === "Warned" ? "Not checked" : "Warned";
      const edits: [string, string | RegExp][] = [
        ["", "row and example differ"],
        [`${text}\n${text}`, "row and example differ"],
        [text.replace(`**${r.class}.**`, `**${other}.**`), `expected the class "${r.class}"`],
        // Only the middle column changes, so nothing but the check of its codes can object.
        [text.replace(".** ", ".** `W_OTHER` "), /expected \[.*\], found \[W_OTHER/],
        [text.replace(/`([^`]+)`([^`]*)$/, "`not in the plan`$2"), "is not what the plan says"],
      ];
      for (const [edit, why] of edits) {
        expect(edit).not.toBe(text);
        // An empty edit removes the row's whole line.
        const changed = edit ? page.replace(text, () => edit) : page.replace(`${text}\n`, "");
        expect(() => checkReadings(changed), `${r.write} → ${edit}`).toThrow(why);
      }
    }
  });

  it("warns through the command the page names", async () => {
    const named = /^- \*\*Warned\*\*: `archlang ([^`]+)` tells you\.$/m.exec(page)?.[1];
    expect(named).toBeDefined();
    await withTmpDir(async (dir) => {
      for (const { code, wrong, right } of readings.filter((r) => r.class === "Warned")) {
        for (const [plan, expected] of [
          [wrong, [code]],
          [right, []],
        ] as const) {
          writeFileSync(join(dir, "plan.arch"), plan);
          const run = await runArch(named!.split(" "), { cwd: dir, uncaught: "throw" });
          const shown = Array.from((run.stdout + run.stderr).matchAll(/warning\[(\w+)\]/g), (m) => m[1]);
          expect(shown, `${code}: ${named}`).toEqual(expected);
        }
      }
    });
  });

  it("prints the numbers the plans measure", async () => {
    const roomWidth = (d: { rooms: { bbox: { w: number } }[] }) => d.rooms[0]!.bbox.w;
    const number = async (text: string) => roomWidth(await facts(find(text).wrong));
    expect(page).toContain(`the room becomes ${await number("grid 100")} wide`);

    const metres = find("sized in metres");
    const [a, b] = freeEnds(await facts(metres.probe!(metres.wrong))) as [number, number];
    // The room is 4800 mm between its walls; the ends are rounded to whole millimetres.
    expect(4800 - a - b).toBe(2);
    expect(page).toContain("the sofa is under 2 mm long");

    const sofa = find("sofa against");
    const [wall, width] = [/exterior (\d+)/, /size (\d+)x900/].map((re) => Number(re.exec(sofa.wrong)![1]));
    const [left] = freeEnds(await facts(sofa.probe!(sofa.wrong)));
    expect(page).toContain(`Only ${left} mm is left beside it.`);
    expect(page).toContain(
      `The wall is ${wall} mm thick. Add half the sofa (${width! / 2}) and half the wall (${wall! / 2}): \`offset ${1000 + width! / 2 + wall! / 2}\``,
    );

    const door = (await facts(find("door between").wrong)).doors[1];
    const middle = door.centreline_at.y;
    expect(page).toContain(`The middle of the door is at ${middle}, so the door starts at ${middle - door.width / 2}.`);

    const feet = async (w: string) => roomWidth(await facts(find("12ft").wrong.replace("12ft + 12ft", w)));
    const [one, sum, whole] = [await feet("12ft"), await feet("12ft + 12ft"), await feet("24ft")];
    expect(page).toContain(`${one} + ${one} = ${sum}, but 24 ft is ${whole}.`);
  });

  it("skips the bedroom window check by `uses`, while an intent file finds the bedroom by its label", async () => {
    const { wrong, right } = find('label "Bedroom"');
    const dark = (plan: string) => plan.replace("window on r.right width 1400", "");
    const codes = async (plan: string) =>
      ((await json(0, ["lint", "-"], dark(plan))).diagnostics as { code: string }[]).map((d) => d.code);
    expect(await codes(wrong)).not.toContain("W_BEDROOM_NO_WINDOW");
    expect(await codes(right)).toContain("W_BEDROOM_NO_WINDOW");
    await withTmpDir(async (dir) => {
      const brief = join(dir, "brief.json");
      writeFileSync(brief, JSON.stringify({ roomsInclude: [{ concept: "bedroom" }] }));
      const args = ["validate", "-", "--intent", brief];
      expect((await json(0, args, wrong)).intent.ok).toBe(true);
      // Without the label the same office is no bedroom.
      expect((await json(2, args, wrong.replace('label "Bedroom"', 'label "Study"'))).intent.ok).toBe(false);
    });
  });

  it("gives each candidate rule a card, and only those", () => {
    const cards = readFileSync("docs/plans/product-roadmap/cards.md", "utf8");
    for (const { write, class: kind, code, card } of readings) {
      expect(!!card, write).toBe(kind === "Not warned yet");
      expect(!!code, write).toBe(kind === "Warned");
      if (card) expect(cards, write).toContain(`\n### ${card} · `);
    }
  });

  it("prints no name for a room without one, and prints a bed's label only on the room", () => {
    const unnamed = find("no `label`");
    expect(printed(unnamed.wrong).join("\n")).toMatch(/m²/);
    expect(printed(unnamed.wrong)).not.toContain("Study");
    expect(printed(unnamed.right)).toContain("Study");
    const bed = find("furniture bed");
    expect(printed(bed.wrong)).toContain("Bedroom");
    expect(printed(bed.wrong).join("\n")).not.toContain("Guest");
    expect(printed(bed.right)).toContain("Guest bedroom");
  });

  it("finds the missing desk once the brief is an intent file", async () => {
    const desk = find("desk");
    await withTmpDir(async (dir) => {
      const brief = join(dir, "brief.json");
      const fixtures = [{ category: "desk", min: 1 }];
      writeFileSync(brief, JSON.stringify({ roomsInclude: [{ concept: "office", fixtures }] }));
      const args = ["validate", "-", "--intent", brief];
      expect(JSON.stringify((await json(2, args, desk.wrong)).intent)).toContain("E_INTENT_FIXTURE_COUNT");
      expect((await json(0, args, desk.right)).intent.ok).toBe(true);
    });
  });

  it("renumbers a window without an id, so its old name means the new one", async () => {
    const top = (d: { windows: { id: string; facing: string }[] }) => d.windows.find((w) => w.facing === "N")!.id;
    expect(top(await facts(namedWindows("")))).toBe("window_1");
    expect(top(await facts(namedWindows("window on r.left width 900")))).toBe("window_2");
    for (const first of ["", "window on r.left width 900"]) {
      expect(top(await facts(namedWindows(first, "id=w_main ")))).toBe("w_main");
    }
    // An armchair in the middle of the room turns with the name: to the top, then to the left.
    const chair = (first: string, name: string, id = "") =>
      `${namedWindows(first, id).slice(0, -1)} furniture armchair at (3100,1600) size 800x800 facing ${name} }`;
    const turn = async (plan: string) => (await facts(plan)).furniture[0].rotate;
    expect(await turn(chair("", "window_1"))).toBe(180);
    expect(await turn(chair("window on r.left width 900", "window_1"))).toBe(90);
    expect(await turn(chair("window on r.left width 900", "w_main", "id=w_main "))).toBe(180);
  });

  it("measures the offset to the middle of the piece on each edge, for other sizes, turned and mirrored", async () => {
    for (const [edge, run] of [
      ["top", 5000],
      ["left", 4000],
      ["right", 4000],
    ] as const) {
      for (const [gap, width] of [
        [600, 1600],
        [200, 2000],
      ] as const) {
        const plan = sofaPlan(`offset ${100 + gap + width / 2} size ${width}x900`, edge);
        const rest = [gap, run - 200 - width - gap].sort((a, b) => a - b);
        expect(freeEnds(await facts(measureEnds(plan))), `${edge} ${gap} ${width}`).toEqual(rest);
      }
    }
    const sofa = find("sofa against");
    for (const [plan, expected] of [
      [sofa.wrong, sofa.reads],
      [sofa.right, sofa.means],
    ] as const) {
      for (const p of placed(measureEnds(plan))) expect(freeEnds(await facts(p)), p).toEqual(expected);
    }
  });

  it("puts the near side of a door at the distance with `to jamb`, from either end, on either axis", async () => {
    for (const below of [false, true]) {
      for (const [at, width, centre] of [
        ["at 1000 from start", 900, 1000],
        ["at 1000 from start to jamb", 900, 1450],
        ["at 700 from start to jamb", 800, 1100],
        ["at 1000 from end to jamb", 900, 2550],
      ] as const) {
        const d = await facts(sideDoor(`${at} width ${width}`, below));
        expect(d.doors[1].centreline_at, `${at} ${below}`).toEqual(
          below ? { x: centre, y: 4000 } : { x: 4000, y: centre },
        );
      }
    }
  });

  it("opens `swing outward` away from the building however the wall is drawn or placed", async () => {
    const front = async (plan: string) => freeFront(await facts(facingDoor(plan)));
    const inside = 1523;
    const outside = 2300;
    expect(await front(bottomDoor("swing out"))).toBe(inside);
    expect(await front(bottomDoor("swing out", true))).toBe(outside);
    for (const reversed of [false, true]) {
      expect(await front(bottomDoor("swing outward", reversed))).toBe(outside);
      expect(await front(bottomDoor("swing inward", reversed))).toBe(inside);
      for (const p of placed(facingDoor(bottomDoor("swing outward", reversed)))) {
        expect(freeFront(await facts(p)), p).toBe(outside);
      }
    }
  });
});

describe("Why two curve dimensions appear", () => {
  const circle = "room id=c circle at (0,0) radius 3000";
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (6000,0) radius 3000.2 }";
  const drum = `component drum() { ${circle} dim diameter c } place drum() as a at (0,0)`;

  // The scene tells us which call-out survived and where its text actually landed.
  function sheets(body: string, auto = true) {
    const plan = `plan "Curves" { ${auto ? "dims auto overall" : ""} ${body} }`;
    const out = compile(plan, { annotate: true });
    expect(out.errors, plan).toEqual([]);
    return (out.pages ?? [out]).map((p) =>
      p.scene!.nodes.flatMap(({ layer, prim, elementKind }) =>
        layer === "dims" && prim.t === "text" && /^[Rφ]/.test(prim.value)
          ? [{ label: prim.value, by: elementKind ?? "auto", at: prim.at }]
          : [],
      ),
    );
  }

  const written = { label: "φ6000", by: "dim" };
  const automatic = { label: "φ6000", by: "auto" };
  const both = [written, automatic];

  it("takes the decimal mark and override from the page and shares the derived radius", () => {
    const section = page.split("### Why two curve dimensions appear\n")[1]!.split("\n## ")[0]!;
    const clauses = Array.from(section.matchAll(/`([^`]+)`/g), (m) => m[1]);
    expect(clauses).toEqual([
      "dim radius",
      "dim diameter",
      "dims auto",
      'sheet text { decimal "," }',
      "R3000,2",
      'text "R3000.2"',
    ]);
    const [, , , sheetText, , overrideText] = clauses;
    const body = `${sheetText} ${arc}`;
    const radius = `${body} dim radius w`;
    const auto = { label: "R3000,2", by: "auto" };
    const dim = { label: "R3000,2", by: "dim" };
    expect(sheets(body)).toMatchObject([[auto]]);
    expect(sheets(radius, false)).toMatchObject([[dim]]);
    expect(sheets(radius)).toMatchObject([[dim]]);
    expect(sheets(`${radius} ${overrideText}`)).toMatchObject([[{ label: "R3000.2", by: "dim" }, auto]]);
  });

  it("requires the same room or wall segment and zero offset", () => {
    expect(sheets(`${circle} dim diameter c`)).toMatchObject([[written]]);
    expect(sheets(`${circle} room id=d circle at (0,0) radius 3000 dim diameter c`)).toMatchObject([both]);
    expect(sheets(`${circle} dim diameter c offset 1`)).toMatchObject([both]);
    expect(sheets(`${circle} dim (-3000,0)->(3000,0) offset 0 text "φ6000"`)).toMatchObject([both]);
    const wall = "wall id=w exterior thickness 200 { (0,0) arc (6000,0) radius 3000 arc (0,0) radius 3000 }";
    const dim = { label: "R3000", by: "dim" };
    expect(sheets(`${wall} dim radius w segment 0`)).toMatchObject([[dim]]);
    expect(sheets(`${wall} dim radius w segment 1`)).toMatchObject([[dim, { label: "R3000", by: "auto" }]]);
  });

  it("matches on the same storey and inside the instance, including a second placement", () => {
    expect(sheets(`level 1 { ${circle} dim diameter c } level 2 { ${circle} }`)).toMatchObject([
      [written],
      [automatic],
    ]);
    expect(sheets(`${drum} place drum() as b at (8000,0)`)).toMatchObject([[written, written]]);
    expect(sheets(`component drum() { ${circle} } place drum() as a at (0,0) dim diameter a.c`)).toMatchObject([both]);
  });

  it("keeps different endpoints, reversed endpoints and both kinds of mirror", () => {
    expect(sheets(`${drum} rotate 90`)).toMatchObject([both]);
    expect(sheets(`${drum} rotate 180`)).toMatchObject([both]);
    expect(page.replaceAll("\n", " ")).toContain("opposite sides of the line or in the same place");
    const [across] = sheets(`${drum} mirror y`);
    expect(across).toMatchObject(both);
    expect(across![0]!.at.y * across![1]!.at.y).toBeLessThan(0);
    const [along] = sheets(`${drum} mirror x`);
    expect(along).toMatchObject(both);
    expect(along![0]!.at).toEqual(along![1]!.at);
  });
});

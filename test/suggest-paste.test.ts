/** Paste each suggestion separately, as a reader following the advice would. */
import { expect, expectTypeOf, it } from "vitest";
import { countAnalysisSteps, countAnalysisWithin, noteAnalysisSteps } from "../src/analysis-steps.js";
import { lintAfterCompile } from "../src/lint.js";
import { REROLL_STEPS_PER_ANALYSIS_STEP } from "../src/reroll.js";
import { compile, describe, lint, makeVirtualWorld, suggestTopology, type World } from "../src/index.js";
import { type Suggestion, suggestResolved } from "../src/suggest.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { resolvePlan } from "../src/resolve-full.js";
import { runArch } from "./helpers/cli.js";
import { rng } from "./helpers/order-shuffle.js";

function paste(source: string, hint: Suggestion, text: string, world?: World) {
  const at = hint.insertAt ?? source.lastIndexOf("}");
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const edited = source.slice(0, at) + eol + text + eol + source.slice(at);
  expect(compile(edited, { world }).errors, edited).toEqual([]);
  expect(
    lint(edited, { world }).filter((d) => d.level === hint.level && d.code === hint.code),
    edited,
  ).toEqual([]);
  const summary = describe(edited, { world });
  expect(summary.ok, edited).toBe(true);
  return hint.level === undefined ? summary : summary.levels!.find((l) => l.level === hint.level)!;
}

/** Pasted with no door beside it, the window still clears the warning it was offered for and brings no other. */
function expectAloneClears(source: string, hint: Suggestion, text: string) {
  const codes = (src: string) => lint(src).map((d) => d.code);
  const before = codes(source);
  expect(before).toContain(hint.code);
  const after = codes(`${source.slice(0, source.lastIndexOf("}"))}\n${text}\n}`);
  expect(after).not.toContain(hint.code);
  expect(after.filter((c) => !before.includes(c))).toEqual([]);
}

const front = (height: number) => `plan "P" {
  wall id=w exterior thickness 200 height ${height} { (0,0) (4000,0) }
  room id=a at (0,0) size 4000x3000 uses bedroom
}`;

it.each([900, 900.0001, 1299.9999, 1300, 1899.9999, 1900, 2099.9999, 2100, 2200])(
  "offers usable openings on a %s mm host",
  (height) => {
    const source = front(height);
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(
      height >= 1900 ? ["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"] : height >= 1300 ? ["W_BEDROOM_NO_WINDOW"] : [],
    );
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      expect(text.endsWith(` head ${height}`)).toBe(height < 2100);
      if (hint.code === "W_NO_ENTRANCE") expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(result.windows[0]!.room).toBe("a");
    }
  },
);

it("uses a unique category or coordinates when a wall id also names another wall's class", () => {
  for (const extra of ["", "wall exterior thickness 200 { (5000,0) (6000,0) }"]) {
    const source = `plan "P" {
      wall id=partition exterior thickness 200 { (0,0) (4000,0) }
      wall partition thickness 100 { (0,3000) (4000,3000) }
      ${extra}
      room id=a at (0,0) size 4000x3000 uses bedroom
    }`;
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"]);
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      if (hint.code === "W_NO_ENTRANCE") {
        expect(text).toContain(extra ? "at (2000, 0)" : "on exterior at 50%");
        expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      } else {
        // The door keeps the middle of the only wall, so the window stands clear of it.
        expect(text).toContain(extra ? "at (725, 0)" : "on exterior at 18.125%");
        expect(result.windows[0]!.room).toBe("a");
        expectAloneClears(source, hint, text);
      }
    }
  }
});

const directions = Array.from({ length: 8 }, (_, i) => i);

// Map the two axes independently, including reversal of the wall's traversal.
function approach(i: number) {
  const point = (x: number, y: number) => {
    const u = i & 1 ? 3000 - x : x;
    const v = i & 2 ? 3000 - y : y;
    return i & 4 ? `(${v},${u})` : `(${u},${v})`;
  };
  const strip = (start: number, end: number) =>
    `polygon ${point(start, -1000)} ${point(end, -1000)} ${point(end, 0)} ${point(start, 0)}`;
  const plan = (body: string) => `plan "P" {
    room id=a at (0,0) size 3000x3000
    wall id=w exterior thickness 200 { ${point(0, 0)} ${point(3000, 0)} }
    ${body}
  }`;
  return { strip, plan };
}

it.each(directions)("avoids water and tries another stretch of the same wall, direction %i", (i) => {
  const { plan, strip } = approach(i);
  const water = `outdoor water ${strip(0, 3000)}`;
  const wet = plan(water);
  expect(compile(wet).errors).toEqual([]);
  expect(lint(wet).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  expect(suggestTopology(wet)).toEqual([]);
  for (const body of [`outdoor water ${strip(1200, 3000)}`, `${water}\n outdoor paving ${strip(0, 1200)}`]) {
    const source = plan(body);
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE"]);
    const h = hints[0]!;
    const added = paste(source, h, h.candidates[0]!.insertText);
    expect(added.doors[0]!.between).toEqual(["exterior", "a"]);
  }
});

it("uses the category when an attachment also reads as the edge of a room", () => {
  const source = `plan "P" {
    component front() { wall id=top exterior thickness 200 { (0,0) (3000,0) } }
    place front() as p at (0,0)
    room id=p at (0,0) size 3000x3000
  }`;
  expect(compile(source).errors).toEqual([]);
  expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  const entry = suggestTopology(source)[0]!;
  expect(entry.candidates[0]!.insertText).toBe("door on exterior at 50% width 900");
  expect(paste(source, entry, entry.candidates[0]!.insertText).doors[0]!.between).toEqual(["exterior", "p"]);
  const control = source.replace("room id=p", "room id=a");
  const hint = suggestTopology(control)[0]!;
  expect(hint.candidates[0]!.insertText).toBe("door on p.top at 50% width 900");
  expect(paste(control, hint, hint.candidates[0]!.insertText).doors[0]!.between).toEqual(["exterior", "a"]);
});

it.each(Array.from({ length: 16 }, (_, i) => i))("checks every paste on a shared bathroom wall, sample %i", (i) => {
  const random = rng(0x41a7d35b + i);
  const hall = 901 + Math.floor(2800 * random());
  const span = hall + 3000 + Math.floor(3000 * random());
  const source = `plan "P" {
    room id=a at (0,0) size ${hall}x3000 label "走廊"
    room id=b at (${hall},0) size ${span - hall}x3000 uses bedroom
    room id=c at (0,3000) size ${span}x3000 uses bath
    wall id=e exterior thickness 200 { (0,0) (${span},0) }
    wall id=v partition thickness 100 { (${hall},0) (${hall},3000) }
    wall id=h partition thickness 100 { (0,3000) (${span},3000) }
    door on e at 450 width 800
    door on v at 1500 width 800
    door on h at ${span - 800} width 800
  }`;
  const before = lint(source).map((d) => d.code);
  const hints = suggestTopology(source);
  expect(hints.map((h) => h.code)).toEqual(["W_BEDROOM_NO_WINDOW", "W_BATH_VIA_BEDROOM"]);
  for (const hint of hints) {
    expect(before).toContain(hint.code);
    expect(hint.candidates.length).toBeGreaterThan(0);
    for (const candidate of hint.candidates) {
      const page = paste(source, hint, candidate.insertText);
      if (hint.code === "W_BEDROOM_NO_WINDOW") expect(page.windows.at(-1)!.room).toBe("b");
      else {
        expect(candidate.rationale).toContain('to "a"');
        expect(page.doors.at(-1)!.between).toEqual(["a", "c"]);
        expect(page.doors.at(-1)!.straddles).toBeUndefined();
      }
    }
  }
});

it.each(directions)("checks every paste with varied heights, names, approaches and floors, sample %i", (i) => {
  const random = rng(0x47cad0 + i);
  const width = 4200 + Math.floor(3000 * random());
  const height = [1250, 1300, 1899, 1900, 1950, 2100, 2150, 2200][i]!;
  const wet = i % 2 ? Math.floor(width / 2 + 300 * random()) : 0;
  const label = i % 3 ? "同名" : "";
  const floor = `
    wall id=w exterior thickness 200 height ${height} { (0,0) (${width},0) }
    room id=a at (0,0) size ${width}x3000 uses bedroom label "${label}"
    ${wet ? `outdoor water at (${wet},-1000) size ${width - wet}x1000` : ""}`;
  const other = `room id=b at (10000,0) size 3000x3000 label "${label}"`;
  const levels = (i & 2) !== 0;
  const source = `plan "P" {
    ${levels ? `level 0 { ${floor} }\nlevel 1 { ${other} }` : `${floor}\n${other}`}
  }`.replaceAll("\n", i % 2 ? "\r\n" : "\n");
  expect(compile(source).errors).toEqual([]);
  const warnings = lint(source).map((d) => d.code);
  expect(warnings).toContain("W_NO_ENTRANCE");
  expect(warnings).toContain("W_BEDROOM_NO_WINDOW");
  const hints = suggestTopology(source);
  expect(hints.map((h) => h.code)).toEqual(
    height >= 1900 ? ["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"] : height >= 1300 ? ["W_BEDROOM_NO_WINDOW"] : [],
  );
  for (const h of hints) {
    expect(h.level).toBe(levels ? 0 : undefined);
    expect(h.roomId).toBe("a");
    expect(h.candidates.length).toBeGreaterThan(0);
    for (const c of h.candidates) {
      const page = paste(source, h, c.insertText);
      if (h.code === "W_NO_ENTRANCE") expect(page.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(page.windows[0]!.room).toBe("a");
    }
  }
});

it.each(directions)("names the new entrance only when automatic numbering collides, direction %i", (i) => {
  const { plan } = approach(i);
  for (const id of ["door_1", "other"]) {
    const source = plan(`window id=${id} on w at 25% width 1000`);
    expect(compile(source).errors).toEqual([]);
    expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    const h = suggestTopology(source).find((s) => s.code === "W_NO_ENTRANCE")!;
    const text = h.candidates[0]!.insertText;
    const added = paste(source, h, text);
    if (id === "door_1") expect(text).toMatch(/^door id=\w+ on w at 72\.5% width 900$/);
    else expect(text).toBe("door on w at 72.5% width 900");
    expect(added.doors[0]!.between).toEqual(["exterior", "a"]);
    expect(added.windows[0]!.id).toBe(id);
  }
});
it("checks expanded imports and reserves the replacement across storeys", () => {
  const world = makeVirtualWorld({
    "lib.arch": 'plan "Glass" { component glass() { window id=door_1 on w at 25% width 1000 } }',
  });
  const source = `plan "P" {
    import "lib.arch": glass
    level 0 {
      room id=a at (0,0) size 3000x3000
      wall id=w exterior thickness 200 { (0,0) (3000,0) }
      glass()
    }
    level 1 { room id=door_suggest_1 at (0,0) size 3000x3000 }
  }`;
  const h = suggestTopology(source, { world }).find((s) => s.code === "W_NO_ENTRANCE")!;
  expect(h.level).toBe(0);
  const text = h.candidates[0]!.insertText;
  expect(text).toBe("door id=door_suggest_2 on w at 72.5% width 900");
  const page = paste(source, h, text, world);
  expect(page.doors[0]!.between).toEqual(["exterior", "a"]);
  expect(page.windows[0]!.id).toBe("door_1");
});

it("also protects window ids and preserves a safe implicit door id", () => {
  const source = front(1900)
    .replace("id=w ", "id=door_1 ")
    .replace("uses bedroom", "uses bedroom\n column id=window_1 at (0,0) size 200x200");
  const [door, window] = suggestTopology(source);
  const entry = door!.candidates[0]!.insertText;
  expect(entry).toBe("door on door_1 at 50% width 900 head 1900");
  expect(paste(source, door!, entry).doors[0]!.id).toBe("door_1_");
  const light = window!.candidates[0]!.insertText;
  expect(light).toBe("window id=window_suggest_1 on door_1 at 18.125% width 1200 head 1900");
  expectAloneClears(source, window!, light);
  expect(paste(source, window!, light).windows[0]!.room).toBe("a");
});

it.each([1, 2])("reserves distinct first choices with window_%i already assigned", (n) => {
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    room id=a at (0,0) size 4000x4000 uses bedroom
    room id=b at (4000,0) size 4000x4000 uses bedroom
    column id=window_${n} at (1000,1000) size 200x200
  }`;
  const hints = suggestTopology(source);
  expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW", "W_BEDROOM_NO_WINDOW"]);
  const windows = hints.slice(1);
  expect(windows[0]!.candidates.length).toBeGreaterThan(1);
  expect(windows.map((h) => h.candidates[0]!.insertText.split(" ")[1])).toEqual([
    "id=window_suggest_1",
    "id=window_suggest_2",
  ]);
  const choices = hints.map((h) => h.candidates[0]!.insertText);
  const edited = source.slice(0, -1) + choices.join("\n") + "\n}";
  expect(compile(edited).errors).toEqual([]);
  expect(describe(edited).windows.map((w) => w.room)).toEqual(["a", "b"]);
  expect(lint(edited).filter((d) => d.code === "W_BEDROOM_NO_WINDOW" || d.code === "W_NO_ENTRANCE")).toEqual([]);
});

it("uses the fourth wall before a door that would swing into a column", () => {
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
    room id=a at (0,0) size 5000x4000
    column at (2350,100) size 300x300
  }`;
  const obstructed = source.slice(0, -1) + "door on w at 13.889% width 900\n}";
  expect(lint(obstructed).map((d) => d.code)).toContain("W_SWING_OBSTRUCTED");
  const hint = suggestTopology(source)[0]!;
  expect(hint.candidates).toHaveLength(3);
  expect(hint.candidates.map((c) => c.insertText)).toContain("door on w at 88.889% width 900");
  for (const c of hint.candidates) {
    expect(paste(source, hint, c.insertText).doors[0]!.between).toEqual(["exterior", "a"]);
    expect(lint(source.slice(0, -1) + c.insertText + "\n}")).toEqual([]);
  }
});

it("keeps the plan brace before trailing comments on CRLF input", () => {
  const source = front(1900).replaceAll("\n", "\r\n") + " # }\r\n# } and }\r\n# tail";
  const hints = suggestTopology(source);
  expect(hints).toHaveLength(2);
  for (const h of hints) {
    expect(h.insertAt).toBe(source.indexOf("} #"));
    const page = paste(source, h, h.candidates[0]!.insertText);
    if (h.code === "W_NO_ENTRANCE") expect(page.doors[0]!.between).toEqual(["exterior", "a"]);
    else expect(page.windows[0]!.room).toBe("a");
  }
});

it("reports no suitable opening when a warning cannot be addressed", async () => {
  const src = front(1299);
  expect(lint(src).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  const r = await runArch(["suggest", "-"], { input: src });
  expect(r.status).toBe(0);
  expect(r.stdout.trim()).toBe("No suitable opening was found.");
});

it("restores the outer tally after bounded work stops", () => {
  const total = countAnalysisSteps(() => {
    noteAnalysisSteps(2);
    const stopped = countAnalysisWithin(3, () => {
      noteAnalysisSteps(3);
      noteAnalysisSteps(1);
      throw new Error("continued past the analysis limit");
    });
    noteAnalysisSteps(5);
    return stopped;
  });
  expect(total).toEqual({ steps: 11, value: { stopped: true, steps: 4 } });
});

it("counts bounded work across storeys and id retries", () => {
  const source = `plan "P" {
    level 0 {
      wall id=w exterior thickness 200 { (0,0) (4000,0) }
      room id=a at (0,0) size 4000x3000
      window id=door_1 on w at 25% width 1000
    }
    level 1 { for i in 0..3 { column at (i*900,0) size 200x200 } }
  }`;
  const resolved = resolvePlan(source);
  expect(resolved.levels).toHaveLength(2);
  expectTypeOf<Parameters<typeof lintAfterCompile>["length"]>().toEqualTypeOf<1 | 2>();
  const compiled = countAnalysisSteps(() => compile(source, { noCache: true }));
  const linted = countAnalysisSteps(() => lintAfterCompile(source));
  expect(compiled.steps).toBeGreaterThan(0);
  expect(linted.steps).toBeGreaterThan(0);
  const analysis = compiled.steps + linted.steps;
  const pages = compiled.value.pages!;
  expect(pages).toHaveLength(2);
  const evaluation = evaluationSteps({ ir: resolved.ir!, levels: resolved.levels });
  expect(evaluation).toBeGreaterThan(0);
  const drawing = pages.reduce((n, p) => n + p.svg.length, 0);
  const work = { trials: 0, evaluation: 0, drawing: 0, analysis: 0, charged: 0 };
  const { suggestions } = suggestResolved(source, resolved, {}, work);
  expect(suggestions).toHaveLength(1);
  expect(suggestions[0]!.candidates[0]!.insertText).toContain("id=door_suggest_1");
  expect(work.trials).toBe(2);
  // Charge the baseline, the implicit choice and its explicit-id retry.
  expect(work.evaluation).toBe(evaluation * 3);
  expect(work.drawing).toBe(drawing * 3);
  expect(work.analysis).toBe(analysis * 3);
  expect(work.charged).toBe((50_000 + evaluation + drawing + analysis * REROLL_STEPS_PER_ANALYSIS_STEP) * 3);
});

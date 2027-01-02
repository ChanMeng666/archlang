/** RM9.916: a choice says which warnings pasting it adds, and a work limit loses no choice already proved. */
import { afterAll, expect, it } from "vitest";
import { compile, type Diagnostic, lint, suggestTopology } from "../src/index.js";
import { type Suggestion, type SuggestionCandidate, suggestResolved } from "../src/suggest.js";
import { resolvePlan } from "../src/resolve-full.js";
import { runArch } from "./helpers/cli.js";
import { rng } from "./helpers/order-shuffle.js";

function paste(source: string, hint: Suggestion, text: string) {
  const at = hint.insertAt ?? source.lastIndexOf("}");
  return `${source.slice(0, at)}\n${text}\n${source.slice(at)}`;
}

function warningsOf(source: string): Diagnostic[] {
  const result = compile(source);
  expect(result.errors, source).toEqual([]);
  return [...result.diagnostics, ...lint(source)].filter((d) => d.severity === "warning");
}

/** What was said before and is not said word for word now, and the other way round. */
function news(before: readonly Diagnostic[], after: readonly Diagnostic[]) {
  const rest = [...before];
  const added = after.filter((d) => {
    const i = rest.findIndex((was) => was.message === d.message);
    if (i >= 0) rest.splice(i, 1);
    return i < 0;
  });
  return { added, rest };
}

const codes = (c: SuggestionCandidate) => (c.warnings ?? []).map((w) => w.code);

/** Paste the choice and compare whole messages. Each warning it lists is there and was not said before, and one
 *  listed as standing had one of its code before. What it leaves unsaid only says less, or is the walk through a door
 *  or passage that was too narrow before, reported again in other words (RM9.1073). */
function checkChoice(source: string, before: Diagnostic[], hint: Suggestion, c: SuggestionCandidate): Diagnostic[] {
  const edited = paste(source, hint, c.insertText);
  const { added, rest } = news(before, warningsOf(edited));
  const unsaid = [...added];
  const take = (w: { code: string; message: string }) => {
    const i = unsaid.findIndex((d) => d.code === w.code && d.message === w.message);
    expect(i, `${w.code} ${w.message}\n${edited}`).toBeGreaterThanOrEqual(0);
    unsaid.splice(i, 1);
  };
  for (const w of c.warnings ?? []) take(w);
  for (const w of c.standingWarnings ?? []) {
    take(w);
    expect(
      rest.some((was) => was.code === w.code),
      `${w.message}\n${edited}`,
    ).toBe(true);
  }
  for (const d of unsaid) {
    const i = rest.findIndex((was) => was.code === "W_PATH_TOO_NARROW" && d.code === was.code);
    expect(i, `${d.code} ${d.message}\n${edited}`).toBeGreaterThanOrEqual(0);
    rest.splice(i, 1);
  }
  if (c.warnings) expect(c.warnings.length).toBeGreaterThan(0);
  if (c.standingWarnings) expect(c.standingWarnings.length).toBeGreaterThan(0);
  return added;
}

/** Mirror either axis and swap them: a box of the plan W x D, printed in the chosen direction. */
function facing(i: number, W: number, D: number) {
  return (x: number, y: number, w: number, h: number) => {
    const u = i & 1 ? W - x - w : x;
    const v = i & 2 ? D - y - h : y;
    return i & 4 ? `at (${v},${u}) size ${h}x${w}` : `at (${u},${v}) size ${w}x${h}`;
  };
}

// A table stands 400 mm off the whole partition: a door fits behind it, and no walk reaches the door.
const behindTable = (i: number, extra = "", loops = "") => {
  const box = facing(i, 5000, 3800);
  const front = ["left", "right", "left", "right", "top", "bottom", "top", "bottom"][i];
  return `plan "P" {${loops}
  room id=a ${box(0, 0, 2600, 3800)} uses office
  room id=b ${box(2600, 0, 2400, 3800)} uses bedroom
  walls from rooms exterior 200 partition 100
  door id=front on a.${front} at center width 900
  furniture table ${box(1800, 200, 400, 3400)}${extra}
}`;
};
const toB = (found: readonly Suggestion[]) =>
  found.find((s) => s.roomId === "b" && s.code === "W_ROOM_UNREACHABLE")?.candidates ?? [];

it.each([0, 1, 2, 3, 4, 5, 6, 7])("says what each choice adds, direction %i", (i) => {
  const source = behindTable(i);
  const before = warningsOf(source);
  const hints = suggestTopology(source);
  expect(toB(hints).map(codes), source).toEqual([["W_PATH_TOO_NARROW"], [], []]);
  expect(Object.keys(toB(hints)[1]!)).toEqual(["insertText", "rationale"]);
  for (const h of hints) for (const c of h.candidates) checkChoice(source, before, h, c);
});

it("says it in the CLI's JSON", async () => {
  const input = behindTable(1);
  const json = JSON.parse((await runArch(["suggest", "-", "--json"], { input })).stdout);
  expect(json.suggestions).toEqual(suggestTopology(input));
});

it("says it in the CLI's printed answer", async () => {
  const input = behindTable(1);
  const text = (await runArch(["suggest", "-"], { input })).stdout;
  expect(text.match(/^ {4}! adds W_PATH_TOO_NARROW: The walk/gm)).toHaveLength(1);
});

it("says what the rules asked for add, not the default ones", () => {
  const source = `plan "P" {
    room id=a at (0,0) size 2000x3000 uses office
    room id=b at (2000,0) size 2000x3000 uses storage
    walls from rooms exterior 200 partition 100
    door id=front on a.left at center width 900
  }`;
  const ruleset = { maxHingedLeafMm: 800 };
  const said = (opts: object) => toB(suggestTopology(source, opts)).map(codes);
  expect(said({}).flat()).toEqual([]);
  expect(said({ ruleset }).every((c) => c.includes("W_LEAF_TOO_WIDE"))).toBe(true);
});

it("reports the warning of a single choice too", () => {
  const narrow = `plan "P" {
    room id=r at (0,0) size 6000x3000
    wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,-1000) (6000,-1000) }
  }`;
  const [only] = suggestTopology(narrow);
  expect(only!.candidates).toHaveLength(1);
  expect(codes(only!.candidates[0]!)).toContain("W_DOOR_NEAR_CORNER");
  checkChoice(narrow, warningsOf(narrow), only!, only!.candidates[0]!);
});

it("keeps a proved choice when the steps run out while a better place is looked for", { timeout: 30_000 }, () => {
  // The middle of the partition meets the other door's leaf, so other places are tried.
  // The first of them has a warning of another kind, and the search goes on for one with none.
  const leaf = `
  wall id=cl partition thickness 100 { (1400,500) (1400,3300) }
  door id=cd on cl at 1400 width 800 swing out`;
  const search = (rounds: number) => {
    const source = behindTable(1, leaf, `\n  for i in 0..1000 { for j in 0..${rounds} { let q = j } }`);
    const work = { trials: 0, evaluation: 0, drawing: 0, analysis: 0, charged: 0 };
    const { suggestions, incomplete } = suggestResolved(source, resolvePlan(source), {}, work);
    return { incomplete, trials: work.trials, choices: toB(suggestions) };
  };
  const stopped = search(90);
  expect(stopped).toMatchObject({ incomplete: true, trials: 2 });
  expect(stopped.choices.map(codes)).toEqual([["W_PATH_TOO_NARROW"]]);
  const whole = search(1);
  expect(whole.incomplete).toBeUndefined();
  expect(whole.choices[0]).toEqual(stopped.choices[0]);
  expect(whole.choices.length).toBeGreaterThan(1);
});

// A very long hall shrinks the drawing, so the small rooms' names already print over what is round them.
const longHall = (depth: number, body: string) => `plan "P" {
  room id=far at (0,${depth}) size 90000x3000 label "Hall" uses hall
  walls from rooms exterior 200 partition 100
  door id=front on r0.left at center width 800
  ${body}
}`;
const overlaps = (list: Diagnostic[]) => list.filter((d) => d.code === "W_ANNOTATION_OVERLAP").map((d) => d.message);

it("says a standing warning that the paste makes worse", () => {
  const source = longHall(
    1300,
    `room id=r0 at (0,0) size 2700x1300 label "Room 0" uses office
  room id=r1 at (2700,0) size 2700x1300 label "Room 1" uses bedroom`,
  );
  const before = warningsOf(source);
  const hint = suggestTopology(source).find((s) => s.roomId === "r1" && s.code === "W_ROOM_UNREACHABLE")!;
  const choice = hint.candidates.find((c) => c.insertText.includes("(2700, 650)"))!;
  const after = overlaps(warningsOf(paste(source, hint, choice.insertText)));
  expect(after).toHaveLength(overlaps(before).length);
  const worse = after.filter((m) => m.includes('the swing of the door between "Room 0" and "Room 1"'));
  expect(worse).toHaveLength(2);
  const said = (choice.standingWarnings ?? []).filter((w) => w.code === "W_ANNOTATION_OVERLAP").map((w) => w.message);
  expect(said).toEqual(worse);
  expect(codes(choice)).not.toContain("W_ANNOTATION_OVERLAP");
});

it("does not count a standing warning that the paste makes lighter", () => {
  const source = longHall(
    3000,
    `room id=r0 at (0,0) size 2700x3000 label "Room 0" uses office
  room id=r1 at (2700,0) size 2700x3000 label "Room 1" uses bedroom
  room id=r2 at (5400,0) size 2700x3000 label "Room 2" uses office
  door id=d0 at (2700,1500) width 800
  door id=d1 at (5400,1500) width 800`,
  );
  const hint = suggestTopology(source).find((s) => s.roomId === "r1" && s.code === "W_BEDROOM_NO_WINDOW")!;
  const choice = hint.candidates[0]!;
  const was = overlaps(warningsOf(source));
  const now = overlaps(warningsOf(paste(source, hint, choice.insertText)));
  const reworded = now.filter((m) => !was.includes(m));
  // Room 1's name moves off one of the two swings it printed over; Room 2's now meets one.
  expect(reworded.map((m) => /"Room \d"/.exec(m)![0])).toEqual(['"Room 1"', '"Room 2"']);
  expect(choice.standingWarnings).toEqual([{ code: "W_ANNOTATION_OVERLAP", message: reworded[1] }]);
  expect(choice.warnings).toBeUndefined();
});

it("says so where the grid redraws the door of an empty plan, which keeps its text", () => {
  const source = `plan "P" {
    grid 650
    room id=a at (0,0) size 6500x6500
    wall id=w exterior thickness 200 { (0,0) (6500,0) (6500,6500) (0,6500) close }
  }`;
  const hint = suggestTopology(source)[0]!;
  expect(hint.candidates).toHaveLength(3);
  for (const c of hint.candidates) {
    expect(c.insertText).toMatch(/ width 900$/);
    expect(codes(c)).toEqual(expect.arrayContaining(["W_GRID_SNAPPED", "W_DOOR_CLEARANCE"]));
    checkChoice(source, warningsOf(source), hint, c);
  }
});

it("names warnings on the storey of the suggestion, with repeated ids", () => {
  const floor = `room id=a at (2400,0) size 2600x3800 uses office
      room id=b at (0,0) size 2400x3800 uses bedroom
      walls from rooms exterior 200 partition 100
      door on a.right at center width 900
      furniture table at (2800,200) size 400x3400`;
  const source = `plan "P" { level 0 { ${floor} }\nlevel 1 { ${floor} } }`;
  const before = warningsOf(source);
  let warned = 0;
  for (const h of suggestTopology(source))
    for (const c of h.candidates) {
      checkChoice(source, before, h, c);
      for (const w of c.warnings ?? []) {
        warned++;
        expect(w.level).not.toBe(h.level);
      }
    }
  expect(warned).toBeGreaterThan(0);
});

it("lists only the new one of two warnings of one code on one wall, whichever is reported first", () => {
  const top = [1340, 2830, 4280, 5730, 7310, 8830, 10390].map((x) => `window at (${x},0) width 360`);
  const source = `plan "P" {
    dims auto
    room id=a at (0,0) size 11800x4200 uses bedroom
    wall id=w exterior thickness 200 { (0,0) (11800,0) (11800,4200) (0,4200) close }
    window at (11800,420) width 120
    window at (11800,670) width 120
    ${top.join("\n    ")}
    ${[100, 1770, 3130].map((y) => `window at (0,${y}) width 200`).join("\n    ")}
  }`;
  const crowds = (list: Diagnostic[]) => list.filter((d) => d.code === "W_ANNOTATION_OVERLAP").map((d) => d.message);
  const before = warningsOf(source);
  const standing = crowds(before);
  expect(standing).toHaveLength(1);
  let met = 0;
  for (const h of suggestTopology(source))
    for (const c of h.candidates) {
      checkChoice(source, before, h, c);
      const now = crowds(warningsOf(paste(source, h, c.insertText)));
      if (now.length !== 2 || now[1] !== standing[0]) continue;
      met++;
      expect(c.warnings?.filter((w) => w.code === "W_ANNOTATION_OVERLAP").map((w) => w.message)).toEqual([now[0]]);
      expect(c.standingWarnings).toBeUndefined();
    }
  expect(met).toBeGreaterThan(0);
});

// A bath reached through the bedroom. Its new door can leave the walk from the front door a shorter or a longer detour.
it.each([
  ["shorter", 8100, 4100, 2600, 4600, 2400, 700, 5100, ""],
  ["longer", 8600, 2700, 2500, 3500, 5300, 900, 2900, "furniture table at (2100,1100) size 1400x500"],
] as const)(
  "lists a standing walk that gets %s apart from what a door adds",
  (way, H, bed, bath, W, front, d1, d2, more) => {
    const source = `plan "P" {
    room id=hall at (0,0) size 1200x${H} uses hall
    room id=bed at (1200,0) size ${W}x${bed} uses bedroom
    room id=bath at (1200,${bed}) size ${W}x${bath} uses bath
    walls from rooms exterior 200 partition 100
    door id=front on hall.left at ${front} from start width 900
    door id=d1 at (1200,${d1}) width 800
    door id=d2 at (${d2},${bed}) width 800
    ${more}
  }`;
    const ruleset = { maxDetourRatio: 1.3 };
    const walks = (text: string) => lint(text, { ruleset }).filter((d) => d.code === "W_CIRCUITOUS_PATH");
    const ratio = (message: string) => Number(/ is ([\d.]+)×/.exec(message)![1]);
    const hint = suggestTopology(source, { ruleset }).find((h) => h.code === "W_BATH_VIA_BEDROOM")!;
    let met = 0;
    for (const c of hint.candidates) {
      expect(codes(c)).not.toContain("W_CIRCUITOUS_PATH");
      const { added, rest } = news(walks(source), walks(paste(source, hint, c.insertText)));
      const listed = (c.standingWarnings ?? []).filter((w) => w.code === "W_CIRCUITOUS_PATH");
      expect(listed.map((w) => w.message)).toEqual(added.map((d) => d.message));
      for (const w of listed) {
        const was = rest.find((d) => d.message.replace(/is [\d.]+×/, "") === w.message.replace(/is [\d.]+×/, ""));
        if (!was) continue; // Measured from another entrance now.
        if (ratio(w.message) < ratio(was.message) === (way === "shorter")) met++;
      }
    }
    expect(met).toBeGreaterThan(0);
  },
);

it("prints a standing warning apart in the CLI", async () => {
  // A wall down the hall sends every walk round its end, so the new door shortens the detour and leaves it too long.
  const input = `plan "P" {
    room id=hall at (0,0) size 2400x9000 uses hall
    room id=bed at (2400,0) size 4000x5400 uses bedroom
    room id=bath at (2400,5400) size 4000x2400 uses bath
    walls from rooms exterior 200 partition 100
    wall partition thickness 100 { (1200,1800) (1200,9000) }
    door id=front on hall.left at 6600 from start width 900
    door id=d1 at (2400,700) width 800
    door id=d2 at (6000,5400) width 800
  }`;
  const { stdout } = await runArch(["suggest", "-"], { input });
  expect(stdout).toMatch(/^ {4}~ standing W_CIRCUITOUS_PATH now reads: The walk from .*× the straight-line/m);
  expect(stdout).not.toContain("adds W_CIRCUITOUS_PATH");
});

it("moves the one window of an empty plan off the door suggested before it, where the grid redraws it", () => {
  const source = `plan "P" {
    grid 650
    room id=a at (0,0) size 6500x6500 uses bedroom
    wall id=w exterior thickness 200 { (0,0) (6500,0) }
  }`;
  const hints = suggestTopology(source);
  const place = (code: string) => {
    const { candidates } = hints.find((h) => h.code === code)!;
    expect(candidates).toHaveLength(1);
    const [, pct, width] = / at ([\d.]+)% width (\d+)/.exec(candidates[0]!.insertText)!;
    return { at: Number(pct) * 65, half: Number(width) / 2 };
  };
  const [door, window] = [place("W_NO_ENTRANCE"), place("W_BEDROOM_NO_WINDOW")];
  expect(door.at).toBe(3250);
  expect(Math.abs(door.at - window.at)).toBeGreaterThan(door.half + window.half);
  const both = hints.reduce((text, h) => paste(text, h, h.candidates[0]!.insertText), source);
  expect(compile(both).errors).toEqual([]);
});

/** Rooms in a row with scattered tables. One plan in two is on a grid; half are mirrored, half swapped. */
function randomPlan(i: number): string {
  const random = rng(0x916000 + i);
  const grid = [0, 50, 100, 0][i % 4]!;
  const unit = grid || 1;
  const pick = (a: number, b: number, step = 1) => a + Math.floor((random() * (b - a)) / step) * step;
  const first = pick(2200, 4200, unit);
  const W = first + pick(2200, 4200, unit);
  const D = pick(2600, 4600, unit);
  const box = facing(((i >> 2) & 7) as number, W, D);
  const swapped = ((i >> 2) & 4) !== 0;
  const lines = [
    `room id=a ${box(0, 0, first, D)} uses living`,
    `room id=b ${box(first, 0, W - first, D)} uses ${["office", "bedroom", "storage", "bath"][pick(0, 4)]}`,
    `walls from rooms exterior 200 partition ${[100, 200, 300][pick(0, 3)]}`,
    `door on a.${swapped ? "left" : "top"} at center width 900`,
  ];
  for (const [x, w] of [
    [0, first],
    [first, W - first],
  ] as const) {
    for (let n = pick(0, 4); n > 0; n--) {
      const [pw, ph] = [pick(300, 1400, 50), pick(300, 1000, 50)];
      lines.push(
        `furniture table ${box(x + 150 + pick(0, Math.max(1, w - pw - 300)), 150 + pick(0, Math.max(1, D - ph - 300)), pw, ph)}`,
      );
    }
  }
  return `plan "P" {\n${grid ? `grid ${grid}\n` : ""}${lines.join("\n")}\n}`;
}

const seen = { plans: 0, choices: 0, warned: 0 };
it.each(Array.from({ length: 50 }, (_, i) => i))(
  "every choice on random furnished plans says what it adds, batch %i",
  (batch) => {
    for (let i = batch * 6; i < batch * 6 + 6; i++) {
      const source = randomPlan(i);
      const before = warningsOf(source);
      seen.plans++;
      for (const h of suggestTopology(source))
        for (const c of h.candidates) {
          seen.choices++;
          if (c.warnings) seen.warned++;
          checkChoice(source, before, h, c);
        }
    }
  },
);
afterAll(() => {
  if (seen.plans < 300) return; // A filtered run.
  expect(seen.choices).toBeGreaterThan(600);
  expect(seen.warned).toBeGreaterThan(10);
});

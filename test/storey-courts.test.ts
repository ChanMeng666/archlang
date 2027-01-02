/** Storey access in review sheets, intent and taste, including the no-street fallback (RM9.659). */
import { expect, it } from "vitest";
import { storeyGroundOf } from "../src/analyze/ground-walk.js";
import {
  describe as facts,
  lintWithCoverage,
  resolvePlan,
  suggestTopology,
  taste,
  validateIntent,
} from "../src/index.js";
import { buildReviewSheet } from "../src/cli/review.js";

const house = `
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,5000) }
  room id=bed at (0,0) size 4000x5000 label "" uses bedroom
  room id=day at (4000,0) size 4000x5000 label "家" uses living
  opening id=through on mid at 2500 width 900
  door id=back on shell at 15000 width 900`;
const wall = "wall id=yard exterior thickness 200 { (0,5000) (0,11000) (4000,11000) (8000,11000) (8000,5000) }";
const patio = "outdoor id=green patio at (100,5100) size 7800x5800";
const street = "outdoor driveway at (0,-3000) size 8000x2900";
const front = "door id=front on shell at 2000 width 900";
const plan = (more: string) => `plan "Home" { ${house}\n ${more}\n }`;
const inferred = "courtyard closure inferred from walls";
const sheet = (source: string, level?: number) => {
  const result = buildReviewSheet(source, { level });
  if ("kind" in result) throw new Error(result.kind);
  return result.svg;
};

it("puts the inference on the affected sheet only, even with no entrance to caption", () => {
  const two = `plan "Two" {
    level -1 { ${house} }
    level 2 { ${house} ${wall} }
  }`;
  const summary = facts(two);
  expect(summary.ok).toBe(true);
  expect(summary.levels!.map((s) => s.access.entrances)).toEqual([["back"], []]);
  expect(sheet(two, -1)).not.toContain(inferred);
  expect(sheet(two, 2).split(inferred)).toHaveLength(2);
  expect(validateIntent(two, { reachable: true }).assertions[0]!.detail).toContain("Access on level 2: " + inferred);
});

it("qualifies scored and unscored entrance criteria and reachable, including named ground", () => {
  for (const entry of ["", front]) {
    const source = plan(`${wall} ${patio} ${entry}`);
    const summary = facts(source);
    expect(summary.ok).toBe(true);
    expect(summary.access.edges.find((e) => e.doorId === "back")?.closedGround).toBe("green");
    expect(summary.access.entrances).toEqual(entry ? ["front"] : []);
    const claim = validateIntent(source, { reachable: true }).assertions[0]!;
    expect(claim.pass).toBe(Boolean(entry));
    expect(claim.detail).toContain(inferred);
    const report = taste(source);
    expect(report.criteria.filter((c) => c.message.includes(inferred)).map((c) => c.id)).toEqual(["R3", "R14", "R38"]);
    expect(report.criteria.find((c) => c.id === "R3")!.assessable).toBe(Boolean(entry));
  }
});

it("distinguishes an open wall, a gate and a street check, even with the same closedGround id", () => {
  for (const [more, closed] of [
    [wall.replace("(8000,5000)", "(8000,5300)"), false],
    [wall + " opening on yard at 9000 width 1000", false],
    [wall + " " + street, true],
  ] as const) {
    const source = plan(`${more} ${patio}`);
    const summary = facts(source);
    expect(summary.ok).toBe(true);
    expect(summary.access.edges.find((e) => e.doorId === "back")?.closedGround).toBe(closed ? "green" : undefined);
    expect(sheet(source)).not.toContain(inferred);
    expect(validateIntent(source, { reachable: true }).assertions[0]!.detail).not.toContain(inferred);
    expect(taste(source).criteria.some((c) => c.message.includes(inferred))).toBe(false);
  }
});

// The 40 × 40 crossings use all 1,600 contacts. The shell takes the storey past the cap.
const grid = `for i in 0..40 {
    wall partition thickness 100 { (20000,i*1000) (61000,i*1000) }
    wall partition thickness 100 { (20500+i*1000,-500) (20500+i*1000,41000) }
  }`;
it("keeps the old entrance on a refused wall reading but discloses the limit", () => {
  const source = plan(wall + "\n" + grid);
  const summary = facts(source);
  expect(summary.ok).toBe(true);
  expect(summary.access.entrances).toEqual(["back"]);
  expect(summary.access).toMatchObject({ walled_courts_omitted: "budget" });
  expect(summary.access.closed_ground_omitted).toBeUndefined();
  const claim = validateIntent(source, { reachable: true }).assertions[0]!;
  expect(claim.pass).toBe(true);
  expect(claim.detail).toContain("courtyard check reached its work limit");
  expect(claim.detail).not.toContain(inferred);
  // The same yard read in full needs an entrance, so an unread one is no all-clear (RM9.864).
  const offers = (text: string) => {
    let incomplete = false;
    const codes = suggestTopology(text, {}, () => {
      incomplete = true;
    }).map((s) => s.code);
    return { codes, incomplete };
  };
  const read = offers(plan(wall));
  expect(read.codes).toContain("W_NO_ENTRANCE");
  expect(read.incomplete).toBe(false);
  const refused = offers(source);
  expect(refused.codes).not.toContain("W_NO_ENTRANCE");
  expect(refused.incomplete).toBe(true);
});

// Two distant rooms consume the floor allowance without touching the yard.
// The 365-edge room fits on the micron grid. Off it, a further 365²
// distance reads exceed the remaining allowance after the initial charge.
const farRooms = (y: number, count: number): string => {
  const far = (x: number, n: number, y: number) => {
    const top = Array.from({ length: n }, (_, i) => `(${x + i * 100},${y})`).join(" ");
    return `room polygon ${top} (${x + (n - 1) * 100},3000) (${x},3000) label "Far" uses living`;
  };
  return `${far(20000, 363, y)}\n${far(70000, count, 0)}`;
};

it.each([
  [0, 55, "no-entrance"],
  [0.00001, 45, "no-entrance"],
  [0.00001, 55, "walled-courts-budget"],
] as const)("reports the court reading at y=%s with %i points on the second room (%s)", (y, count, reason) => {
  const source = plan(`${wall}\n${farRooms(y, count)}`);
  const reach = lintWithCoverage(source).coverage!.families.find((f) => f.family === "reachability")!;
  expect(reach.skipped?.map((s) => s.reason)).toEqual([reason]);
  if (reason === "walled-courts-budget") {
    expect(reach.status).toBe("partial");
    expect(facts(source).access).toMatchObject({ entrances: ["back"], walled_courts_omitted: "budget" });
  }
});

it("only qualifies an entrance whose outward probe could be in an unchecked court", () => {
  const source = plan(grid);
  const summary = facts(source);
  expect(summary.ok).toBe(true);
  expect(summary.access.entrances).toEqual(["back"]);
  expect(summary.access).not.toHaveProperty("walled_courts_omitted");
  expect(validateIntent(source, { reachable: true }).assertions[0]!.detail).not.toContain("courtyard check");
  const coverage = (s: string) => lintWithCoverage(s).coverage!.families.find((f) => f.family === "reachability")!;
  expect(coverage(source)).toEqual({ family: "reachability", status: "ran" });
  const court = plan(wall + "\n" + grid);
  expect(coverage(court)).toMatchObject({ status: "partial", skipped: [{ reason: "walled-courts-budget" }] });
  expect(coverage(plan(wall)).skipped?.map((s) => s.reason)).toEqual(["no-entrance"]);
  // This door opens onto a balcony, never a courtyard, even when the walls cannot be read.
  expect(facts(plan(wall + "\n" + grid + "\n" + patio.replace("patio", "balcony"))).access).not.toHaveProperty(
    "walled_courts_omitted",
  );
});

it("discloses a street budget fallback without calling it a walled court", () => {
  const source = plan(`${wall} ${patio} ${street}
    for i in 0..199 { outdoor lawn at (100+i*20,5200) size 200x150 }`);
  const summary = facts(source);
  expect(summary.ok).toBe(true);
  expect(summary.access.closed_ground_omitted).toBe("budget");
  const note = "street or path check reached its step limit";
  expect(sheet(source)).toContain(note);
  expect(validateIntent(source, { reachable: true }).assertions[0]!.detail).toContain(note);
  expect(taste(source).criteria.find((c) => c.id === "R3")!.message).toContain(note);
});

it.each([
  ["a street check, with no outside door", false, false],
  ["a street check, with the front door on the drive", false, true],
  ["a court check, with no outside door", true, false],
])("withholds a door onto a yard it could not read, and says so: %s", (_, court, entry) => {
  // The opening between the rooms goes too, so the one by the yard needs a way in.
  const shut = plan(court ? wall : `${wall} ${patio} ${street} ${entry ? front : ""}`)
    .replace(/door id=back .*/, "")
    .replace(/opening id=through .*/, entry ? "" : "$&");
  const close = shut.lastIndexOf("}");
  const lawns = "for i in 0..199 { outdoor lawn at (100+i*20,5200) size 200x150 }";
  const search = (source: string) => {
    let incomplete = false;
    const hints = suggestTopology(source, {}, () => {
      incomplete = true;
    });
    const hint = hints.find((h) => h.code === (entry ? "W_ROOM_UNREACHABLE" : "W_NO_ENTRANCE"))!;
    return { incomplete, doors: hint.candidates.map((c) => c.insertText) };
  };
  const paste = (source: string, door: string) => `${source.slice(0, source.lastIndexOf("}"))}\n${door}\n}`;
  const wayOut = ["door on shell at 40.385% width 900", "door on shell at 23.077% width 900"];
  const yard = "door on shell at 57.692% width 900";
  const inside = entry ? ["door on mid at 50% width 900"] : [];
  expect(search(shut)).toEqual({ incomplete: false, doors: [...wayOut, ...inside] });
  expect(facts(paste(shut, yard)).access.entrances).toEqual(entry ? ["front"] : []);

  const big = `${shut.slice(0, close)}\n${court ? grid : lawns}\n}`;
  const reading = () => JSON.stringify([facts(big), lintWithCoverage(big).coverage]);
  const before = reading();
  expect(search(big)).toEqual({ incomplete: true, doors: [...wayOut, ...inside] });
  // The search read ground the plan's own doors never asked about: no later reader of the plan may see that.
  expect(reading()).toBe(before);
  for (const door of wayOut) expect(facts(paste(big, door)).access.entrances).toHaveLength(entry ? 2 : 1);
});

it("says so where the court behind a gate onto water could not be read, on a storey that draws a street (RM9.1017)", () => {
  const yard = wall + " opening id=gate on yard at 9000 width 1000";
  const pond = "outdoor id=pond water at (1000,11100) size 5000x3000";
  const answers = (more: string) => {
    const source = plan(`${more} ${street}`);
    const { ok, access } = facts(source);
    expect(ok).toBe(true);
    let incomplete = false;
    suggestTopology(source, {}, () => {
      incomplete = true;
    });
    const reach = lintWithCoverage(source).coverage!.families.find((f) => f.family === "reachability")!;
    return {
      entrances: access.entrances,
      omitted: [access.closed_ground_omitted, access.walled_courts_omitted],
      skipped: reach.skipped?.map((s) => s.reason),
      incomplete,
    };
  };
  const silent = { entrances: ["back"], omitted: [undefined, undefined], skipped: undefined, incomplete: false };
  // Read in full, the only gate opens onto the pond, so the yard is shut and its door is no way in.
  expect(answers(`${yard} ${pond}`)).toEqual({ ...silent, entrances: [], skipped: ["no-entrance"] });
  expect(answers(`${yard} ${pond}\n${grid}`)).toEqual({
    entrances: ["back"],
    omitted: [undefined, "budget"],
    skipped: ["walled-courts-budget"],
    incomplete: true,
  });
  // Nothing is in doubt where no gate opens onto water, or where the door is on the street's side.
  const far = pond.replace("(1000,11100)", "(1000,20000)");
  const unread = (more: string) => plan(`${more} ${street}\n${grid}`);
  for (const source of [unread(yard), unread(`${yard} ${far}`), unread(`${yard} ${pond}`).replace("15000", "2000")])
    expect(facts(source).access, source.slice(0, 900)).not.toHaveProperty("walled_courts_omitted");
});

it("leaves a search for an entrance incomplete beside such a court (RM9.1017)", () => {
  const source = plan(`${wall} opening id=gate on yard at 9000 width 1000
    outdoor id=pond water at (1000,11100) size 5000x3000 ${street}\n${grid}`);
  // With no door outside yet, a door that `suggest` would put on the yard's side is in doubt too.
  let incomplete = false;
  suggestTopology(source.replace(/door id=back .*/, ""), {}, () => {
    incomplete = true;
  });
  expect(incomplete).toBe(true);
});

it("qualifies the depth score for an unnamed court without dismissing a real outside entrance", () => {
  const source = plan(wall + " " + front);
  expect(facts(source).access.entrances).toEqual(["front"]);
  const depth = taste(source).criteria.find((c) => c.id === "R3")!;
  expect(depth.assessable).toBe(true);
  expect(depth.message).toContain(inferred);
});

it("keeps the street fallback visible in the reachable detail", () => {
  const source = plan(`${patio} ${street}
    for i in 0..199 { outdoor lawn at (100+i*20,5200) size 200x150 }`);
  expect(facts(source).access.closed_ground_omitted).toBe("budget");
  expect(validateIntent(source, { reachable: true }).assertions[0]!.detail).toContain("street or path check");
});

it("reports the lower wall limit only upstairs when only the upper storey needs a ground probe", () => {
  const source = `plan "Below" {
    level 0 { ${grid} }
    level 1 { ${house} ${wall} }
  }`;
  const summary = facts(source);
  expect(summary.ok).toBe(true);
  expect(summary.access).not.toHaveProperty("walled_courts_omitted");
  expect(summary.levels![1]!.access).toMatchObject({ entrances: ["back"], walled_courts_omitted: "budget" });
  const reach = lintWithCoverage(source).coverage!.families.find((f) => f.family === "reachability")!;
  expect(reach.skipped).toContainEqual(expect.objectContaining({ reason: "walled-courts-budget", levels: [1] }));
  // The other side of this house opens onto the street. The same unread storey is irrelevant there.
  const outside = facts(source.replace("at 15000", "at 2000"));
  expect(outside.ok).toBe(true);
  expect(outside.levels![1]!.access).not.toHaveProperty("walled_courts_omitted");
});

it("identifies the court check that depends on an unread storey at the other end of a stair", () => {
  const source = `plan "Above" {
    level 0 { ${house} ${wall}
      stair id=st at (500,500) size 1000x2600 dir up
    }
    level 2 {
      room at (0,0) size 8000x5000
      stair id=st at (500,500) size 1000x2600 dir down
      ${grid}
    }
  }`;
  const summary = facts(source);
  expect(summary.ok).toBe(true);
  expect(summary.access).toMatchObject({ entrances: ["back"], walled_courts_omitted: "budget" });
  expect(summary.levels![1]!.access).not.toHaveProperty("walled_courts_omitted");
});

/** A pen whose only gate opens onto water drawn inside it, apart from the house and its yard. */
const pen = `wall id=pen exterior thickness 200 { (12000,0) (16000,0) (16000,4000) (12000,4000) close }
  opening id=gate on pen at 2000 width 1000
  outdoor water at (12100,100) size 3000x2000`;

const ownSluice = `${wall} opening id=sluice on yard at 9000 width 1000
  outdoor id=pond water at (1000,11100) size 5000x3000`;
const secondYard = `${wall} wall id=far exterior thickness 200 { (0,11000) (0,15000) (8000,15000) (8000,11000) }
  opening id=between on yard at 9000 width 1000
  opening id=sluice on far at 8000 width 1000
  outdoor id=pond water at (1000,15100) size 6000x2000`;
it.each([
  ["a yard with no gate", wall, false],
  ["a yard beside another court with a gate onto water", `${wall} ${pen}`, false],
  ["a yard with a gate onto water", ownSluice, true],
  ["a yard a dry gate joins to one with a gate onto water", secondYard, true],
  ["such a pair with a dry gate out", `${secondYard} opening id=out on far at 2000 width 1000`, false],
])("leaves only what a gate onto water may shut in doubt: %s (RM9.1017)", { timeout: 60_000 }, (_, ground, doubt) => {
  // The storey upstairs is past the cap, so which of the yards below lie open to its stair is not read.
  const source = `plan "Above" {
    level 0 { ${house} ${ground} ${street}
      stair id=st at (500,500) size 1000x2600 dir up
    }
    level 2 {
      room at (0,0) size 8000x5000
      stair id=st at (500,500) size 1000x2600 dir down
      ${grid}
    }
  }`;
  const { ok, access } = facts(source);
  expect(ok).toBe(true);
  expect(access.entrances).toEqual(["back"]);
  expect(access.walled_courts_omitted).toBe(doubt ? "budget" : undefined);
  const reach = lintWithCoverage(source).coverage!.families.find((f) => f.family === "reachability")!;
  expect(reach.skipped?.some((s) => s.reason === "walled-courts-budget") ?? false).toBe(doubt);
  let incomplete = false;
  suggestTopology(source, {}, () => {
    incomplete = true;
  });
  expect(incomplete).toBe(doubt);
});

it("doubts the same courts where the walls are read and the floors are not (RM9.1017)", () => {
  const omitted = (ground: string) => {
    const { ok, access } = facts(plan(`${ground} ${street}\n${farRooms(0.00001, 55)}`));
    expect(ok).toBe(true);
    return access.walled_courts_omitted;
  };
  expect(omitted(`${wall} ${pen}`)).toBeUndefined();
  expect(omitted(ownSluice)).toBe("budget");
  expect(omitted(secondYard)).toBe("budget");
  expect(omitted(`${secondYard} opening id=out on far at 2000 width 1000`)).toBeUndefined();
});

it("pays for every wall a probe of an unread court reads before it reads one, at each line asked (RM9.1017)", () => {
  const yard = `${wall} opening id=gate on yard at 9000 width 1000 outdoor water at (1000,11100) size 5000x3000`;
  for (const ground of [`${yard} ${street}`, wall]) {
    const { ir } = resolvePlan(plan(`${ground}\n${grid}`));
    const reads = ir!.walls.reduce((n, w) => n + 1 + w.points.length, 0);
    const [a, b] = [
      { x: 1000, y: 5200 },
      { x: 7000, y: 5200 },
    ];
    for (let ask = 0; ask < 2; ask++) {
      const log: unknown[] = [];
      storeyGroundOf(ir!).closedAlong(
        a,
        b,
        (n) => log.push(n),
        () => log.push("unread"),
      );
      expect(log.slice(0, log.indexOf("unread"))).toContain(reads);
    }
    // A meter that has run out stops it before the walls are read.
    const spent = storeyGroundOf({ ...ir! });
    const stop = new Error("spent");
    const pay = (n: number) => {
      if (n === reads) throw stop;
    };
    let unread = false;
    expect(() =>
      spent.closedAlong(a, b, pay, () => {
        unread = true;
      }),
    ).toThrow(stop);
    expect(unread).toBe(false);
  }
});

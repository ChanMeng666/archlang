/** Earlier checks against a new draft (AF143): each line says what still holds, what to look at again and what nobody can tell, and no old check covers a change. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compile } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import { main, PARTS, recheck, seen } from "../tools/quantity-review/recheck.mjs";

type Json = any;
const dir = "tools/quantity-review/";
const read = (name: string) => readFileSync(`${dir}${name}`, "utf8");
const files = [
  "face.arch",
  "recheck-before.json",
  "recheck-after.arch",
  "recheck-after.json",
  "recheck-log.json",
] as const;
const [plan, first] = [read(files[0]), read(files[1])];
const REFER = "for reference";
const AGAIN = "check again";
const UNSURE = "cannot tell";

const clone = (v: Json): Json => JSON.parse(JSON.stringify(v));
const text = (v: Json) => JSON.stringify(v);
/** The host file of the next draft, with every figure as it was. The shed stays in force. */
function nextHost(): Json {
  const host = JSON.parse(first);
  host.quantities.draft = "B";
  host.quantities.drafts = ["A", "B"];
  for (const row of host.quantities.rows) row.drafts = ["A", "B"];
  return host;
}
const step = (from: string, to: string, id = "m1", more = {}) => {
  const [a, b] = [seen({ plan: "", host: from }).host, seen({ plan: "", host: to }).host];
  return { id, tool: "recheck", file: "host.json", from: a, to: b, text: to, ...more };
};
const checksOf = (host: Json, saw: Json, more = {}) =>
  host.quantities.expected.map((item: Json, i: number) => ({
    id: `c${i + 1}`,
    kind: "checked",
    line: item.id,
    parts: PARTS,
    value: host.quantities.rows[i].value ?? null,
    saw,
    by: "Ann",
    ...more,
  }));

type Edit = (host: Json) => unknown;
type Setup = {
  plan?: string;
  was?: Edit;
  wasPlan?: string;
  now?: Edit;
  checks?: (c: Json[]) => Json[];
  materials?: (from: string, to: string) => Json;
};
/** Every line was checked on draft A. `was` edits both host files, and `now` only the later one. */
function run({ plan: next = plan, was, wasPlan = plan, now, checks = (c) => c, materials }: Setup = {}) {
  for (const source of [wasPlan, next])
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const [a, b] = [JSON.parse(first), nextHost()];
  for (const host of [a, b]) was?.(host);
  now?.(b);
  const [before, after] = [
    { plan: wasPlan, host: text(a) },
    { plan: next, host: text(b) },
  ];
  const log = {
    materials: materials ? materials(before.host, after.host) : [step(before.host, after.host)],
    checks: checks(checksOf(a, seen(before))),
  };
  return recheck({ before, after, log: text(log) });
}
const verdicts = (report: Json) => Object.fromEntries(report.lines.map((l: Json) => [l.id, l.verdict]));
const lineOf = (report: Json, id: string) => report.lines.find((l: Json) => l.id === id);
const back = (report: Json) => report.toCheck;
/** Just these lines go back, each for this reason in this part. */
function only(report: Json, ids: string[], part: string, reason: RegExp, verdict: string | null = AGAIN) {
  expect(back(report)).toEqual(ids);
  for (const id of ids) {
    const found = lineOf(report, id).parts[part];
    if (verdict) expect(found.verdict).toBe(verdict);
    else expect(found.verdict).not.toBe(REFER);
    expect(found.reasons.map((r: Json) => r.reason).join("\n")).toMatch(reason);
    for (const c of report.checks) if (c.line === id) expect(c.verdict).not.toBe(REFER);
  }
}
/** Nobody knows how far it goes, so nothing of the old checks is left and no total is given. */
function whole(report: Json, reason: RegExp) {
  expect(report.wholeList.join("\n")).toMatch(reason);
  const live = report.lines.filter((l: Json) => l.state !== "withdrawn");
  expect(live.every((l: Json) => l.verdict !== REFER)).toBe(true);
  expect(report.checks.every((c: Json) => c.verdict !== REFER)).toBe(true);
  expect(report.handOver.every((t: Json) => t.total === null)).toBe(true);
}
const swap = (source: string, old: string, put: string) => {
  expect(source.split(old)).toHaveLength(2);
  return source.replace(old, put);
};
const add = (source: string, statement: string) => source.replace(/\}\s*$/, `  ${statement}\n}\n`);
const row = (host: Json, id: string) => host.quantities.rows.find((r: Json) => r.id === id);
const FACES = ["north net", "north length", "east gross", "south gross"];
const AREAS = ["north net", "east gross", "south gross"];
/** The shed has no face in the plan. With a plan that moved it goes back every time, so most tests leave it out. */
const noShed: Edit = (host) => {
  host.items = 4;
  host.quantities.expected.pop();
  host.quantities.rows.pop();
};
const still = (setup: Setup) => run({ was: noShed, ...setup });

it("sorts the earlier checks of the example", () => {
  let out = "";
  expect(
    main(
      files.map((f) => dir + f),
      (s: string) => {
        out = s;
      },
    ),
  ).toBe(1);
  const report = JSON.parse(out);
  expect(report.wholeList).toEqual([]);
  expect(report.lines.map((l: Json) => [l.id, l.state, l.verdict])).toEqual([
    ["north net", "kept", AGAIN],
    ["north length", "kept", REFER],
    ["east gross", "kept", AGAIN],
    ["south gross", "kept", REFER],
    ["shed net", "withdrawn", AGAIN],
  ]);
  expect(report.toCheck).toEqual(["north net", "east gross"]);
  // The wall under the new detail is as long and as high as it was.
  expect(Object.entries(lineOf(report, "east gross").parts).map(([k, v]: Json) => [k, v.verdict])).toEqual([
    ["geometry", REFER],
    ["construction", AGAIN],
    ["method", REFER],
    ["scope", REFER],
    ["record", REFER],
  ]);
  // The row of the revision sheet, with both values and the line in each draft.
  expect(lineOf(report, "north net").parts.geometry.reasons[0].rows).toEqual(["change.1.window.W1.position"]);
  expect(report.revision).toEqual([
    {
      no: "change.1.window.W1.position",
      before: "(2500, 0) mm",
      after: "(3000, 0) mm",
      sources: [
        { file: "face.arch", version: "before", line: 10 },
        { file: "recheck-after.arch", version: "after", line: 10 },
      ],
    },
  ]);
  expect(JSON.stringify(report)).not.toContain(process.cwd());
  expect(report.approves).toBe("nothing");
  const err = vi.fn();
  expect(main([], vi.fn(), err)).toBe(1);
  expect(err).toHaveBeenCalledWith(expect.stringMatching(/^usage/));
});

it("hands on only what is still commissioned and keeps the withdrawn row", () => {
  const report = recheck({
    before: { plan, host: first },
    after: { plan: read(files[2]), host: read(files[3]) },
    log: read(files[4]),
  });
  expect(report.handOver.map((t: Json) => [t.method, t.total, t.countedSoFar, t.toCheck])).toEqual([
    ["net face", null, "14.40", ["north net"]],
    ["length", "6.000", "6.000", []],
    ["gross face", null, "27.00", ["east gross"]],
  ]);
  expect(report.history.find((r: Json) => r.id === "r5")).toMatchObject({ value: "3.60", use: "withdrawn" });
  // The row can also be gone from the later file.
  const gone = run({
    now: (h) => {
      noShed(h);
      h.commission = { scopes: [h.commission.scopes[0]], withdrawn: ["shed"] };
    },
  });
  expect(gone.history.find((r: Json) => r.id === "r5")).toMatchObject({ value: "3.60", use: "earlier host file only" });
  expect(lineOf(gone, "shed net")).toMatchObject({ state: "withdrawn", before: { value: "3.60" }, after: null });
  expect(gone.toCheck).toEqual([]);
  expect(gone.handOver.map((t: Json) => t.total)).toEqual(["14.40", "6.000", "27.00"]);
  // With everything withdrawn there is nothing to hand on, and no old check is left.
  const none = run({ now: (h) => (h.commission = { scopes: [], withdrawn: ["house", "shed"] }) });
  expect([none.handOver, none.toCheck, none.wholeList]).toEqual([[], [], []]);
  expect(none.checks.every((c: Json) => c.verdict === AGAIN)).toBe(true);
  // A scope that is gone without a word may have been forgotten.
  whole(run({ now: (h) => h.commission.scopes.pop() }), /the scope shed is gone/);
  // One confirmation cannot hold a withdrawn row and a current one.
  const across = (h: Json) => {
    h.quantities.confirmations = [{ id: "both", counts: ["r1"], insteadOf: ["r5"], value: "14.40", by: "Ann" }];
    h.commission = { scopes: [h.commission.scopes[0]], withdrawn: ["shed"] };
  };
  whole(run({ now: across }), /both counts across a withdrawn scope/);
});

const handed = (report: Json) =>
  report.handOver.map((t: Json) => [t.stage, t.method, t.unit, t.total, t.countedSoFar, t.toCheck]);
const NET = ["drawn", "net face", "m2", "18.00", "18.00", []];
const LENGTH = ["drawn", "length", "m", "6.000", "6.000", []];
const GROSS = ["drawn", "gross face", "m2", "27.00", "27.00", []];

it("does not take a line for withdrawn because it was moved into a withdrawn scope", () => {
  const shedOut: Edit = (h) => (h.commission = { scopes: [h.commission.scopes[0]], withdrawn: ["shed"] });
  const into: Edit = (h) => {
    h.quantities.expected[2].scope = "shed";
    row(h, "r3").of.scope = "shed";
  };
  const report = run({
    now: (h) => {
      shedOut(h);
      into(h);
    },
  });
  only(report, ["east gross"], "record", /another thing now/);
  expect(lineOf(report, "east gross").state).toBe("kept");
  expect(lineOf(report, "shed net").state).toBe("withdrawn");
  const net = ["drawn", "net face", "m2", "14.40", "14.40", []];
  expect(handed(report)).toEqual([net, LENGTH, ["drawn", "gross face", "m2", null, "16.20", ["east gross"]]]);
  // Its own scope was withdrawn as well, so nothing of it is wanted.
  const all = run({
    now: (h) => {
      h.commission = { scopes: [], withdrawn: ["house", "shed"] };
      into(h);
    },
  });
  expect([lineOf(all, "east gross").state, all.toCheck, all.handOver]).toEqual(["withdrawn", [], []]);
  // Out of a withdrawn scope into one in force, it is wanted and nobody checked it there.
  const rescued = run({
    now: (h) => {
      shedOut(h);
      h.quantities.expected[4].scope = "house";
      row(h, "r5").of.scope = "house";
    },
  });
  only(rescued, ["shed net"], "record", /another thing now/);
  expect(handed(rescued)).toEqual([["drawn", "net face", "m2", null, "18.00", ["shed net"]], LENGTH, GROSS]);
});

it("holds back the total that a line has left", () => {
  const drop =
    (at: number): Edit =>
    (h) => {
      h.items = 4;
      h.quantities.expected.splice(at, 1);
      h.quantities.rows.splice(at, 1);
    };
  const east = run({ now: drop(2) });
  only(east, ["east gross"], "record", /not on the list now/);
  expect(handed(east)).toEqual([NET, LENGTH, ["drawn", "gross face", "m2", null, "16.20", ["east gross"]]]);
  // The only line of its kind. Without a word its total would be missing and nobody would see it.
  const length = run({ now: drop(1) });
  only(length, ["north length"], "record", /not on the list now/);
  expect(handed(length)).toEqual([NET, GROSS, ["drawn", "length", "m", null, "0", ["north length"]]]);
  // Another method, unit or stage takes the line out of one total and into another. Both wait.
  const other = (key: string, value: string) =>
    run({
      now: (h) => {
        h.quantities.expected[2][key] = value;
        row(h, "r3").of[key] = value;
      },
    });
  const less = ["drawn", "gross face", "m2", null, "16.20", ["east gross"]];
  const method = other("method", "net face");
  expect(method.toCheck).toEqual(["east gross"]);
  expect(handed(method)).toEqual([["drawn", "net face", "m2", null, "28.80", ["east gross"]], LENGTH, less]);
  // A figure read off a drawing counts as drawn and nothing else, so there is none for the other stage.
  const planned = ["planned", "gross face", "m2", null, "0", ["east gross"]];
  expect(handed(other("stage", "planned"))).toEqual([NET, LENGTH, planned, less]);
  expect(handed(other("unit", "ft2"))).toEqual([
    NET,
    LENGTH,
    ["drawn", "gross face", "ft2", null, "10.80", ["east gross"]],
    less,
  ]);
});

it("refers to every check when only the draft's name is new", () => {
  const report = run();
  expect(Object.values(verdicts(report))).toEqual(Array(5).fill(REFER));
  expect([report.toCheck, report.wholeList]).toEqual([[], []]);
  expect(report.checks.every((c: Json) => c.verdict === REFER && !c.reasons.length)).toBe(true);
});

// ---- Against a second way of working it out ----

/** What the test knows of a draft without any script: lengths and heights in mm, and which detail says what. */
const base = {
  north: 2700,
  east: 2700,
  south: 2700,
  west: 2700,
  at: 2500,
  width: 1200,
  five: 1,
  six: 1,
  net: "1",
  gross: "1",
  covers: "four walls",
};
type World = typeof base;
const m2 = (mm2: number) => `${mm2 / 1e6}`;
/** Everything one line rests on, and its figure by hand. */
const byHand = (w: World): Json => ({
  "north net": [m2(6000 * w.north - w.width * 1500), w.north, w.at, w.width, w.net, w.covers],
  "north length": ["6", w.covers],
  "east gross": [m2(4000 * w.east), w.east, w.five, w.gross, w.covers],
  "south gross": [m2(6000 * w.south), w.south, w.six, w.gross, w.covers],
});
const drawn = (w: World) =>
  ["north", "east", "south", "west"]
    .reduce((s, id) => s.replace(new RegExp(`(wall id=${id} .*height) 2700`), `$1 ${w[id as "north"]}`), plan)
    .replace("at 2500 from start width 1200", `at ${w.at} from start width ${w.width}`);
function written(w: World, host: Json) {
  const hand = byHand(w);
  for (const r of host.quantities.rows) r.value = hand[host.quantities.expected[Number(r.id.slice(1)) - 1].id][0];
  for (const m of host.methods) m.revision = m.id === "net face" ? w.net : m.id === "gross face" ? w.gross : "1";
  host.commission.scopes[0].covers = w.covers;
  return host;
}
function reissued(w: World, host: Json) {
  if (w.five === 1 && w.six === 1) return;
  const e = host.evidence;
  e.issues.push({ sheet: "D-5", revision: "B", received: true, replaces: { sheet: "D-5", revision: "A" } });
  for (const [id, value] of [
    ["five", w.five],
    ["six", w.six],
  ] as const) {
    const old = e.statements.find((s: Json) => s.id === `${id}-A`);
    e.statements.push({ ...old, id: `${id}-B`, in: { ...old.in, revision: "B" }, value });
  }
}

it.each(["each change of the plan", "each other change", "several at once"])(
  "finds the same lines by hand: %s",
  (how) => {
    const other: World = {
      north: 3000,
      east: 3000,
      south: 2500,
      west: 2800,
      at: 3000,
      width: 1000,
      five: 2,
      six: 3,
      net: "2",
      gross: "2",
      covers: "three walls",
    };
    const keys = Object.keys(base) as (keyof World)[];
    const pick = (chosen: (keyof World)[]) =>
      ({ ...base, ...Object.fromEntries(chosen.map((k) => [k, other[k]])) }) as World;
    // Each change alone, each pair beside it and some larger sets.
    const several = (i: number) => keys.filter((_, j) => (i * j + j + i) % 4 === 0);
    const ones = keys.map((k) => [k]);
    const sets = how.startsWith("several")
      ? keys.slice(0, 6).map((_, i) => several(i))
      : how.endsWith("plan")
        ? [[], ...ones.slice(0, 6)]
        : ones.slice(6);
    let kept = 0;
    for (const set of sets) {
      const world = pick(set);
      const report = still({
        plan: drawn(world),
        was: (h) => {
          noShed(h);
          written(base, h);
        },
        now: (h) => {
          written(world, h);
          reissued(world, h);
        },
      });
      const [a, b] = [byHand(base), byHand(world)];
      const expected = FACES.filter((id) => JSON.stringify(a[id]) !== JSON.stringify(b[id]));
      expect([set, back(report)]).toEqual([set, expected]);
      for (const l of report.lines) expect(Number(l.after.value)).toBe(Number(b[l.id][0]));
      kept += FACES.length - expected.length;
    }
    expect(kept).toBeGreaterThan(4);
  },
);

it("sees two changes that cancel out in the total", () => {
  const tall = (source: string, wall: string, mm: number) =>
    source.replace(new RegExp(`(wall id=${wall} .*height) 2700`), `$1 ${mm}`);
  const report = still({
    plan: tall(tall(plan, "east", 3000), "south", 2500),
    now: (h) => {
      row(h, "r3").value = "12.00";
      row(h, "r4").value = "15.00";
    },
  });
  expect(report.handOver.find((t: Json) => t.method === "gross face").countedSoFar).toBe("27.00");
  only(report, ["east gross", "south gross"], "geometry", /changed: height, gross/);
  // Two of one line cancel out too: the window is narrower and taller.
  const window = swap(plan, "width 1200 sill 900 head 2400", "width 1000 sill 600 head 2400");
  only(still({ plan: window }), ["north net"], "geometry", /openings/);
});

// ---- Geometry ----

it("does not trust a figure that stayed while the plan moved", () => {
  const plan3000 = plan.replace(/(wall id=north .*height) 2700/, "$1 3000");
  const report = still({ plan: plan3000 });
  only(report, ["north net"], "geometry", /14\.40 m2 is not what the plan gives now/);
  expect(lineOf(report, "north net").parts.geometry.reasons.flatMap((r: Json) => r.rows ?? [])).toContain(
    "change.1.wall.north.height",
  );
  // Nor a figure that was wrong when it was checked.
  const wrong: Edit = (h) => {
    noShed(h);
    row(h, "r1").value = "14.50";
  };
  only(still({ was: wrong }), ["north net"], "geometry", /gives before/);
  const feet = (h: Json) => {
    noShed(h);
    h.quantities.expected[1].unit = "ft";
    row(h, "r2").of.unit = "ft";
  };
  only(still({ was: feet }), ["north length"], "geometry", /a length in ft is not compared/, UNSURE);
});

it("sends a length back when the wall got longer and the request still ends where it did", () => {
  const longer = swap(plan, "{ (0,0) (6000,0) }", "{ (0,0) (6000,0) (7000,0) }");
  const report = still({ plan: longer });
  const own = lineOf(report, "north length");
  expect([own.verdict, own.before.value, own.after.value]).toEqual([AGAIN, "6.000", "6.000"]);
  expect(lineOf(report, "south gross").verdict).toBe(REFER);
});

it("sends areas back when something it cannot place changed beside the walls", () => {
  // The side wall is thicker, and an end that runs to its outer corner would still say 75 mm.
  const thick = plan.replace("wall id=east exterior thickness 150", "wall id=east exterior thickness 300");
  expect(back(still({ plan: thick }))).toEqual(FACES);
  const column = add(plan, "column id=C1 at (3000,300) size 300x300");
  only(still({ plan: column }), AREAS, "geometry", /does not read/);
  only(still({ plan: add(plan, "column at (3000,300) size 300x300") }), AREAS, "geometry", /does not read/);
  const roof = (slope: number) => add(plan, `roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch ${slope}`);
  const level: Edit = (h) => {
    noShed(h);
    for (const face of Object.values(h.faces) as Json[]) face.request.top = { shape: "level", source: "Order 7" };
  };
  expect(back(still({ wasPlan: roof(30), plan: roof(30), was: level }))).toEqual([]);
  only(still({ wasPlan: roof(30), plan: roof(40), was: level }), AREAS, "geometry", /in a roof/);
});

it("leaves the areas alone when nothing that covers a wall changed", () => {
  // A dimension or a room's name covers no wall.
  expect(back(still({ plan: swap(plan, '"Studio"', '"Workshop"') }))).toEqual([]);
  expect(back(still({ plan: `# reviewed\n${plan}` }))).toEqual([]);
});

it("does not guess which wall an old check belongs to", () => {
  // Two walls of one height exchange their names. Each figure still agrees with the wall of its name.
  const two = add(
    add(plan, "wall id=p partition thickness 100 height 2000 { (1000,1000) (2000,1000) }"),
    "wall id=q partition thickness 100 height 2000 { (1000,2500) (2000,2500) }",
  );
  const crossed = two.replace("wall id=p", "wall id=x").replace("wall id=q", "wall id=p").replace("id=x", "id=q");
  const renamed = swap(two, "wall id=q", "wall id=z");
  const to = (h: Json) => (h.faces.q.request = at(h, "q", "z"));
  only(still({ wasPlan: two, plan: renamed, was: partitions, now: to }), ["q"], "geometry", /settled: candidate/);
  const report = still({ wasPlan: two, plan: crossed, was: partitions, now: (h) => exchange(h) });
  only(report, ["p", "q"], "geometry", /is not settled/, AGAIN);
  // An end that falls in a corner without naming its wall gives no length, in both drafts alike.
  const unnamed: Edit = (h) => {
    noShed(h);
    delete h.faces["north length"].request.bases[0].ends[0].meets;
  };
  only(still({ was: unnamed }), ["north length"], "geometry", /no length before: end 1 falls where west/, UNSURE);
  // A request for another basis is another measurement, even if the figure agrees.
  const moved = (h: Json) => (h.faces["north length"].request.bases[0].ends[0].source = "Order 9");
  only(still({ now: moved }), ["north length"], "geometry", /measures something else/);
  only(still({ now: (h) => delete h.faces["north length"] }), ["north length"], "geometry", /named only before/);
});
function partitions(h: Json, ids = ["p", "q"]) {
  noShed(h);
  for (const [id, y] of [
    ["p", 1000],
    ["q", 2500],
  ] as const) {
    if (!ids.includes(id)) continue;
    const item = { ...h.quantities.expected[1], id, part: id };
    const { id: _, ...of } = item;
    h.quantities.expected.push(item);
    h.quantities.rows.push({ ...row(h, "r2"), id: `r ${id}`, of: { project: h.project, ...of }, value: "1.000" });
    const ends = [1000, 2000].map((x) => ({ at: [x, y], source: "Order 7" }));
    const request = { project: h.project, level: null, wall: id, side: { toward: [1500, y - 500] } };
    h.faces[id] = { figure: "length", request: { ...request, bases: [{ name: "B", ends }] } };
    h.relies[id] = [];
  }
  h.items = h.quantities.expected.length;
}
const exchange = (h: Json) => ([h.faces.p.request, h.faces.q.request] = [at(h, "q", "p"), at(h, "p", "q")]);
const at = (h: Json, from: string, wall: string) => ({ ...h.faces[from].request, wall });

/** Two storeys of the same walls, with their own `slab` and `clear`. */
const walls = plan.slice(plan.indexOf("  wall id=north"), plan.lastIndexOf("}"));
const storeys = (one: string, two: string) =>
  `plan "One wall face" {\n  units mm\n  level 1 "G" height 3000 ${one} {\n${walls}  }\n  level 2 "U" height 3000 ${two} {\n${walls}  }\n}\n`;
const onLevel =
  (n: number): Edit =>
  (h) => {
    noShed(h);
    for (const face of Object.values(h.faces) as Json[]) face.request.level = n;
  };
const storeysBefore = storeys("slab 200", "slab 200 clear 2600");
const lower = onLevel(1);
const upper = onLevel(2);
const go = (was: Edit, one: string, two: string) => still({ wasPlan: storeysBefore, plan: storeys(one, two), was });
const clearOrSlab = /clear height or a slab/;

it("sends the areas of a storey back when its clear height changed", () => {
  expect(back(go(lower, "slab 200", "slab 200 clear 2600"))).toEqual([]);
  only(go(upper, "slab 200", "slab 200 clear 2500"), AREAS, "geometry", clearOrSlab);
  expect(back(go(lower, "slab 200", "slab 200 clear 2500"))).toEqual([]);
});

it("sends the areas of a storey back when the slab over it changed", () => {
  only(go(lower, "slab 200", "slab 250 clear 2600"), AREAS, "geometry", clearOrSlab);
  only(go(lower, "slab 200 clear 2700", "slab 200 clear 2600"), AREAS, "geometry", clearOrSlab);
  expect(back(go(upper, "slab 250", "slab 200 clear 2600"))).toEqual([]);
});

it("cannot tell whether a hand figure is what its face in the plan gives", () => {
  const byHandNow: Edit = (h) => Object.assign(row(h, "r2"), { kind: "manual", by: "estimator" });
  for (const value of ["6.000", "7.000"]) {
    const was: Edit = (h) => {
      byHandNow(h);
      row(h, "r2").value = value;
    };
    const checks = (c: Json[]) => c.map((x) => (x.line === "north length" ? { ...x, value } : x));
    only(run({ was, checks }), ["north length"], "geometry", /r2 is manual.* not compared/, UNSURE);
  }
});

it("sees an opening change that the revision sheet or the area alone would not show", () => {
  // A wall without an id has no row either, and its length does not say how thick it is.
  const bare = (mm: number) => add(plan, `wall partition thickness ${mm} height 2000 { (1000,1000) (2000,1000) }`);
  const was: Edit = (h) => {
    partitions(h, ["p"]);
    h.faces.p.request.wall = "partition_5";
  };
  expect(back(still({ wasPlan: bare(100), plan: bare(100), was }))).toEqual([]);
  only(still({ wasPlan: bare(100), plan: bare(120), was }), ["p"], "geometry", /changed: the wall's thickness/);
  // Without an id the window has no row of its own in the sheet.
  const nameless = swap(plan, "window id=W1", "window");
  const moved = swap(nameless, "north at 2500", "north at 3000");
  only(still({ wasPlan: nameless, plan: moved }), ["north net"], "geometry", /changed: openings/);
  // The hole is the same and the window in it is not.
  const sliding = swap(plan, "sill 900 head 2400", "sill 900 head 2400 sliding");
  only(still({ plan: sliding }), ["north net"], "geometry", /lists a change to the wall or to an opening/);
  const bareSliding = swap(nameless, "sill 900 head 2400", "sill 900 head 2400 sliding");
  const report = still({ wasPlan: nameless, plan: bareSliding });
  only(report, ["north net"], "geometry", /an opening without an id changed on this storey/);
  expect(lineOf(report, "north net").parts.geometry.reasons[0].rows).toEqual(["unpaired.1.window"]);
  // Another one on the storey could be this one under another wall, and no length or gross area has openings.
  const door = swap(plan, "door id=D1", "door");
  const wider = swap(door, "width 900", "width 1000");
  only(still({ wasPlan: door, plan: wider }), ["north net"], "geometry", /an opening without an id/);
});

it("sends every line back when the plan cannot be read or is another project's", () => {
  whole(still({ plan: swap(plan, 'plan "One wall face"', 'plan "Another"') }), /different names/);
  const a = { plan, host: first };
  const b = { plan: "plan {", host: text(nextHost()) };
  const log = text({ materials: [step(a.host, b.host)], checks: checksOf(JSON.parse(first), seen(a)) });
  whole(recheck({ before: a, after: b, log }), /does not resolve/);
});

it("says nothing of a hand figure without a face once the plan moved", () => {
  const moved = swap(plan, "W1 on north at 2500", "W1 on north at 3000");
  const report = run({ plan: moved });
  only(report, ["north net", "shed net"], "geometry", /changed|no face is named/, null);
});

// ---- Details ----

const B = { sheet: "D-5", revision: "B" };
/** Detail 5 and 6 come again, as they were unless `edit` says otherwise. */
const reissue =
  (edit: Edit = () => {}): Edit =>
  (h) => {
    reissued({ ...base, five: 1, six: 9 }, h);
    h.evidence.statements.find((s: Json) => s.id === "six-B").value = 1;
    edit(h.evidence);
  };
const five = (e: Json) => e.statements.find((s: Json) => s.id === "five-B");

it("keeps a detail that was repeated, and not one that says something else", () => {
  expect(back(run({ now: reissue() }))).toEqual([]);
  const east = ["east gross"];
  only(run({ now: reissue((e) => (five(e).value = 2)) }), east, "construction", /was 1 layer and is 2 layer/);
  // A person wrote the condition into the note, and no script reads it.
  only(run({ now: reissue((e) => (five(e).note = "double at wet rooms")) }), east, "construction", /other words/);
  only(run({ now: reissue((e) => (five(e).kind = "inferred")) }), east, "construction", /./, null);
  only(run({ now: reissue((e) => e.statements.splice(2, 1)) }), east, "construction", /no current sheet states/);
  const spaced = reissue((e) =>
    e.statements.push({ ...five(e), id: "gap", property: "spacing", value: 400, unit: "mm" }),
  );
  only(run({ now: spaced }), east, "construction", /state another spacing of east lining/);
  // The condition is not known, so it may be about the south wall as well.
  const open = run({ now: reissue((e) => delete five(e).scope) });
  expect(back(open)).toContain("east gross");
});

it("does not take a detail for settled because both drafts say the same of it", () => {
  const east = ["east gross"];
  const both = reissue((e) => e.statements.push({ ...five(e), id: "five-B2", value: 2 }));
  only(run({ now: both }), east, "construction", /not settled now: conflict/, UNSURE);
  // Nobody had read it on a drawing, and nobody has now.
  const guessed: Edit = (h) => (h.evidence.statements[0].kind = "inferred");
  only(run({ was: guessed }), east, "construction", /was not settled before/, UNSURE);
  const unread: Edit = (h) =>
    h.evidence.references.push({ ...h.evidence.references[0], to: { sheet: "D-5", at: "7" } });
  only(run({ was: unread }), east, "construction", /nothing was read from it/, UNSURE);
  // The later record says that revision A had always said 2.
  const rewritten = reissue((e) => {
    for (const s of e.statements) if (s.id.startsWith("five")) s.value = 2;
  });
  only(run({ now: rewritten }), east, "construction", /was 1 layer/);
  only(run({ now: (h) => (h.evidence.objects[0].level = 2) }), east, "construction", /another storey or mark/);
  const fewer: Edit = (h) => (h.relies["east gross"] = []);
  only(run({ now: fewer }), east, "construction", /relies on other details/);
  only(run({ now: (h) => delete h.relies["east gross"] }), east, "construction", /nobody said which details/, UNSURE);
  only(run({ now: (h) => (h.evidence = null) }), [...east, "south gross"], "construction", /no record/, UNSURE);
});

it("follows a page number only along a checked move", () => {
  const moved = (more: Json) =>
    reissue((e) => {
      five(e).in.at = "detail 9";
      e.moves.push({ from: { ...B, revision: "A", at: "detail 5" }, to: { ...B, at: "detail 9" }, ...more });
    });
  expect(back(run({ now: moved({ checkedBy: "Ann" }) }))).toEqual([]);
  expect(back(run({ now: moved({}) }))).toContain("east gross");
});

it("does not take back a check after the detail went and came back", () => {
  const again: Edit = (h) => {
    reissue((e) => (five(e).value = 2))(h);
    const e = h.evidence;
    e.issues.push({ sheet: "D-5", revision: "C", received: true, replaces: B });
    for (const s of e.statements.slice(-2))
      e.statements.push({ ...s, id: `${s.id}C`, value: 1, in: { ...s.in, revision: "C" } });
  };
  only(run({ now: again }), ["east gross"], "construction", /did not look at/);
});

it("needs the confirmation that the earlier check leaned on", () => {
  const said = {
    id: "k",
    object: "east lining",
    property: "layers",
    value: 1,
    unit: "layer",
    by: "Bob",
    saw: [{ sheet: "D-5", revision: "A", at: "detail 5" }],
  };
  const was: Edit = (h) => h.evidence.confirmations.push(clone(said));
  expect(back(run({ was }))).toEqual([]);
  only(run({ was, now: (h) => h.evidence.confirmations.pop() }), ["east gross"], "construction", /confirmed by k/);
});

it("widens to every line with a detail when a sheet is missing, and to all without a list", () => {
  const details = ["east gross", "south gross"];
  const late: Edit = (h) => h.evidence.expected.push("D-6");
  only(run({ now: late }), details, "construction", /D-6: not received/, UNSURE);
  only(run({ was: late }), details, "construction", /not settled before/, UNSURE);
  const due = reissue((e) => (e.issues[2].received = false));
  const unread: Edit = (h) => {
    due(h);
    h.evidence.statements.length = 2;
  };
  only(run({ now: unread }), details, "construction", /revision B was not received/, null);
  whole(run({ now: (h) => delete h.evidence.expected }), /no list of the sheets/);
});

// ---- Method, scope and the list ----

it("sends back the lines of one rule or one scope, and no others", () => {
  const rule: Edit = (h) => (h.methods[1].revision = "2");
  only(run({ now: rule }), ["east gross", "south gross"], "method", /is revision 2 now, and it was 1/);
  // The same revision with other words is not the same rule.
  only(run({ now: (h) => (h.methods[2].rule = "face to face") }), ["north length"], "method", /./);
  only(run({ now: (h) => h.methods.pop() }), ["north length"], "method", /no rule is given .* now/, UNSURE);
  only(run({ now: (h) => (h.commission.scopes[1].covers = "both sides") }), ["shed net"], "scope", /covers something/);
  whole(run({ now: (h) => (h.commission = null) }), /which scopes are in force/);
  // A scope can come back. What was checked before it was withdrawn does not come back with it.
  const out: Edit = (h) => (h.commission = { scopes: [h.commission.scopes[0]], withdrawn: ["shed"] });
  const both: Edit = (h) => (h.commission = JSON.parse(first).commission);
  only(run({ was: out, now: both }), ["shed net"], "scope", /was not in force before/);
});

it("notices a list that was cut short, lost a line or gave its name away", () => {
  whole(run({ now: (h) => Object.assign(h, { items: 6 }) }), /has 6 items, and 5 are there/);
  const end = text(nextHost());
  const a = { plan, host: first };
  const cut = { before: a, after: { plan, host: end.slice(0, -40) }, log: text({ materials: [], checks: [] }) };
  expect(() => recheck(cut)).toThrow(/is not JSON\. It may have been cut short/);
  const twice = { ...cut, after: { plan, host: end.replace('{"project"', '{"items":4,"project"') } };
  expect(() => recheck(twice)).toThrow(/writes the key "items" twice/);

  const lost = run({ now: noShed });
  only(lost, ["shed net"], "record", /not on the list now, and its scope is in force/);
  expect(lineOf(lost, "shed net").state).toBe("removed");
  expect(handed(lost)).toEqual([["drawn", "net face", "m2", null, "14.40", ["shed net"]], LENGTH, GROSS]);
  const again: Edit = (h) => {
    h.quantities.expected[4].id = "shed";
    h.faces = { ...h.faces };
    h.relies.shed = [];
  };
  const renamed = run({ now: again });
  only(renamed, ["shed net"].concat("shed"), "record", /shed may be the same thing|nobody checked it/, AGAIN);
  // The name stays and means the other side of the wall.
  const turned: Edit = (h) => {
    h.quantities.expected[1].side = "inside";
    row(h, "r2").of.side = "inside";
  };
  only(run({ now: turned }), ["north length"], "record", /another thing now/);
  whole(run({ now: (h) => (row(h, "r5").of.part = "shed walls") }), /not on the list/);
  whole(run({ now: (h) => delete h.quantities.expected }), /no list/);
});

it("adds what is new, left out or counted by hand to the lines to look at", () => {
  const more: Edit = (h) => {
    h.items = 6;
    h.quantities.expected.push({ ...h.quantities.expected[4], id: "gate", part: "gate" });
    h.quantities.rows.push({ ...row(h, "r5"), id: "r6", of: { ...row(h, "r5").of, part: "gate" } });
    h.relies.gate = [];
  };
  const report = run({ now: more });
  expect([lineOf(report, "gate").state, report.toCheck]).toEqual(["new", ["gate"]]);
  const leftOut: Edit = (h) => {
    const { value: _, ...rest } = row(h, "r5");
    h.quantities.rows[4] = { ...rest, kind: "excluded" };
  };
  only(run({ now: leftOut }), ["shed net"], "record", /was counted 3\.60 and is excluded/);
  // It was left out and it still is. That is a conclusion like any other.
  expect(back(run({ was: leftOut }))).toEqual([]);
  only(run({ was: leftOut, now: (h) => (row(h, "r5").by = "Bob") }), ["shed net"], "record", /another row, source/);
  only(run({ now: (h) => (row(h, "r5").source = "survey sheet 3") }), ["shed net"], "record", /another row, source/);
  only(run({ now: (h) => (row(h, "r5").drafts = ["A"]) }), ["shed net"], "record", /was not checked for/, UNSURE);
  const guess: Edit = (h) => (row(h, "r5").kind = "estimate");
  const nothing = (c: Json[]) => c.map((x) => (x.line === "shed net" ? { ...x, value: null } : x));
  const firm: Edit = (h) => (row(h, "r5").kind = "manual");
  only(run({ was: guess, now: firm, checks: nothing }), ["shed net"], "record", /before: r5 is an estimate/, UNSURE);
  // A drawn figure now stands in for the one by hand.
  const standIn: Edit = (h) => {
    const { by: _, ...hand } = row(h, "r5");
    h.quantities.rows.push({ ...hand, id: "r6", kind: "measured", drafts: ["B"] });
    h.quantities.confirmations.push({ id: "k", counts: ["r6"], insteadOf: ["r5"], value: "3.60", by: "Bob" });
  };
  only(run({ now: standIn }), ["shed net"], "record", /another row, source or person/);
  const older = run({ now: (h) => (row(h, "r5").note = "seen again") });
  expect(older.history.filter((r: Json) => r.id === "r5").map((r: Json) => r.use)).toEqual([
    "counted",
    "earlier content of this row",
  ]);
});

// ---- The checks themselves ----

it("lets no withdrawn, late or repeated check stand", () => {
  const line = ["north net"];
  const undo = (id = "c1", more = {}) => ({ id: `w ${id}`, kind: "withdrawn", check: id, by: "Ann", ...more });
  const put = (edit: (c: Json[]) => Json[]) => run({ checks: edit });
  expect(back(put((c) => [...c, ...c].reverse()))).toEqual([]);
  // The order does not matter, and neither does sending the check again.
  for (const edit of [
    (c: Json[]) => [...c, undo()],
    (c: Json[]) => [undo(), ...c],
    (c: Json[]) => [...c, undo(), c[0], undo(), c[0]],
  ])
    only(put(edit), line, "record", /it was withdrawn/);
  whole(
    put((c) => [...c, undo("c77")]),
    /the check c77 was withdrawn and is not in the log/,
  );
  // Withdrawing a withdrawal brings nothing back.
  whole(
    put((c) => [...c, undo(), undo("w c1")]),
    /the check w c1 was withdrawn/,
  );
  only(
    put((c) => [...c, { ...c[0], by: "Bob" }]),
    line,
    "record",
    /two different entries/,
  );
  only(
    put((c) => c.slice(1)),
    line,
    "record",
    /nobody checked it/,
  );
  for (const key of ["plan", "host"])
    only(
      put((c) => [{ ...c[0], saw: { ...c[0].saw, [key]: "0" } }, ...c.slice(1)]),
      line,
      "record",
      /looked at another draft/,
    );
});

it("holds a check to the value on its line and to the parts it looked at", () => {
  const line = ["north net"];
  const put = (edit: (c: Json[]) => Json[]) => run({ checks: edit });
  // Its value was not the one on the line. That also casts doubt on the check beside it.
  for (const more of [0, 1])
    only(
      put((c) => [{ ...c[0], value: "14.41" }, ...c.slice(1), ...(more ? [{ ...c[0], id: "c9" }] : [])]),
      line,
      "record",
      /given for 14\.41, and the line said 14\.40/,
    );
  expect(back(put((c) => [{ ...c[0], value: "14.4" }, ...c.slice(1)]))).toEqual([]);
  // A check speaks only for the parts it looked at, so the line goes back for the other one.
  for (const name of PARTS) {
    const report = put((c) => c.map((x) => ({ ...x, parts: PARTS.filter((p: string) => p !== name) })));
    expect(lineOf(report, "east gross").parts[name].reasons[0].reason).toBe("no earlier check looked at this");
    expect(report.toCheck).toHaveLength(name === "construction" ? 2 : 5);
  }
});

it("judges each check by what it looked at", () => {
  const split = (c: Json[]) =>
    c.flatMap((x) =>
      x.line === "east gross"
        ? [
            { ...x, parts: ["geometry", "scope"] },
            { ...x, id: "c9", parts: ["construction", "method"], by: "Bob" },
          ]
        : [x],
    );
  const report = run({ now: reissue((e) => (five(e).value = 2)), checks: split });
  const own = report.checks.filter((c: Json) => c.line === "east gross");
  expect(own.map((c: Json) => [c.by, c.verdict])).toEqual([
    ["Ann", REFER],
    ["Bob", AGAIN],
  ]);
  expect(report.toCheck).toEqual(["east gross"]);
});

// ---- Versions in between ----

it("accepts the versions of the host file only as one unbroken chain", () => {
  const rule: Edit = (h) => (h.methods[2].revision = "2");
  const middle = (() => {
    const h = JSON.parse(first);
    rule(h);
    return text(h);
  })();
  const chain = (make: (a: string, b: string) => Json) => run({ materials: make });
  expect(back(chain((a, b) => [step(a, b), step(a, b)]))).toEqual([]);
  // The last text is the later host file, so an event need not repeat it.
  const bare = (a: string, b: string) => {
    const { text: _, ...rest } = step(a, b);
    return [rest];
  };
  expect(back(chain(bare))).toEqual([]);
  // The rule changed and changed back, so the check of it had lapsed.
  const returned = (a: string, b: string) => [step(a, middle), step(middle, b, "m2")];
  only(chain(returned), ["north length"], "method", /in between, .* revision 2/);
  // The old event comes again at the end, and does not undo the later one.
  only(
    chain((a, b) => [...returned(a, b), step(a, middle)]),
    ["north length"],
    "method",
    /in between/,
  );
});

it("looks at the faces and the open questions of the versions in between", () => {
  const through = (edit: Edit) => {
    const middle = JSON.parse(first);
    edit(middle);
    // Spaced out, so that it is another text even without an edit.
    const between = JSON.stringify(middle, null, 1);
    return run({ materials: (a, b) => [step(a, between), step(between, b, "m2")] });
  };
  expect(back(through(() => {}))).toEqual([]);
  const other: Edit = (h) => (h.faces["north length"].request.bases[0].ends[0].source = "Order 9");
  only(through(other), ["north length"], "geometry", /in between, the request measured something else/);
  only(
    through((h) => delete h.faces["north length"]),
    ["north length"],
    "geometry",
    /in between, no face was named/,
  );
  whole(
    through((h) => Object.assign(h, { items: 6 })),
    /version 1 in between: it says the list has 6 items/,
  );
  whole(
    through((h) => (h.commission = null)),
    /version 1 in between: nobody said which scopes/,
  );
  whole(
    through((h) => delete h.evidence.expected),
    /version 1 in between has no list of the sheets/,
  );
  const elsewhere = first.replaceAll('"One wall face"', '"Another"');
  whole(
    through((h) => Object.assign(h, JSON.parse(elsewhere))),
    /version 1 in between is for another project/,
  );
});

it("sends the whole list back when a version in between is missing or not as named", () => {
  const middle = text({ ...JSON.parse(first), methods: [] });
  const chain = (make: (a: string, b: string) => Json) => run({ materials: make });
  const returned = (a: string, b: string) => [step(a, middle), step(middle, b, "m2")];
  whole(
    chain(() => null),
    /nobody said whether the host file had other versions/,
  );
  whole(
    chain(() => []),
    /do not lead to the later host file/,
  );
  whole(
    chain((a, b) => returned(a, b).reverse()),
    /missing or out of order/,
  );
  whole(
    chain((a, b) => [step(a, middle), step(middle, b)]),
    /event-id-reused/,
  );
  whole(
    chain((a, b) => [step(a, b, "m1", { text: middle })]),
    /text-differs/,
  );
  whole(
    chain((a, b) => [step(a, b, "m1", { tool: "other" })]),
    /wrong-tool/,
  );
  whole(
    chain((a, b) => [step(a, "{"), step("{", b, "m2")]),
    /version 1 in between is not JSON/,
  );
  const { text: _, ...silent } = step(text(JSON.parse(first)), middle);
  whole(
    chain((_a, b) => [silent, step(middle, b, "m2")]),
    /was not taken: missing/,
  );
});

it("compares a draft only with the one right before it", () => {
  const drafts =
    (draft: string, all: string[]): Edit =>
    (h) => {
      Object.assign(h.quantities, { draft, drafts: all });
      for (const r of h.quantities.rows) r.drafts = all;
    };
  whole(run({ now: drafts("C", ["A", "B", "C"]) }), /draft B lies between/);
  whole(run({ now: drafts("A", ["A", "B"]) }), /A is not the last draft/);
  whole(run({ now: drafts("B", ["B"]) }), /does not know draft A/);
  whole(run({ now: drafts("Z", ["Z", "A"]) }), /came before draft A/);
  const moved = swap(plan, "W1 on north at 2500", "W1 on north at 3000");
  whole(run({ plan: moved, now: drafts("A", ["A"]) }), /two different plans are both called draft A/);
});

it("refuses a record it would only half read", () => {
  const bad = (now: Edit, reason: RegExp) => expect(() => run({ now })).toThrow(reason);
  bad((h) => (h.extra = 1), /unsupported field/);
  bad((h) => (h.project = "Other"), /for another project/);
  bad((h) => (h.evidence.project = "Other"), /for another project/);
  bad((h) => h.methods.push(h.methods[0]), /names one thing twice/);
  bad((h) => h.commission.withdrawn.push("shed"), /names one thing twice/);
  bad((h) => (h.faces["north net"].figure = "area"), /expected length, gross or net/);
  bad((h) => h.faces["north net"].request.bases.push({}), /expected one basis/);
  expect(() => run({ checks: (c) => [{ ...c[0], parts: ["all"] }] })).toThrow(/\.parts: expected/);
  expect(() => run({ checks: (c) => [{ ...c[0], kind: "approved" }] })).toThrow(/checked or withdrawn/);
});

it("lists at most so many rows for a line", () => {
  const many = Array.from({ length: 60 }, (_, i) => `column id=K${i} at (${500 + i * 80},2000) size 40x40`);
  const report = still({ plan: add(plan, many.join("\n  ")) });
  const [reason] = lineOf(report, "north net").parts.geometry.reasons;
  expect([reason.rows.length, reason.rowsLeftOut]).toEqual([20, 40]);
  expect([report.revision.length, report.revisionOthers]).toEqual([20, 40]);
});

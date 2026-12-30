/** RM9.684b: the brief's rooms are matched to the drawn rooms by what each room offers, in no one's order. */
import { afterEach, describe as suite, expect, it, vi } from "vitest";
import * as expr from "../src/expr.js";
import {
  type AssertionResult,
  checkPredicates,
  compileIntent,
  describe,
  feedbackForResult,
  type Intent,
  intentScope,
  validateIntent,
} from "../src/index.js";
import * as matching from "../src/intent-match.js";
import { compare, room, verdicts } from "./helpers/intent-matching.js";

const source = "brief";
const walls = "walls from rooms exterior 200 partition 100";
const plan = (...lines: string[]) => `plan "P" {\n${lines.join("\n")}\n}`;
const row = (...rooms: [id: string, width: number, label: string][]) => {
  let x = 0;
  return rooms.map(([id, width, label]) => {
    const line = room(id, x, width, label);
    x += width;
    return line;
  });
};
const lit = (id: string, at = "center") => `window on ${id}.top at ${at} width 600`;
type Entries = NonNullable<Intent["roomsInclude"]>;

/** "ok" or "miss", and "holds" when the net reading agrees. Every order of the entries has to say the same. */
const judge = (src: string, roomsInclude: Entries, rooms?: number): string => {
  const read = (list: Entries) => {
    const brief = { ...(rooms === undefined ? {} : { rooms }), roomsInclude: list };
    const result = validateIntent(src, brief);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { holds } = intentScope(src, brief, result);
    return `${result.satisfied}/${result.total} ${result.ok ? "ok" : "miss"}${holds ? " holds" : ""}`;
  };
  const said = read(roomsInclude);
  expect(read([...roomsInclude].reverse())).toBe(said);
  return said;
};

const bedroom = { concept: "bedroom" };
const hall = { concept: "hall" };
const window1 = { windows: { min: 1 } };
const bed1 = { fixtures: [{ category: "bed", min: 1 }] };
const atLeast12 = { areaM2: { min: 12, source } };

suite("policy B reserves distinct rooms for the requested minimum counts", () => {
  const landing = 'room id=a at (0,0) size 2000x3000 label "Landing"';
  const required = { concept: "landing" };

  it("a required landing cannot also excuse the surplus", () => {
    const src = plan(landing + " uses hall", walls, "door on a.bottom at center width 900");
    const brief = { rooms: 0, roomsInclude: [required] };
    const r = validateIntent(src, brief);
    expect([r.ok, r.satisfied, r.total, r.satisfied / r.total, intentScope(src, brief, r).holds]).toEqual([
      false,
      1,
      2,
      0.5,
      false,
    ]);
    expect(r.violations).toMatchObject([
      { code: "E_INTENT_ROOM_COUNT", gate: true, message: expect.stringContaining("beyond those required") },
    ]);
    expect(feedbackForResult(r)[0]).toContain('Raise "rooms" or lower the required counts');
    const preds = compileIntent(brief);
    expect(preds[0]).toMatchObject({ expectedCirc: 1 });
    expect(checkPredicates(preds, describe(src)).map((a) => a.pass)).toEqual([false, true]);
    expect(judge(src, [required], 1)).toBe("2/2 ok holds");
    expect(judge(src, [{ ...required, count: { min: 0 } }], 0)).toBe("2/2 ok holds");

    const extra = plan(landing + " uses hall", "room id=b at (2000,0) size 3000x3000 uses bedroom");
    const r2 = validateIntent(extra, { ...brief, rooms: 1 });
    expect(r2.violations.map((v) => v.code)).toEqual(["E_INTENT_ROOM_COUNT"]);
    expect(r2.assertions[0]?.detail).toBe("rooms: expected 1, got 2 (surplus is not a circulation room)");
  });

  it("a label alone counts, with a real spare allowed beyond the minimum on another storey", () => {
    const src = plan("level 0 {", landing, "}", "level 1 {", landing, "}");
    const ask = (min: number) => [{ ...required, count: { min, max: 2 } }];
    expect(judge(src, ask(1), 1)).toBe("2/2 ok holds");
    expect(judge(src, ask(2), 1)).toBe("1/2 miss");
    expect(judge(src, ask(1), 0)).toBe("1/2 miss");
    expect(judge(src, [hall, required], 1)).toBe("2/3 miss");
    expect(judge(src, [hall, required], 2)).toBe("3/3 ok holds");
  });

  it("two aliases competing for one landing cannot reserve a second, unrelated hall", () => {
    const src = plan(landing, 'room id=b at (2000,0) size 2000x3000 label "" uses hall');
    const aliases = [required, { concept: "a" }];
    expect(judge(src, aliases, 1)).toBe("2/3 miss");
    const r = validateIntent(src, { rooms: 1, roomsInclude: aliases });
    expect(r.violations.map((v) => v.code)).toEqual(["E_INTENT_ROOM_MISSING"]);
    expect(judge(src, [required], 1)).toBe("2/2 ok holds");
  });

  it("can move a claim off a mixed-use hall, but only to a distinct alternative", () => {
    const mixed = "room id=h at (0,0) size 2000x3000 uses kitchen hall";
    const kitchen = { concept: "kitchen" };
    const other = room("b", 2000, 3000, "Kitchen");
    for (const src of [plan(mixed, other), plan(other, mixed)]) {
      expect(judge(src, [kitchen], 1)).toBe("2/2 ok holds");
      expect(judge(src, [kitchen, { concept: "b" }], 1)).toBe("2/3 miss");
    }
    expect(judge(plan(mixed), [kitchen], 0)).toBe("1/2 miss");
  });
});

suite("the twelve cases of the design, in both orders", () => {
  const twoBeds = row(["a", 3200, "Bedroom"], ["b", 3500, "Bedroom"]);
  const three = (l: string) => row(["a", 3000, l], ["b", 3000, l], ["c", 3000, l]);
  const cases: [name: string, src: string, entries: Entries, said: string, rooms?: number][] = [
    [
      "1. the entry that asks for the larger bedroom gets it",
      plan(...row(["a", 3500, "Bedroom"], ["b", 3000, "Bedroom"]), walls),
      [bedroom, { ...bedroom, areaM2: { min: 12.5, source } }],
      "3/3 ok holds",
    ],
    [
      "2. the room with the only window, though its net area is short",
      plan(...twoBeds, walls, lit("a")),
      [{ ...bedroom, ...atLeast12, ...window1 }, bedroom],
      "4/4 ok",
    ],
    [
      "3. the room with the only bed, though its net area is short",
      plan(...twoBeds, walls, "furniture bed at (400,400) size 1200x2000 in a"),
      [{ ...bedroom, ...atLeast12, ...bed1 }, bedroom],
      "4/4 ok",
    ],
    [
      "4. three windows asked for and two drawn miss one check",
      plan(...three("Bedroom"), walls, lit("a"), lit("b")),
      [1, 2, 3].map(() => ({ ...bedroom, ...window1 })),
      "5/6 miss",
    ],
    [
      "5. a pair whose window and bed stand in different rooms",
      plan(
        ...row(["a", 3200, "Bedroom"], ["b", 3500, "Bedroom"], ["c", 4000, "Bedroom"]),
        walls,
        lit("a"),
        "furniture bed at (3500,400) size 1200x2000 in b",
      ),
      [{ ...bedroom, count: { min: 2 }, ...atLeast12, ...window1, ...bed1 }, bedroom],
      "5/5 ok",
    ],
    [
      "6. at most one bathroom leaves the second WC to the wc",
      plan(...row(["a", 3000, "WC"], ["b", 3000, "WC"], ["c", 3000, "Bathroom"]), walls),
      [{ concept: "bathroom", count: { max: 1 } }, { concept: "wc" }],
      "2/2 ok holds",
    ],
    [
      "7. at most one hall, and the second hall is the surplus the count excuses",
      plan(...row(["a", 3000, "Hall"], ["b", 3000, "Hall"], ["c", 3000, "Bedroom"]), walls),
      [{ ...hall, count: { max: 1 } }, bedroom],
      "3/3 ok holds",
      2,
    ],
    [
      "8. a hall asked for by its label",
      plan(
        ...row(["a", 3000, "过厅"], ["b", 3000, "Bedroom"]).map((l) => l.replace('"过厅"', '"过厅" uses hall')),
        walls,
      ),
      [{ concept: "过厅" }],
      "1/2 miss",
      1,
    ],
    [
      "9. one hall's window with the other hall's wardrobe",
      plan(
        ...row(["a", 3000, "Hall"], ["b", 3000, "Hall"]),
        walls,
        lit("a"),
        "furniture wardrobe at (3300,3100) size 1500x600 in b",
      ),
      [{ ...hall, ...window1, fixtures: [{ category: "wardrobe", min: 1 }] }],
      "4/4 ok holds",
      1,
    ],
    [
      "10. at most two bedrooms with three drawn",
      plan(...three("Bedroom"), walls),
      [{ ...bedroom, count: { min: 2, max: 2 } }],
      "0/1 miss",
    ],
    [
      "11. rooms with two, one and one windows, shared out two and two",
      plan(...three("Bedroom"), walls, lit("a", "500 from start"), lit("a", "1500 from start"), lit("b"), lit("c")),
      [
        { ...bedroom, windows: { min: 2 } },
        { ...bedroom, count: { min: 2 }, windows: { min: 2 } },
      ],
      "4/4 ok holds",
    ],
    [
      "12. a store with no window beside a store with one",
      plan(...row(["a", 3000, "Store"], ["b", 3000, "Store"]), walls, lit("a")),
      [
        { concept: "Store", windows: { min: 0, max: 0 } },
        { concept: "Store", ...window1 },
      ],
      "4/4 ok holds",
    ],
  ];
  it.each(cases)("%s", (_, src, entries, said, rooms) => {
    expect(judge(src, entries, rooms)).toBe(said);
  });

  it("shares windows out where only an exact split does", () => {
    const share = (drawn: number[], ...min: number[]) => {
      const src = plan(
        ...row(...drawn.map((_, i): [string, number, string] => [`r${i}`, 8000, "Bedroom"])),
        walls,
        ...drawn.flatMap((n, i) => Array.from({ length: n }, (_, k) => lit(`r${i}`, `${800 + 1200 * k} from start`))),
      );
      return judge(
        src,
        min.map((n) => ({ ...bedroom, windows: { min: n } })),
      );
    };
    // 5 + 1 and 4 + 1 + 1.
    expect(share([1, 5, 1, 4, 1], 6, 6)).toBe("4/4 ok holds");
    expect(share([1, 5, 1, 4, 1], 6, 7)).toBe("3/4 miss");
    // 6 + 4 + 1 and 6 + 3 + 2, which only the second start reaches.
    expect(share([6, 1, 4, 2, 3, 6], 11, 11)).toBe("4/4 ok holds");
  });
});

// RM9.811 changes case 8 above and the corresponding label and id checks below.
suite("the briefs RM9.671 failed on", () => {
  const a = room("a", 0, 3000, "Bedroom");
  const b = room("b", 3000, 3500, "Bedroom");

  it("reserves a required hall whether named by label, id or use", () => {
    const src = plan('room id=a at (0,0) size 2000x4000 label "过厅" uses hall', room("b", 2000, 3000, "Bedroom"));
    for (const concept of ["过厅", "a", "hall"]) expect(judge(src, [{ concept }], 1)).toBe("1/2 miss");
    expect(judge(src, [bedroom], 1)).toBe("2/2 ok holds");
  });

  it("a living hall can be left out as the surplus, by moving two other rooms", () => {
    const rooms = row(["h", 3000, "Living hall"], ["l", 3000, "Living bedroom"], ["b", 3000, "Bedroom"]);
    const living = { concept: "living-room", count: { max: 1 } };
    const one = { ...bedroom, count: { max: 1 } };
    expect(judge(plan(...rooms), [living, one], 2)).toBe("3/3 ok holds");
    expect(judge(plan(rooms[2]!, rooms[1]!, rooms[0]!), [living, one], 2)).toBe("3/3 ok holds");
  });

  it("the room that meets the area band goes to the entry that has one", () => {
    const large = { concept: "卧室", ...atLeast12 };
    const small = { concept: "卧室", areaM2: { max: 12, source } };
    const cn = [a, b].map((l) => l.replace("Bedroom", "卧室"));
    for (const src of [plan(...cn, walls), plan(cn[1]!, cn[0]!, walls)]) {
      expect(judge(src, [large, { concept: "卧室" }])).toBe("3/3 ok holds");
      expect(judge(src, [large, small])).toBe("4/4 ok holds");
      expect(judge(src, [{ ...large, areaM2: { min: 14, source } }, { concept: "卧室" }])).toBe("3/3 ok");
    }
  });

  it("a passing window or bed is kept before the net area is considered", () => {
    for (const [item, ask] of [
      [lit("a"), window1],
      ["furniture bed at (400,400) size 1200x2000 in a", bed1],
    ] as const)
      expect(judge(plan(a, b, walls, item), [{ ...bedroom, ...atLeast12, ...ask }, bedroom])).toBe("4/4 ok");
  });

  it("a passing window or wardrobe is kept when one of two halls is left out", () => {
    const halls = row(["h1", 3000, "Hall"], ["h2", 3000, "Hall"]);
    const asks: [item: string, ask: Partial<Entries[number]>][] = [
      [lit("h2"), window1],
      ["furniture wardrobe at (3400,400) size 600x1800 in h2", { fixtures: [{ category: "wardrobe", min: 1 }] }],
    ];
    for (const [item, ask] of asks)
      for (const max of [undefined, 1])
        for (const order of [halls, [...halls].reverse()])
          expect(judge(plan(...order, walls, item), [{ ...hall, count: { max }, ...ask }], 1)).toBe("3/3 ok holds");
  });

  it("a pair keeps the room with the window and the room with the bed", () => {
    const c = room("c", 6500, 4000, "Bedroom");
    const src = [walls, lit("a"), "furniture bed at (3400,400) size 1200x2000 in b"];
    const pair = { ...bedroom, count: { min: 2 }, ...atLeast12, ...window1, ...bed1 };
    for (const order of [
      [a, b, c],
      [c, b, a],
    ])
      expect(judge(plan(...order, ...src), [pair, bedroom])).toBe("5/5 ok");
  });

  it("a miss says so, and no check is left unmeasured", () => {
    const both = { ...bedroom, ...bed1, ...window1, areaM2: { min: 13, source } };
    const src = plan(b, a, walls, lit("a"), "furniture bed at (400,400) size 1200x2000 in a");
    expect(judge(src, [both, bedroom])).toBe("4/5 miss");
    const r = validateIntent(src, { roomsInclude: [both, bedroom] });
    expect(r.violations.map((v) => v.code)).toEqual(["E_INTENT_ROOM_AREA"]);
  });
});

it("finds an assignment that needs three rooms to change places at once", () => {
  // From a wide random comparison: single moves and swaps from the first start stop one check short.
  const lits = (...at: [id: string, mm: number][]) => at.map(([id, mm]) => lit(id, `${mm} from start`));
  const src = plan(
    "level 0 {",
    ...row(["r1", 4500, "Bathroom"], ["r2", 3000, "Bedroom"], ["r4", 2500, "Study"]),
    ...lits(["r1", 700], ["r2", 700], ["r4", 700]),
    "furniture bed at (300,1000) size 1200x2000 in r1",
    "furniture bed at (4800,1000) size 1200x2000 in r2",
    walls,
    "}",
    "level 1 {",
    ...row(["r0", 3000, "Bathroom"], ["r3", 4500, "Kitchenette"], ["r5", 3000, "WC"]),
    ...lits(["r0", 700], ["r0", 1800], ["r3", 700], ["r5", 700]),
    "furniture bed at (300,1000) size 1200x2000 in r0",
    walls,
    "}",
  );
  const entries: Entries = [
    { concept: "bathroom", ...window1 },
    { ...bedroom, ...window1 },
    { concept: "wc", areaM2: { min: 9.7, max: 12, source }, ...window1 },
    { concept: "study", areaM2: { max: 10, source } },
    { concept: "kitchenette", areaM2: { min: 14.8, max: 18.2, source }, ...window1 },
    { concept: "bathroom", areaM2: { min: 10, source }, windows: { min: 2 }, ...bed1 },
  ];
  expect(judge(src, entries, 6)).toBe("17/17 ok holds");
});

it("a pass that also holds on the net area is not replaced by one that does not", () => {
  // Release 1.82.0 finds the assignment that holds in this order of the entries. The search finds another pass.
  const src = plan(
    room("q3", 0, 3100, "Master Bedroom"),
    room("q2", 8900, 2900, "Bedroom"),
    room("q10", 3100, 3300, "Bedroom"),
    room("q6", 6400, 2500, "Master Bedroom"),
    walls,
    "furniture wc at (4700,600) size 400x700 in q10",
    lit("q6", "600 from start"),
    "furniture bed at (6700,1000) size 1200x2000 in q6",
    "window on q2.bottom at 600 from start width 600",
    "furniture bed at (9200,1000) size 1200x2000 in q2",
  );
  const brief: Intent = {
    roomsInclude: [
      { ...bedroom, areaM2: { min: 11.19, source }, ...window1, fixtures: [{ category: "wc", min: 0, max: 0 }] },
      { ...bedroom, windows: { min: 0, max: 1 } },
      { ...bedroom, areaM2: { max: 13.2, source }, windows: { min: 0, max: 0 } },
    ],
  };
  const result = validateIntent(src, brief);
  const scope = intentScope(src, brief, result);
  expect([result.satisfied, result.total, scope.holds]).toEqual([9, 9, true]);
  expect(scope.bases.map((b) => b.net!.filter((n) => n.verdict === "within").map((n) => n.room))).toEqual([
    ["q3"],
    ["q10"],
  ]);
});

suite("no order changes a verdict", () => {
  const storeys = (up: string[], down: string[]) =>
    plan("level 0 {", ...down, walls, "}", "level 1 {", ...up, walls, "}");

  it("same-named rooms on two storeys, a shared window, a Chinese and an empty label, an unknown concept", () => {
    const down = [
      room("a", 0, 3000, "Bedroom"),
      room("b", 3000, 3500, "卧室").replace('"卧室"', '"卧室" uses bedroom'),
      room("c", 6500, 3000, ""),
    ];
    const up = [room("a", 0, 3000, "Bedroom"), room("b", 3000, 3500, "Bedroom")];
    const openings = ["window at (3000,0) width 1200 wall exterior"];
    const entries: Entries = [
      { ...bedroom, ...window1 },
      { ...bedroom, ...window1, areaM2: { min: 13, source } },
      { ...bedroom, count: { min: 2 } },
      { concept: "sauna-xyz" },
      { concept: "c" },
    ];
    const read = (d: string[], list: Entries) => verdicts(storeys([...up, ...openings], [...d, ...openings]), list);
    const first = read(down, entries);
    expect(first.flat().filter((l) => l.startsWith("false"))).toEqual([expect.stringContaining("sauna-xyz")]);
    for (const d of [down, [...down].reverse(), [down[1]!, down[2]!, down[0]!]])
      for (let i = 0; i < entries.length; i++) {
        const turned = [...entries.slice(i), ...entries.slice(0, i)];
        const got = read(d, turned);
        expect([...got.slice(entries.length - i), ...got.slice(0, entries.length - i)]).toEqual(first);
      }
  });

  it("renaming every room leaves the verdicts alone", () => {
    const at = (ids: string[]) =>
      plan(...ids.map((id, i) => room(id, 3000 * i, 3000, "Bedroom")), walls, lit(ids[1]!), lit(ids[2]!));
    const entries: Entries = [{ ...bedroom, ...window1 }, bedroom, { ...bedroom, windows: { min: 1, max: 1 } }];
    const first = verdicts(at(["a", "b", "c"]), entries);
    expect(verdicts(at(["z", "y", "x"]), entries)).toEqual(first);
    expect(verdicts(at(["m", "z", "a"]), entries)).toEqual(first);
  });
});

suite("against every assignment", () => {
  it.each([0, 35])("passes what some assignment passes, loses nothing and is order independent (offset %i)", (from) => {
    const seen = compare(684, 35, from);
    expect(seen.passing + seen.failing).toBe(35);
    expect(seen.wrong).toEqual([]);
    expect(seen.fewer).toBe(0);
    expect(seen.passing).toBeGreaterThan(10);
    expect(seen.failing).toBeGreaterThan(10);
    expect(seen.gained).toBeGreaterThanOrEqual(2);
  });
});

suite("the work is bounded, and running out of it costs no verdict", () => {
  afterEach(() => vi.restoreAllMocks());
  const actual = expr.withStepMeter;
  const { matchRooms } = matching;

  /** Judge with `left` steps left in the budget. */
  const with_ = (left: number, src: string, roomsInclude: Entries): AssertionResult[] => {
    const summary = describe(src);
    const preds = compileIntent({ roomsInclude });
    const meter = vi
      .spyOn(expr, "withStepMeter")
      .mockImplementationOnce((used, fn, advice) => actual(expr.MAX_EVAL_STEPS - left + used, fn, advice));
    try {
      return checkPredicates(preds, summary);
    } finally {
      meter.mockRestore();
    }
  };
  /** The steps the matching charges for a brief it can finish. */
  const steps = (src: string, roomsInclude: Entries): number => {
    let spent = 0;
    const search = vi.spyOn(matching, "matchRooms").mockImplementationOnce((input, found) => {
      const before = expr.currentSteps();
      matchRooms(input, found);
      spent = expr.currentSteps() - before;
    });
    const result = validateIntent(src, { roomsInclude });
    search.mockRestore();
    expect(result.assertions.filter((x) => x.unread)).toEqual([]);
    expect(spent).toBeGreaterThan(0);
    return spent;
  };
  const beds = (n: number, windows = 0) =>
    plan(
      ...Array.from({ length: n }, (_, i) => room(`r${i}`, 3000 * i, 3000, "Bedroom")),
      walls,
      ...Array.from({ length: windows }, (_, i) => lit(`r${i}`)),
    );
  const times = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

  it("a partly spent budget gives the specific miss wherever the previous assignment did", () => {
    // 196 steps is where release 1.82.0 first gives all six verdicts.
    const src = beds(3, 2);
    const entries = times(3, { ...bedroom, ...window1 });
    const said = (rs: AssertionResult[]) => rs.map((x) => [x.pass, x.detail]);
    const full = said(checkPredicates(compileIntent({ roomsInclude: entries }), describe(src)));
    expect(full.map(([pass]) => pass)).toEqual([true, true, true, true, true, false]);
    let points = 0;
    for (let left = 196; left < 6000; left += left < 400 ? 1 : 97, points++)
      expect(said(with_(left, src, entries)), `${left} steps left`).toEqual(full);
    expect(points).toBeGreaterThan(200);
    expect(with_(195, src, entries).some((x) => x.unread)).toBe(true);
  });

  it("a brief the previous assignment passes still passes where the search is cut short", () => {
    // Release 1.82.0 passes this one from 280 steps on. The first complete assignment of the search does not.
    const src = plan(
      ...row(["a", 3500, "Bedroom"], ["b", 3500, "Bedroom"], ["c", 3000, "Bedroom"], ["d", 3000, "Bedroom"]),
      walls,
      lit("a"),
    );
    const entries = [{ ...bedroom, ...window1 }, bedroom, bedroom, { ...bedroom, windows: { min: 0, max: 0 } }];
    for (let left = 280; left < 5000; left += 15)
      expect(
        with_(left, src, entries).every((x) => x.pass),
        `${left} steps left`,
      ).toBe(true);
  });

  it("a search cut short does not meet fewer checks than the previous assignment", () => {
    // Release 1.82.0 meets four of the seven. The first complete assignment of the search meets three.
    const src = beds(3, 1);
    const large = { ...bedroom, areaM2: { min: 13, source } };
    const entries = [large, { ...large, ...window1 }, { ...bedroom, windows: { min: 0, max: 0 } }];
    const met = (left: number) => with_(left, src, entries).filter((x) => x.pass).length;
    const seen = new Set<number>();
    for (let left = 400; left < 5000; left += 20) seen.add(met(left));
    // Four where the steps run out, five where they do not.
    expect([...seen]).toEqual([4, 5]);
  });

  it("an ordinary miss stops at the ceiling instead of being searched", () => {
    // Eight windows asked for, one each, and one drawn. Trying the swaps as well takes some 3,450 steps.
    expect(steps(beds(8, 1), times(8, { ...bedroom, ...window1 }))).toBeLessThan(2900);
  });

  it("a count far above the rooms costs no more than one just above them", () => {
    const ask = (min: number): Entries => [
      { ...bedroom, count: { min }, windows: { min } },
      { ...bedroom, count: { min }, windows: { min } },
    ];
    expect(steps(beds(12, 6), ask(1e15))).toBe(steps(beds(12, 6), ask(40)));
  });

  it("many identical entries grow no faster than the rooms times the entries, twice over", () => {
    const at = (n: number) => steps(beds(n, n / 2), times(n, { ...bedroom, ...window1 }));
    expect(at(40) / at(20)).toBeLessThan(2 ** 4);
  });

  it("one long chain of overlapping concepts", () => {
    // Room i is named so that entries i and i + 1 match it, and the last entry has only the chain's far end.
    const at = (n: number) =>
      steps(
        plan(...Array.from({ length: n }, (_, i) => room(`r${i}`, 3000 * i, 3000, `k${i}a k${i + 1}a`))),
        Array.from({ length: n + 1 }, (_, i) => ({ concept: `k${i}a` })),
      );
    expect(at(40) / at(20)).toBeLessThan(2 ** 3.5);
  });
});

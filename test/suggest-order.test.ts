/** The answer of `suggest` does not follow the order the rooms are written in, and its first choices fit together (RM9.1073, RM9.822). */
import { describe as suite, expect, it } from "vitest";
import { compile, impact, lint, suggestTopology } from "../src/index.js";
import { ownedSpan } from "../src/diagnostic-owner.js";
import { addedWarnings } from "../src/pinch-compare.js";

type XY = [number, number];
const TURNS = [0, 1, 2, 3, 4, 5, 6, 7];
/** `turn` & 4 mirrors left to right first. Then `turn` & 3 quarter turns about the origin. */
const turned = (turn: number, [x, y]: XY): XY => {
  let p: XY = [turn & 4 ? -x : x, y];
  for (let i = 0; i < (turn & 3); i++) p = [-p[1], p[0]];
  return [p[0] + 0, p[1] + 0];
};
const at = (turn: number, p: XY, unit = "") =>
  `(${turned(turn, p)
    .map((v) => v + unit)
    .join(",")})`;
const box = (turn: number, [x, y]: XY, [w, h]: XY, unit = "") => {
  const [a, b] = [turned(turn, [x, y]), turned(turn, [x + w, y + h])];
  const size = `${Math.abs(a[0] - b[0])}${unit}x${Math.abs(a[1] - b[1])}${unit}`;
  return `at (${Math.min(a[0], b[0])}${unit},${Math.min(a[1], b[1])}${unit}) size ${size}`;
};

/** Every order of a list. */
const orders = <T>(xs: readonly T[]): T[][] =>
  xs.length < 2 ? [[...xs]] : xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));

const paste = (source: string, ...texts: string[]) => {
  const end = source.lastIndexOf("}");
  const edited = `${source.slice(0, end)}  ${texts.join("\n  ")}\n}\n`;
  expect(compile(edited).errors, edited).toEqual([]);
  return edited;
};
const codes = (source: string) => [...compile(source).diagnostics, ...lint(source)].map((d) => d.code);
const keyOf = (d: { code?: string; level?: number; message: string }) => `${d.code}|${d.level}|${d.message}`;

/** A dining room with a front door too narrow to walk through, and a hall beside it with no door. */
const house = (order: readonly number[], turn = 0, opts: { label?: string; unit?: string; door?: string } = {}) => {
  const { unit = "", door = " id=f" } = opts;
  const [x, w, h] = unit ? [13, 8, 14] : [4000, 2500, 4400];
  const rooms = [
    `room id=a ${box(turn, [0, 0], [x, h], unit)} uses dining label "${opts.label ?? "A"}"`,
    `room id=b ${box(turn, [x, 0], [w, h], unit)} uses hall label "${opts.label ?? "B"}"`,
  ];
  return `plan "S" {
  ${order.map((i) => rooms[i]).join("\n  ")}
  walls from rooms exterior 200 partition 100
  door${door} ${`at ${at(turn, [0, h / 2], unit)}`} width ${unit ? "3ft" : 1000} sliding
}
`;
};

suite("the order the rooms are written in", () => {
  const first = (source: string) => {
    expect(compile(source).errors, source).toEqual([]);
    const hint = suggestTopology(source).find((h) => h.code === "W_ROOM_UNREACHABLE")!;
    return hint.candidates.map((c) => c.insertText);
  };

  it.each(TURNS)("keeps the choices, the door between the rooms first (turn %i)", (turn) => {
    const [ab, ba] = orders([0, 1]).map((o) => first(house(o, turn)));
    expect(ab![0]).toContain("on partition at 50%");
    expect(ba![0]).toBe(ab![0]);
  });

  it.each([
    ["feet", { unit: "ft" }],
    ["two rooms of one name", { label: "Room" }],
    ["a door with no id", { door: "" }],
  ])("keeps them with %s", (_, opts) => {
    const [ab, ba] = orders([0, 1]).map((o) => first(house(o, 0, opts)));
    expect(ab![0]).toContain("on partition at 50%");
    expect(ba![0]).toBe(ab![0]);
  });

  it("keeps them on each of two storeys", () => {
    const floor = (o: readonly number[]) => house(o).split("\n").slice(1, -2).join("\n");
    const plan = (o: readonly number[]) => `plan "S" {\nlevel 1 {\n${floor(o)}\n}\nlevel 2 {\n${floor(o)}\n}\n}\n`;
    const [ab, ba] = orders([0, 1]).map((o) => {
      expect(compile(plan(o)).errors).toEqual([]);
      return suggestTopology(plan(o)).map((h) => [h.level, h.code, h.candidates[0]!.insertText]);
    });
    expect(ab).toContainEqual([1, "W_ROOM_UNREACHABLE", "door on partition at 50% width 900"]);
    expect(ba).toEqual(ab);
  });

  /** A third room behind the hall, by a door of its own. */
  const row = (order: readonly number[], inner: string) => {
    const rooms = [
      `room id=a at (0,0) size 4000x4400 uses dining label "A"`,
      `room id=b at (4000,0) size 2500x4400 uses hall label "B"`,
      `room id=c at (6500,0) size 3000x4400 uses office label "C"`,
    ];
    return `plan "S" {
  ${order.map((i) => rooms[i]).join("\n  ")}
  walls from rooms exterior 200 partition 100
  door id=f at (0,2200) width 1000 sliding
  door id=g at (6500,2200) width ${inner}
}
`;
  };
  const between = "door id=n at (4000,2200) width 900";

  it.each(orders([0, 1, 2]))("still counts a narrow door the new one leads to (rooms %i %i %i)", (...order) => {
    const gained = (inner: string) => {
      const source = row(order, inner);
      return addedWarnings(lint(source), lint(paste(source, between)), keyOf).filter(
        (d) => d.code === "W_PATH_TOO_NARROW",
      );
    };
    expect(gained("900")).toEqual([]);
    const narrow = gained("900 sliding");
    expect(narrow).toHaveLength(1);
    expect(narrow[0]!.message).toContain('"C"');
  });

  /** What holds the walk, and the door that lets the last room join it. */
  const HELD: Array<[name: string, door: string, rooms: string[], rest: string]> = [
    [
      "a passage a demolished wall left",
      "door on side at 50% width 900",
      [
        `room id=a at (0,0) size 4000x4000 uses hall label "A"`,
        `room id=b at (4000,0) size 4000x4000 uses dining label "B"`,
        `room id=c at (8000,0) size 2500x4000 uses office label "C"`,
      ],
      `wall id=shell exterior thickness 200 { (0,0) (10500,0) (10500,4000) (0,4000) close }
  wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }
  wall id=new partition thickness 150 status new { (4000,0) (4000,3300) }
  wall id=side partition thickness 100 { (8000,0) (8000,4000) }
  door id=front at (0,2000) width 900 wall shell swing out`,
    ],
    [
      "a front door a stair stands across",
      "door on partition at 50% width 900",
      [
        `room id=a at (0,0) size 4000x4400 uses hall label "A"`,
        `room id=b at (4000,0) size 2500x4400 uses dining label "B"`,
      ],
      `walls from rooms exterior 200 partition 100
  door id=f at (0,2200) width 900 sliding
  stair id=s at (110,1000) size 1000x2800 dir up`,
    ],
  ];
  it.each(HELD)("reads %s by itself too", (_, door, rooms, rest) => {
    const said = orders(rooms).map((list) => {
      const source = `plan "H" {\n  ${list.join("\n  ")}\n  ${rest}\n}\n`;
      expect(compile(source).errors, source).toEqual([]);
      expect(lint(source).filter((d) => d.code === "W_PATH_TOO_NARROW")).toHaveLength(1);
      expect(impact(source, paste(source, door)).diagnostics!.broke, source).toEqual([]);
      return first(source);
    });
    expect(said[0]).toContain(door);
    for (const s of said) expect(s).toEqual(said[0]);
  });

  it("is the same warning in impact() where two walls hold the walk and a new door moves it to another room", () => {
    // A short wall leaves 650 of the hall. The warning is on "C" until the door to "B" is there, then on "B".
    for (const [b, c] of [
      [4000, 6500],
      [6500, 4000],
    ] as const) {
      // biome-ignore format: a table
      const source = `plan "H" {
  room id=a at (0,0) size 9000x1500 uses hall label "A"
  room id=b at (${b},1500) size 2500x3000 uses dining label "B"
  room id=c at (${c},1500) size 2500x3000 uses office label "C"
  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4500) (4000,4500) (4000,1500) (0,1500) close }
  wall id=inner partition thickness 100 { (4000,1500) (9000,1500) }
  wall id=side partition thickness 100 { (6500,1500) (6500,4500) }
  wall id=stub partition thickness 100 { (3000,0) (3000,750) }
  door id=front at (0,750) width 900 wall shell swing out
  door id=way at (${c + 1250},1500) width 900 wall inner
}
`;
      const edited = paste(source, `door id=new at (${b + 1250},1500) width 900 wall inner`);
      const on = (src: string) =>
        lint(src)
          .filter((d) => d.code === "W_PATH_TOO_NARROW")
          .map((d) => /to (".") squeezes to 650 mm/.exec(d.message)?.[1]);
      expect([on(source), on(edited)]).toEqual([['"C"'], ['"B"']]);
      const { broke, healed } = impact(source, edited).diagnostics!;
      expect([...broke, ...healed].filter((d) => d.code === "W_PATH_TOO_NARROW")).toEqual([]);
    }
  });

  it.each(orders([0, 1]))("is not a new warning in impact() either (rooms %i %i)", (...order) => {
    for (const door of [" id=f", ""]) {
      const source = house(order, 0, { door });
      // Written first, the new door takes the other's number where neither has an id.
      const line = "door on partition at 50% width 900";
      for (const edited of [paste(source, line), source.replace("\n  door", `\n  ${line}\n  door`)]) {
        const { broke, healed } = impact(source, edited).diagnostics!;
        expect(broke, edited).toEqual([]);
        expect(healed.map((d) => d.code)).toEqual(["W_ROOM_DISCONNECTED"]);
      }
      // A door that is narrow itself is one.
      const worse = impact(source, paste(source, "door id=n on partition at 50% width 600")).diagnostics!;
      expect(worse.broke.filter((d) => d.code === "W_PATH_TOO_NARROW")).toHaveLength(1);
      // The front door is as narrow as before, so nothing about a walk is healed.
      expect(worse.healed.map((d) => d.code)).toEqual(["W_ROOM_DISCONNECTED"]);
    }
  });
});

suite("the first choices of one answer", () => {
  const shell = ([w, h]: XY, rooms: string, rest = "") =>
    `plan "P" {\n  ${rooms.replaceAll("WxH", `${w}x${h}`)}\n  walls from rooms exterior 200 partition 100\n${rest}}\n`;
  const PLAIN: Array<[name: string, source: string]> = [
    ["a square bedroom", shell([3000, 3000], "room id=a at (0,0) size WxH uses bedroom")],
    ["a wide bedroom", shell([5000, 3000], "room id=a at (0,0) size WxH uses bedroom")],
    ["a deep bedroom", shell([3000, 4800], "room id=a at (0,0) size WxH uses bedroom")],
    [
      "two bedrooms",
      shell([3600, 3200], "room id=a at (0,0) size WxH uses bedroom\n  room id=b at (3600,0) size WxH uses bedroom"),
    ],
    [
      "a bedroom with no door",
      shell(
        [4000, 3000],
        "room id=a at (0,0) size WxH uses living\n  room id=b at (0,3000) size WxH uses bath\n  room id=c at (0,6000) size WxH uses bedroom",
        "  door at (0,1500) width 900\n",
      ),
    ],
    [
      "feet",
      `plan "P" {\n  room id=a at (0,0) size 12ftx10ft uses bedroom\n  walls from rooms exterior 200 partition 100\n}\n`,
    ],
    [
      "a grid",
      `plan "P" {\n  grid 100\n  room id=a at (0,0) size 3000x3000 uses bedroom\n  walls from rooms exterior 200 partition 100\n}\n`,
    ],
    [
      "furniture",
      shell(
        [3600, 3600],
        "room id=a at (0,0) size WxH uses bedroom",
        "  furniture bed id=x at (200,200) size 1400x2000\n",
      ),
    ],
  ];

  it.each(PLAIN)("can be pasted together: %s", (_, source) => {
    expect(compile(source).errors, source).toEqual([]);
    const hints = suggestTopology(source);
    expect(hints.length).toBeGreaterThan(1);
    const firsts = hints.map((h) => h.candidates[0]!);
    for (const c of firsts) expect(c.rationale).not.toContain("overlap");
    const before = codes(source);
    const count = (list: readonly (string | undefined)[], code: string | undefined) =>
      list.filter((c) => c === code).length;
    const gained = (list: readonly (string | undefined)[]) => list.filter((c) => count(list, c) > count(before, c));
    for (const c of firsts) expect(gained(codes(paste(source, c.insertText))), c.insertText).toEqual([]);
    const after = codes(paste(source, ...firsts.map((c) => c.insertText)));
    expect(after).not.toContain("W_OPENING_OVERLAP");
    // Nothing else either: the leaves of the doors pasted together do not meet, nor stand in each other's way.
    expect(gained(after)).toEqual([]);
    for (const h of hints) expect(count(after, h.code)).toBe(0);
  });

  it("keeps the choice it had in the list when it goes to another wall", () => {
    const source = PLAIN[0]![1];
    const [door, window] = suggestTopology(source);
    const place = (text: string) => text.replace(/^\S+ | width.*$/g, "");
    const own = window!.candidates.map((c) => place(c.insertText));
    expect(own[0]).not.toBe(place(door!.candidates[0]!.insertText));
    expect(own).toContain(place(door!.candidates[0]!.insertText));
  });

  it("offers it still, and says so, where the wall has no room for both", () => {
    const source = `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (2400,0) }
  room id=a at (0,0) size 2400x3000 uses bedroom
}
`;
    const [door, window] = suggestTopology(source);
    expect([door!.code, window!.code]).toEqual(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"]);
    const [d, w] = [door!.candidates[0]!, window!.candidates[0]!];
    expect(d.rationale).not.toContain("overlap");
    expect(w.rationale).toContain(
      "No place as good is left for it beside the door suggested first as the entrance: pasted together, the two overlap.",
    );
    expect(codes(paste(source, w.insertText))).not.toContain("W_BEDROOM_NO_WINDOW");
    expect(codes(paste(source, d.insertText, w.insertText))).toContain("W_OPENING_OVERLAP");
  });

  it("keeps the ruleset's mullion between them where that is wider, and calls a thin pier a pier", () => {
    // Two rooms on one wall, each with room in it for one opening.
    const source = `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  wall partition thickness 100 { (2000,0) (2000,3000) }
  room id=a at (0,0) size 2000x3000 uses living
  room id=b at (2000,0) size 2000x3000 uses bedroom
}
`;
    const ask = (minMullionMm: number) => {
      const ruleset = { minMullionMm };
      const firsts = suggestTopology(source, { ruleset }).map((h) => h.candidates[0]!);
      const both = paste(source, ...firsts.map((c) => c.insertText));
      return {
        overlaps: lint(both, { ruleset }).filter((d) => d.code === "W_OPENING_OVERLAP").length,
        notes: firsts.flatMap((c) => c.rationale.match(/pasted together, ([^.]*)\./)?.[1] ?? []),
      };
    };
    expect(ask(100)).toEqual({ overlaps: 0, notes: [] });
    expect(ask(1000)).toEqual({ overlaps: 0, notes: [] });
    const wide = ask(1500);
    expect(wide.overlaps).toBeGreaterThan(0);
    expect(wide.notes).toContain("the two stand less than 1500 mm apart");
  });

  it("takes the same place in the wall whichever way the plan is turned", () => {
    const said = TURNS.map((turn) => {
      const source = `plan "P" {
  wall id=w exterior thickness 200 { ${at(turn, [0, 0])} ${at(turn, [6000, 0])} }
  room id=a ${box(turn, [0, 0], [6000, 3000])} uses bedroom
}
`;
      const texts = suggestTopology(source).map((h) => h.candidates[0]!.insertText);
      expect(codes(paste(source, ...texts))).not.toContain("W_OPENING_OVERLAP");
      return texts;
    });
    expect(said[0]).toEqual(["door on w at 50% width 900", "window on w at 20.417% width 1200"]);
    for (const s of said) expect(s).toEqual(said[0]);
  });

  it("does not take two storeys for one wall", () => {
    const room = `room id=a at (0,0) size 3000x3000 uses bedroom\n  walls from rooms exterior 200 partition 100`;
    const source = `plan "P" {\n  level 1 {\n  ${room}\n  }\n  level 2 {\n  ${room}\n  door on a.bottom at center width 900\n  }\n}\n`;
    expect(compile(source).errors).toEqual([]);
    for (const h of suggestTopology(source)) for (const c of h.candidates) expect(c.rationale).not.toContain("overlap");
  });
});

suite("warnings of two reports", () => {
  const warn = (on: string, ...pinch: string[]) => ({
    severity: "warning" as const,
    code: "W_PATH_TOO_NARROW",
    message: on,
    span: ownedSpan({ start: 0, end: 1 }, { id: on, pinch: pinch.map((id) => ({ id, how: "narrow" })) }),
  });
  const added = (before: ReturnType<typeof warn>[], after: ReturnType<typeof warn>[]) =>
    addedWarnings(before, after, (d) => d.message).map((d) => d.message);

  it("match one for one, by the places they name", () => {
    expect(added([warn("a", "f")], [warn("b", "f")])).toEqual([]);
    // One old warning answers for one new one, its own room's first.
    expect(added([warn("a", "f")], [warn("b", "f"), warn("a", "f")])).toEqual(["b"]);
    expect(added([warn("a", "f", "n")], [warn("a", "f"), warn("b", "n")])).toEqual(["b"]);
    expect(added([warn("a", "f"), warn("b", "n")], [warn("c", "f", "n")])).toEqual([]);
    expect(added([warn("a", "f")], [warn("b", "f", "n")])).toEqual(["b"]);
    // Another place on the same room is new. A warning that names none goes by its room.
    expect(added([warn("a", "f")], [warn("a", "g")])).toEqual(["a"]);
    expect(added([warn("a")], [warn("a", "f")])).toEqual([]);
    expect(added([warn("a", "f")], [warn("a")])).toEqual([]);
    expect(added([warn("a")], [warn("b")])).toEqual(["b"]);
  });
});

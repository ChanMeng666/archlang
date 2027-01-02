/** Thick walls at room faces in enclosure, access, placement and advice (RM9.761). */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, finish, lint, resolvePlan, suggestTopology } from "../src/index.js";
import { innerFaceOfRoomEdge } from "../src/fixture-orientation.js";

// Issue #2642, including the door in the partition and the change of exterior wall thickness.
const HAUS = `plan "Haus" {
  units mm
  dims auto walls
  north 74
  accTitle "Haus: Erdgeschoß"

  level 1 "Erdgeschoß" {
    wall id=w_aussenflur exterior thickness 72cm {
      (0 +36cm, 0 +36cm)     (577.6cm -36cm, 0 +36cm)
    }
    wall id=w_aussenflur2 exterior thickness 45cm {
      (577.6cm -22.5cm, 0 +22.5cm)  (563cm +122cm +33cm, 0 +22.5cm)
    }
    wall id=w_aussenkuecheflur exterior thickness 66cm {
                             (7.52m -33cm, 0 +33cm)
                             (7.52m -33cm, 8m -36cm)
    }
    wall id=w_aussenkueche exterior thickness 72cm {
      (0 +36cm, 8m -36cm)    (7.52m -33cm, 8m -36cm)
    }
    wall id=w_aussenterasse exterior thickness 72cm {
      (0 +36cm, 0 +36cm)
      (0 +36cm, 8m -36cm)
    }

    wall id=w_kuecheflur partition thickness 20cm {
      (0 +72cm, 184cm +72cm +10cm) (380cm +72cm, 184cm +72cm +10cm)
    }
    wall id=w_flurbad partition thickness 21cm {
      (380cm +72cm +10.5cm, 0 +72cm)
      (380cm +72cm +10.5cm, 184cm +72cm +20cm +14cm)
    }
    wall id=w_kuechebad partition thickness 20cm {
      (380cm +72cm +10cm, 96cm +10cm +72cm)
      (380cm +217cm +72cm +10cm, 96cm +10cm +72cm)
    }


    # Bad
    room id=bad
      at (72cm +380cm +21cm -1cm, 45cm -1cm)
      size (213.6cm +2cm)x(96cm +27cm +2cm)
      label "Bad" uses wc

    door id=d_bad
      on w_flurbad
      at (14cm + 72cm/2) width 72cm
      swing into bad
      hinge near end
  }
}`;

function diagnostics(src: string) {
  expect(compile(src).errors).toEqual([]);
  const ds = lint(src);
  expect(ds.filter((d) => d.severity === "error")).toEqual([]);
  return ds;
}

function gaps(src: string) {
  return diagnostics(src)
    .filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")
    .map((d) => d.message.match(/~\d+ mm/)?.[0]);
}

suite("a WC drawn up to thick walls (#2642)", () => {
  it("keeps both walls and reports each missing run separately", () => {
    const without = (id: string) => {
      const start = HAUS.indexOf(`    wall id=${id} `);
      const end = HAUS.indexOf("    }", start);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      return HAUS.slice(0, start) + HAUS.slice(end + 5);
    };
    expect(gaps(HAUS)).toEqual([]);
    // The first wall ends at x=5416 and the east wall starts at x=6860. The gap is 6860 - 5416 = 1444 mm.
    expect(gaps(without("w_aussenflur2"))).toEqual(["~1444 mm"]);
    expect(gaps(without("w_aussenkuecheflur"))).toEqual(["~1240 mm"]);
  });

  it.each(["rotate 90", "rotate 270 mirror x"])("measures a face in inches under %s", (turn) => {
    // 20 in = 508 mm. The room starts on the inside face, 254 mm from each centreline.
    const src = `plan "Cabin" {
  component Cabin() {
    wall exterior thickness 20in { (0,0) (150in,0) (150in,100in) (0,100in) close }
    room at (10in,10in) size 130in x 80in uses wc
  }
  place Cabin() as cabin at (5000,5000) ${turn}
}`;
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("20in", "18in"))).toEqual(["~3302 mm"]);
  });

  it("clips a short wall and ignores a distant parallel wall in either order", () => {
    const top = "wall exterior thickness 600 { (0,0) (2000,0) }";
    const far = "wall exterior thickness 600 { (4000,-201) (0,-201) }";
    for (const walls of [
      [top, far],
      [far, top],
    ]) {
      const src = `plan "Half" {
  ${walls.join("\n  ")}
  wall partition thickness 100 { (0,300) (0,3300) (4000,3300) (4000,300) }
  room at (0,300) size 4000x3000 uses wc
}`;
      // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
      // each partition that ends at a top corner covers half its 100 mm.
      expect(gaps(src)).toEqual(["~1950 mm"]);
      expect(gaps(src.replace(top, ""))).toEqual(["~3900 mm"]);
    }
  });
});

const STREET = `plan "Street" {
  wall id=s exterior thickness 600 { (0,0) (8000,0) }
  wall id=m partition thickness 100 { (4000,0) (4000,4000) }
  room id=b at (0,300) size 4000x3700 label "Bedroom" uses bedroom
  room id=l at (4000,300) size 4000x3700 label "Living" uses living
  door id=entry at (2000,0) width 1000 wall s
  door id=mid at (4000,2000) width 800 wall m
}`;

const BED = `plan "Bed" {
  wall id=s exterior thickness 600 { (0,0) (6000,0) }
  room id=b at (0,300) size 6000x4000 uses bedroom
  door on s at 50% width 1000
}`;

suite("openings in a thick wall", () => {
  it("offers the living room's street wall only as far as its face, and the move works", () => {
    const hints = (src: string) =>
      diagnostics(src)
        .filter((d) => d.code === "W_ENTRANCE_INTO_PRIVATE")
        .map((d) => d.hints?.[0]);
    expect(hints(STREET)).toEqual([
      expect.stringContaining('Move entry onto "Living" (l), which has a straight run of 4000 mm'),
    ]);
    expect(hints(STREET.replace("(4000,300)", "(4000,301)"))).toEqual([
      expect.stringContaining("Put an entrance hall"),
    ]);
    expect(hints(STREET.replace("(2000,0)", "(6000,0)"))).toEqual([]);
  });

  it.each([
    [BED, "W_BEDROOM_NO_WINDOW", "window on s at 20% width 1200"],
    [BED.replace("door on", "window on"), "W_NO_ENTRANCE", "door on s at 20% width 900"],
  ])("keeps a new opening clear of its neighbour (%#)", (src, code, statement) => {
    expect(diagnostics(src).some((d) => d.code === code)).toBe(true);
    const candidates = suggestTopology(src).find((s) => s.code === code)?.candidates;
    // The middle metre plus 100 mm on each side leaves [0,2400] and [3600,6000].
    expect(candidates?.map((c) => c.insertText)).toEqual([statement]);
    for (const text of [statement, statement.replace("20%", "80%")]) {
      const fixed = src.replace("  room", `  ${text}\n  room`);
      expect(diagnostics(fixed).map((d) => d.code)).toEqual([]);
    }
  });

  it("uses the centreline for anonymous walls and declines distant or too short hosts", () => {
    const src = BED.replace("id=s ", "").replace(
      "door on s at 50% width 1000",
      "wall exterior thickness 200 { (9000,0) (9000,3000) }",
    );
    const door = suggestTopology(src).find((s) => s.code === "W_NO_ENTRANCE")?.candidates[0]?.insertText;
    expect(door).toBe("door at (3000, 0) width 900");
    expect(diagnostics(src.replace("  room", `  ${door}\n  room`)).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");
    expect(suggestTopology(src.replace("(0,300)", "(0,501)"))).toEqual([]);
    // #2668 can place an opening on just the supported part of an edge.
    for (const length of [3000, 900]) {
      const partial = src.replace("(6000,0)", `(${length},0)`);
      const suggestion = suggestTopology(partial).find((s) => s.code === "W_NO_ENTRANCE")?.candidates[0]?.insertText;
      expect(suggestion).toBe(`door at (${length / 2}, 0) width 900`);
      expect(diagnostics(partial.replace("  room", `  ${suggestion}\n  room`)).map((d) => d.code)).not.toContain(
        "W_NO_ENTRANCE",
      );
    }
    const short = src.replace("(6000,0)", "(899,0)");
    expect(compile(short).errors).toEqual([]);
    expect(suggestTopology(short)).toEqual([]);
  });

  it("never sends an entrance into the courtyard on the far side of the wall", () => {
    const shell = "wall id=s exterior thickness 600 { (0,0) (8000,0) (8000,4000) (0,4000) close }";
    const court =
      "wall exterior thickness 200 { (4000,0) (4000,-3000) (11000,-3000) (11000,7000) (4000,7000) (4000,4000) }";
    const src = STREET.replace("wall id=s exterior thickness 600 { (0,0) (8000,0) }", `${shell}\n  ${court}`)
      .replace("(0,300) size 4000x3700", "(300,300) size 3700x3400")
      .replace("(4000,300) size 4000x3700", "(4000,300) size 3700x3400");
    const advice = diagnostics(src).find((d) => d.code === "W_ENTRANCE_INTO_PRIVATE");
    expect(advice?.hints?.[0]).toContain("Put an entrance hall");
    expect(diagnostics(src.replace("(2000,0)", "(6000,0)")).map((d) => d.code)).toContain("W_NO_ENTRANCE");

    const closed = `plan "Island" {
  ${shell}
  wall exterior thickness 200 { (-4000,-3000) (11000,-3000) (11000,8000) (-4000,8000) close }
  room id=b at (300,300) size 7400x3400 label "卫生间" uses wc
}`;
    expect(diagnostics(closed).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    expect(suggestTopology(closed)).toEqual([]);
  });

  it.each([200, 600])("keeps the complete authored name in advice for a %i mm wall", (thickness) => {
    const label = "字".repeat(60_000);
    const src = BED.replace("uses bedroom", `label "${label}" uses bedroom`)
      .replace("thickness 600", `thickness ${thickness}`)
      .replace("(0,300)", `(0,${thickness / 2})`);
    expect(compile(src).errors).toEqual([]);
    const suggestions = suggestTopology(src);
    expect(suggestions[0]?.candidates[0]?.insertText).toBe("window on s at 20% width 1200");
    expect(suggestions[0]?.problem.includes(label)).toBe(true);
    expect(suggestions[0]?.candidates[0]?.rationale.includes(label)).toBe(true);
  });

  it.each([600, 720])("keeps the bed's head away from a window on a %i mm wall", (thickness) => {
    const src = `plan "Window" {
  wall id=s exterior thickness ${thickness} { (0,0) (6000,0) (6000,4500) (0,4500) close }
  room id=b at (${thickness / 2},${thickness / 2}) size ${6000 - thickness}x${4500 - thickness} uses bedroom
  window on s at 3000 width 4800
}`;
    const result = finish(src, { only: "furnish" });
    expect(result.changes.map((c) => c.text)).toContainEqual(expect.stringMatching(/^furniture bed .* anchor bottom/));
    expect(diagnostics(result.source).map((d) => d.code)).not.toContain("W_BED_HEAD_AT_WINDOW");
  });
});

const FLAT = `wall id=s exterior thickness 720 { (0,0) (4500,0) (4500,8500) (0,8500) close }
  wall id=m partition thickness 720 { (0,4250) (4500,4250) }
  room id=l at (360,360) size 3780x3530 uses living
  room id=b at (360,4610) size 3780x3530 uses bedroom
  door id=entry on s at 2250 width 1000
  door id=mid on m at 2250 width 900`;

suite("walking through the wall to a room drawn to its face", () => {
  it.each(["rotate 0", "rotate 90 mirror x"])("crosses both faces of a 720 mm partition under %s", (turn) => {
    const src = `plan "Flat" {
  component Flat() {
    ${FLAT}
  }
  place Flat() as f at (10000,10000) ${turn}
}`;
    expect(compile(src).errors).toEqual([]);
    const rooms = describe(src).circulation!.rooms;
    expect(rooms.find((r) => r.roomId === "f.b")).toMatchObject({ bottleneckClearWidthMm: 840 });
    const shut = src.replace("door id=mid on m at 2250 width 900", "");
    expect(compile(shut).errors).toEqual([]);
    expect(describe(shut).circulation!.rooms.map((r) => r.roomId)).toEqual(["f.l"]);
  });

  it("finds the entrance even when another room extends the grid beyond the wall", () => {
    const src = BED.replace("  room", "  room id=side at (6200,-1500) size 2000x6000 uses hall\n  room");
    expect(compile(src).errors).toEqual([]);
    expect(describe(src).circulation!.rooms.map((r) => r.roomId)).toEqual(["b"]);
  });
});

const views = ["as drawn", "rotate 90", "mirror y", "rotate 270 mirror x"] as const;

function viewed(body: string, view: string): string {
  const contents =
    view === "as drawn"
      ? body
      : `component Unit() {
    ${body}
  }
  place Unit() as u at (10000,10000) ${view}`;
  const src = `plan "Unit" {\n${contents}\n}`;
  expect(compile(src).errors, src).toEqual([]);
  return src;
}

function walk(src: string) {
  return (describe(src).circulation?.rooms ?? []).map((r) => r.roomId.split(".").at(-1)).sort();
}

const shutFlat = FLAT.replace("door id=mid on m at 2250 width 900", "");

function completeSuggestions(src: string) {
  return suggestTopology(src, {}, () => {
    throw new Error("Unexpectedly interrupted suggestion search");
  });
}

suite.each(views)("opposite wall faces, %s", (view) => {
  it.each([1, 50, 200])("rejects exterior doors and windows across a %i mm gap", (gap) => {
    const src = viewed(
      `wall id=s exterior thickness 600 { (0,0) (6000,0) }
      room id=b at (0,300) size 6000x4000 uses bedroom
      room id=l at (0,-${4300 + gap}) size 6000x4000 uses living`,
      view,
    );
    expect(completeSuggestions(src)).toEqual([]);
  });

  it("checks the far jamb even when the midpoint is outdoors and the wall runs backwards", () => {
    // Both proposed openings centre at x=3000. Living covers only the right-hand part.
    const src = viewed(
      `wall id=s exterior thickness 600 { (6000,0) (0,0) }
      room id=b at (0,300) size 6000x4000 uses bedroom
      room id=l at (3200,-4350) size 2800x4000 uses living`,
      view,
    );
    // A 1200 mm host centred on the same spot leaves no room to move either opening.
    const narrow = src.replace("(6000,0) (0,0)", "(3600,0) (2400,0)");
    expect(compile(narrow).errors).toEqual([]);
    expect(completeSuggestions(narrow)).toEqual([]);
    // On the long wall the exposed run is [0,3200]. At x=1600 the reversed station is 73.333%.
    const safe = completeSuggestions(src).flatMap((s) => s.candidates.map((c) => c.insertText));
    expect(safe).toEqual([
      expect.stringMatching(/^door on (u\.)?s at 73\.333% width 900$/),
      expect.stringMatching(/^window on (u\.)?s at 73\.333% width 1200$/),
    ]);
    for (const text of safe) {
      const fixed = src.slice(0, -1) + text + "\n}";
      const code = text.startsWith("door") ? "W_NO_ENTRANCE" : "W_BEDROOM_NO_WINDOW";
      expect(diagnostics(fixed).map((d) => d.code)).not.toContain(code);
    }
    // Move the entire floor beyond the far probe. Both openings should now be possible.
    const clear = src.replace("-4350", "-4700");
    expect(compile(clear).errors).toEqual([]);
    expect(
      completeSuggestions(clear)
        .map((s) => s.code)
        .sort(),
    ).toEqual(["W_BEDROOM_NO_WINDOW", "W_NO_ENTRANCE"]);
  });

  it("does not open into the room across separately rounded inch dimensions", () => {
    const src = viewed(
      `wall id=s exterior thickness 16in { (0,0) (240in,0) }
      room id=b at (0,8in) size 240in x 151in uses bedroom
      room id=l at (0,-159in) size 240in x 151in uses living`,
      view,
    );
    expect(completeSuggestions(src)).toEqual([]);
  });

  it.each([200, 300, 400])("sees rooms drawn to both faces of a %i mm exterior wall in either order", (t) => {
    const wall = `wall id=s exterior thickness ${t} { (0,0) (6000,0) }`;
    const b = `room id=b at (0,${t / 2}) size 6000x4000 uses bedroom`;
    const l = `room id=l at (0,-${4000 + t / 2}) size 6000x4000 uses living`;
    for (const pair of [
      [b, l],
      [l, b],
    ]) {
      const src = viewed([wall, ...pair].join("\n"), view);
      expect(completeSuggestions(src)).toEqual([]);
    }
  });

  it.each([100, 500])("keeps an entrance out of a court across a %i mm recess", (depth) => {
    const ring = [
      "(4000,0)",
      "(5300,0)",
      `(5300,${depth})`,
      `(6700,${depth})`,
      "(6700,0)",
      "(8000,0)",
      "(8000,4000)",
      "(4000,4000)",
    ];
    for (const points of [ring, [...ring].reverse()]) {
      const src = viewed(
        `wall id=s exterior thickness 300 { (0,0) (8000,0) (8000,4000) (0,4000) close }
        wall exterior thickness 200 { (4000,0) (4000,-3000) (11000,-3000) (11000,7000) (4000,7000) (4000,4000) }
        wall id=m partition thickness 100 { (4000,0) (4000,4000) }
        room id=b at (0,0) size 4000x4000 uses bedroom
        room id=l polygon ${points.join(" ")} uses living
        door id=entry at (2000,0) width 1000 wall s
        door id=mid at (4000,2000) width 800 wall m`,
        view,
      );
      const advice = lint(src).find((d) => d.code === "W_ENTRANCE_INTO_PRIVATE");
      expect(advice?.hints?.[0]).toContain("Put an entrance hall");
    }
  });

  it("does not offer daylight through another room, in either declaration order", () => {
    const bedroom = "room id=b at (0,300) size 6000x4000 uses bedroom";
    const living = "room id=l at (0,-4300) size 6000x4000 uses living";
    const wall = "wall id=s exterior thickness 600 { (0,0) (6000,0) }";
    for (const pair of [
      [bedroom, living],
      [living, bedroom],
    ]) {
      const src = viewed([wall, ...pair].join("\n"), view);
      expect(lint(src).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
      expect(suggestTopology(src).map((s) => s.code)).not.toContain("W_BEDROOM_NO_WINDOW");
    }
    const alone = viewed([wall, bedroom].join("\n"), view);
    expect(suggestTopology(alone).map((s) => s.code)).toContain("W_BEDROOM_NO_WINDOW");
  });

  it("fits a window only on the exposed part beyond a polygon neighbour", () => {
    const src = viewed(
      `wall id=s exterior thickness 600 { (0,0) (6000,0) }
      room id=b at (0,300) size 6000x4000 uses bedroom
      room id=l polygon (0,-4300) (3400,-4300) (3400,-300) (1800,-300) (0,-300) uses living`,
      view,
    );
    const text = suggestTopology(src).find((s) => s.code === "W_BEDROOM_NO_WINDOW")?.candidates[0]?.insertText;
    // The exposed run is [3400,6000], with its midpoint at 4700.
    expect(text).toMatch(/^window on (u\.)?s at 78\.333% width 1200$/);
    const fixed = src.slice(0, -1) + text + "\n}";
    expect(diagnostics(fixed).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
  });

  it.each([300, 720])("prefers a door across a %i mm partition and the pasted door reaches Living", (t) => {
    const src = viewed(
      shutFlat
        .replace("partition thickness 720", `partition thickness ${t}`)
        .replace("(360,4610)", `(360,${4250 + t / 2})`)
        .replaceAll("3780x3530", `3780x${3890 - t / 2}`),
      view,
    );
    const first = suggestTopology(src).find((s) => s.code === "W_ROOM_UNREACHABLE")?.candidates[0]?.insertText;
    expect(first).toMatch(/^door on (u\.)?m at 50% width 900$/);
    const fixed = src.slice(0, -1) + first + "\n}";
    expect(compile(fixed).errors).toEqual([]);
    expect(
      describe(fixed)
        .doors.at(-1)!
        .between.map((s) => s.split(".").at(-1))
        .sort(),
    ).toEqual(["b", "l"]);
    expect(lint(fixed).map((d) => d.code)).not.toContain("W_ROOM_UNREACHABLE");
  });

  // Imperial literals round to whole mm independently: 21in = 533 and 10.5in = 267.
  // The equivalent decimal lengths instead exercise snapping to the navigation frame.
  it.each([
    ["21in", "10.5in"],
    ["22in", "11in"],
    ["533.4", "266.7"],
    ["558.8", "279.4"],
  ])("keeps the entrance on a %s wall after rounding", (thickness, inset) => {
    const src = viewed(
      `wall id=s exterior thickness ${thickness} { (0,0) (6000,0) }
      room id=side at (6200,-1500) size 2000x6000 uses hall
      room id=b at (0,${inset}) size 6000x4000 uses bedroom
      door on s at 50% width 1000`,
      view,
    );
    expect(walk(src)).toEqual(["b"]);
    // Measure a real 1 mm gap from the resolved face. 11in rounds down, 10.5in up.
    const apart = src.replace(`(0,${inset})`, `(0,${thickness}/2 +1)`);
    expect(compile(apart).errors).toEqual([]);
    expect(walk(apart)).toEqual([]);
  });

  it.each([
    ["21in", "10.5in"],
    ["533.4", "266.7"],
  ])("keeps both sides of a %s partition after rounding", (thickness, inset) => {
    const src = viewed(
      FLAT.replace("partition thickness 720", `partition thickness ${thickness}`)
        .replace("(360,4610)", `(360,4250 +${inset})`)
        .replaceAll("3780x3530", `3780x(3890 -${inset})`),
      view,
    );
    expect(walk(src)).toEqual(["b", "l"]);
  });

  it("connects a rounded half to an exact half without stepping along a jamb", () => {
    const flat = shutFlat
      .replace("partition thickness 720", "partition thickness 21in")
      .replace("(360,4610)", "(360,4250 +10.5in)")
      .replace("3780x3530", "3780x(3890 -21in/2)");
    const src = viewed(flat + "\n  door on m at 2250 width 900", view);
    expect(walk(src)).toEqual(["b", "l"]);
    const beside = viewed(
      flat.replace("(360,4250 +10.5in)", "(2800,4250 +10.5in)") + "\n  door on m at 2250 width 900",
      view,
    );
    expect(walk(beside)).toEqual(["l"]);
  });

  it("reads the outside of a room shallower than its enclosing wall", () => {
    const src = viewed(
      `wall id=s exterior thickness 600 { (0,0) (8000,0) (8000,1100) (0,1100) close }
      wall exterior thickness 200 { (-4000,-3000) (11000,-3000) (11000,8000) (-4000,8000) close }
      room id=b at (300,300) size 7400x500 label "卫生间" uses wc`,
      view,
    );
    expect(lint(src).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    expect(suggestTopology(src)).toEqual([]);
  });

  it("ignores a courtyard divider at the middle of the frontage in either order", () => {
    const divider = "wall exterior thickness 200 { (5850,-3000) (5850,0) }";
    const shell = "wall id=s exterior thickness 600 { (0,0) (8000,0) (8000,4000) (0,4000) close }";
    const court =
      "wall exterior thickness 200 { (4000,0) (4000,-3000) (11000,-3000) (11000,7000) (4000,7000) (4000,4000) }";
    for (const walls of [
      [divider, shell, court],
      [shell, court, divider],
    ]) {
      const rooms = STREET.slice(STREET.indexOf("wall id=m"), -1)
        .replace("(0,300) size 4000x3700", "(300,300) size 3700x3400")
        .replace("(4000,300) size 4000x3700", "(4000,300) size 3700x3400");
      const src = viewed([...walls, rooms].join("\n"), view);
      const advice = lint(src).find((d) => d.code === "W_ENTRANCE_INTO_PRIVATE");
      expect(advice?.hints?.[0]).toContain("Put an entrance hall");
    }
  });
});

it("finds the inner face of the 660 mm right wall in Haus", () => {
  const walls = resolvePlan(HAUS).levels[0]!.ir.walls;
  // The centreline is x = 7190 and the room extends to x = 6876.
  const room = { x: 4720, y: 440, w: 2156, h: 1250 };
  expect(innerFaceOfRoomEdge(room, "right", walls)).toBe(6860);
  expect(innerFaceOfRoomEdge({ ...room, w: 2140 }, "right", walls)).toBe(6860);
  expect(innerFaceOfRoomEdge({ ...room, w: 2139 }, "right", walls)).toBeNull();
});

suite("an independently rounded wall face (RM9.809)", () => {
  it("follows the convex return of a 25in wall at the re-entrant corner of an L-shaped WC", () => {
    const src = `plan "Corner" {
  wall id=w partition thickness 25in { (-3000,0) (0,0) (0,-3000) }
  wall id=s exterior thickness 200 { (318,-3000) (3000,-3000) (3000,3000) (-3000,3000) (-3000,318) }
  room id=r polygon (-3000,318) (318,318) (318,-3000) (3000,-3000) (3000,3000) (-3000,3000) uses wc
}`;
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("25in", "635"))).toEqual([]);
    // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
    // the 200 mm wall `s` ends at the far corner and covers 100.
    expect(gaps(src.replace("25in", "634"))).toEqual(["~3218 mm"]);
    const open = src.replace("(0,0) (0,-3000)", "(0,0) }\n  wall partition thickness 25in { (0,-1) (0,-3000)");
    expect(gaps(open)).toEqual(["~319 mm"]);
  });

  it("keeps the Haus WC enclosed in inches and finds its window at a rounded face", () => {
    // Write every metric length in the report in inches, preserving its resolved mm.
    const inches = HAUS.replaceAll(
      /(\d+(?:\.\d+)?)(cm|m)\b/g,
      (_, n, unit) => ((Number(n) * (unit === "cm" ? 10 : 1000)) / 25.4).toFixed(8) + "in",
    );
    expect(gaps(inches)).toEqual([]);
    // Replace the right wall only. The room ends at x=6876. The wall's
    // 21 inches round to 533 mm, its 10.5 inch inset rounds to 267 mm.
    const flush = HAUS.replace("66cm", "21in")
      .replaceAll("7.52m -33cm", "6876 +10.5in")
      .replace("# Bad", "window id=x on w_aussenkuecheflur at 760 width 800");
    expect(gaps(flush)).toEqual([]);
    expect(describe(flush).windows[0]).toMatchObject({ room: "bad" });
    const apart = flush.replaceAll("6876 +10.5in", "6877 +10.5in");
    expect(gaps(apart)).toEqual(["~1240 mm"]);
    expect(describe(apart).windows[0]!.room).toBeNull();
  });

  it.each(["as drawn", "rotate 90", "rotate 180 mirror x", "rotate 270"])(
    "credits daylight and offers a usable window under %s",
    (pose) => {
      for (const [thickness, inset] of [
        ["21in", "10.5in"],
        ["533", "267"],
        ["22in", "11in"],
      ]) {
        const src = viewed(
          `wall id=w exterior thickness ${thickness} { (0,0) (6000,0) }
room id=r at (0,${inset}) size 6000x3000 uses bedroom`,
          pose,
        );
        const text = suggestTopology(src).find((s) => s.code === "W_BEDROOM_NO_WINDOW")?.candidates[0]?.insertText;
        expect(text).toMatch(/^window on (u\.)?w at 20\.417% width 1200$/);
        // The entrance door is offered in the middle. 30% is clear of it too.
        const aside = text!.replace("20.417%", "30%");
        expect(aside).not.toBe(text);
        for (const line of [text!, aside]) {
          const fixed = src.slice(0, -1) + line + "\n}";
          expect(diagnostics(fixed).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
          expect(describe(fixed).windows[0]!.room).toBe(pose === "as drawn" ? "r" : "u.r");
          const gap = fixed.replace(`(0,${inset})`, `(0,${thickness}/2 +1)`);
          expect(diagnostics(gap).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
          expect(describe(gap).windows[0]!.room).toBeNull();
        }
      }
    },
  );
});

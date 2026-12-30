/** Thick walls at room faces in enclosure, access, placement and advice (RM9.761). */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, finish, lint, suggestTopology } from "../src/index.js";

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
    // Top edge starts at 4720 and the first wall ends at 5416. 2156 - (5416 - 4720) = 1460.
    expect(gaps(without("w_aussenflur2"))).toEqual(["~1460 mm"]);
    expect(gaps(without("w_aussenkuecheflur"))).toEqual(["~1250 mm"]);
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
      expect(gaps(src)).toEqual(["~2000 mm"]);
      expect(gaps(src.replace(top, ""))).toEqual(["~4000 mm"]);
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

  it("bounds the room name quoted in advice without shortening a pasteable statement", () => {
    const src = BED.replace("uses bedroom", `label "${"字".repeat(60_000)}" uses bedroom`);
    expect(compile(src).errors).toEqual([]);
    const suggestions = suggestTopology(src);
    expect(suggestions[0]?.candidates[0]?.insertText).toBe("window on s at 20% width 1200");
    expect(JSON.stringify(suggestions).length).toBeLessThan(1000);
  });

  it("keeps the bed's head away from a window on the face of the longest wall", () => {
    const src = `plan "Window" {
  wall id=s exterior thickness 600 { (0,0) (6000,0) (6000,4500) (0,4500) close }
  room id=b at (300,300) size 5400x3900 uses bedroom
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

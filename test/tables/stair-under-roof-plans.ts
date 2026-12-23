/**
 * The plans of a stair under the roof of a storey below (`test/stair-under-roof.test.ts`): the plan of
 * issue #1878 as its author wrote it, three stairs climbing from an upper floor into the attic under its 50°
 * gable, and what the tests write from it.
 *
 * The roof meets the attic's floor at y 907.61 and 6092.39: the eaves face is the ring's outer face, y −200
 * (the 400 mm wall's centreline at 0), the roof rises 1250 mm there and climbs tan 50° = 1.19175 mm a
 * millimetre, so it reaches the attic floor, 2570 mm up, (2570 − 1250) / 1.19175 = 1107.61 mm in, and
 * 7200 − 1107.61 mm on the far side. The sums are in the test.
 */

/** The plan of issue #1878, verbatim. */
export const THREE_STAIRS = `plan "Three stairs to the attic" {
  units mm
  north up
  level 2 "Upper floor" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    door id=d on main at 30500 width 900
    window id=w1 on main at 12500 width 1200 sill 800 head 2000
    stair id=a at (2950,3050) size 3100x900 dir up
    stair id=b at (1200,5000) size 3100x900 dir up
    stair id=c at (4700,500) size 3100x900 dir up
    roof overhang 400 wall main ridge x pitch 50 eaves 1250
  }
  level 3 "Attic" height 2400 slab 220 {
    wall id=gw exterior thickness 400 { (0,908) (0,6092) }
    wall id=ge exterior thickness 400 { (9000,908) (9000,6092) }
    room id=attic at (0,908) size 9000x5184 label "Attic" uses storage
    stair id=a at (2950,3050) size 3100x900 dir down
    void id=va at (2950,3050) size 3100x900
    stair id=b at (1200,5000) size 3100x900 dir down
    void id=vb at (1200,5000) size 3100x900
    stair id=c at (4700,500) size 3100x900 dir down
    void id=vc at (4700,500) size 3100x900
  }
}
`;

/** `src` with each `[from, to]` replaced once; a `from` that is not there throws. */
export const edited = (src: string, ...pairs: readonly (readonly [string, string])[]): string =>
  pairs.reduce((s, [from, to]) => {
    if (!s.includes(from)) throw new Error(`not in the plan: ${from}`);
    return s.replace(from, to);
  }, src);

/** The lines of stair `id` on both storeys, and of its void. */
const stairLines = (id: "a" | "b" | "c"): string[] =>
  THREE_STAIRS.split("\n").filter((l) => new RegExp(`^ {4}(stair id=${id} |void id=v${id} )`).test(l));

/** {@link THREE_STAIRS} with the stairs not named taken out, on both storeys, voids and all. */
export const only = (...keep: ("a" | "b" | "c")[]): string =>
  (["a", "b", "c"] as const)
    .filter((id) => !keep.includes(id))
    .flatMap(stairLines)
    .reduce((s, line) => edited(s, [`${line}\n`, ""]), THREE_STAIRS);

/** {@link THREE_STAIRS} with stair `c`'s void taken out: the stair alone goes past the line. */
export const WITHOUT_VOID_C = edited(THREE_STAIRS, ["    void id=vc at (4700,500) size 3100x900\n", ""]);

/** An eaves outline over the whole house: a roof with no planes. */
const OUTLINE = "    roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600)\n";

/** {@link THREE_STAIRS} with that outline on the attic's own storey: it keeps the gable below from every stair. */
export const OUTLINED = edited(THREE_STAIRS, ["    room id=attic at", `${OUTLINE}    room id=attic at`]);

/** Stair `b` alone, on an upper storey with no roof of a storey below that could reach it, under the outline. */
export const OUTLINE_ALONE = edited(
  only("b"),
  ["    room id=attic at", `${OUTLINE}    room id=attic at`],
  ["    roof overhang 400 wall main ridge x pitch 50 eaves 1250\n", ""],
);

/** Stair `a` alone, an outline over the east half of its flight only (x 4500 on): some of it stands under two roofs. */
export const PARTLY_OUTLINED = edited(only("a"), [
  "    room id=attic at",
  "    roof polygon (4500,-600) (9600,-600) (9600,7600) (4500,7600)\n    room id=attic at",
]);

/**
 * Stair `a` alone climbing on through a 600 mm high storey between the gable's and the attic, which writes
 * `outline`: the attic floor is 3170 mm above the upper floor's, still under the ridge.
 */
const throughBetween = (outline: string): string =>
  edited(only("a"), [
    '  level 3 "Attic" height 2400 slab 220 {\n',
    `  level 3 "Between" height 600 slab 220 {\n    room id=mid at (0,908) size 9000x5184 label "Between" uses storage\n${outline}    stair id=a at (2950,3050) size 3100x900 dir up\n    void id=vm at (2950,3050) size 3100x900\n  }\n  level 4 "Attic" height 2400 slab 220 {\n`,
  ]);
export const OUTLINED_BETWEEN = throughBetween(OUTLINE);
export const NO_OUTLINE_BETWEEN = throughBetween("");
/** The same outline in two halves, which meet at x 4500, over the middle of the stair. */
export const HALVES_BETWEEN = throughBetween(
  "    roof polygon (-600,-600) (4500,-600) (4500,7600) (-600,7600)\n" +
    "    roof polygon (4500,-600) (9600,-600) (9600,7600) (4500,7600)\n",
);

/** Stair `a` alone under a 35° roof: its ridge is 1270.77 mm above the attic floor, below the limit everywhere. */
export const LOW_ATTIC_STAIR = edited(only("a"), ["pitch 50", "pitch 35"]);

/** Stair `a` alone under the 50° roof with the clauses `from` on replaced by `clauses`. */
export const roofed = (clauses: string): string => edited(only("a"), ["ridge x pitch 50 eaves 1250\n", `${clauses}\n`]);

/**
 * Stair `a` alone under a 24° mono-pitch rising up the page: 1885.65 mm over the attic floor at the top wall's
 * centreline, 1974.69 mm at its outer face and 2152.78 mm at the eaves' edge, 400 mm further out.
 */
export const MONO = roofed("rise up pitch 24 eaves 1250");

/** Stair `c` alone, its void drawn 200 mm farther past the line than the stair: y 300 to 1400. */
export const VOID_FARTHER = edited(only("c"), [
  "    void id=vc at (4700,500) size 3100x900\n",
  "    void id=vc at (4700,300) size 3100x1100\n",
]);

/** Stair `a` alone, its void drawn from y 500, past the line, to its foot: the void alone goes past the line. */
export const VOID_A_PAST = edited(only("a"), [
  "    void id=va at (2950,3050) size 3100x900\n",
  "    void id=va at (2950,500) size 3100x3450\n",
]);

/** {@link THREE_STAIRS} under a roof that declares its lining: 1100 mm at the kneewall, parallel, flat at 3000. */
export const LINED = edited(THREE_STAIRS, [
  "ridge x pitch 50 eaves 1250\n",
  "ridge x pitch 50 eaves 1250 ceiling 1100 flat 3000\n",
]);

/**
 * The upper floor of {@link THREE_STAIRS} as a plan of its own, to be placed by an importing plan, with a fourth
 * stair `d` that climbs across the slope, toward the ridge: its head at y 2600 has 2016.91 mm, its foot at
 * y 5700 467.63 mm, so read at the wrong end it would be reported.
 */
export const LOWER_FILE = `plan "Upper floor" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=living at (0,0) size 9000x7000 label "Living" uses living
  stair id=a at (2950,3050) size 3100x900 dir up
  stair id=b at (1200,5000) size 3100x900 dir up
  stair id=c at (4700,500) size 3100x900 dir up
  stair id=d at (6500,2600) size 900x3100 dir up
  roof overhang 400 wall main ridge x pitch 50 eaves 1250
}
`;

/** The attic of {@link THREE_STAIRS} as a plan of its own, with the head of {@link LOWER_FILE}'s stair `d`. */
export const UPPER_FILE = `plan "Attic" {
  units mm
  room id=attic at (0,908) size 9000x5184 label "Attic" uses storage
  stair id=a at (2950,3050) size 3100x900 dir down
  void id=va at (2950,3050) size 3100x900
  stair id=b at (1200,5000) size 3100x900 dir down
  void id=vb at (1200,5000) size 3100x900
  stair id=c at (4700,500) size 3100x900 dir down
  void id=vc at (4700,500) size 3100x900
  stair id=d at (6500,2600) size 900x3100 dir down
  void id=vd at (6500,2600) size 900x3100
}
`;

/** Both files placed at `(1300, -700)` turned by `rotate` and mirrored by `mirror`, one storey each. */
export const placed = (extra: string): string => `plan "Placed" {
  units mm
  import "lower.arch" as l
  import "upper.arch" as u
  level 2 height 2570 { place l() as p at (1300, -700)${extra} }
  level 3 height 2400 { place u() as p at (1300, -700)${extra} }
}
`;

/**
 * Two roofs of the storey below over one stair: the 37° main roof of a 9000 × 7000 ring and the 30° roof of
 * a wing south of it, the stair climbing across the wall between them at x 6000 to 6900.
 */
export const TWO_ROOFS = `plan "Two roofs" {
  units mm
  level 1 "Ground" height 2570 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=wing exterior thickness 400 { (5000,-4000) (9000,-4000) (9000,0) (5000,0) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    stair id=s at (6000,-1500) size 900x3000 dir up
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 300 wall wing ridge y pitch 30 eaves 2500
  }
  level 2 "Attic" {
    room id=attic at (0,0) size 9000x7000 label "Attic" uses storage
    stair id=s at (6000,-1500) size 900x3000 dir down
    void id=vs at (6000,-1500) size 900x3000
  }
}
`;

/** Stair `a` alone, moved east so its flight runs past the ring's east wall, x 7000 to 10100: some of it has no roof. */
export const PARTLY_OUT = only("a").replaceAll("at (2950,3050) size 3100x900", "at (7000,3050) size 3100x900");

/** Stair `b` alone, drawn on the attic only, `dir down`: no stop below, so it arrives on its own. */
export const SELF_RUN = edited(only("b"), ["    stair id=b at (1200,5000) size 3100x900 dir up\n", ""]);

/** Stair `b` alone, the attic under a roof of its own over its own closed ring: that roof is read first. */
export const OWN_ROOF = edited(only("b"), [
  '    room id=attic at (0,908) size 9000x5184 label "Attic" uses storage\n',
  '    room id=attic at (0,908) size 9000x5184 label "Attic" uses storage\n    wall id=aw exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }\n    roof overhang 300 wall aw ridge x pitch 45 eaves 2200\n',
]);

/**
 * Stair `a` alone, a storey above the attic: the attic's clear height under its slab, 2100 − 220 = 1880 mm, is
 * lower than the roof over `a`'s head (2553.20 mm). The fact is capped at it; the roof is not what binds.
 */
export const CAPPED = edited(only("a"), [
  '  level 3 "Attic" height 2400 slab 220 {',
  '  level 3 "Attic" height 2100 slab 220 {',
]).replace(
  /\n}\n$/,
  '\n  level 4 "Loft" height 2000 slab 220 {\n    room id=loft at (2000,2000) size 3000x3000 label "Loft" uses storage\n  }\n}\n',
);

/**
 * {@link CAPPED} under {@link LINED}'s lining, the attic 620 mm high: its clear height under the loft's slab,
 * 620 − 220 = 400 mm, is lower than the lining over `a`'s head (430 mm), and both are below the limit.
 */
export const LINED_CAPPED = edited(
  CAPPED,
  ["ridge x pitch 50 eaves 1250\n", "ridge x pitch 50 eaves 1250 ceiling 1100 flat 3000\n"],
  ['  level 3 "Attic" height 2100 slab 220 {', '  level 3 "Attic" height 620 slab 220 {'],
);

/** Stair `c` alone, its void drawn from y 500 to y 6500: the stair passes one line, the void both. */
export const VOID_BOTH_LINES = edited(only("c"), [
  "    void id=vc at (4700,500) size 3100x900\n",
  "    void id=vc at (4700,500) size 3100x6000\n",
]);

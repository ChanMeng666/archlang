import { readFileSync } from "node:fs";

const file = "test/defect-corpus/stair-safety/next-flight";
export const defect = readFileSync(file + ".arch", "utf8");
// Remove the adjoining store for the one-room probes.
export const split = defect.replaceAll(
  /5750x7800 label "([^"]+)" uses hall\s+room id=store[^\n]+\s+wall id=q[^\n]+\s+door [^\n]+/g,
  '7800x7800 label "$1"',
);
export const door = readFileSync(file + ".clean.arch", "utf8");
const wall = "wall id=p partition thickness 100 { (2250,100) (2250,7900) }";
export const middle = (extra: string) => split.replace(wall, extra);
export const add = (extra: string) => middle(wall + "\n    " + extra);
const landing = 'room id=h2 at (100,100) size 7800x7800 label "Landing"';
export const divided = split.replace(
  landing,
  `room id=h2 at (100,100) size 2100x7800 label "West"
    room id=h2b at (2300,100) size 5600x7800 label "East"`,
);
export const headWall = add("wall id=inner partition thickness 100 { (100,2950) (2200,2950) }");
export const footWall = add("wall id=inner partition thickness 100 { (2300,6050) (4900,6050) }");
const front = "door at (6000,8000) width 1000 wall w hinge left swing in";
const lower = "stair id=s1 at (1000,3000) size 1000x3000 dir down";
const upper = "stair id=s2 at (2500,3000) size 1000x3000 dir up";
const around = divided
  .replaceAll(/\(100,100\) size 2100x7800|\(2300,100\) size 5600x7800/g, (m) =>
    m.replace(",100)", ",1700)").replace("7800", "6200"),
  )
  .replace("(2250,100)", "(2250,1650)")
  .replace(
    "wall id=p partition thickness 100",
    `room id=link at (100,100) size 7800x1500 label "Link"
    wall id=inner partition thickness 100 { (100,1650) (7900,1650) }
    door at (1100,1650) width 900 wall inner swing out
    door at (5300,1650) width 900 wall inner swing out
    wall id=p partition thickness 100`,
  );

export const quietPlans: Array<[string, string]> = [
  ["walk round the landing", middle("")],
  ["one millimetre at the wall end", split.replace("(2250,7900)", "(2250,7899)")],
  ["a gap narrower than a body", split.replace("(2250,7900)", "(2250,7500)")],
  ["a cased opening", add("opening at (2250,1000) width 900 wall p")],
  ["a movable barrier", middle("furniture wardrobe at (2100,100) size 300x7800")],
  ["a basement", split.replace("level 1", "level -2").replace("level 2 {", "level -1 {").replace("level 3", "level 0")],
  [
    "descending from above",
    split
      .replace(front, "")
      .replace('label "Attic"', 'label "Attic"\n    ' + front + "\n    outdoor paving at (5000,8000) size 2000x1200"),
  ],
  [
    "one shaft over three floors",
    split
      .replace(lower, "")
      .replace(upper, "stair id=s1 at (1000,3000) size 1000x3000 dir up")
      .replaceAll("s2 at (2500,3000)", "s1 at (1000,3000)")
      .replace("well at (2500,3000)", "well at (1000,3000)"),
  ],
  [
    "no shared storey",
    split.replace(upper, "").replace(
      "level 3 {",
      `level 3 {
    ${landing}
    ${upper}
  }
  level 4 {`,
    ),
  ],
  [
    "a turn",
    split
      .replaceAll(
        /stair id=s2 at .* dir (up|down)/g,
        `stair id=s2 dir $1 width 1000 {
      flight at (2500,4000) size 1000x2000
      landing at (2500,3000) size 1000x1000
      flight at (3500,3000) size 2000x1000
    }`,
      )
      .replace(
        "void id=well at (2500,3000) size 1000x3000",
        "void id=well polygon (2500,3000) (5500,3000) (5500,4000) (3500,4000) (3500,6000) (2500,6000)",
      ),
  ],
  ["a lift", split.replaceAll(/stair id=s2 at .* dir (up|down)/g, "elevator id=s2 at (2500,3000) size 1000x3000")],
  ["an escalator", split.replaceAll("stair id=s2", "escalator id=s2")],
  [
    "room and wall ids repeated on other storeys",
    middle("")
      .replaceAll(/id=h[13]/g, "id=h2")
      .replaceAll("wall id=w", "wall id=p")
      .replaceAll("wall w", "wall p"),
  ],
  ["via two doors and a third room", around],
  [
    "via a balcony",
    divided.replace(
      wall,
      wall +
        `
    outdoor balcony at (0,-1500) size 8000x1500
    door at (1100,0) width 900 wall w
    door at (5300,0) width 900 wall w`,
    ),
  ],
  ["own ground door west", add("door at (1100,0) width 900 wall w\n    outdoor paving at (0,-1500) size 2200x1500")],
  ["own ground door east", add("door at (5300,0) width 900 wall w\n    outdoor paving at (4000,-1500) size 2200x1500")],
];

// The strip across the hall is solid except for the two stair widths. The
// arrival well fills the west gap whatever the rise. The east gap is under s2.
function strip(y: number): string {
  return `wall id=a partition thickness 100 { (100,${y}) (1000,${y}) }
    wall id=b partition thickness 100 { (2000,${y}) (2500,${y}) }
    wall id=c partition thickness 100 { (3500,${y}) (7900,${y}) }`;
}

// Carry the entire building in the same frame, including both stops of each shaft.
function placed(y: number, height: number, frame: string): string {
  const components = middle(strip(y)).replaceAll(/level (\d) \{/g, "component floor$1() {");
  return `${components.slice(0, components.lastIndexOf("}"))}
  level 1 { place floor1() as g at (9000,9000) ${frame} }
  level 2 height ${height} { place floor2() as g at (9000,9000) ${frame} }
  level 3 { place floor3() as g at (9000,9000) ${frame} }
}`;
}

export const heightCases: Array<[string, string, number]> = [];
for (const frame of ["", "rotate 90", "rotate 180", "rotate 270", "mirror y", "rotate 90 mirror x"]) {
  const view = frame || "translated";
  // The strip at 4250 spans 1700–1800 mm along a 3000 mm run from the foot.
  // Across its whole thickness the rise is below 2 m on one floor and above it on the other.
  for (const [height, y, count] of [
    [3000, 3300, 0],
    [3000, 4250, 1],
    [3000, 5500, 1],
    [4000, 3300, 0],
    [4000, 4250, 0],
    [4000, 5500, 1],
  ] as const) {
    heightCases.push([`${view}, rise ${height}, cross wall at ${y}`, placed(y, height, frame), count]);
  }
}

const passage = "door at (2250,1000) width 900 wall p";
const double = (x: number, cut = "") =>
  add(`wall id=q partition thickness 100 { (${x},100) (${x},7900) }
    ${cut}`);
// q covers only the north part of p. Its south end overlaps r by 500 mm.
const part = add(`wall id=q partition thickness 100 { (2250,100) (2250,4000) }
    wall id=r partition thickness 100 { (2250,3500) (2250,7900) }`);
// This opening runs east-west. The partition it might cut spans x 2200–2300.
const cross = (width: number) =>
  add(`wall id=q partition thickness 100 { (1000,1200) (4000,1200) }
    opening at (2800,1200) width ${width} wall q`);
const leaf = (clause: string) => wall.replace("100 {", `100 ${clause} {`);
const through = "wall id=q partition thickness 100 { (100,3500) (7900,3500) }";
const slant = "wall id=r partition thickness 100 { (4000,100) (4500,7900) }";
const curve = "wall id=r partition thickness 100 { (4500,100) arc (4500,7900) radius 20000 cw }";
const derived = middle("")
  .replaceAll("(2500,3000)", "(4500,3000)")
  .replace(
    / {2}level 2 \{\s+wall id=w .*\s+room id=h2 .*/,
    `  level 2 {
    room id=west at (0,0) size 2250x8000 label "West"
    room id=east at (2250,0) size 5750x8000 label "East"
    walls from rooms exterior 200 partition 100 { open between west and east width 900 }`,
  );
const far = "wall id=q partition thickness 100 { (3750,100) (3750,7900) }";

export const barrierCases: Array<[string, string, number]> = [
  ["coincident, no door", double(2250), 1],
  ["coincident, door through both", double(2250, passage), 0],
  ["partly coincident runs, no door", part, 1],
  ["door through the north overlap", part.replace(wall, wall + "\n    " + passage), 0],
  ["50 mm overlap, no door", double(2300), 1],
  ["50 mm overlap, door meets the other body", double(2300, passage), 0],
  ["1 mm overlap at the face of a cased opening", double(2349, passage.replace("door", "opening")), 0],
  ["1 mm between walls, second wall stands", double(2351, passage), 1],
  ["west jamb at 2150 cuts through the crossing partition", cross(1300), 0],
  ["west jamb at 2350 leaves the crossing partition intact", cross(900), 1],
  ["a window leaves both walls closed", double(2250, "window at (2250,1000) width 900 wall p"), 1],
  ["demolished partition", middle(leaf("status demolish")), 0],
  ["demolished duplicate leaves an intact wall", add(leaf("status demolish").replace("id=p", "id=q")), 1],
  ["existing partition", middle(leaf("status existing")), 1],
  ["existing with passage", middle(leaf("status existing") + "\n    " + passage), 0],
  ["new partition", middle(leaf("status new")), 1],
  ["new with passage", middle(leaf("status new") + "\n    " + passage), 0],
  ["parapet", middle(leaf("height 900")), 0],
  ["below a door head", middle(leaf("height 2099")), 0],
  ["at a door head", middle(leaf("height 2100")), 1],
  ["wall crossing both runs closes even the high gap", middle(through), 1],
  ["wall crossing the well stops at the high gap", middle(through.replace("(7900,3500)", "(2500,3500)")), 0],
  ["slanted alone", middle(slant), 0],
  ["slanted beyond a closed partition", add(slant), 1],
  ["curved alone", middle(curve), 0],
  ["curved beyond a closed partition", add(curve), 1],
  ["open between derived rooms", derived, 0],
  ["full-width open between", derived.replace("east width 900", "east"), 0],
  [
    "derived shell, a second partition past open between",
    derived.replace("void id=well", far + "\n    void id=well"),
    1,
  ],
];

// Walls closing the floor south of both runs but for a gap behind the low end of the arriving one.
const behind = [
  ["a", 100, 1000],
  ["b", 2000, 2500],
  ["c", 3500, 7900],
]
  .map(([id, x0, x1]) => `wall id=${id} partition thickness 100 { (${x0},5950) (${x1},5950) }`)
  .join("\n    ");
const well = "void id=well at (1000,3000) size 1000x3000";
const south = middle(behind);
export const wellCases: Array<[string, string, number]> = [
  ["the well opens the whole run", south, 1],
  ["the well stops short of the low end", south.replace(well, "void id=well at (1000,3000) size 1000x2000"), 0],
  ["the well is narrower than the run", south.replace(well, "void id=well at (1000,3000) size 600x3000"), 0],
  ["no well drawn", south.replace(well, ""), 1],
  [
    "no well drawn over a run narrower than its box",
    south.replace(well, "").replaceAll(/(id=s1 .*)/g, "$1 width 700"),
    0,
  ],
  ["a next run narrower than its box", south.replace(upper, upper + " width 700"), 0],
];

export const imported = middle("place screen() as panel at (0,0)").replace(
  "units mm",
  'units mm\n  import "panel.arch": screen',
);
export const panel = (cut: string) => `plan "Panel" {
  units mm
  component screen() {
    ${wall}
    ${cut}
  }
}`;

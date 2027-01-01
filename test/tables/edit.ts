/** Room targets that do not identify a single editable literal. */
export const room = "room id=r at (0,0) size 3000x4000";
const column = (id: string, x: number) => `column id=${id} at (${x},0) size 300x300`;
const component = `component cell() { ${room} }`;
export const parameter = `let p=3000\nroom id=r at (0,0) size p x 4000`;

// Body, requested id, refusal, optional diagnostic.
export const targets = [
  ["room at (0,0) size 3000x4000", "room_1", "room-id"],
  [`${room} label "Hall"`, "Hall", "room-id"],
  [room, "R", "room-id"],
  [room, "1", "room-id"],
  [room, "missing", "room-id"],
  ["column id=r at (0,0) size 300x300", "r", "room-id"],
  [`${room}\n${room}`, "r", "room-id", "E_DUP_ID"],
  [`${room} size 3000x4000`, "r", "duplicate-clause", "E_DUP_CLAUSE"],
  [`${room} size 3000x4000 column id=c at (9000,0) size 300x300`, "r", "duplicate-clause", "E_DUP_CLAUSE"],
  // The same error on something else is not the room's.
  [`${room} ${column("c", 0)} ${column("c", 900)}`, "r", "compile-error", "E_DUP_ID"],
  [`${room} ${column("r", 9000)}`, "r", "room-id", "E_DUP_ID"],
  [`${room} furniture bed at (500,500) size 1500x2000 size 1600x2000`, "r", "compile-error", "E_DUP_CLAUSE"],
  [component, "r", "not-root"],
  [`${component}\ncell() cell()`, "r", "not-root", "E_DUP_ID"],
  [`${component}\n${room} cell()`, "r", "room-id", "E_DUP_ID"],
  [`${component}\ncell()`, "r", "not-root"],
  [`${component}\nplace cell() as a at (0,0)`, "a.r", "not-root"],
  // Placed twice under one name: still the room of an instance.
  [`${component}\nplace cell() as a at (0,0) place cell() as a at (9000,0)`, "a.r", "not-root", "E_DUP_INSTANCE"],
  [
    `${component} component o() { place cell() as i at (0,0) }\nplace o() as a at (0,0) place o() as a at (9000,0)`,
    "a.i.r",
    "not-root",
    "E_DUP_INSTANCE",
  ],
  // The same error, but the room asked for is not in that instance.
  [`${component}\nplace cell() as a at (0,0) place cell() as a at (9000,0)`, "a.x", "compile-error", "E_DUP_INSTANCE"],
  [
    `${component}\nplace cell() as ab at (0,0) place cell() as a at (9000,0) place cell() as a at (18000,0)`,
    "ab.r",
    "compile-error",
    "E_DUP_INSTANCE",
  ],
  [`${component}\n${room} place cell() as a at (0,0) place cell() as a at (9000,0)`, "r", "compile-error"],
  [`for i in 0..1 { ${room} }`, "r", "not-root"],
  [`for i in 0..2 { ${room} }`, "r", "not-root", "E_DUP_ID"],
  [`if true { ${room} }`, "r", "not-root"],
  [`if false { ${room} }`, "r", "not-root"],
  [`if true { ${room} } else { }`, "r", "not-root"],
  [`if false { } else { ${room} }`, "r", "not-root"],
  [`if true { } else { ${room} }`, "r", "not-root"],
  [`while false { ${room} }`, "r", "not-root"],
  [`let i=0 while i < 1 { ${room} i=i+1 }`, "r", "not-root"],
  [`let i=0 while i < 2 { ${room} i=i+1 }`, "r", "not-root", "E_DUP_ID"],
  [`zone west { ${room} }`, "r", "not-root"],
  [`import "other.arch" as other\n${room}`, "r", "imports", "E_IMPORT_NOT_FOUND"],
  [`level 0 { ${room} }`, "r", "levels"],
  [`level 0 { ${room} } level 1 { ${room} }`, "r", "levels"],
  ["strip right at (0,0) gap 0 height 4000 { room id=r size 3000 }", "r", "unsupported-shape"],
  ["room id=r circle at (0,0) radius 1500", "r", "unsupported-shape"],
  ["room id=r polygon (0,0) (3000,0) (3000,4000)", "r", "unsupported-shape"],
  [`${room} room id=s right-of r size 3000x4000`, "s", "unsupported-shape"],
  [parameter, "r", "parameter"],
  [parameter.replace("size p", "size (p)"), "r", "expression"],
  [parameter.replace("size p", "size (p - 0)"), "r", "expression"],
  [room.replace("3000x", "(3000) x "), "r", "expression"],
  [room.replace("3000x", "3000 + 0 x "), "r", "expression"],
  [room.replace("3000x", "max(3000, 1) x "), "r", "expression"],
  ["axes { x at 0, 6000 y at 0, 5000 } room id=r at (0,0) size axis.2 x 4000", "r", "expression"],
  ["room id=r at (0,0) size 3000", "r", "compile-error", "E_PARSE"],
  [room.replace("3000x4000", "3000 x4000"), "r", "compile-error", "E_PARSE"],
  // An imperial width is not the number asked about, joined to its height or not.
  [room.replace("3000x", "10ft x "), "r", "changed-number"],
  [room.replace("3000x", "10ftx"), "r", "changed-number"],
  [room.replace("3000x", "118in x "), "r", "changed-number"],
  [room.replace("3000x", "missing x "), "r", "compile-error", "E_UNKNOWN_REF"],
] as const;

// One additional p per fragment. The third column is the changed kind besides r, if any.
// The optional fourth names a held element. A generator or call can move a different kind.
const host = "wall id=h exterior thickness 200 { (0,7000) (9000,7000) } ";
const roof = "roof polygon (0,0) (8000,0) (8000,6000) (0,6000) ridge x pitch 26";
const lined =
  "wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close } roof overhang 400 wall w1 edges eave eave eave eave pitch 37 eaves 1250 ceiling 800";
const collar = lined + " slope 3/4 flat p - 760";
const interpolated = lined + ' slope 3/4 flat 2236 + len("{p}")';
export const readers = [
  ["room", "room id=b at (p,0) size 2000x2000", "room"],
  ["room", "room id=b polygon (20000,0) (24000,0) arc (24000,4000) radius p cw (20000,4000)", "room"],
  // The arc's room never reaches the report, so the same read still blocks the edit.
  ["room", "if false { room id=b polygon (20000,0) (24000,0) arc (24000,4000) radius p cw (20000,4000) }", null],
  ["room", "room id=b at (0,5000) size 4000x3000 floor boards 200x2000 origin (p,0)", "room"],
  ["wall", "wall id=b partition thickness 100 { (0,5000) (p,5000) }", "wall"],
  ["door", host + "door id=b on h at p width 900", "door"],
  ["window", host + "window id=b on h at p width 900", "window"],
  ["opening", host + "opening id=b on h at p width 900", "opening"],
  ["furniture", "furniture desk id=b at (p,5000) size 600x400", "furniture"],
  ["dim", "dim (0,0)->(p,0) offset 500", "dim"],
  ["column", "column id=b at (p,0) size 200x200", "column"],
  ["stair", "stair id=b at (p,0) size 900x3200 dir up", "stair"],
  ["elevator", "elevator id=b at (p,0) size 2000x2000", "elevator"],
  ["escalator", "escalator id=b at (p,0) size 1400x9000 dir up", "escalator"],
  ["roof", "roof polygon (0,0) (p,0) (8000,6000) (0,6000)", "roof"],
  ["roof", roof + " eaves 2400 up eaves p", "roof"],
  ["roof", lined + " slope p / 5000 flat 2000", "roof"],
  ["roof", collar, "roof"],
  // Both values of p have four digits. The lining stays put but its dependency is visible.
  ["roof", interpolated, null, "roof_1"],
  // The same references still block an edit when the roof never reaches the report.
  ["roof", `if false { ${collar} }`, null],
  ["roof", `if false { ${interpolated} }`, null],
  [
    "roof",
    "wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close } roof overhang 400 wall w1 ridge x pitch 40 eaves 1720 dormer up p 7000 eaves 2600 pitch 10",
    "roof",
  ],
  ["void", "void id=b at (p,0) size 800x800", "void"],
  ["outdoor", "outdoor id=b patio at (p,0) size 800x800", "outdoor"],
  ["outdoor", "outdoor id=b patio at (0,0) size 800x800 steps down left risers 2 going p", "outdoor"],
  ["fence", "fence id=b picket { (0,5000) (p,5000) }", "fence"],
  ["section", "section A (0,3000)->(p,3000) look north", "section"],
  ["route", "route id=b ped (0,0) (p,0)", "route"],
  ["roof_window", roof + " roof_window id=b at (p,1500) width 780 length 980", "roof_window"],
  ["walls", "walls from rooms exterior (p / 10) partition 100", "wall"],
  ["strip", "strip right at (0,5000) gap 0 height 4000 { room id=b size p }", "room"],
  ["strip", "strip right at (p,5000) gap 0 height 4000 { room id=b size 3000 }", "room"],
  ["strip", "strip down at (0,5000) gap p width 4000 { room id=b size 3000 room id=c size 3000 }", "room"],
  ["strip", "strip right at (0,5000) gap 0 height p { room id=c size 3000x4000 room id=b size 3000 }", "room"],
  ["strip", "strip right at (0,5000) gap 0 height 4000 { room id=b size 6000 floor boards 100 x p }", "room"],
  // Read by nothing the plan draws: no room comes after the gap, and no room takes the shared height.
  ["strip", "strip right at (0,5000) gap p height 4000 { room id=b size 3000 }", null],
  ["strip", "strip right at (0,5000) gap 0 height p { room id=b size 3000x4000 }", null],
  ["wall", "wall id=b partition thickness 100 status demolish { (0,5000) (p,5000) }", null],
  ["axes", "axes { x at 0, p }", "axis"],
  ["site", "site { boundary (0,0) (p,0) (8000,6000) (0,6000) }", null],
  ["height", "height p", null],
  ["clear", "height 3500 clear p", null],
  ["if", "if p > 3100 { }", null],
  ["while", "while p < 1 { }", null],
  ["for", "for i in [p] { }", null],
  ["let", "let q=p", null],
  ["assign", "let q=1 q=p", null],
  ["set", "set window(sill: (p))", null],
  // A string is one token, but its braces read the name too.
  [
    "room",
    'room id=b polygon (5000,0) (14000,0) (14000,6500) arc (9500,2000) radius (4496 + len("{p}")) arc (5000,6500) radius 4500',
    null,
    "b",
  ],
  // Spellings no walk reads as an expression, a word and a string: the edit is refused.
  ["unknown", "column id=p at (0,5000) size 200x200", null],
  ["unknown", 'title { project "{p}" }', null],
  [
    "room",
    "room id=b polygon (5000,0) (14000,0) (14000,6500) arc (9500,2000) radius (p + 1500) arc (5000,6500) radius 4500",
    "room",
  ],
  ["instance", "component c(q) { column id=b at (q,0) size 200x200 } c(p)", "column"],
  ["place", "component c() { column id=b at (0,0) size 200x200 } place c() as b at (p,0)", "column"],
  ["keep", "keep min clear r p", null],
  ["room", "room id=b at (0,5000) size 6000x6000 floor boards 100 x p", "room"],
  [
    "stair",
    "stair id=b dir up width 1000 { flight at (1500,1100) size 1000x1000 landing at (1500,100) size 1000x1000 winders (p / 200 - 12) flight at (100,100) size 1400x1000 }",
    "stair",
  ],
  ["roof", "roof polygon (0,0) (p,0) (8000,6000) (0,6000) status demolish", "roof"],
  [
    "roof_window",
    roof + " status demolish roof_window id=b at (p,1500) width 780 length 980 status demolish",
    "roof_window",
  ],
  ["room", "component c() { room id=b at (p,0) size 2000x2000 }", null],
  ["room", 'room id=b at (0,5000) size 6000x6000 label "{p}"', "room"],
  ["room", "zone z { room id=b at (p,0) size 2000x2000 }", "room"],
  ["column", "component c() { column id=b at (p,0) size 200x200 } c()", "column"],
  ["column", "if false { column id=b at (p,0) size 200x200 }", null],
  ["let", "let unused(x)=p+x", null],
] as const;

export const viaRefusals = [
  [parameter.replace("size p", "size (p)"), "expression"],
  [parameter.replace("size p", "size p + 0"), "expression"],
  [parameter.replace("size p", "size max(p,1)"), "expression"],
  [parameter.replace("let p=3000\n", "") + "\nlet p=3000", "compile-error"],
  [parameter + "\nlet p=3000", "compile-error"],
  [parameter + "\nlevel 0 { let p=1 }", "levels"],
  [parameter + "\nzone z { let p=1 }", "compile-error"],
  [parameter + "\np=3000", "ambiguous-parameter"],
  [parameter + "\ncomponent c() { p=1 }", "ambiguous-parameter"],
  [parameter + "\ncomponent c() { let p=1 }", "ambiguous-parameter"],
  [parameter + "\ncomponent c(p) {}", "ambiguous-parameter"],
  [parameter + "\nlet f(p)=p", "ambiguous-parameter"],
  [parameter + "\nzone z { p=1 }", "ambiguous-parameter"],
  [parameter + "\nif false { let p=1 }", "ambiguous-parameter"],
  [parameter + "\nif true {} else { p=1 }", "ambiguous-parameter"],
  [parameter + "\nwhile false { let p=1 }", "ambiguous-parameter"],
  [parameter + "\nfor i in [] { let p=1 }", "ambiguous-parameter"],
  [parameter + "\nfor p in [1] {}", "ambiguous-parameter"],
  [parameter + "\ncomponent c() { zone z { if false { p=1 } } }", "ambiguous-parameter"],
  [parameter + "\nheight p height 4000", "ambiguous-parameter"],
  [parameter + "\nsite { boundary (0,0) (p,0) (0,4000) boundary (0,0) (8000,0) (0,4000) }", "ambiguous-parameter"],
  [parameter + "\ncomponent c() { let q=p() }", "ambiguous-parameter"],
  [parameter.replace("3000", "30 # x\n00"), "compile-error"],
  [parameter.replace("3000", "0"), "compile-error"],
  [parameter.replace("3000", "-3000"), "compile-error"],
  [parameter.replace("3000", "03000"), "changed-number"],
] as const;

/** More warnings than one compile lists. */
export const flood = "\n" + 'accTitle "a"\n'.repeat(600);

/** Refused through `p` because `p` also names something else. The last column is the line of that word. */
export const sameWords = [
  ["a wall's id", parameter + "\nwall id=p partition thickness 100 { (0,5000) (3000,5000) }", "p", 3],
  ["a column's id", parameter + "\ncolumn id=p at (0,5000) size 200x200", "p", 3],
  ["another room's id", parameter + "\nroom id=p at (9000,0) size 2000x2000", "p", 3],
  ["a component", parameter + "\ncomponent p() { column at (0,5000) size 200x200 }\np()", "p", 3],
  ["an instance", parameter + "\ncomponent c() { column at (0,0) size 200x200 }\nplace c() as p at (9000,0)", "p", 4],
  [
    "a keyword",
    "let width=3000\nroom id=r at (0,0) size width x 4000\n" +
      "wall id=h exterior thickness 200 { (0,7000) (9000,7000) }\ndoor on h at 900 width 900",
    "width",
    4,
  ],
] as const;

export const invalidBindings = [
  "3m",
  "3000mm",
  "10ft",
  "3000.0",
  "+3000",
  "(3000)",
  "3000 + 0",
  "max(3000, 1)",
  "\n3000",
  " # 3000\r\n3000",
  "3000\n+0",
];

export const sketch = `
plan "Sketch Studio" {
  units mm
  grid 100
  north up

  let w = 5400
  let d = 4500
  let hall_d = 1500
  let split = 3000

  room id=r_main at (0,0)                size w x (d - hall_d)       label "Living / Bed"
  room id=r_hall at (0,d - hall_d)       size split x hall_d         label "Entry"
  room id=r_bath at (split,d - hall_d)   size (w - split) x hall_d   label "Bath"

  walls from rooms exterior 300 partition 100

  door id=d_front on r_hall.bottom at center width 900 swing into r_hall
  door between r_hall and r_main at 1500 from start width 900 swing into r_main
  door between r_hall and r_bath at center width 800 swing into r_bath
  window id=w_main on r_main.top width 1800

  furniture shower in r_bath anchor right flush size 900x900
}
`;

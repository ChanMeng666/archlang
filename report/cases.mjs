// Independent drawings. Keep the seed and the enumeration order stable.
export const seed = 0x20a4cafe;
let state = seed;
const pick = (a) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return a[state % a.length];
};
export const cases = new Map();
function add(id, ...lines) {
  if (cases.has(id)) throw new Error(id);
  cases.set(id, 'plan "A" {\n  ' + lines.filter(Boolean).join("\n  ") + "\n}\n");
}
const paper = "paper A4 scale 1:100";
const walls = "walls from rooms exterior 200 partition 100";
const room = (w, h, name = "") => "room id=r at (0,0) size " + w + "x" + h + (name ? ' label "' + name + '"' : "");
const door = "door on r.top at center width 900";
const win = "window on r.right at center width 1200";
const normal = room(4000, 3000, "Room");
const many = (n) => Array(n).fill('"A"').join(" ");
const levels = (name) => ["level 0 { " + normal + " }", 'level 1 "' + name + '" { ' + normal + " }"];
const yard = "outdoor id=y lawn at (0,0) size 4000x3000";
const long = "West Wing Meeting Room West Wing Meeting Room";
const strip = (n, w) => "strip right at (0,0) gap 0 height 3000 { " + ("room size " + w + " ").repeat(n) + "}";

add("room-name", paper, "schedule rooms", room(12000, 3000, long));
add("opening-name", paper, "schedule openings", room(9000, 3000, "W".repeat(22)), walls, win);
add("opening-width", paper, "schedule openings sizes", normal, walls, "door on r.top at center width 900.125");
add("room-width", paper, "schedule rooms", room(9000, 3000, "W".repeat(24)));
add("outdoor-name", paper, "schedule outdoor", yard + ' label "' + "W".repeat(15) + '"');
add("legend-name", paper, "legend", 'zone z "' + "W".repeat(17) + '" fill "#aaccee" { ' + yard + " }");
add("legend-word", paper, 'sheet text { floor "Decorative surface finish" }', "legend", normal + " floor tile");
add("note-text", paper, 'notes "' + "W".repeat(55) + '"');
add("note-index", paper, "notes " + many(10));
add("note-heading", paper, 'sheet text { notes "' + "说明".repeat(20) + '" }', 'notes "A"');
add("project", paper, 'title { project "' + "W".repeat(22) + '" }');
add("level", paper, ...levels("上层办公室".repeat(5)));
add("level-edge", paper, ...levels("上层办公室".repeat(32)));
add("north", paper, 'sheet text { north "North" }', "north right", normal);
add("bar", "paper A4 scale 1:1", room(120, 100));
add("bar-free", room(200, 200));
add("slender", room(1000, 10000), 'title { project "A" }');
add("tall", paper, room(4000, 17100), 'title { project "A" }');
add("tiny", paper, room(600, 800, "WC"), walls);
add("dense", paper, "dims auto all", strip(6, 200), walls);
add(
  "panes",
  paper,
  "schedule openings sizes",
  "wall id=w exterior thickness 200 { (0,0) (5000,0) }",
  ...Array.from({ length: 8 }, (_, i) => "window on w at " + (400 + i * 600) + " width 400"),
);
add(
  "tags",
  paper,
  "schedule openings",
  "wall id=w exterior thickness 200 { (0,0) (4000,0) }",
  ...Array.from({ length: 10 }, (_, i) => "window on w at " + (200 + i * 400) + " width 200"),
);
add("wall-tag", paper, "schedule openings sizes", room(1600, 1200), walls, door);
add(
  "wall-dim",
  paper,
  "dims auto rooms",
  room(4000, 3000),
  "wall exterior thickness 300 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
);
add("wide-label", paper, room(3000, 3000, "会议室".repeat(30)), walls);
add("free-label", paper, yard + ' label "' + "会議室".repeat(30) + '"');
add("pinned", paper, normal + " at (40000,1000)");
add("whitespace", paper, room(6000, 3000, "A          B"), 'title { project "C          D" }');
add("mixed", paper, "dims auto rooms clear", "schedule rooms net", room(4000, 3000, "A中B 한글 12"), walls, door);
add("junction", paper, "dims auto all", "schedule openings sizes", room(6000, 4000, "A"), walls, door, win);
add(
  "zones",
  "paper A3",
  "schedule rooms",
  "schedule outdoor",
  "schedule fixtures",
  "legend all",
  'zone z "North" fill "#abcdee" { ' +
    normal +
    " furniture bed in r centered outdoor id=p gravel at (4000,0) size 1200x1000 }",
  'room id=q at (0,3000) size 3333x4444 label "Room"',
  "furniture bed in q centered",
  "outdoor lawn at (5500,0) size 1000x1000",
);
add("union", paper, "schedule rooms", room(3100, 3000), "room at (2000,0) size 2000x3000");
add("round", paper, "schedule rooms", room(2500, 3298), "room at (2500,0) size 2500x3780");
add(
  "many-levels",
  "paper A3",
  "schedule rooms",
  "schedule openings sizes",
  "dims auto all",
  "legend",
  'notes "Check"',
  ...[-1, 0, 1].map(
    (n, i) =>
      "level " +
      n +
      ' "' +
      ["지하", "一階", "上层"][i] +
      '" { ' +
      room(4500 + i * 600, 3500, ["사무실", "会議室", "办公室"][i]) +
      " " +
      walls +
      " " +
      door +
      " " +
      win +
      " }",
  ),
);
add("hidden", "paper A4 scale 1:100 hidden north up hidden title hidden", normal);
add("overflow", "paper A4 portrait scale 1:50", room(17000, 4000));
add("ground-overflow", paper, normal, "outdoor lawn at (4000,0) size 50000x3000");
add("clean", paper, "schedule rooms", "schedule openings sizes", "legend", 'notes "A"', normal, walls, door, win);

// All ISO sizes, both orientations, automatic and explicit scales.
const names = ["Office", "会議室", "休息室", "회의실", "A", "Store Room"];
for (const size of ["A4", "A3", "A2", "A1", "A0"]) {
  for (const direction of ["portrait", "landscape"]) {
    for (const d of [0, 20, 50, 100, 200, 500, 75]) {
      const w = pick([3200, 4500, 5000, 6400, 9000]),
        h = pick([2800, 3300, 4100, 5400]);
      const name = pick(names);
      add(
        [size, direction, d || "auto"].join("-"),
        "paper " + size + " " + direction,
        d ? "scale 1:" + d : "",
        "north " + pick(["up", "right", "down", "left", "37", "225"]),
        "dims auto " + pick(["all", "rooms", "rooms clear", "overall", "walls"]),
        "schedule rooms net",
        "schedule openings sizes",
        "legend",
        'notes "' + pick(names) + '"',
        pick(["", 'sheet text { decimal "," total "合計" }']),
        room(w, h, name),
        walls,
        door,
        win,
        'title { project "A" number "01" }',
      );
    }
  }
}
for (const d of [50, 100, 200, 500]) {
  for (const w of [180, 300, 450, 600, 900, 1200, 1600, 2400]) {
    add("chain-" + d + "-" + w, "paper A3 scale 1:" + d, "dims auto all", strip(5, w), walls);
  }
  for (const w of [250, 400, 650, 900, 1500]) {
    add(
      "window-" + d + "-" + w,
      "paper A3 scale 1:" + d,
      "schedule openings sizes",
      "dims auto all",
      room(6 * w, 3000),
      walls,
      ...[1, 2, 3, 4, 5].map((i) => "window on r.top at " + w * i + " from start width " + (w - 200)),
    );
  }
}
for (const d of [1, 2, 5, 10, 25, 1000, 2000]) {
  add("scale-" + d, "paper A4 portrait scale 1:" + d, room(80 * d, 120 * d, "A"));
}
for (const [i, name] of [
  "会議室",
  "会议室",
  "회의실",
  "Meeting Room",
  "W".repeat(24),
  "W".repeat(48),
  "A中文 B한국어 C日本語",
].entries()) {
  add(
    "words-" + i,
    "paper A3 scale 1:100",
    "schedule rooms",
    "schedule openings",
    "legend",
    'notes "' + name.repeat(4) + '"',
    room(12000, 4000, name),
    walls,
    win,
    'title { project "' + name + '" }',
  );
}
const shortWall = "wall id=w exterior thickness 200 { (0,0) (3000,0) }";
const windows = (n, gap, width) =>
  Array.from({ length: n }, (_, i) => "window on w at " + (600 + gap * i) + " width " + width);
add("zero-width", "paper A4", "schedule openings sizes", shortWall, "window on w at center width 0.004");
add("zero-door", "paper A4", "schedule openings sizes", shortWall, "door on w at center width 0.004");
add("bar-detail", "paper A4 scale 1:1", "wall exterior thickness 10 { (0,0) (120,0) }");
add("bar-table", paper, room(4000, 17700));
add("tag-number", paper, "schedule openings sizes", "dims auto all", room(3200, 4100), walls, door);
add("tag-room", "paper A4 scale 1:200", "schedule openings sizes", room(5000, 3300, "休息室"), walls, door, win);
add("tag-clash", "paper A4 scale 1:200", "schedule openings sizes", shortWall, ...windows(4, 400, 200));
add("auto-number", "paper A4 scale 1:200", "dims auto all", shortWall, ...windows(2, 400, 200));
add("tag-plain", paper, "schedule openings", "dims auto all", room(3200, 4100), walls, door);
add("outside-text", paper, yard + ' label "' + "会議室".repeat(55) + '"');
add("room-edge", paper, room(3000, 3000, "会议室".repeat(55)), walls);
add("latin-level", paper, ...levels("Second Floor Meeting Rooms West"));
add("north-west", paper, 'sheet text { north "正北方向" }', "north left", normal);
add("space-control", paper, room(6000, 3000, "A B"), 'title { project "C D" }');
add("space-dim", paper, 'dim (0,0)->(3000,0) text "3000          mm"');
add("space-dim-control", paper, 'dim (0,0)->(3000,0) text "3000 mm"');
add("notes-100", "paper A2", "notes " + many(100));
add(
  "worded",
  "paper A2",
  'sheet text { notes "' + "注".repeat(40) + '" floor "Architectural floor finish" }',
  'notes "A"',
  "legend",
  normal + " floor tile",
);
add("room-long", paper, "schedule rooms", room(12000, 3000, "International Conference Room ABCDEFG"));
add("tag-wide", paper, "schedule openings", room(10000, 3000, "WM".repeat(12)), walls, win);
add("room-zh", paper, "schedule rooms", room(8000, 4000, "中".repeat(19)), walls);
add("notes-zh", paper, 'notes "' + "室".repeat(70) + '"');
add("title-zh", paper, 'title { project "' + "室".repeat(18) + '" }', normal);
add(
  "decimals",
  "paper A3 scale 1:75",
  "schedule rooms net",
  "schedule openings sizes",
  'sheet text { decimal "," }',
  room(3777, 2999, "A"),
  walls,
  door.replace("900", "1001.25"),
  win.replace("1200", "1001.05"),
);
add(
  "hatches",
  "paper A3 scale 1:50",
  "legend",
  normal + " floor timber",
  "wall exterior thickness 200 status demolish { (0,-500) (4000,-500) }",
  "wall exterior thickness 200 status new { (0,0) (4000,0) }",
);
for (const y of [300, 400, 1000]) {
  add(
    "wall-" + y,
    paper,
    "dims auto all",
    "wall exterior thickness 200 { (0,0) (4000,0) }",
    "wall partition thickness 100 { (0," + y + ") (4000," + y + ") }",
  );
}
add("tag-pair", "paper A4 scale 1:200", "schedule openings sizes", shortWall, ...windows(5, 400, 200));
add(
  "tag-pair-room",
  "paper A4 scale 1:200",
  "schedule openings sizes",
  room(2400, 3000),
  walls,
  ...[400, 800, 1200, 1600, 2000].map((n) => "window on r.top at " + n + " from start width 200"),
);
add(
  "typed",
  "paper A2",
  "schedule outdoor",
  "schedule rooms",
  "schedule fixtures",
  "legend all",
  'zone a "East" fill "#aaccee" { room id=b at (0,0) size 5000x4000 label "Room" furniture bed in b centered outdoor id=y lawn at (0,4000) size 2222x3333 }',
  'zone z "West" fill "#eeccaa" { room id=c at (5000,0) size 4500x4000 label "Room" furniture bed in c centered outdoor id=p paving at (5000,4000) size 5000x1200 }',
  "outdoor id=d deck at (12000,0) size 3777x2222",
);
add("dimension-edge", paper, 'dim (0,0)->(3000,0) text "' + "測".repeat(140) + '"');
add(
  "legend-alternate",
  "paper A3",
  "legend",
  normal + " floor tile",
  'sheet text { floor "Extended Floor Description" }',
);
add("simple-note", paper, 'notes "' + "MW".repeat(26) + '"');
add("bar-clean", "paper A4 scale 1:5", "wall exterior thickness 10 { (0,0) (120,0) }");
add("centimetres", paper, "schedule openings sizes", shortWall, "window on w at center width 1001.05");
add("fraction", paper, "schedule openings", shortWall, "door on w at center width 1100.25");

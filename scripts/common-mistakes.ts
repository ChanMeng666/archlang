/**
 * The examples behind docs/common-mistakes.md. The first cell identifies a row even
 * when two mistakes raise the same code. The command sequences live beside runArch
 * in test/docs-common-mistakes.test.ts.
 */
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs module without declarations
import { PAGE_PICTURES } from "../docs-site/page-pictures.mjs";

export const PAGE = "docs/common-mistakes.md";

export interface Row {
  mistake: string;
  codes: string[];
}

interface Pair extends Row {
  wrong: string;
  right: string;
}

interface Picture {
  page: string;
  key: string;
  show: { pair: string; wrong: [string, string]; code: string };
}

/** Use the picture's edit and its source file, including the same LF normalisation. */
function picture(key: string, mistake: string): Pair {
  const row = (PAGE_PICTURES as Picture[]).find((p) => p.page === PAGE && p.key === key);
  if (!row) throw new Error(`${PAGE}: missing picture for ${mistake}`);
  const { pair, wrong, code } = row.show;
  const right = readFileSync(pair, "utf8").replaceAll("\r\n", "\n");
  const [from, to] = wrong;
  if (right.split(from).length !== 2) throw new Error(`${pair}: expected one edit for ${mistake}`);
  return { mistake, codes: [code], wrong: right.replace(from, to), right };
}

export function imperial(bottom: string): string {
  return `plan "Rounding" {
  let H = 12ft
  room id=a at (0,0) size 20ft x H
  room id=b at (0,H) size 20ft x H
  wall id=w exterior thickness 200 { (0,0) (20ft,0) (20ft,${bottom}) (0,${bottom}) close }
  wall partition thickness 100 { (0,H) (20ft,H) }
  door between a and b at center width 900
  door on b.bottom at center width 900
}`;
}

const nib = (at: number) => `plan "Jamb" {
  room id=a at (0,0) size 4000x5000
  room id=b at (4000,0) size 4000x5000
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  door between a and b at ${at} from start width 800
}`;

const against = (offset: number) => `plan "Wall" {
  wall id=w partition thickness 120 { (0,0) (4000,0) }
  furniture box against wall w offset ${offset} side left size 300x400
}`;

const bath = (extra: string) => `plan "Bath access" {
  room id=l at (0,0) size 4000x5000 label "Living" uses living
  room id=b at (4000,0) size 4000x3000 label "Bedroom" uses bedroom
  room id=c at (4000,3000) size 4000x2000 label "Bath" uses bath
  walls from rooms exterior 200 partition 100
  door on l.bottom at center width 900
  door between l and b at center width 800
  door between b and c at center width 800
  window on l.top width 1200
  window on b.top width 1200
  furniture shower in c anchor right flush
  ${extra}
}`;

export const swing = (x: number, kind = "hinge left swing in") => `plan "Door" {
  room id=r at (0,0) size 4000x4000 label "Living" uses living
  walls from rooms exterior 200 partition 100
  door on r.bottom at 1000 from start width 900 ${kind}
  window on r.top width 1400
  furniture box at (${x},3500) size 500x300
}`;

/** The box clears the partition door's approach but lies in the sweep of the left-hinged leaf. */
export const swingOnly = (kind: string) => `plan "Swing only" {
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  door between a and b at center width 900 ${kind}
  furniture box at (4600,1400) size 500x300
}`;

const keep = (x: number) => `plan "Keep" {
  room id=r at (${x},0) size 4000x4000
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
  keep fixed r.left at 0
}`;

/** Only the wall's length changes. The window stays put. */
export const revision = (width: number, named = false) => `plan "Window" {
  let W = ${width}
  wall id=front exterior thickness 200 { (0,0) (W,0) }
  window ${named ? "id=window_1 " : ""}on front at 1500 width 1000
}`;

export const pairs: Pair[] = [
  picture("door-off-wall", "Positioning a door by absolute coordinates"),
  picture("no-walls", "Hosting an opening on a room edge with no wall there"),
  {
    mistake: "Adding feet and inches again where a length was written once",
    codes: ["E_OPENING_NO_SHARED_WALL"],
    wrong: imperial("24ft"),
    right: imperial("2 * H"),
  },
  {
    mistake: "An opening too close to a wall junction",
    codes: ["E_OPENING_NIB"],
    wrong: nib(599),
    right: nib(600),
  },
  {
    mistake: "Furniture `against wall … offset N` past the end of the wall",
    codes: ["E_FURN_AGAINST"],
    wrong: against(4100),
    right: against(3000),
  },
  picture("empty-bath", "Forgetting the bathroom's contents"),
  {
    mistake: "A bathroom reached only through a bedroom",
    codes: ["W_BATH_VIA_BEDROOM"],
    wrong: bath(""),
    right: bath("door between l and c at center width 800"),
  },
  {
    mistake: "A door that swings into furniture",
    codes: ["W_SWING_OBSTRUCTED", "W_DOORWAY_BLOCKED"],
    wrong: swing(1000),
    right: swing(2000),
  },
  {
    mistake: "Breaking a declared invariant",
    codes: ["W_KEEP_VIOLATED"],
    wrong: keep(-100),
    right: keep(0),
  },
];

export const exemptions = [
  { mistake: "Running `arch` instead of `archlang`", reason: "The shell selects a different executable." },
  { mistake: 'Stopping at "it compiles"', reason: "The author omitted the check that might report a problem." },
  {
    mistake: "Regenerating the whole file for a small edit",
    reason: "Which rooms were meant to stay put is known only to the author.",
  },
];

/** What the author is told today. The page's middle column opens with it. */
type ReadingClass = "Warned" | "Not warned yet" | "Not checked";

/**
 * A row of "It compiles, but it means something else". `read` takes the fact out of
 * `describe --json`; `reads` is its value on the surprising plan, `means` on the corrected one.
 * `describe` gives no position for a piece or a door leaf, so a `probe` adds a piece or a
 * `clear` clause that measures the free floor. The probe never reaches `validate`.
 */
export interface Reading {
  write: string;
  class: ReadingClass;
  /** The warning of a "Warned" row. */
  code?: string;
  /** The rule card of a "Not warned yet" row; "pending" until the coordinator gives it a number. */
  card?: string;
  wrong: string;
  right: string;
  probe?: (plan: string) => string;
  read: (facts: any) => unknown;
  reads: unknown;
  means: unknown;
}

const before = (plan: string, text: string) => `${plan.slice(0, plan.lastIndexOf("}"))}  ${text}\n}`;

const study = ({ head = "", room = 'size 5000x4000 label "Study" uses office', body = "" }) => `plan "Study" {
  ${head}
  room id=r at (0,0) ${room}
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
  window on r.right width 1400
  ${body}
}`;

/** The same bottom wall, written from left to right or (`reversed`) from right to left. */
export const bottomDoor = (swing: string, reversed = false) => `plan "Front door" {
  room id=r at (0,0) size 5000x4000 label "Study" uses office
  wall id=front exterior thickness 200 { ${reversed ? "(5000,4000) (0,4000)" : "(0,4000) (5000,4000)"} }
  wall exterior thickness 200 { (5000,4000) (5000,0) (0,0) (0,4000) }
  door on front at 50% width 900 ${swing}
  window on r.right width 1400
}`;

/** A box facing the front door. Its free front ends at the leaf (1523 mm) or at the wall (2300 mm). */
export const facingDoor = (plan: string) => before(plan, "furniture box at (2250,1200) size 500x400 clear front 2400");

export const freeFront = (d: any) => Math.round(d.furniture[0].clear.front.measured);

export const sideDoor = (at: string, below = false) => `plan "Side door" {
  room id=a at (0,0) size 4000x4000 label "Kitchen store" uses storage
  room id=b at ${below ? "(0,4000)" : "(4000,0)"} size 4000x4000 label "Study" uses office
  walls from rooms exterior 200 partition 100
  door on a.left at center width 900
  window on b.${below ? "bottom" : "right"} width 1400
  door between a and b ${at}
}`;

const sofa = (rest: string, edge = "top") => `furniture sofa against r.${edge} ${rest}`;
export const sofaPlan = (rest: string, edge = "top") =>
  study({ body: sofa(rest, edge) }).replace(
    "window on r.right",
    edge === "right" ? "window on r.top" : "window on r.right",
  );

/** Ask for more free floor than the room has, so both ends measure to the wall. */
export const measureEnds = (plan: string) => plan.replace(/(furniture sofa .*)/, "$1 clear left 9000 clear right 9000");

/** The free floor beside the piece's two ends, the shorter first. */
export const freeEnds = (d: any) =>
  [d.furniture[0].clear.left, d.furniture[0].clear.right].map((c) => Math.round(c.measured)).sort((a, b) => a - b);

const windows = (body: string) => `plan "Windows" {
  room id=r at (0,0) size 7000x4000 label "Study" uses office
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
  ${body}
}`;
export const namedWindows = (first: string, id = "") => windows(`${first}\n  window ${id}on r.top width 1400`);

const washroom = (use: string) => `plan "Washroom" {
  room id=r at (0,0) size 2400x2400 ${use}
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 800
  window on r.top width 600
  furniture wc against r.left offset 800
  furniture basin in r anchor top-right flush
}`;

const shell = (room: string) => `plan "Shell" {
  wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  ${room}
  door on w at 60% width 900
  furniture sofa at (500,100) size 1800x900
}`;

const roomWidth = (d: any) => d.rooms[0].bbox.w;

/** In page order. A column's code spans must occur in that plan, so the page quotes what ran. */
export const readings: Reading[] = [
  {
    write: "`scale 1:50` and no paper size",
    class: "Warned",
    code: "W_SCALE_WITHOUT_PAPER",
    wrong: study({ head: "scale 1:50" }),
    right: study({ head: "paper A3\n  scale 1:50" }),
    read: (d) => d.sheet?.scale_denominator ?? null,
    reads: null,
    means: 50,
  },
  {
    write: "`grid 100`, then a room with `size 4950x4000`",
    class: "Warned",
    code: "W_GRID_SNAPPED",
    wrong: study({ head: "grid 100", room: 'size 4950x4000 label "Study" uses office' }),
    right: study({ head: "grid 50", room: 'size 4950x4000 label "Study" uses office' }),
    read: roomWidth,
    reads: 5000,
    means: 4950,
  },
  {
    write: "Furniture sized in metres: `sofa … size 1.8x0.9`",
    class: "Not warned yet",
    card: "pending",
    wrong: sofaPlan("offset 2500 size 1.8x0.9"),
    right: sofaPlan("offset 2500 size 1800x900"),
    probe: measureEnds,
    read: freeEnds,
    reads: [2399, 2399],
    means: [1500, 1500],
  },
  {
    write: "A `wc` and a `basin` in a room that says `uses living`",
    class: "Not warned yet",
    card: "RM9.791",
    wrong: washroom("uses living"),
    right: washroom("uses wc"),
    read: (d) => d.rooms[0].uses,
    reads: ["living"],
    means: ["wc"],
  },
  {
    write: "Walls, a door and furniture, but no `room`",
    class: "Not warned yet",
    card: "RM9.792",
    wrong: shell(""),
    right: shell("room id=r at (0,0) size 5000x4000"),
    read: (d) => [d.totals.rooms, d.totals.floor_area_m2],
    reads: [0, 0],
    means: [1, 20],
  },
  {
    write: "A room with no `label`",
    class: "Not checked",
    wrong: study({ room: "size 5000x4000 uses office" }),
    right: study({}),
    read: (d) => d.rooms[0].label ?? null,
    reads: null,
    means: "Study",
  },
  {
    write: 'A room with `label "Bedroom"` and `uses office`',
    class: "Not checked",
    wrong: study({ room: 'size 5000x4000 label "Bedroom" uses office' }),
    right: study({ room: 'size 5000x4000 label "Bedroom" uses bedroom' }),
    read: (d) => d.rooms[0].uses,
    reads: ["office"],
    means: ["bedroom"],
  },
  {
    write: "Nothing at all for a desk the brief asks for",
    class: "Not checked",
    wrong: study({}),
    right: study({ body: "furniture desk in r anchor top flush size 1400x700" }),
    read: (d) => d.furniture.length,
    reads: 0,
    means: 1,
  },
  {
    write: '`furniture bed … label "Guest bed"`',
    class: "Not checked",
    wrong: study({
      room: 'size 5000x4000 label "Bedroom" uses bedroom',
      body: 'furniture bed in r anchor top flush size 1500x2000 label "Guest bed"',
    }),
    right: study({
      room: 'size 5000x4000 label "Guest bedroom" uses bedroom',
      body: "furniture bed in r anchor top flush size 1500x2000",
    }),
    read: (d) => [d.rooms[0].label, d.furniture[0].category, d.furniture[0].label ?? null],
    reads: ["Bedroom", "bed", "Guest bed"],
    means: ["Guest bedroom", "bed", null],
  },
  {
    write: "`sofa against r.top offset 1000 size 1600x900` to leave 1000 mm beside the sofa",
    class: "Not checked",
    wrong: sofaPlan("offset 1000 size 1600x900"),
    right: sofaPlan("offset 1900 size 1600x900"),
    probe: measureEnds,
    read: freeEnds,
    reads: [100, 3100],
    means: [1000, 2200],
  },
  {
    write: "`door between a and b at 1000 from start width 900` to start the door at 1000 mm",
    class: "Not checked",
    wrong: sideDoor("at 1000 from start width 900"),
    right: sideDoor("at 1000 from start to jamb width 900"),
    read: (d) => d.doors[1].centreline_at.y,
    reads: 1000,
    means: 1450,
  },
  {
    write: "`swing out` on a bottom wall drawn from left to right",
    class: "Not checked",
    wrong: bottomDoor("swing out"),
    right: bottomDoor("swing outward"),
    probe: facingDoor,
    read: freeFront,
    reads: 1523,
    means: 2300,
  },
  {
    write: "`for i in 1..3` to get three windows",
    class: "Not checked",
    wrong: windows("for i in 1..3 { window on r.top at i * 1700 from start width 900 }"),
    right: windows("for i in 1..4 { window on r.top at i * 1700 from start width 900 }"),
    read: (d) => d.windows.length,
    reads: 2,
    means: 3,
  },
  {
    write: "A new window above a `window` that has no id",
    class: "Not checked",
    wrong: namedWindows("window on r.left width 900"),
    right: namedWindows("window on r.left width 900", "id=w_main "),
    // The top window is the one that was there first.
    read: (d) => d.windows.find((w: { facing: string }) => w.facing === "N").id,
    reads: "window_2",
    means: "w_main",
  },
  {
    write: "`12ft + 12ft` for a length you measured as 24 ft",
    class: "Not checked",
    wrong: study({ head: "let W = 12ft + 12ft", room: 'size W x 4000 label "Study" uses office' }),
    right: study({ head: "let W = 24ft", room: 'size W x 4000 label "Study" uses office' }),
    read: roomWidth,
    reads: 7316,
    means: 7315,
  },
];

const READINGS_HEADER = "What you write|How ArchLang reads it|What to write instead";

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((s) => s.trim());

/** Each row has one example, in order, and says which class it is in. Its code spans come from the plans. */
export function checkReadings(page: string, examples: Reading[] = readings): void {
  const lines = page.split("\n");
  const start = lines.findIndex((line) => cells(line).join("|") === READINGS_HEADER);
  if (start < 0) throw new Error(`${PAGE}: missing the table "${READINGS_HEADER}"`);
  const rows: string[][] = [];
  for (let i = start + 2; lines[i]?.trim(); i++) rows.push(cells(lines[i]!));
  const names = (list: string[]) => list.join("\n");
  if (names(rows.map((r) => r[0]!)) !== names(examples.map((e) => e.write))) {
    const odd = rows.find((r, i) => r[0] !== examples[i]?.write)?.[0] ?? examples[rows.length]?.write;
    throw new Error(`${PAGE}: row and example differ: ${odd}`);
  }
  rows.forEach((row, i) => {
    const e = examples[i]!;
    const fail = (why: string) => new Error(`${PAGE}: ${e.write}: ${why}`);
    if (row.length !== 3) throw fail("expected three columns");
    if (!row[1]!.startsWith(`**${e.class}.** `)) throw fail(`expected the class "${e.class}"`);
    const codes = Array.from(row[1]!.matchAll(/`([EW]_[^`]+)`/g), (m) => m[1]!);
    if (codes.join() !== (e.code ?? "")) throw fail(`expected [${e.code ?? ""}], found [${codes}]`);
    for (const [column, plan] of [
      [row[0]!, e.wrong],
      [row[2]!, e.right],
    ] as const) {
      for (const [, span] of column.matchAll(/`([^`]+)`/g)) {
        // A command is not plan text. "…" stands for the part of the line that does not matter.
        if (span!.startsWith("archlang ")) continue;
        let from = 0;
        for (const part of span!.split(" … ")) {
          const at = plan.indexOf(part, from);
          // "no `label`" and "no `room`" name what is missing.
          if (at < 0 !== column.includes(`no \`${span}\``)) throw fail(`\`${span}\` is not what the plan says`);
          from = at + part.length;
        }
      }
    }
  });
}

/** Check both directions. A repeated row cannot borrow another row's example. */
export function checkRows(page: string, examples: Row[]): void {
  const remaining = new Map<string, string[]>();
  for (const { mistake, codes } of examples) {
    if (remaining.has(mistake) || !codes.length) throw new Error(`Invalid example for ${mistake}`);
    remaining.set(mistake, codes);
  }
  for (const { mistake, reason } of exemptions) {
    if (remaining.has(mistake) || !reason.trim()) throw new Error(`Invalid exemption for ${mistake}`);
    remaining.set(mistake, []);
  }
  const lines = page.split("\n");
  let tables = 0;
  for (let i = 0; i < lines.length; i++) {
    if (cells(lines[i]!).join("|") !== "Mistake|What you see|Fix") continue;
    tables++;
    const separator = cells(lines[++i] ?? "");
    if (separator.length !== 3 || !separator.every((c) => /^:?-+:?$/.test(c))) {
      throw new Error(`${PAGE}:${i + 1}: missing table separator`);
    }
    while (lines[++i]?.trim()) {
      const row = cells(lines[i]!);
      const mistake = row[0]!;
      const where = `${PAGE}:${i + 1}: ${mistake}`;
      const expected = remaining.get(mistake);
      if (!expected) throw new Error(`${where}: missing example or exemption, or duplicate row`);
      const codes = Array.from((row[1] ?? "").matchAll(/`([EW]_[^`]+)`/g), (m) => m[1]!);
      if (row.length !== 3 || codes.join(",") !== expected.join(",")) {
        throw new Error(`${where}: expected [${expected}], found [${codes}]`);
      }
      remaining.delete(mistake);
    }
  }
  if (tables !== 2) throw new Error(`${PAGE}: expected both mistake tables`);
  if (remaining.size) throw new Error(`${PAGE}: missing rows: ${[...remaining.keys()].join(", ")}`);
}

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
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((s) => s.trim());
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

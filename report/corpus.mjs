import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function* examples(dir = "examples") {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, e.name);
    if (e.isDirectory()) yield* examples(path);
    if (e.isFile() && path.endsWith(".arch")) yield { name: path, src: readFileSync(path, "utf8") };
  }
}

export const library = `plan "Kit" {
  component seat(x) { furniture chair at (x,1200) size 500x500 }
}`;

export function generated(i) {
  const family = i % 16,
    n = Math.floor(i / 16);
  const w = 3200 + n * 20,
    h = 3200 + ((n * 37 + family * 17) % 100) * 20;
  const x = 200 + (n % 9) * 260;
  const room = (use = 'label "Foyer"', size = w + "x" + h) => `room id=a at (0,0) size ${size} ${use}  # main room`;
  const walls = "walls from rooms exterior 200 partition 100";
  const wall = `wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`;
  const sofa = `furniture id=f sofa at (${x},0) size 700x600  # seat`;
  const entry = "door id=d on w at 1700 width 1000 hinge left swing in";
  const use = ["bedroom", "living", "bath", "kitchen", "office", "dining", "wc", "storage"][n % 8];
  const shell = [room("uses " + use), wall];
  const wc = `furniture id=f wc at (${x},${h - 700}) size 400x600`;
  const dim = `dim (0,0)->(${w},0) offset 300`;
  const body = [
    [room(), walls, sofa, "keep fixed a.left at 0"],
    [...shell, entry, "keep min clear a " + (w - 2200)],
    [room(), wall, wc, dim],
    [
      room("uses bedroom", 11 + (n % 12) + "ftx" + (12 + (n % 9)) + "ft"),
      walls,
      `furniture sofa at (${x},0in) size 2ftx2ft`,
      dim,
    ],
    ["component unit() {", ...shell, sofa, "}", `place unit() as u at (100,200) rotate ${(n % 4) * 90}`],
    [room(), wall, "for i in 0..2 {", `furniture chair at (i*1200+${x % 500},0) size 500x450`, "}", dim],
    ['import "kit.arch": seat', room(), wall, "seat(1100)", sofa],
    ["level 1 {", ...shell, sofa, "}", "level 2 {", ...shell, "}", "keep stacked a on levels 1 2"],
    ["# Scale belongs to the following line", "scale 1:50", ...shell, entry, dim],
    [room(), wall, entry, `furniture table at (${800 + n * 5},600) size 500x500`, "keep fixed a.right at " + w],
    [room("uses bedroom"), wall, "furniture id=f bed in a anchor top-left size 1400x1900", "keep fixed a.top at 0"],
    ["component suite() {", room(), wall, wc, "}", "level 1 { suite() }", "level 2 { suite() }"],
    ["paper A4 portrait", "scale 1:10", room(), wall, dim, dim.replace("300", "320")],
    [room("uses " + use), `room id=b right-of a size ${w}x${h} label "Powder"`, walls, "keep equal width a b", sofa],
    [
      "let W  =  " + w + "   # width",
      room("uses " + use, "W x " + h),
      walls,
      `furniture id=f sofa at (${x}, # y follows\n    0) size 700x600`,
      "keep offset f from a.top 300",
    ],
    [room(), wall, `furniture id=f sofa at (${x}.00004,0) size 700x600`, "if 0.0004 > 0 {", dim, "}"],
  ][family];
  const lines = ['plan "P" {', "units mm", "", ...body, ""];
  const end = ["\n", "\r\n", "\r", "\n"][n % 4];
  const src = (lines.join("\n  ") + "}" + (n % 3 ? "\n" : "")).replaceAll("\n", end);
  return { name: "g" + i, src };
}

export function* corpus() {
  yield* examples();
  for (let i = 0; i < 2048; i++) yield generated(i);
}

import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { api, rc, read } from "./pair.mjs";

export const seed = 0x43ad2026;
function* randomPlans() {
  let x = seed;
  const choose = (n) => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return Math.floor(((x >>> 0) * n) / 4294967296);
  };
  const pick = (...a) => a[choose(a.length)];
  const kinds = [
    "corner",
    "face",
    "dims",
    "attic",
    "stair",
    "wet",
    "furn",
    "pair",
    "outdoor",
    "column",
    "curve",
    "near",
  ];
  for (let k = 0; k < 1800; k++) {
    const group = kinds[k % kinds.length],
      id = group + "-" + String(Math.floor(k / kinds.length)).padStart(3, "0");
    const w = 5100 + choose(2700),
      h = 4600 + choose(2000),
      t = pick(160, 300, 520, 660, 720, 900),
      d = t / 2;
    const x0 = choose(600) - 300,
      y = choose(400),
      width = 760 + choose(430),
      start = width / 2 + d + choose(100);
    const shell = `wall id=w exterior thickness ${t} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`;
    const room = `room id=r at (0,0) size ${w}x${h}`;
    const clear = `room id=r at (${d},${d}) size ${w - t}x${h - t}`;
    const side = pick("left", "right"),
      use = pick("living", "bedroom", "bath", "wc");
    const door = `door on w at ${start} width ${width} hinge ${side}`;
    const vertical = pick(200, 420, 640, 820),
      cut = choose(vertical / 2) + 1;
    const stairs = `stair id=s at (${w - 1700},500) size ${850 + choose(340)}x${2900 + choose(900)} dir `;
    const storey = `${shell}\n${room} uses hall\n${stairs}`;
    const shift = pick(0, 0.1, 4.3, 25.7),
      a = 2450 + choose(500);
    const f = pick("bed", "chair", "sofa", "table", "wc", "shower");
    const gap = pick(1, 2, 12, 21, 40, 90, 180, 300);
    const line = `wall id=w exterior thickness ${t} { (0,0) (${w},0) }`;
    const corner = `window on r.top at corner r.right width ${1200 + choose(900)}\nwindow on r.right at corner r.top width ${1200 + choose(650)}`;
    const stem = `wall id=w partition thickness ${t} { (0,0) (0,${h}) }`;
    const body = {
      corner: `${room} uses living\nwalls from rooms exterior ${t} partition 100\n${corner}\ndoor on r.top at ${start + Math.max(100, d)} from start width ${width}\ndims auto all`,
      face: `${shell}\n${clear} uses ${use}\n${door}\nwindow on w at ${w - 1150} width 1100\nfurniture chair at (${d + 50},${d + 200}) size 420x420`,
      dims: `dims auto walls\nwall exterior thickness ${t} { (0,0) (${w - cut},0) }\nwall exterior thickness ${vertical} { (${w},0) (${w},${h}) }\nwall exterior thickness ${t} { (${w},${h}) (0,${h}) (0,0) }`,
      attic: `level 1 height 2600 slab 200 { ${shell}\n${room}\nroof overhang ${300 + choose(200)} wall w ridge x pitch ${30 + choose(14)} eaves 1250 ceiling 1150 flat 2240 }\nlevel 2 height 1600 slab 200 { room id=a at (0,${pick(0, h / 2)}) size ${w}x${h / 2} uses storage }`,
      stair: `level 1 height 2800 { ${storey}up }\nlevel 2 height 2700 { ${storey}down }`,
      wet: `${shell}\n${clear} uses ${pick("wc", "bath")}\n${door}\nfurniture wc at (${d + 400},${h - 1000}) size 400x600`,
      furn: `${room} uses ${use}\nwalls from rooms exterior ${t} partition 120\ndoor on r.top at center width ${width} swing into r\nfurniture ${f} at (${Math.floor(w / 2) + x0},${y + d}) size 600x600\nfurniture chair at (${w - 850},${h - 800}) size 500x500`,
      pair: `room id=a at (0,${shift}) size ${a}x${h}.2 uses living\nroom id=b right-of a size ${w}x${h}.2 uses kitchen\nwalls from rooms exterior ${t} partition 120 { open between ${pick("a and b", "b and a")} width ${h - t}.2 }\ndims auto walls`,
      outdoor: `schedule outdoor\noutdoor id=p patio at (${x0},0) size ${w}x${h} label "Side  area"\nroom id=r polygon (0,7000) (2000.8,7000) (2000.8,13250) (0,13250) label "  Room   A  "`,
      column: `${stem}\nroom id=a at (${-w - d},0) size ${w}x${h} uses bedroom\nroom id=b at (${d},0) size ${w}x${h} uses hall\nopening on w at 2000 width ${width}\ncolumn at (${x0},${1750 + y}) size 200x200`,
      curve: `wall id=w exterior thickness ${t} { (1800,-2400) arc (-1800,-2400) radius 3000 cw major }\nroom id=r at (3000,${y - 2000}) size ${w}x3000\ndoor at (3000,0) width ${width} swing into r\nfurniture chair at (${3100 + choose(200)},${y - 400}) size 300x300`,
      near: `${line}\nwall exterior thickness ${vertical} { (${w},0) (${w},${h}) }\n${room} uses bedroom\n${pick("door", "window", "opening")} at (${w - choose(1200)},${-gap}) width ${width}\ndims auto walls`,
    }[group];
    const src = 'plan "P" {\n grid 0\n' + body + "\n}";
    const brief = { rooms: group === "pair" || group === "stair" || group === "attic" || group === "column" ? 2 : 1 };
    if (["wet", "face", "corner", "furn"].includes(group))
      brief.roomDimensions = [{ room: "r", clearSpanMm: { min: Math.min(w, h) - t, source: "inside" } }];
    if (group === "pair") brief.roomsInclude = [{ concept: "bedroom", count: { max: 0 } }];
    yield { id, group, src, brief };
  }
}
const files = execFileSync("git", ["ls-files", "-z", "*.arch", "*.md", "*.mdx"], { cwd: rc, encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const plans = new Map(files.filter((f) => f.endsWith(".arch")).map((f) => [f, read(join(rc, f))]));
const requests = new Map(JSON.parse(read(rc + "/eval/corpus.json")).map((o) => [o.golden, o.expect]));
export function* inputs() {
  for (const [id, src] of plans) {
    const opts = /\bimport\s+"/.test(src)
      ? { world: { entry: id.split("/").pop(), read: (p) => plans.get(join(dirname(id), p)) ?? null } }
      : {};
    yield { id, src, group: "file", brief: requests.get(id), opts };
  }
  for (const f of files.filter((f) => /\.mdx?$/.test(f))) {
    const md = read(join(rc, f));
    const blocks = api[1].extractArchBlocks(md);
    for (const m of md.matchAll(/^([ \t]*)```arch[^\n]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm)) {
      if (!blocks.some((b) => b.range[0] === m.index)) blocks.push({ source: m[2].trimEnd(), range: [m.index] });
    }
    for (const block of blocks) {
      const id = f + "#L" + md.slice(0, block.range[0]).split("\n").length;
      const src = block.source;
      yield { id, src, group: "doc" };
      if (!/^\s*plan\s*"/m.test(src)) yield { id: id + "+plan", src: 'plan "P" {\n' + src + "\n}", group: "wrapped" };
    }
  }
  yield* randomPlans();
  yield* otherDocs();
}

// Unmarked reference examples, text grammar fragments and complete inline plans.
function* otherDocs() {
  const start =
    /^(?:plan|room|wall|walls|window|opening|column|component|let|place|door|furniture|roof|outdoor|void|zone|import|for|dim|dims|strip|stair|level|expect|roof_window|fence|route|section|title|axes|sheet|theme|style|site|keep|callout|schedule|units|paper|grid|scale|north|datum|accTitle)\b/m;
  for (const file of files.filter((f) => /\.mdx?$/.test(f))) {
    const md = read(join(rc, file));
    const line = (offset) => file + "#L" + md.slice(0, offset).split("\n").length;
    for (const m of md.matchAll(/^([ \t>]*)(`{3,}|~{3,})[ \t]*([^\n]*?)\n([\s\S]*?)^\1\2[ \t]*$/gm)) {
      const src = m[4].trimEnd();
      if (!["", "text"].includes(m[3]) || src.startsWith("```arch") || !start.test(src.trimStart())) continue;
      const id = line(m.index) + "-plain";
      yield { id, src, group: "plain" };
      if (!/^\s*plan\s*"/m.test(src)) yield { id: id + "+plan", src: 'plan "P" {\n' + src + "\n}", group: "fragment" };
    }
    for (const m of md.matchAll(/(?<!`)`(plan\s+"[^`\n]+\})`/g))
      yield { id: line(m.index) + "-inline" + m.index, src: m[1], group: "inline" };
  }
}

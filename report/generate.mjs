// Node 22+. A row is one entry plan and, where present, its in-memory dependency.
// The RNG stream is independent per row, so a single failure can be replayed by id.
const families = [
  "low",
  "tall",
  "offDoor",
  "offWindow",
  "offOpening",
  "attachPair",
  "kindTie",
  "badHinge",
  "open",
  "sill",
  "head",
  "height",
  "wallArc",
  "roomArc",
  "arcWidth",
  "arcPanel",
  "align",
  "axis",
  "spell",
  "pocket",
  "fixture",
  "inside",
  "overlap",
  "alias",
  "swing",
  "roof",
  "while",
  "loop",
  "shared",
  "multi",
  "shortHost",
  "nameClash",
  "wallPush",
  "overlapPush",
  "loopPush",
  "pack",
  "topology",
  "matrix",
  "comment",
  "level",
];
export const routesStart = 140 * families.length;
export const count = routesStart + 400;
export function generate(i) {
  let state = (0x41a7d35b ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  const roll = (n) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((n * state) / 4294967296);
  };
  if (i >= routesStart) return route(i, roll);
  const pick = (xs) => xs[roll(xs.length)];
  const name = families[i % families.length];
  const length = 4000 + 2 * roll(1101);
  const x = length / 2;
  const width = 700 + roll(301);
  const at = length + 1 + roll(1400);
  const t = 160 + 2 * roll(51);
  const y = roll(t / 2 - 35);
  const wall = `wall id=w exterior thickness ${t} { (0,0) (${length},0) }`;
  const tall = (h) => wall.replace(" {", ` height ${h} {`);
  const shell = wall.replace(" }", ` (${length},3000) (0,3000) close }`);
  const room = `room id=r at (0,0) size ${length}x3000`;
  const arch = (r) => wall.replace(`(${length},0)`, `arc (${length},0) radius ${r}`);
  const atDoor = `door on w at ${at} width ${width}`;
  const wc = `furniture id=f wc at (${x},${2300 - t / 2}) size 400x700 rotate 0`;
  const sofa = `furniture id=f sofa at (${x},${y}) size ${width}x700`;
  const clash = `furniture id=g table at (${x + roll(400)},${200 + roll(430)}) size 800x600`;
  const dim = `dim (0,0)->(${length},0)`;
  const alias = room + ' label "' + pick(["Foyer", "Powder", "Pantry"]) + '"';
  const pocket = `door pocket on w at ${length - width} width ${width} slide right`;
  let wrap = pick(["direct", "direct", "place", "module", "call"]);
  const grid = pick([1, 5, 10, 25, 50, 100]);
  const frame = pick(["", " rotate 90", " rotate 180", " rotate 270"]) + pick(["", " mirror x", " mirror y"]);
  const eol = pick(["\n", "\n", "\r\n", "\r"]);
  const door = `door on w at 50% width ${width}`;
  const low = 1600 + roll(500);
  const lines = [];
  switch (name) {
    case "low":
      lines.push(tall(low), atDoor);
      break;
    case "tall":
      lines.push(tall(4000 + roll(501)), atDoor + " head " + (3001 + roll(990)));
      break;
    case "offDoor":
    case "offWindow":
    case "offOpening":
      lines.push(wall, `${name.slice(3).toLowerCase()} at (${x + roll(500)},${500 + roll(600)}) width ${width}`);
      break;
    case "attachPair":
      lines.push(wall, atDoor, `window on w at ${101 + roll(60)}% width ${width}`);
      break;
    case "kindTie":
      lines.push(wall, door.replace("door", "door sliding") + " hinge left swing in open " + (2 + roll(30)));
      break;
    case "badHinge":
      lines.push(wall, door.replace("door", "window") + " hinge " + pick(["left", "right"]));
      break;
    case "open":
      lines.push(wall, door.replace("door", "door sliding") + " open " + pick([-1, 2, 7]));
      break;
    case "sill":
      lines.push(wall, door.replace("door", "window") + ` sill ${2000 + roll(900)} head ${500 + roll(800)}`);
      break;
    case "head":
      lines.push(wall, door + " head " + (3100 + roll(500)));
      break;
    case "height":
      lines.push(tall(-roll(100) - 1), door);
      break;
    case "wallArc":
      lines.push(arch(200 + roll(700)));
      break;
    case "roomArc":
      lines.push(`room polygon (0,0) (${length},0) arc (${length},3000) radius ${width} (0,3000)`);
      break;
    case "arcWidth":
      lines.push(arch(x), `door on w at 50% width ${length + width}`);
      break;
    case "arcPanel":
      lines.push(arch(width), door.replace("door", "door sliding"));
      break;
    case "align":
    case "axis":
      lines.push(
        room,
        `room id=b right-of r align ${name === "axis" ? pick(["left", "right"]) : pick(["botom", "toop"])} size ${x}x2000`,
      );
      break;
    case "spell":
      wrap = "direct";
      lines.push(room + " uses " + pick(["bedrom", "kithen", "livng"]));
      break;
    case "pocket":
      lines.push(wall, pocket);
      break;
    case "fixture":
      lines.push(shell, room, wc);
      break;
    case "inside":
      lines.push(room, dim + " offset " + (300 + roll(600)));
      break;
    case "overlap":
      lines.push(room, dim + " offset -500", dim + " offset -" + (470 + roll(61)));
      break;
    case "alias":
      lines.push(alias);
      break;
    case "swing":
      lines.push(
        shell,
        room,
        `door at (${x},3000) width 1000 hinge left swing in`,
        `furniture table at (${x + 395 + roll(40)},1900) size 500x500`,
      );
      break;
    case "roof":
      wrap = "direct";
      lines.push(
        `level 1 height 2800 { ${shell.replaceAll("3000", "6000")} roof overhang 200 wall w ridge x pitch 45 eaves ${1600 + roll(450)} }`,
        `level 2 { ${room.replace("x3000", "x6000")} }`,
      );
      break;
    case "while":
      wrap = "direct";
      lines.push(
        "let i = 0",
        `while i < ${2 + roll(3)} {`,
        `  column at (i*${width},0) size ${t}x100`,
        "  i = i + 1",
        "}",
      );
      break;
    case "loop":
      lines.push(`for i in 0..${2 + roll(2)} { room at (i*${length},0) size ${length}x3000 label "Foyer" }`);
      break;
    case "shared":
      wrap = "twice";
      lines.push(shell, alias, wc, dim + " offset 500");
      break;
    case "multi":
      lines.push(wall, atDoor, `window on w at 20% width 800 sill 2100 head ${width}`);
      break;
    case "shortHost":
      lines.push(tall(low), room + " uses bedroom");
      break;
    case "nameClash":
      wrap = "direct";
      lines.push(
        wall.replace("id=w", "id=partition"),
        `wall partition thickness 100 { (0,3000) (${length},3000) }`,
        room + " uses bedroom",
      );
      break;
    case "wallPush":
      lines.push(wall, sofa);
      break;
    case "overlapPush":
      lines.push(shell, room, sofa, clash);
      break;
    case "loopPush":
      lines.push(wall, `for i in 0..2 { furniture sofa at (400+i*${x},${y}) size ${width}x700 }`);
      break;
    case "pack":
      wrap = pick(["direct", "place"]);
      lines.push(shell, room, sofa, clash);
      for (let k = 0; k < 3; k++)
        lines.push(
          `furniture id=p${k} table at (${x - 500 + roll(1250)},${roll(1300)}) size ${500 + roll(750)}x${500 + roll(750)}`,
        );
      break;
    case "topology":
      lines.push(shell, room + " uses bedroom");
      break;
    case "matrix":
      wrap = "direct";
      lines.push(`grid ${grid}`, shell, room, sofa, clash);
      break;
    case "comment":
      lines.push(room, dim + " # keep-" + width, "offset " + (300 + roll(500)));
      break;
    case "level":
      wrap = "direct";
      lines.push(`level 1 { ${shell} ${room} uses bedroom ${wc} }`, `level 2 { ${wall} ${alias} }`);
      break;
  }
  const body = lines.join("\n");
  const def = "component box() {\n" + body + "\n}";
  const place = `place box() as a at (${roll(10001) - 5000},${roll(10001) - 5000})${frame}`;
  const files = {};
  const plan = (b) => `plan "P${i} Ω" {\n# control\n${b}\n}\n`.replaceAll("\n", eol);
  if (wrap === "module") files["a.arch"] = plan(def);
  const text = {
    direct: body,
    call: def + "\nbox()",
    place: def + "\n" + place,
    twice: def + "\n" + place + "\nplace box() as b at (18000,0)",
    module: 'import "a.arch": box\n' + place,
  }[wrap];
  return { i, name, wrap, files: { "p.arch": plan(text), ...files } };
}

// Two neighbours share the same complete dividing wall. In the bath case
// the accessible neighbour either covers the proposed door or misses it.
function route(i, roll) {
  const bath = i % 2 === 0;
  const a = (i % 4 < 2 ? 1400 : 3200) + roll(250);
  const b = 6000 - a;
  const exit = 700 + roll(101);
  const gap = 5100 + roll(201);
  const s = `plan "R${i}" {
room id=a at (0,0) size ${a}x3000
room id=b at (${a},0) size ${b}x3000${bath ? " uses bedroom" : ""}
room id=c at (0,3000) size 6000x3000${bath ? " uses bath" : ""}
wall id=e exterior thickness 200 { (0,0) (${a},0) }
wall id=v partition thickness 100 { (${a},0) (${a},3000) }
wall id=h partition thickness 100 { (0,3000) (6000,3000) }
door on e at ${exit} width 800
${bath ? "door on v at 1500 width 800\n" : ""}door on h at ${gap} width 800
}
`;
  return { i, name: bath ? "bath" : "pocketRooms", wrap: "direct", files: { "p.arch": s } };
}

// Focused probes for REPORT.md. With no argument run every case.
// --input shows full source/JSON. Results are field selections, not snapshots.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import {
  astToJson,
  checkGraph,
  compile,
  describe,
  lint,
  parse,
  planFromJson,
  planJsonToArch,
  planToJson,
  usesForRoomType,
} from "../dist/index.js";

const schema = JSON.parse(readFileSync(new URL("../schemas/plan.schema.json", import.meta.url)));
const valid = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
const wire = (v) => JSON.parse(JSON.stringify(v));
const codes = (r) => r.diagnostics.map((d) => d.code);
const paths = (r) => r.diagnostics.map((d) => [d.code, d.message.split(":")[0].slice("plan JSON ".length)]);
const args = process.argv.slice(2);
const verbose = args.includes("--input");
const cli = args.includes("--cli");
const requested = args.filter((x) => x !== "--input" && x !== "--cli");
const ran = new Set();
function run(id, input, probe) {
  if (requested.length && !requested.includes(id)) return;
  ran.add(id);
  if (verbose) console.log(typeof input === "string" ? input : JSON.stringify(input));
  console.log(id, JSON.stringify(probe(input)));
  if (cli && typeof input === "string" && id !== "ast") {
    const invoke = (text, ...flags) => {
      const r = spawnSync(process.execPath, ["dist/cli.js", "compile", "-", "-o", "-", ...flags], {
        input: text,
        encoding: "utf8",
        timeout: 10000,
      });
      if (r.error) throw r.error;
      return r;
    };
    const direct = invoke(input),
      json = invoke(input, "-f", "json");
    if (json.status !== 0 || direct.status !== 0) throw Error(json.stderr + direct.stderr);
    const round = invoke(json.stdout, "--from-json");
    console.log(
      "CLI",
      id,
      JSON.stringify({
        exit: [direct.status, json.status, round.status],
        sameSVG: round.status === 0 && direct.stdout === round.stdout,
      }),
    );
    if (verbose) console.log(json.stderr, round.stderr);
  }
}
const plan = (body) => `plan "p" {\n${body}\n}`;
const empty = { plan: "p", rooms: [], walls: [], openings: [], furniture: [] };
const room = { id: "r", x: 0, y: 0, width: 4000, height: 3000 };
const wall = {
  points: [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
  ],
};
const bed = { category: "bed", x: 200, y: 200 };
const windowRow = { kind: "window", x: 1000, y: 0, width: 800 };
function trip(s) {
  const p = planToJson(s),
    doc = wire(p.json);
  const r = planFromJson(doc);
  const info = { export: codes(p), dropped: p.dropped ?? [], schema: valid(doc), read: codes(r) };
  if (r.source) {
    const before = compile(s),
      after = compile(r.source);
    info.after = codes(after);
    info.sameSVG = before.svg === after.svg;
    if (verbose) console.log(r.source);
  }
  return { info, doc, back: r.source };
}
function imported(p, keyword) {
  const r = planJsonToArch(wire(p));
  return {
    schema: valid(p),
    read: codes(r),
    parse: codes(planFromJson(wire(p))),
    line: r.source
      ?.split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith(keyword + " ")),
    compile: r.source && codes(compile(r.source)),
  };
}

const fixture = `walls from rooms exterior 200 partition 100
room id=r at (0,0) size 4000x3000
furniture id=f wc in r anchor bottom rotate 0`;
function turns(s) {
  const { info, back } = trip(s);
  const facts = (t) => [
    describe(t).furniture.map((f) => f.rotate ?? 0),
    lint(t).filter((d) => d.code === "W_FIXTURE_BACK_TO_ROOM").length,
  ];
  return { ...info, beforeTurnAndWarnings: facts(s), afterTurnAndWarnings: facts(back) };
}
run("turn", plan(fixture), turns);
run(
  "twice",
  plan(`component c() {\n${fixture}\n}
place c() as x at (0,0)
place c() as y at (10000,0) rotate 90 mirror x`),
  turns,
);
run(
  "scale",
  plan(`paper A4
scale 1:50.5
room id=r at (0,0) size 4000x3000`),
  (s) => {
    const { info, doc, back } = trip(s);
    const sheet = (t) => {
      const v = describe(t).sheet;
      return [v.scale_denominator, v.scale_auto];
    };
    return { ...info, stored: doc.scale, beforeSheet: sheet(s), afterSheet: sheet(back) };
  },
);
run(
  "host",
  plan(`wall id=w partition thickness 100 { (0,0) (4000,0) }
door id=d at (2000,0) width 900 wall exterior`),
  (s) => {
    const { info, doc, back } = trip(s);
    const host = (t) => describe(t).access.edges[0].hostWallId ?? null;
    return { ...info, storedWall: doc.openings[0].wall ?? null, hosts: [host(s), host(back)] };
  },
);
run(
  "snap",
  plan(`grid 200
wall id=w exterior thickness 200 { (0,0) (4000,0) }
furniture id=m mirror against wall w offset 2000 side left`),
  (s) => {
    const { info, back } = trip(s);
    return { ...info, size: back.match(/size [\dx]+/)[0] };
  },
);
run(
  "names",
  plan(`component c() { room id=r at (0,0) size 4000x3000 }
place c() as top-left at (0,0)`),
  (s) => {
    const { info, doc } = trip(s);
    return { ...info, paths: paths(planFromJson(doc)), control: trip(s.replace("top-left", "west")).info.sameSVG };
  },
);
run(
  "component",
  plan("component right-of() { room id=r at (0,0) size 4000x3000 }\nplace right-of() as west at (0,0)"),
  (s) => {
    const { info, doc } = trip(s);
    return { ...info, paths: paths(planFromJson(doc)) };
  },
);
const connected = (id) =>
  plan(`wall id=w partition thickness 100 { (4000,0) (4000,3000) }
room id=${id} at (0,0) size 4000x3000
room id=b at (4000,0) size 3000x3000
door id=d at (4000,1500) width 900`);
function graph(s) {
  const p = planToJson(s);
  const { rooms, edges, input_graph } = wire(p.json);
  return { export: codes(p), edges, input_graph, agrees: checkGraph(s, { [rooms[0].id]: ["b"] }).ok };
}
run("dict", connected("__proto__"), graph);
run("outside", connected("exterior"), graph);
run("control", connected("a"), graph);

run("closed", { ...empty, walls: [{ points: [...wall.points, { x: 4000, y: 3000 }], closed: "false" }] }, (p) =>
  imported(p, "wall"),
);
run("centered", { ...empty, rooms: [room], furniture: [{ ...bed, room: "r", centered: "false" }] }, (p) =>
  imported(p, "furniture"),
);
run("badscale", { ...empty, rooms: [room], scale: "1/50" }, (p) => imported(p, "scale"));
function measureBed(p) {
  const result = imported(p, "furniture");
  const r = planFromJson(p);
  const bounds = r.source && compile(r.source).scene?.bounds;
  return { ...result, bounds };
}
run("size", { ...empty, furniture: [{ ...bed, width: 1234 }] }, measureBed);
run("height", { ...empty, furniture: [{ ...bed, height: 1234 }] }, measureBed);
run("pair", { ...empty, furniture: [{ ...bed, width: 1234, height: 2000 }] }, measureBed);
run(
  "clauses",
  { ...empty, walls: [wall], openings: [{ ...windowRow, door_kind: "sliding", slide: "left", open: 1 }] },
  (p) => imported(p, "window"),
);
run("angle", { ...empty, furniture: [{ ...bed, rotate: 45 }] }, (p) => imported(p, "furniture"));
run("fullturn", { ...empty, furniture: [{ ...bed, rotate: 360 }] }, (p) => imported(p, "furniture"));
run(
  "lift",
  {
    ...empty,
    walls: [wall],
    openings: [
      { kind: "door", door_kind: "garage", x: 2000, y: 0, width: 2000, head: 2100, lift: "high", lift_high: 0 },
    ],
  },
  (p) => imported(p, "door"),
);
run("category", { ...empty, walls: [{ ...wall, category: "id" }] }, (p) => {
  const r = planFromJson(p);
  return { ...imported(p, "wall"), messages: r.diagnostics.map((d) => [d.code, d.message]) };
});
run("prefix", { ...empty, walls: [{ ...wall, category: "id", id: "x" }] }, (p) => imported(p, "wall"));
run("fixture", { ...empty, furniture: [{ ...bed, category: "id" }] }, (p) => imported(p, "furniture"));
run(
  "hint",
  { ...empty, walls: [wall], openings: [{ type: "window", side: "left", x: 1000, y: 0, width: 800 }] },
  (p) => {
    const first = planJsonToArch(p);
    const { type, side, ...rest } = p.openings[0];
    const fixed = { ...p, openings: [{ kind: type, hinge: side, ...rest }] };
    const second = planJsonToArch(fixed);
    const messages = (r) => r.diagnostics.map((d) => d.message);
    return {
      first: messages(first),
      afterBoth: messages(second),
      afterCodes: codes(second),
      withoutSide: imported({ ...p, openings: [{ kind: type, ...rest }] }, "window"),
    };
  },
);
run("types", ["constructor", "toString", "unknown", "Kitchen"], (keys) =>
  keys.map((k) => [k, usesForRoomType(k).map((v) => (typeof v === "string" ? v : typeof v))]),
);
run(
  "ast",
  plan(`height 2700 clear 2400
schedule rooms
room id=r at (0,0) size 4000x3000`),
  (s) => {
    const parsed = parse(s),
      tree = parsed.plan;
    const fields = ["height", "heightSpan", "clear", "clearSpan", "schedule"];
    const present = (value) => fields.filter((k) => Object.hasOwn(value, k));
    return { parse: codes(parsed), parsed: present(tree), astToJson: present(wire(astToJson(tree))) };
  },
);
for (const id of requested) if (!ran.has(id)) throw Error("Unknown case " + id);

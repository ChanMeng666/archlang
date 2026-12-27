// node report/replay.mjs [case] [--source]
// Print observed fields and sheet text. No expected values are read from the compiler.
// --source prints a single complete input, suitable for piping into dist/cli.js.
import { describe, compile } from "../dist/index.js";

const plan = (body) => 'plan "P" {\nschedule rooms\n' + body + "\n}\n";
const grid = Array.from({ length: 45 }, (_, i) => {
  const p = 500 + 100 * i;
  return `wall partition thickness 20 { (0,${p}) (6000,${p}) }
wall partition thickness 20 { (${p},0) (${p},6000) }`;
}).join("\n");
const a = "room id=a at (0,0) size 6000x6000";
const b = "room id=b at (0,0) size 6000x5900";
const c = "room id=c at (0,0) size 6000x5800";
const tail = `room id=d at (7000,0) size 1000x1000
room id=e at (0,0) size 6000x6000
room id=f at (0,0) size 500x500`;
const cases = {
  strip: `room id=a at (0,0) size 4000x4000
wall partition thickness 100 { (0,4049.99) (4000,4049.99) }`,
  arc: `room id=a polygon (-2000,0) arc (2000,0) radius 2000 ccw (2000,-1000) (-2000,-1000)
wall partition thickness 100 { (-2049.99,0) arc (2049.99,0) radius 2049.99 ccw }`,
  slant: `room id=a polygon (0,0) (4000,4) (4000,4004) (0,4000)
wall partition thickness 100 { (0,3950) (4000,3954) }`,
  threshold: `room id=a at (0.3,0) size 4000.3x12000
room id=b at (3999.6,0) size 4000x12000`,
  origin: `room id=a at (0,0) size 4000.3x12000
room id=b at (3999.3,0) size 4000x12000`,
  tie: "room id=a at (0,0) size 1000x1005",
  shell: `room id=a at (0,0) size 1100x1105
wall exterior thickness 100 { (0,0) (1100,0) (1100,1105) (0,1105) close }`,
  translated:
    "room id=a polygon (33000000,33000000) (33001045.001,33000000) (33001045.001,33000999.999) (33000000,33000999.999)",
  local: "room id=a polygon (0,0) (1045.001,0) (1045.001,999.999) (0,999.999)",
  budget: [grid, a, b, c, tail].join("\n"),
  fresh: [grid, c].join("\n"),
  names: `schedule outdoor
room id=a at (0,0) size 4000x4000 label "东翼图书馆亲子公共阅览空间"
outdoor id=p patio at (0,5000) size 2000x1000 label "西院户外儿童运动休闲活动场地"`,
};
cases.contained = cases.strip + "\nroom id=b at (1000,1000) size 2000x2000";
cases.outdoor = "schedule outdoor\n" + cases.tie + "\noutdoor id=p patio at (0,3000) size 1000x1005";
cases.duplicate = cases.tie + "\nroom id=b at (0,0) size 1000x1005";
cases.snapped = "grid 5\nroom id=a at (3,0) size 3333x3000\nroom id=b at (3336,0) size 2000x3000";
cases.repaired = cases.snapped.replace("at (3336,0)", "right-of a");

const key = process.argv[2];
if (key && !Object.hasOwn(cases, key)) throw Error("Unknown case " + key);
if (process.argv[3] === "--source") {
  process.stdout.write(plan(cases[key]));
} else {
  for (const id of key ? [key] : Object.keys(cases)) {
    const src = plan(cases[id]);
    const d = describe(src);
    const drawing = compile(src, { noCache: true });
    const text = [...drawing.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
    const cells = (title, headers, totals) => {
      const start = text.indexOf(title);
      if (start >= 0) return text.slice(start + headers + 1, text.indexOf("TOTAL", start) + totals + 1);
    };
    console.log(
      id,
      JSON.stringify({
        ok: d.ok,
        codes: d.diagnostics.map((x) => x.code),
        hints: d.diagnostics.find((x) => x.code === "W_ROOM_OVERLAP")?.hints,
        rooms: d.rooms.map(({ id, area_m2, net_area_m2 }) => ({ id, area_m2, net_area_m2 })),
        totals: d.totals,
        schedule: d.schedule,
        outdoor: d.schedule_outdoor,
        svg: cells("ROOM SCHEDULE", 4, 2),
        svgOutdoor: cells("OUTDOOR SCHEDULE", 3, 1),
      }),
    );
  }
}

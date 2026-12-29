import { readFileSync } from "node:fs";
import * as A from "../dist/index.js";
import { adaptPlan } from "../packages/archlang-3d/src/index.ts";
import { chains, net } from "./checks.mjs";
import { make, source } from "./generate.mjs";

function report(id, data) {
  console.log(id, JSON.stringify(data));
}
function codes(s) {
  return A.lint(s).map((d) => d.code);
}
function replay(id, s) {
  const d = A.describe(s);
  if (!d.ok) throw Error(JSON.stringify(d.diagnostics));
  if (id === "junction" || id === "post") {
    const c = A.compile(s);
    const { output } = A.applyFixes(
      s,
      c.diagnostics.flatMap((x) => x.fixes ?? []),
      { maxApplicability: "machine-applicable" },
    );
    const z = adaptPlan(output);
    if (!z.ok) throw Error(JSON.stringify(z.refusal));
    const body = z.scene.levels[0].walls.at(-1).body[0].outer;
    report(id, {
      edit: output.trim().split("\n").at(-2).trim(),
      before: codes(s),
      after: codes(output),
      ...(id === "junction"
        ? {
            stem_mm: body.map((p) => p.map((x) => x / 1000)),
            touching: codes(output.replace(",160)", ",150)")),
            detached: codes(output.replace(",160)", ",220)")),
          }
        : {}),
    });
  } else if (id === "cross") {
    const split = s.replace("arc (5000", "arc (1400,0) radius 2000 cw arc (5000");
    report(id, { whole: codes(s), split: codes(split) });
  } else if (id === "step") {
    const ir = A.resolvePlan(s).ir,
      scene = A.toScene(ir);
    report(id, {
      bbox: d.bbox_outer,
      labels: scene.nodes.filter((n) => n.prim.t === "text" && /^\d+$/.test(n.prim.value)).map((n) => n.prim.value),
    });
    for (const mode of ["all", "walls", "rooms", "overall"]) {
      report(
        mode,
        chains(ir, scene, mode)
          .filter((q) => q.side === "W")
          .map((q) => [q.type, q.mm, q.sum]),
      );
    }
  } else if (id === "chord" || id === "face") {
    report(
      id,
      A.lint(s)
        .filter((x) => ["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"].includes(x.code))
        .map((x) => x.message),
    );
    if (id === "chord") report("chord codes", codes(s));
    else
      report(
        "face control",
        codes(s.replace("600 {", "400 {").replace("(300,300) size 3400x2400", "(200,200) size 3600x2600")),
      );
  } else if (id === "slot") {
    for (const p of [s, s.replace(/( {2}room id=a.*)\n( {2}room id=b.*)/, "$2\n$1"), s.replace("3180", "3201")]) {
      report(id, { window: A.describe(p).windows[0], bedroomWarning: codes(p).includes("W_BEDROOM_NO_WINDOW") });
    }
  } else if (id === "return") {
    report(id, { original: d.windows[0], moved: A.describe(s.replace("300,0) width", "360,0) width")).windows[0] });
  }
}
const names = ["junction", "cross", "slot", "return", "step", "chord", "face", "post"];
for (const name of names)
  if (!process.argv[2] || process.argv[2] === name)
    replay(name, readFileSync(new URL(name + ".arch", import.meta.url), "utf8"));
if (!process.argv[2] || process.argv[2] === "area") {
  for (const i of [0, 1, 6, 7, 8, 9, 10, 3600]) {
    const m = make(i);
    report("area " + i, {
      clipped_mm2: net(m, 8192).map((x) => Math.round(x)),
      net_m2: A.describe(source(m)).rooms.map((r) => r.net_area_m2),
    });
  }
}

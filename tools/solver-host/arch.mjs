import { compile, planToJson, resolvePlan, toDxf } from "@chanmeng666/archlang";
import { nativeReview } from "./native.mjs";
import { check, count } from "./review.mjs";

// This is a checked copy of one job. Keep the original objects even on success.
// Only the eight reviewed ids and their measured values can reach the template.
export function convert(model) {
  const { rows } = nativeReview(model);
  const perimeter = rows.find((o) => o.kind === "perimeter");
  const statements = rows.map(({ id, kind, x, width, depth, thickness, on, jamb, start, end, offset }) => {
    if (kind === "perimeter") {
      return `wall id=${id} exterior thickness ${thickness} { (0,0) (${width},0) (${width},${depth}) (0,${depth}) close }`;
    }
    if (kind === "partition") return `wall id=${id} partition thickness ${thickness} { (${x},0) (${x},${depth}) }`;
    if (kind === "room") return `room id=${id} at (${x},0) size ${width}x${depth}`;
    if (kind === "dimension") return `dim (${start},0)->(${end},0) offset ${offset}`;
    // The host measures to the near jamb from this edge. ArchLang walks from the wall's first point.
    const at = (on === "shell.east" ? perimeter.width : 0) + jamb + width / 2;
    return `${kind} id=${id} on ${on.split(".")[0]} at ${at} width ${width}`;
  });
  return `plan "${model.revision}" {
  units mm
  level ${model.level} "Ground" {
    ${statements.join("\n    ")}
  }
}\n`;
}

// Keep the level envelope. The bare JSON document loses it. Check the resolved inventory before
// projection too, including any unsupported objects that might disappear in the export.
export function exportFiles(source) {
  check(source.length <= 4096, "source too large");
  const plan = resolvePlan(source);
  check(plan.ir && plan.levels?.length === 1, "expected a valid single explicit level");
  const [{ level, ir }] = plan.levels;
  check(level === 1, "expected level 1");
  check(ir.elements.length <= count, "unsupported extra object");
  for (const e of ir.elements) {
    check(["wall", "room", "door", "window", "dim"].includes(e.kind), "unsupported object kind");
    if (e.kind === "wall") check(!e.arcs, "unsupported curved wall");
    if (e.kind === "door" || e.kind === "window") {
      check(e.host?.wallId === (e.id === "link" ? "divider" : "shell"), "wrong opening host");
    }
  }
  const { pages, dropped = [], diagnostics } = planToJson(source);
  check(!diagnostics.length && pages?.length === 1, "expected one clean Plan JSON page");
  check(
    dropped.length === 1 && dropped[0].clause === "level" && dropped[0].count === 1,
    "unexpected loss in Plan JSON",
  );
  const drawing = compile(source);
  check(!drawing.diagnostics.length && drawing.pages?.length === 1, "expected one clean drawing");
  return { page: JSON.stringify(pages[0]), dxf: toDxf(drawing.pages[0].scene) };
}

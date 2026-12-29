import { readFileSync } from "node:fs";
import { compile, describe, lint, resolvePlan, roofValleys, dormeredSurfaces } from "../dist/index.js";

for (const path of process.argv.slice(2)) {
  const src = readFileSync(path, "utf8");
  const { ir, diagnostics } = resolvePlan(src);
  const drawings = compile(src, { overlays: ["headroom"] });
  const d = describe(src, { facts: ["headroom", "quantities"] });
  const joins = ir && roofValleys(ir);
  const roofs = ir?.elements.filter((e) => e.kind === "roof");
  console.log(
    JSON.stringify(
      {
        path,
        diagnostics,
        compile: drawings.diagnostics,
        lint: lint(src).map(({ code, message }) => ({ code, message })),
        headroom: d.levels?.map((l) => l.headroom) ?? d.headroom,
        windows: d.roof_windows,
        quantities: d.quantities,
        valleys: joins?.meetings.map((m) => m.valleys),
        roofs: roofs?.map((r) => ({
          id: r.id,
          ring: r.ring,
          hips: r.hips,
          surfaces: dormeredSurfaces(r, joins.surfaces.get(r)),
          dormers: r.dormers,
        })),
        drawing: drawings.scene?.nodes
          .filter((n) => ["A-CLNG-HGHT", "A-ROOF"].includes(n.layerName))
          .map((n) => n.prim),
      },
      null,
      2,
    ),
  );
}

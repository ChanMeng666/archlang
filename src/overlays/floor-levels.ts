/**
 * Opt-in floor-level tags (ADR 0021): `compile(src, { overlays: ["floor-levels"] })`
 * prints each room's finished-floor elevation relative to the datum (`+0.30`, `−0.30`,
 * `±0.00`). Default output stays byte-identical. `describe()` and `lint()` never learn it.
 */

import type { Point } from "../ast.js";
import { floorOffsetOf } from "../floor-offset.js";
import { polygonLabelPoint } from "../geometry/polygon.js";
import type { RRoom, ResolvedPlan } from "../ir.js";
import { pushAll } from "../many.js";
import type { StoreyLayer } from "../pipeline.js";
import type { RenderSizes, Scene, SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";

export const floorLevelsLayer: StoreyLayer = (storeys) => {
  const units = storeys.reduce((n, s) => n + s.ir.elements.filter((e) => e.kind === "room").length, 0);
  return {
    units,
    diagnostics: [],
    draw: (i, scene) => {
      const ir = storeys[i]?.ir;
      if (!ir) return;
      pushAll(scene.nodes, floorLevelNodes(ir, scene.theme, scene.sizes));
    },
  };
};

function formatFloorLevel(mm: number): string {
  const body = Math.abs(mm / 1000).toFixed(2);
  if (mm > 0) return `+${body}`;
  if (mm < 0) return `−${body}`;
  return `±${body}`;
}

function tagAt(r: RRoom): Point {
  if (r.labelAt) return r.labelAt;
  if (r.circle) return r.circle.c;
  if (r.poly) return polygonLabelPoint(r.poly);
  return { x: r.at.x + r.size.w / 2, y: r.at.y + r.size.h / 2 };
}

function floorLevelNodes(ir: ResolvedPlan, theme: Theme, sizes: RenderSizes): SceneNode[] {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room" && !e._unplaced);
  if (!rooms.some((r) => r.floorOffset !== undefined)) return [];
  return rooms.map((r) => {
    const at = tagAt(r);
    return {
      layer: "annotations" as const,
      overlay: true as const,
      prim: {
        t: "text" as const,
        at: { x: at.x, y: at.y + sizes.roomFont * 1.6 },
        value: formatFloorLevel(ir.elevation + floorOffsetOf(r)),
        size: sizes.areaFont,
        anchor: "middle" as const,
        baseline: "central" as const,
      },
      paint: { fill: theme.annotation },
    };
  });
}

/** For tests that draw one storey. */
export function drawFloorLevels(ir: ResolvedPlan, scene: Scene): void {
  floorLevelsLayer([{ ir }], undefined).draw?.(0, scene);
}

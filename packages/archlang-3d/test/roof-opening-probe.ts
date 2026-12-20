/** Mesh measurements in mm. Upward faces tile the plan once per roof. */
import type { Mesh3D } from "../src/index.js";
import { area, facing, heightAt } from "./probe.js";

export function measureRoof(mesh: Mesh3D) {
  const shells = mesh.nodes.filter((n) => n.kind === "roof").flatMap((n) => n.shells);
  const up = shells.flatMap((s) => facing(s, true));
  const faces = [...up, ...shells.flatMap((s) => facing(s, false))];
  /** Highest hit of a vertical ray, undefined if neither skin is present. */
  const hit = (x: number, y: number): number | undefined => {
    let top = -Infinity;
    for (const f of faces) top = Math.max(top, heightAt(f, [x * 1000, y * 1000], true));
    return top === -Infinity ? undefined : top / 1000;
  };
  return { area: up.reduce((sum, f) => sum + area(f.plan), 0) / 1e6, hit };
}

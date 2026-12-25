/**
 * The name a browser saves a `/dxf/` download under: `floorplan.dxf`, and `floorplan.L2.dxf` for a
 * storey asked for by its level. The CLI's per-storey scheme (`levelTarget`, `src/cli/io.ts`), which
 * is part of its Node-only path layer, so this mirrors it as the playground does;
 * `test/level-filename-lockstep.test.ts` holds the three to one spelling.
 *
 * Its own module, free of the Worker's ambient types, so that root test can import it.
 */
export function dxfFileName(level?: string | number): string {
  return level === undefined ? "floorplan.dxf" : `floorplan.L${level}.dxf`;
}

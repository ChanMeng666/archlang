/**
 * A Plan JSON document as one that holds its `place`d instances flattened only: no `components`,
 * no `instances`, no `instance` marker on a row. It is what `planToJson` writes for a storey whose
 * record cannot carry its instances (a nested `place`, an imported component) and what every placed
 * plan wrote before RM3.1; the way back refuses its dotted ids and its reflected rows.
 */
import type { PlanJson } from "../../src/index.js";

/** A row without its `instance` marker. */
export const unmarked = <T extends object>(row: T): T => {
  const { instance: _instance, ...rest } = row as T & { instance?: string };
  return rest as T;
};

export function flattened(json: PlanJson): PlanJson {
  const { components: _c, instances: _i, ...rest } = json;
  const rows = <T extends object>(list: T[] | undefined): T[] | undefined => list?.map(unmarked);
  return {
    ...rest,
    rooms: rows(json.rooms)!,
    walls: rows(json.walls)!,
    openings: rows(json.openings)!,
    furniture: rows(json.furniture)!,
    ...(json.dims ? { dims: rows(json.dims) } : {}),
    ...(json.columns ? { columns: rows(json.columns) } : {}),
    ...(json.outdoor ? { outdoor: rows(json.outdoor) } : {}),
    ...(json.fences ? { fences: rows(json.fences) } : {}),
  };
}

/** RM9.929: a hole in an array of a Plan JSON document is an `E_JSON_*` diagnostic, never a throw. */

import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import { planFromJson, planJsonToArch, planToJson } from "../src/index.js";
import { examples } from "./helpers/corpus.js";

/** Lists `planToJson` derives and the reader does not read: a hole in one changes nothing. A row marked
 *  `instance` is not read either, and is not walked. */
const NOT_READ = /^\/(?:room_types|edges|input_graph|verticals|voids)(?:\/|$)|\/floor_polygon$/;

function* arraysOf(v: unknown, path = ""): Generator<[unknown[], string]> {
  if (Array.isArray(v)) {
    yield [v, path];
    for (const x of v.slice(0, 3)) yield* arraysOf(x, `${path}/*`);
  } else if (v && typeof v === "object" && !("instance" in v))
    for (const [k, x] of Object.entries(v)) yield* arraysOf(x, `${path}/${k}`);
}

group("sparse arrays in Plan JSON", () => {
  it("a hole anywhere in a shipped example's document is refused or not read", { timeout: 60_000 }, () => {
    const accepted = new Set<string>();
    let holes = 0;
    for (const file of examples()) {
      const { json } = planToJson(readFileSync(file, "utf8"));
      for (const [list, path] of arraysOf(json)) {
        if (list.length === 0) continue;
        const kept = [...list];
        for (const hole of new Set([0, list.length - 1])) {
          delete list[hole];
          holes++;
          const r = planJsonToArch(json);
          if (r.source !== undefined) accepted.add(path);
          else expect(r.diagnostics.some((d) => d.code?.startsWith("E_JSON_"))).toBe(true);
          list[hole] = kept[hole];
        }
      }
    }
    expect(holes).toBeGreaterThan(500);
    // A room's `arcs` may hold `null`, which is what JSON writes for a hole.
    expect([...accepted].filter((p) => !NOT_READ.test(p) && !p.endsWith("/arcs"))).toEqual([]);
  });

  it("names the hole, in every family of rows, and both readers return", () => {
    for (const key of ["rooms", "walls", "openings", "furniture", "dims", "columns", "outdoor", "fences"]) {
      const json: Record<string, unknown> = {
        version: 1,
        plan: "p",
        units: "mm",
        rooms: [],
        walls: [],
        openings: [],
        furniture: [],
      };
      json[key] = new Array(2);
      for (const read of [planJsonToArch, planFromJson]) {
        const r = read(json);
        expect(r.source).toBeUndefined();
        expect(r.diagnostics.map((d) => [d.code, d.message])).toEqual([
          ["E_JSON_SCHEMA", `plan JSON /${key}/0: expected an object`],
        ]);
      }
      expect(json[key]).toEqual(new Array(2));
    }
  });
});

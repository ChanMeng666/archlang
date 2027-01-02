/** Offline receiver for partition.arch. Only the straight, ASCII DXF subset used by this drawing. */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { dxfPairs, dxfRecords, dxfSection, groupOf } from "../../test/helpers/dxf.js";

export const sha256 = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

export interface Origin {
  sourceSha256: string;
  dependencies: Record<string, string>; // import path -> SHA-256 of the bytes resolved by the sender
  level: number | "single";
  options: { roomAreas: boolean; drawingOnly: boolean };
  units: string;
  dxfSha256: string;
}

const rebuild = {
  dimensions: "Recompile the dimension statements and export the original Scene. Lines cannot tell you the type.",
  doors: "Re-export the original door placements and block definitions from source.",
  windows: "Re-export the original window placements and block definitions from source.",
  loops: "Recompile the room outlines and export the original Scene with roomAreas enabled.",
  note: "Recompile with sheet furniture and keep the area basis with the room labels.",
  labels: "Regenerate the room names and net figures from source at the original display precision.",
};
type Kind = keyof typeof rebuild;
type Fact = [layer: string, ...values: (string | number | boolean)[]];
type Inventory = Record<Kind, Fact[]>;
// [] is a checked zero. A deliberate omission and an unknown expectation are different cases.
export type Expected = Partial<Record<Kind, Fact[] | "not requested">>;

export interface Reading {
  insunits: number | null;
  items: Inventory;
}

/** Read model space directly, before any repair, block explosion or re-save. */
export function readTags(dxf: string): Reading {
  const pairs = dxfPairs(dxf.replaceAll("\r\n", "\n"));
  const header = dxfSection(pairs, "HEADER");
  const at = header.findIndex(([code, value]) => code === 9 && value === "$INSUNITS");
  const unit = at >= 0 ? header[at + 1] : undefined;
  const blocks = new Set<string>();
  const definitions = dxfRecords(dxfSection(pairs, "BLOCKS"));
  for (const [i, record] of definitions.entries()) {
    if (record.type === "BLOCK" && definitions[i + 1]?.type !== "ENDBLK") blocks.add(groupOf(record, 2)!);
  }
  const items: Inventory = { dimensions: [], doors: [], windows: [], loops: [], note: [], labels: [] };
  for (const record of dxfRecords(dxfSection(pairs, "ENTITIES"))) {
    const value = (code: number) => groupOf(record, code);
    if (Number(value(67) ?? 0) !== 0) continue;
    const layer = value(8) ?? "0";
    const name = value(2) ?? "";
    switch (record.type) {
      case "DIMENSION":
        // Bits 32 and 128 describe the block and text placement, not the dimension type.
        items.dimensions.push([layer, value(70) === undefined ? -1 : Number(value(70)) & 15, blocks.has(name)]);
        break;
      case "INSERT": {
        const row: Fact = [layer, name, Number(value(10)), Number(value(20)), blocks.has(name)];
        if (name.startsWith("DOOR-")) items.doors.push(row);
        if (name.startsWith("WINDOW-")) items.windows.push(row);
        break;
      }
      case "LWPOLYLINE": {
        const values = (code: number) => record.pairs.filter(([c]) => c === code).map(([, v]) => v);
        if (values(42).some(Number)) throw new Error("Curved room loop outside the straight-edge example");
        const xs = values(10).map(Number);
        const ys = values(20).map(Number);
        let twiceArea = 0;
        for (const [i, x] of xs.entries()) {
          const j = (i + 1) % xs.length;
          twiceArea += x * ys[j]! - xs[j]! * ys[i]!;
        }
        const data = value(1001) === "ARCHLANG" ? values(1000).join("") : "";
        const [id, label] = data ? JSON.parse(data) : ["", ""];
        items.loops.push([layer, id, label, Boolean(Number(value(70)) & 1), Math.abs(twiceArea) / 2e6]);
        break;
      }
      case "TEXT": {
        if (layer === "A-ANNO-DIMS") break; // The printed numbers left by exploded dimensions.
        if (layer === "A-ANNO-NRTH" || layer === "A-ANNO-TTLB") break; // The sheet's marks, not the plan's.
        const text = (value(1) ?? "").replaceAll("\\U+00B2", "²");
        const kind = text.startsWith("Room areas ") ? "note" : "labels";
        items[kind].push([layer, text]);
        break;
      }
    }
  }
  return { insunits: unit?.[0] === 70 ? Number(unit[1]) : null, items };
}

/** Consume matches once. Two copies of the left room cannot stand in for left and right. */
function compare(want: Expected[Kind], got: Fact[]) {
  if (want === undefined || want === "not requested") {
    return { status: want ?? "unchecked", expected: null, received: got.length, missing: null, observed: got };
  }
  const extra = got.slice();
  const missing: Fact[] = [];
  for (const fact of want) {
    const match = extra.findIndex((row) => isDeepStrictEqual(row, fact));
    if (match < 0) missing.push(fact);
    else extra.splice(match, 1);
  }
  const wrongLayer = extra.filter((row) => missing.some((fact) => isDeepStrictEqual(fact.slice(1), row.slice(1))));
  const status = wrongLayer.length ? "wrong layer" : missing.length ? "missing" : extra.length ? "unexpected" : "match";
  return { status, expected: want.length, received: got.length, missing, extra, observed: got };
}

export function reconcile(reference: Origin, sender: Origin, expected: Expected, dxf: string, reading = readTags(dxf)) {
  const mismatches = (Object.keys(reference) as (keyof Origin)[]).filter(
    (key) => !isDeepStrictEqual(reference[key], sender[key]),
  );
  const receivedSha256 = sha256(dxf);
  if (sender.dxfSha256 !== receivedSha256 && !mismatches.includes("dxfSha256")) mismatches.push("dxfSha256");
  const classes = (Object.keys(rebuild) as Kind[]).map((kind) => ({
    kind,
    ...compare(expected[kind], reading.items[kind]),
    rebuild: rebuild[kind],
  }));
  return {
    receivedSha256,
    mismatches,
    units: { expected: 4, received: reading.insunits, status: reading.insunits === 4 ? "mm" : "wrong units" },
    classes,
  };
}

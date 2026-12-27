/** Run from the checkout with tsx. The sender and receiver share bytes, never a live Scene. */
import { deepStrictEqual } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile, describe, toDxf } from "../../src/index.js";
import { isDirectRun } from "../direct-run.js";
import { type Expected, type Origin, type Reading, readTags, reconcile, sha256 } from "./receiver.js";

export const source = readFileSync(new URL("./partition.arch", import.meta.url), "utf8");

/** Independent order for this one drawing. Never count entities in the delivery to decide what to expect. */
export function partition(options = { roomAreas: true, drawingOnly: false }) {
  const { scene, diagnostics } = compile(source, { drawingOnly: options.drawingOnly });
  if (!scene) throw new Error(JSON.stringify(diagnostics));
  const { rooms, units } = describe(source);
  const exportDxf = (drawing: NonNullable<typeof scene>) => toDxf(drawing, { roomAreas: options.roomAreas });
  const files = {
    original: exportDxf(scene),
    spread: exportDxf({ ...scene }),
    structuredClone: exportDxf(structuredClone(scene)),
    json: exportDxf(JSON.parse(JSON.stringify(scene))),
  };
  const reference: Origin = {
    sourceSha256: sha256(source),
    dependencies: {},
    level: "single",
    options,
    units,
    dxfSha256: sha256(files.original),
  };
  const expected: Expected = {
    // The chains. The two wall thicknesses, 200 and 100, are words below them, not dimensions (card RM9.621).
    dimensions: Array.from({ length: 16 }, () => ["A-ANNO-DIMS", 0, true]),
    doors: [
      ["A-DOOR", "DOOR-HINGED-900", 2000, -8000, true],
      ["A-DOOR", "DOOR-HINGED-800", 4500, -4000, true],
    ],
    windows: [
      ["A-GLAZ", "WINDOW-1500", 2000, 0, true],
      ["A-GLAZ", "WINDOW-1500", 8000, 0, true],
    ],
    loops: options.roomAreas ? rooms.map((r) => ["A-AREA", r.id, r.label ?? "", true, r.area_m2]) : "not requested",
    note: options.drawingOnly ? "not requested" : [["A-ANNO-TEXT", "Room areas net of walls (* room outline)"]],
    labels: rooms.flatMap((r) => [
      ["A-ANNO-TEXT", r.label ?? ""],
      ["A-ANNO-TEXT", r.net_area_m2!.toFixed(1) + " m²"],
    ]),
  };
  return { reference, expected, files };
}

interface Probe {
  reading: Reading;
  edits: Record<string, string>;
  textRoundTrip: string;
}

/** Give both readers the very same ASCII strings, including any CRs. Fail visibly on disagreement. */
export function crossCheck(python: string, delivery?: { dxf: string; sender: Origin }) {
  const { reference, expected, files } = partition();
  const inputs = delivery ? { delivery: delivery.dxf } : files;
  const script = fileURLToPath(new URL("./readback.py", import.meta.url));
  const run = spawnSync(python, ["-I", script], { input: JSON.stringify(inputs), encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr || String(run.error ?? "ezdxf reader failed"));
  const { version, probes } = JSON.parse(run.stdout) as { version: string; probes: Record<string, Probe> };
  const reports = Object.entries(inputs).map(([transfer, dxf]) => {
    const { reading, edits, textRoundTrip } = probes[transfer]!;
    const tags = readTags(dxf);
    deepStrictEqual(reading, tags, transfer + ": ezdxf and group codes disagree");
    const report = reconcile(reference, delivery?.sender ?? reference, expected, dxf, tags);
    return {
      transfer,
      ...report,
      readable: ["DXF group codes (Node " + process.version + ")", "ezdxf " + version],
      edits,
      textRoundTrip,
      cadRegeneration: "unchecked",
      glyphs: "unchecked",
    };
  });
  return { reference, reports };
}

if (isDirectRun(import.meta.url)) {
  const [, , file, record] = process.argv;
  if (file && !record) throw new Error("Supply the DXF and its sender's report.json together");
  const delivery = file
    ? { dxf: readFileSync(file, "utf8"), sender: JSON.parse(readFileSync(record!, "utf8")).reference }
    : undefined;
  if (delivery && !delivery.sender) throw new Error("Missing sender reference");
  const receipt = crossCheck(process.env.ARCHLANG_DXF_PYTHON ?? "python3", delivery);
  console.log(JSON.stringify(receipt, null, 2));
  const first = receipt.reports[0]!;
  if (first.mismatches.length || first.units.status !== "mm" || first.classes.some((c) => c.status !== "match")) {
    process.exitCode = 1;
  }
}

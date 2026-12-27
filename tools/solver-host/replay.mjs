// node tools/solver-host/replay.mjs
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { convert, exportFiles } from "./arch.mjs";
import { readDrawing } from "./drawing.mjs";
import { fixture, host, nativeReview, solve } from "./native.mjs";
import { check, readPage } from "./review.mjs";

export const existing = fixture("room.arch");

function reopen(dir, name, source) {
  const { page, dxf } = exportFiles(source);
  const jsonFile = join(dir, `${name}.json`);
  const dxfFile = join(dir, `${name}.dxf`);
  writeFileSync(jsonFile, page, { flag: "wx" });
  writeFileSync(dxfFile, dxf, { flag: "wx" });
  const objects = readPage(readFileSync(jsonFile, "utf8"));
  const drawing = readDrawing(readFileSync(dxfFile, "utf8"));
  return { objects, drawing };
}

// One fault at a time. Fail the replay if it passes or fails for a different reason.
function refusal(model, reason) {
  try {
    convert(model);
  } catch (error) {
    const evidence = error.message.split("; ").find((issue) => issue.startsWith(reason));
    if (!evidence) throw error;
    return evidence;
  }
  throw new Error(`missed: ${reason}`);
}

export function replay(dir) {
  const script = nativeReview(solve()).objects;
  const native = nativeReview(host).objects;
  const source = reopen(dir, "source", existing);
  const converted = reopen(dir, "converted", convert(host));
  const withoutWindow = host.objects.filter((o) => o.id !== "light");
  const curved = [...host.objects, { id: "bow", kind: "arc", radius: 2 }];
  const imperial = host.objects.map((o) => (o.id === "link" ? { ...o, width: 0.9144 } : o));
  const refused = {
    deleted: refusal({ ...host, objects: withoutWindow }, "missing light"),
    swapped: refusal({ ...host, units: "mm" }, "link.width: expected 900, got 0.9"),
    unsupported: refusal({ ...host, objects: curved }, "unsupported extra object"),
    stale: refusal({ ...host, revision: "Bay R6" }, "stale revision"),
    substituted: refusal({ ...host, objects: imperial }, "link.width: expected 900, got 914.4"),
  };
  return { script, source, converted, native, refused };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  check(process.argv.length === 2, "usage: node replay.mjs");
  const dir = mkdtempSync(join(tmpdir(), "archlang-solver-"));
  const { script, source, converted, native, refused } = replay(dir);
  console.log(
    JSON.stringify(
      {
        files: dir,
        objectsChecked: {
          script: script.length,
          source: source.objects.length,
          converted: converted.objects.length,
          native: native.length,
        },
        measurementsMm: script,
        drawings: { source: source.drawing, converted: converted.drawing },
        refused,
      },
      null,
      2,
    ),
  );
}

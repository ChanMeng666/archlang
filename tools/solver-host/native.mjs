// These two paths also run with just Node. No compiler, generated source or drawing required.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, count, review } from "./review.mjs";

export function fixture(name) {
  const file = new URL(name, import.meta.url);
  check(statSync(file).size <= 4096, "fixture too large");
  return readFileSync(file, "utf8");
}

export const host = JSON.parse(fixture("host.json"));

// Pick the first 500 mm grid line giving the west room at least 40 m² on axis.
export function solve() {
  const width = 12000;
  const depth = 8000;
  const x = Math.ceil(40_000_000 / depth / 500) * 500;
  return {
    revision: "Bay R7",
    level: 1,
    units: "mm",
    objects: [
      { id: "shell", kind: "perimeter", width, depth, thickness: 240 },
      { id: "divider", kind: "partition", x, depth, thickness: 120 },
      { id: "west", kind: "room", x: 0, width: x, depth },
      { id: "east", kind: "room", x, width: width - x, depth },
      { id: "link", kind: "door", on: "divider", jamb: (depth - 900) / 2, width: 900 },
      { id: "light", kind: "window", on: "shell.east", jamb: 2400, width: 1200 },
      { id: "entry", kind: "door", on: "shell.north", jamb: 1500, width: 1000 },
      { id: "span", kind: "dimension", start: 0, end: x, offset: -600 },
    ],
  };
}

// All lengths in the host file are scalar. Refuse unfamiliar data before writing any source.
const lengths = {
  perimeter: ["width", "depth", "thickness"],
  partition: ["x", "depth", "thickness"],
  room: ["x", "width", "depth"],
  door: ["jamb", "width"],
  window: ["jamb", "width"],
  dimension: ["start", "end", "offset"],
};

function millimetres(model) {
  check(model.units === "m" || model.units === "mm", "unsupported units");
  check(Object.keys(model).length === 4, "unsupported model fields");
  check(Array.isArray(model.objects) && model.objects.length <= count, "unsupported extra object");
  return model.objects.map((object) => {
    const { id, kind, on } = object;
    check(typeof kind === "string" && Object.hasOwn(lengths, kind), "unsupported object kind");
    check(typeof id === "string" && id.length <= 32, "missing or long id");
    const opening = kind === "door" || kind === "window";
    if (opening) check(["shell.north", "shell.east", "divider"].includes(on), "unsupported host edge");
    const row = opening ? { id, kind, on } : { id, kind };
    for (const key of lengths[kind]) {
      check(Number.isFinite(object[key]), `${id}.${key} missing or invalid`);
      row[key] = object[key] * (model.units === "m" ? 1000 : 1);
    }
    check(Object.keys(object).length === Object.keys(row).length, `unsupported field on ${id}`);
    return row;
  });
}

const box = (x, width, depth) => [
  [x, 0],
  [x + width, 0],
  [x + width, depth],
  [x, depth],
];

export function nativeReview(model) {
  const rows = millimetres(model);
  const byId = Object.fromEntries(rows.map((o) => [o.id, o]));
  const objects = rows.map(({ id, kind, x, width, depth, thickness, jamb, on, start, end, offset }) => {
    if (kind === "perimeter") return { id, kind: "exterior", axis: box(0, width, depth), closed: true, thickness };
    if (kind === "partition")
      return {
        id,
        kind,
        axis: [
          [x, 0],
          [x, depth],
        ],
        closed: false,
        thickness,
      };
    if (kind === "room") return { id, kind, ring: box(x, width, depth) };
    if (kind === "dimension") return { id, kind, from: [start, 0], to: [end, 0], offset };
    const mid = jamb + width / 2;
    const wall = on === "divider" ? "divider" : "shell";
    const centre = on === "shell.north" ? [mid, 0] : [wall === "shell" ? byId.shell?.width : byId.divider?.x, mid];
    return { id, kind, wall, centre, width };
  });
  review({ revision: model.revision, level: model.level, units: "mm", objects });
  return { rows, objects };
}

// Node resolves the module URL but keeps the link in argv[1]. Imports from stdin have no entry file.
export function isMain(url) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(url));
  } catch {
    return false;
  }
}

if (isMain(import.meta.url)) {
  check(process.argv.length === 2, "usage: node native.mjs");
  console.log(JSON.stringify({ script: nativeReview(solve()).objects, native: nativeReview(host).objects }, null, 2));
}

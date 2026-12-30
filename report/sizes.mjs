// Estimate sharing costs on a virtual source tree. Never writes a file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { gzipSync } from "node:zlib";
import ts from "typescript";
import { build, version } from "esbuild";

const d = "packages/archlang-3d/src/",
  p = "playground/src/",
  s = "src/";
const base = new Map(),
  changed = new Map(),
  groups = [];
const bytes = (x) => Buffer.byteLength(x);
function edit(file, op) {
  const path = file + ".ts";
  if (!base.has(path)) base.set(path, readFileSync(path, "utf8"));
  const source = changed.get(path) ?? base.get(path);
  const next = op(source);
  assert.notEqual(source, next, file);
  changed.set(path, next);
}
function declaration(file, name, op) {
  edit(file, (text) => {
    const f = ts.createSourceFile(file + ".ts", text, ts.ScriptTarget.Latest);
    const stmt = f.statements.find((t) =>
      ts.isFunctionDeclaration(t)
        ? t.name.text === name
        : ts.isVariableStatement(t) && t.declarationList.declarations[0].name.getText(f) === name,
    );
    assert.ok(stmt, file + " " + name);
    return text.slice(0, stmt.getStart(f)) + op(stmt.getText(f)) + text.slice(stmt.end);
  });
}
const share = (file, name) => declaration(file, name, (t) => "export " + t);
const drop = (file, name) => declaration(file, name, () => "");
const use = (file, what, path) => edit(file, (text) => "import { " + what + ' } from "' + path + '.js";\n' + text);
const saved = () =>
  Array.from(changed, ([path, text]) => bytes(base.get(path)) - bytes(text)).reduce((a, b) => a + b, 0);

function model(name, run) {
  const before = saved();
  run();
  groups.push([name, saved() - before]);
}

model("digits", () => {
  for (const k of ["addDigits", "mulDigits"]) {
    share(s + "num-format", k);
    drop(s + "feet-inches", k);
  }
  edit(s + "feet-inches", (x) => x.replace("{ plainDigits }", "{ plainDigits, addDigits, mulDigits }"));
});
model("segment", () => {
  share(s + "wall-ref", "hasSegment");
  drop(s + "describe/fabric", "sameSegment");
  use(s + "describe/fabric", "hasSegment as sameSegment", "../wall-ref");
});
model("distance", () => {
  drop(s + "lint/clearance-measure", "distToRect");
  use(s + "lint/clearance-measure", "distPointToRect as distToRect", "./measure");
});
model("strip", () => {
  share(s + "furniture-relation", "stripRect");
  drop(s + "lint/clearance-measure", "stripBox");
  use(s + "lint/clearance-measure", "stripRect as stripBox", "../furniture-relation");
});
model("bounds", () => {
  drop(s + "wall-lowering", "boxesOverlap");
  use(s + "wall-lowering", "boxesMeet as boxesOverlap", "./geometry/grid-index");
});
model("roof extents", () => {
  share(s + "analyze/carried-roof", "boxOf");
  drop(s + "lint/rules/room-past-roof", "boxOf");
  use(s + "lint/rules/room-past-roof", "boxOf", "../../analyze/carried-roof");
});
model("dormer bounds", () => {
  const f = d + "scene3d/dormers";
  drop(f, "boxOf");
  drop(f, "meets");
  use(f, "boxOf, meet as meets", "./terrain");
});
model("unit vectors", () => {
  share(s + "opening-junctions", "unitOf");
  for (const [file, path] of [
    ["in-line-run", "../"],
    ["rules/openings", "../../"],
  ]) {
    drop(s + "lint/" + file, "unitOf");
    use(s + "lint/" + file, "unitOf", path + "opening-junctions");
  }
});
model("nearest", () => {
  const f = s + "geometry/host-wall";
  for (const [k, field] of [
    ["hostSegmentForWalls", "host"],
    ["isOnSomeWall", "onWall"],
  ]) {
    declaration(
      f,
      k,
      (x) => x.slice(0, x.indexOf("{")) + "{\n  return hostInfoForWalls(walls, at, ref)." + field + ";\n}",
    );
  }
  edit(f, (t) => t.replace("segmentsOfWall, distPointToWallSegment, onWallReach", "hostInfoForWalls"));
});
model("containment", () => {
  const f = s + "geometry/arc-band";
  drop(f, "inBox");
  edit(f, (t) =>
    t
      .replace("import type { BBox }", "import { type BBox, pointInRect }")
      .replace(/inBox\((arc\.center|c), fr\)/g, "pointInRect($1.x, $1.y, fr)"),
  );
});
model("tuple areas", () => {
  for (const name of ["extrude", "roof"]) {
    const f = d + "mesh/" + name;
    drop(f, "area2");
    use(f, "signedArea2 as area2", "../roofplan/geometry");
  }
});
model("rounding", () => {
  const f = d + "drawing/svg";
  declaration(f, "num", () => "export const num = (v: number): string => String(um(v) / 1000);");
  use(f, "um", "../units");
});
model("escape", () => {
  const f = p + "snapshots";
  drop(f, "ENTITIES");
  declaration(f, "esc", () => "const esc = (s: unknown) => escapeHtml(String(s));");
  use(f, "escapeHtml", "./escape");
});
console.log("net source bytes saved", Object.fromEntries(groups), saved());
const entries = [
  s + "index",
  s + "feet-inches",
  s + "geometry/host-wall",
  d + "index",
  d + "drawing/svg",
  p + "escape",
  p + "snapshots",
];
async function size(overlay) {
  const result = await build({
    stdin: {
      contents: entries.map((f, i) => "export * as part" + i + ' from "./' + f + '.ts";').join("\n"),
      resolveDir: process.cwd(),
    },
    format: "esm",
    target: "es2022",
    packages: "external",
    bundle: true,
    minify: true,
    legalComments: "none",
    metafile: true,
    write: false,
    plugins: [
      {
        name: "memory-only",
        setup(b) {
          b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
            const contents = overlay.get(relative(process.cwd(), path));
            if (contents !== undefined) return { contents, loader: "ts" };
          });
        },
      },
    ],
  });
  for (const path of changed.keys()) assert.ok(path in result.metafile.inputs, path);
  const out = result.outputFiles[0].contents;
  return [out.length, gzipSync(out, { level: 9 }).length];
}
const before = await size(new Map()),
  after = await size(changed);
console.log("esbuild", version, "[minified, gzip-9]", { before, after, saved: before.map((v, i) => v - after[i]) });

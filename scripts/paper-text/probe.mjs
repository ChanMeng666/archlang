// Run `npm run build` in the project root first. The default probe reads dist/.
// Then run `node --import tsx scripts/paper-text/probe.mjs`.
// JSON Lines on stdout. Optional local checkouts for the historical DXF comparison
// are described in docs/plans/product-roadmap/design/paper-text.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { contacts, face, gap, readSheet } from "./ink.mjs";
import { controls, t1, t2 } from "./samples.mjs";

const {
  values: { reader, history, dejavu, ppm },
} = parseArgs({
  options: {
    reader: { type: "string" },
    history: { type: "string" },
    dejavu: { type: "string" },
    ppm: { type: "string", default: "64" },
  },
});
const resolution = Number(ppm);
assert([32, 64].includes(resolution));
const entry = (dir) => import(pathToFileURL(resolve(dir, "src/index.ts")).href);
const core = history ? await entry(history) : await import("../../dist/index.js");
const reference = reader ? await entry(reader) : null;
const fonts = await face(dejavu);
const examples = join(history ?? ".", "examples");
const source = (file) => readFileSync(join(examples, file), "utf8");
const world = { read: (p) => (/^(lib\/[-\w.]+|museum-wing)\.arch$/.test(p) ? source(p) : null) };
const report = (result) => console.log(JSON.stringify(result));
const label = (t) => [t.value, t.x, t.y, t.rotate];
const close = (a, b) => Math.abs(a - b) < 0.02;
const at = (t, x, y) => close(t.x, x) && close(t.y, y);
const pen = (b) => [b.layer, b.pen, b.x ?? b.body, b.y, b.x2, b.y2];

// The reference reader reports a DXF handle pair. Match the exact stroke and
// text in the same compilation, never by value alone or across revisions.
async function replay(scene, sheet) {
  const dxf = core.toDxf(scene, { roomAreas: true });
  const read = await reference.readDXF(dxf, { geometry: true });
  const hits = reference.inspectReadText(read, { scale: { ratio: sheet.denom, units: "mm" } });
  return hits.map(({ rule, handle, otherHandle, bounds, layer, message }) => {
    const [x, y] = bounds.min.map((v, i) => (v + bounds.max[i]) / 2);
    const matches = sheet.texts.filter((t) => t.layer === layer && at(t, x, -y) && message.includes(`"${t.value}"`));
    const [t] = matches;
    assert(
      matches.every((n) => n.body === t.body),
      "ambiguous label",
    );
    assert(t, `unmapped DXF label ${handle}`);
    let other;
    if (rule === "text-overlaps-text") {
      // Only identical co-located pairs in the historical library.
      assert.equal(matches.length, 2);
      other = matches[1];
      assert.equal(other.body, t.body);
    } else {
      assert.equal(rule, "text-over-linework");
      const e = read.model.entities.find((e) => e.handle === otherHandle);
      assert.equal(e.kind, "line");
      const [u, v] = e.from,
        [p, q] = e.to;
      const line = sheet.lines.find((l) => l.layer === e.layer && at(l, u, -v) && close(l.x2, p) && close(l.y2, -q));
      other =
        line ??
        sheet.outlines.find((o) => {
          if (o.layer !== e.layer || !o.body.startsWith("<polygon ")) return false;
          const points = o.body.match(/points="([^"]+)"/)[1].split(" ");
          return points.some((a, i) => a === `${u},${-v}` && points[(i + 1) % points.length] === `${p},${-q}`);
        });
      assert(other, `unmapped DXF line ${otherHandle}`);
    }
    return {
      handle,
      otherHandle,
      text: label(t),
      against: other.value ? label(other) : pen(other),
      mm: gap(t, other, sheet.denom, resolution),
    };
  });
}

async function measure(name, src) {
  const r = core.compile(src, { world });
  assert.deepEqual(r.errors, [], name);
  const s = readSheet(r, fonts);
  if (s.reason) return report({ name, unmeasured: s.reason });
  const { texts, lines, outlines, masks, denom } = s;
  const raw = contacts(s, resolution);
  // Adjacent dimensions can paint precisely the same tick twice. Count its
  // footprint once per text but retain two coincident text nodes as two subjects.
  const pairs = new Map();
  const screened = [];
  for (const [t, b] of raw) {
    const key = JSON.stringify([texts.indexOf(t), b.value ? texts.indexOf(b) : [b.layer, b.body]]);
    if (t.disc && b.order < t.order - 1) {
      const mm = gap(t, b, denom, resolution);
      if (mm !== 0) {
        screened.push([label(t), b.layer, mm]);
        continue;
      }
    }
    pairs.set(key, [label(t), b.value ? label(b) : pen(b)]);
  }
  const holes = masks.flatMap((m) =>
    m.centres.map(([x, y]) => {
      const t = texts.find((t) => at(t, x, y));
      assert(t, "unmatched knockout");
      return [label(t), m.layer, gap(t, m, denom, resolution), gap(t, { body: m.raw }, denom, resolution)];
    }),
  );
  report({
    name,
    denom,
    auto: r.scene.sheet.auto,
    texts: texts.length,
    lines: lines.length,
    outlines: outlines.length,
    unknown: texts.filter((t) => !t.box).map(label),
    lint: core.lint(src, { world }).map((d) => d.code),
    replay: reference ? await replay(r.scene, s) : undefined,
    holes,
    screened,
    raw: raw.length,
    pairs: [...pairs.values()],
  });
}

report({
  node: process.version,
  ppm: resolution,
  face: dejavu ? "DejaVu Sans" : "Roboto",
  sha256: createHash("sha256")
    .update(readFileSync(dejavu ?? "assets/fonts/Roboto-Regular.ttf"))
    .digest("hex"),
  controlsAt64: controls(core, fonts),
});
for (const [name, src] of Object.entries({ T1: t1, T2: t2, unicode: t1.replace("Living", "客厅^J厅") }))
  await measure(name, src);
const files = readdirSync(examples)
  .filter((f) => f.endsWith(".arch"))
  .sort();
assert(files.length <= 100);
for (const file of files) {
  await measure(file.slice(0, -5), source(file));
  // Let the renderer release native pixel buffers between drawings.
  await setImmediate();
}

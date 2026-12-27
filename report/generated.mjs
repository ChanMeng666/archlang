// Fixed seed, no fixtures or imports from product source. Run with Node 22+.
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { hosted, withStdio, cli, cliJson, post, request, payload } from "./local.mjs";

const sha = (s) => createHash("sha256").update(s).digest("hex");
const seed = 808;
let state = seed;
const random = (n) => {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};
const dimensions = () => [2000 + 100 * random(56), 2500 + 100 * random(52)];
const inputs = new Set();
const counts = { seed, geometry: 0, faults: 0, edits: 0, fixes: 0, stdio: 0, worker: 0, cli: 0 };
const mismatches = new Map();
let source;
function plan(group, text) {
  source = text;
  if (inputs.has(text)) throw new Error("duplicate plan");
  inputs.add(text);
  counts[group]++;
}
function equal(test, actual, expected) {
  if (isDeepStrictEqual(actual, expected)) return;
  const n = mismatches.get(test) ?? 0;
  if (n === 0) console.error(JSON.stringify({ test, source, actual, expected }).slice(0, 1600));
  mismatches.set(test, n + 1);
}

// Independent corner arithmetic. Mirror locally, then rotate, then translate.
// All lengths are whole multiples of 100 mm, so all areas have at most two decimals.
function box(w, h, x, y, turn, mirror) {
  const corners = [];
  for (const u of [0, mirror === "x" ? -w : w]) {
    for (const v of [0, mirror === "y" ? -h : h]) {
      const [a, b] = [
        [u, v],
        [-v, u],
        [-u, -v],
        [v, -u],
      ][turn];
      corners.push([x + a, y + b]);
    }
  }
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}
const problems = (r) => r.diagnostics?.map(({ code, severity, span, level }) => ({ code, severity, span, level }));
const projection = (r) => r.rooms?.map(({ id, label, area_m2, bbox }) => ({ id, label, area_m2, bbox }));

await withStdio(async (stdio) => {
  const both = async (name, args = {}) => {
    const input = { source, ...args };
    const out = [];
    for (const [where, call] of [
      ["stdio", stdio],
      ["worker", hosted],
    ]) {
      const r = await call(name, input);
      counts[where]++;
      equal(where + " " + name + " input hash", r.source_hash, sha(source));
      out.push([where, r]);
    }
    return out;
  };
  for (let i = 0; i < 1024; i++) {
    const [w, h] = dimensions();
    const label = i % 2 ? "卧室" : "";
    const selectedLevel = [-1, 2][i % 2];
    const expected = new Map();
    const levels = [-1, 2].map((level, k) => {
      const rooms = [];
      const places = ["a", "b"].map((id, j) => {
        const turn = (Math.floor(i / 2) + k + j) % 4;
        const mirror = ["", "x", "y"][(Math.floor(i / 8) + j + k) % 3];
        const x = 30000 * j + random(501),
          y = random(1001) - 500;
        rooms.push({ id: id + ".r", label, area_m2: (w * h) / 1e6, bbox: box(w, h, x, y, turn, mirror) });
        return (
          "place Unit() as " +
          id +
          " at (" +
          x +
          "," +
          y +
          ") rotate " +
          turn * 90 +
          (mirror ? " mirror " + mirror : "")
        );
      });
      expected.set(level, rooms);
      return "level " + level + ' "层' + level + '" { ' + places.join(" ") + " }";
    });
    plan(
      "geometry",
      'plan "宅' +
        i +
        '" { component Unit() { room id=r at (0,0) size ' +
        w +
        "x" +
        h +
        ' label "' +
        label +
        '" } ' +
        levels.join(" ") +
        " }",
    );
    const options = { level: selectedLevel, select: "rooms,totals" };
    const narrow = i % 3 !== 0;
    if (narrow) options.room = "b.r";
    const rooms = expected.get(selectedLevel).slice(narrow ? 1 : 0);
    const sample = i % 41 === 0;
    if (sample) {
      const summary = cliJson(
        "describe",
        source,
        "--level",
        String(selectedLevel),
        "--select",
        "rooms,totals",
        ...(narrow ? ["--room", "b.r"] : []),
      );
      counts.cli++;
      equal("CLI geometry", projection(summary), rooms);
    }
    for (const [where, r] of await both("describe", options)) {
      equal(where + " room facts", projection(r), rooms);
      equal(where + " level", r.selected_level, selectedLevel);
      equal(where + " floor area", r.totals?.floor_area_m2, (2 * w * h) / 1e6);
      if (narrow) {
        equal(where + " repeated id", r.scope?.also_on_levels, { "b.r": [selectedLevel === 2 ? -1 : 2] });
        equal(where + " omitted", r.scope?.omitted, { levels: 1, rooms: 1, diagnostics: 0 });
      }
    }
    if (sample) {
      const format = ["svg", "txt", "json"][i % 3];
      const flags = ["--level", String(selectedLevel), "-o", "-"];
      const drawing = cli("compile", source, "-f", format, ...flags);
      const dxf = cli("compile", source, "-f", "dxf", ...flags);
      counts.cli += 2;
      equal("CLI exports", [drawing.status, dxf.status], [0, 0]);
      for (const [where, r] of await both("compile", { format })) {
        equal(
          where + " levels",
          r.pages?.map((p) => p.level),
          [-1, 2],
        );
        equal(
          where + " " + format + " export",
          r.pages?.find((p) => p.level === selectedLevel)?.output,
          format === "json" ? JSON.parse(drawing.out) : drawing.out,
        );
      }
      const response = await request("/dxf/L" + selectedLevel + "/" + payload(source));
      equal("worker DXF", await response.text(), dxf.out);
    }
  }

  for (let i = 0; i < 512; i++) {
    const [w, h] = dimensions();
    const [size, code] = [
      ["0x" + h, "E_ROOM_SIZE"],
      [w + "x0", "E_ROOM_SIZE"],
      ["33554433x" + h, "E_OUT_OF_RANGE"],
      [w + "x" + h + " ?", "E_PARSE"],
    ][i % 4];
    plan("faults", 'plan "坏' + i + '" { room id=r at (0,0) size ' + size + " }");
    const sample = i % 17 === 0;
    const oracle = sample && cliJson("compile", source);
    if (sample) counts.cli++;
    for (const [where, r] of await both("compile", { diagnostics_only: true })) {
      equal(
        where + " error",
        [r.ok, r.error_kind, r.diagnostics?.[0]?.code, "output" in r],
        [false, "source", code, false],
      );
      if (sample) equal(where + " error spans", problems(r), problems(oracle));
    }
    if (sample) {
      const viaCheck = await post("/check", source, "text/plain");
      equal("worker plain vs CLI", (await viaCheck.text()) + "\n", cli("lint", source, "--json").out);
      counts.cli++;
    }
  }

  for (let i = 0; i < 512; i++) {
    const [w, h] = dimensions();
    const prefix = 'plan "室' + i + '" {\r\n  room id=r at (0,0) size ';
    const tail = "x" + h + ' label ""\r\n}';
    plan("edits", prefix + w + tail);
    const args = { room: "r", set: "size.w=" + (w + 100), old: String(w), expected_hash: sha(source) };
    const start = Buffer.byteLength(prefix);
    if (i % 4 === 0) args.lock = ["r"];
    if (i % 4 === 1) args.expected_hash = sha(source + " ");
    for (const [where, r] of await both("edit", args)) {
      if (i % 4 < 2) {
        equal(where + " refused edit", [r.ok, "source" in r, "output_hash" in r], [false, false, false]);
        if (args.lock) equal(where + " lock", r.impact?.lock?.ok, false);
        else equal(where + " stale", r.reason, "changed-draft");
      } else {
        const edited = prefix + (w + 100) + tail;
        equal(where + " edit", [r.ok, r.source, r.output_hash], [true, edited, sha(edited)]);
        equal(where + " edit byte span", r.span, { start, end: start + String(w).length });
        equal(where + " area change", r.impact?.changed?.[0]?.area_m2, {
          before: (w * h) / 1e6,
          after: ((w + 100) * h) / 1e6,
          delta: (100 * h) / 1e6,
        });
      }
    }
  }

  for (let i = 0; i < 256; i++) {
    const [w, h] = dimensions();
    plan("fixes", 'plan "改' + i + '" { room id r at (0,0) size ' + w + "x" + h + ' label "" }');
    const corrected = source.replace("id r", "id=r");
    if (i % 13 === 0) {
      equal("CLI fix hash", cliJson("fix", source).output_hash, sha(corrected));
      equal("CLI after fix", cliJson("compile", corrected).ok, true);
      counts.cli += 2;
    }
    for (const [where, r] of await both("fix")) {
      equal(where + " fix", [r.ok, r.passes, r.source, r.output_hash], [true, 1, corrected, sha(corrected)]);
      if (r.source) {
        const result = await post("/check", JSON.stringify({ source: r.source }));
        equal(where + " after fix", (await result.json()).ok, true);
      }
    }
  }
});
console.log(JSON.stringify({ ...counts, uniquePlans: inputs.size, mismatches: Object.fromEntries(mismatches) }));
if (mismatches.size) process.exitCode = 1;

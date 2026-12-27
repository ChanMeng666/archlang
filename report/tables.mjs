// Test documented values via the CLI, resolved geometry, the lint channel, and Plan JSON.
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { compile, describe, lint, planToJson, makeVirtualWorld } from "../dist/index.js";
import { isDeepStrictEqual } from "node:util";
const read = (file) => readFileSync(file, "utf8");
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ["dist/cli.js", ...args, "--json"], { encoding: "utf8", maxBuffer: 5000000 }),
  );
const manifest = cli("manifest");
let tests = 0,
  differences = 0;
function check(key, actual, expected) {
  tests++;
  if (!isDeepStrictEqual(actual, expected)) {
    differences++;
    console.log(key, JSON.stringify({ actual, expected }).slice(0, 390));
  }
}
const flags = [...read("src/cli/io.ts").matchAll(/^  "(-[\w-]+)": \{ key: "/gm)].map((m) => m[1]);
const commands = read("docs/cli-reference.md")
  .split(/^### `archlang /m)
  .slice(1);
let flagCount = 0;
for (const text of commands) {
  const name = text.split("`")[0];
  const names = Array.from(text.matchAll(/^\| `(-[\w-]+)(?:, (-[\w-]+))?/gm)).flatMap((m) =>
    m.slice(1).filter(Boolean),
  );
  const cmd = manifest.commands.find((c) => c.name === name);
  check(name + " flags", names.sort(), cmd.flags.flatMap((f) => [f.flag, f.alias].filter(Boolean)).sort());
  check(
    name + " parser",
    names.filter((f) => !flags.includes(f)),
    [],
  );
  // Compare the whole signature including value sets. The manifest also feeds
  // the generator, so this is a drift check only. Runtime probes are separate.
  for (const row of text.matchAll(/^\| `(-[^`]+)`/gm)) {
    const printed = row[1].replaceAll("\\|", "|");
    const f = cmd.flags.find((f) => f.flag === printed.split(/,| /)[0]);
    const want = f && f.flag + (f.alias ? ", " + f.alias : "") + (f.arg ? " " + f.arg : "");
    check(name + " " + printed, printed, want);
  }
  flagCount += names.length;
}
const sizes = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
for (const [paper, [x, y]] of Object.entries(sizes))
  for (const orientation of ["", "landscape", "portrait"]) {
    const s = `plan "X" {paper ${paper} ${orientation} scale 1:100 room at (0,0) size 5000x4000}`;
    const svg = compile(s).svg;
    const dimensions = ["width", "height"]
      .map((k) => new RegExp(" " + k + '="([0-9.]+)mm"').exec(svg)?.[1])
      .map(Number);
    check(paper + " " + orientation, dimensions, orientation === "portrait" ? [x, y] : [y, x]);
  }
const table = read("docs/says-no.md").split("| Setting | default |")[1].split("\n").slice(2, 11);
const fields = [
  "minDoorWidthMm",
  "minRoomAreaM2",
  "minRoomAreaByUseM2.bedroom",
  "minDoubleBedroomAreaM2",
  "minRoomShortSideByUseMm.bedroom",
  "minRoomAreaByUseM2.kitchen",
  "stairMaxRiseMm",
  "stairMinGoingMm",
  "wcSideClearanceMm",
];
const { defaultRuleset: base, profileOverrides: overrides } = manifest.lint;
const profiles = [
  "",
  "residential-basic",
  "accessibility-advisory",
  "cn-residential-advisory",
  "uk-residential-advisory",
  "us-residential-advisory",
];
check("profiles", manifest.lint.profiles, profiles.slice(1));
for (const [i, line] of table.entries()) {
  const [first, sub] = fields[i].split(".");
  const at = (r) => (sub ? r?.[first]?.[sub] : r?.[first]);
  check(
    fields[i],
    profiles.map((p) => String(at(overrides[p]) ?? at(base) ?? "—")),
    line
      .split("|")
      .slice(2, -1)
      .map((c) => c.trim()),
  );
}
// Read all nine profile settings through the CLI view, which resolves each profile.
for (const [i, p] of profiles.entries()) {
  const { rules } = cli("lint", "--rules", ...(p ? ["--profile", p] : []));
  for (const [j, key] of fields.entries()) {
    const cell = table[j].split("|")[i + 2].trim();
    check("lint --rules " + p + " " + key, String(rules.find((r) => r.key === key)?.value ?? "—"), cell);
  }
}
const furniture = read("docs/furniture.md");
const kinds = [],
  familyMap = new Map();
let families = 0;
for (const row of furniture.split("\n").filter((l) => l.startsWith("| ") && l.includes("/catalogue/"))) {
  families++;
  const aliases = Array.from(row.split("|")[1].matchAll(/`(\w+)`/g), (m) => m[1]);
  const [box, orientation, wall] = row
    .split("|")
    .slice(-4, -1)
    .map((s) => s.trim());
  for (const alias of aliases) {
    kinds.push(alias);
    familyMap.set(alias, aliases[0]);
    for (const angle of [0, 90, 180, 270]) {
      const src = `plan "F" {furniture ${alias} at (0,0) rotate ${angle}}`;
      const p = planToJson(src);
      if (box === "—")
        check(
          alias + " size required",
          p.diagnostics.some((d) => d.code === "E_FURN_SIZE"),
          true,
        );
      else {
        const dims = box.split(" × ").map(Number);
        const f = p.json?.furniture?.[0];
        check(alias + " " + angle, [f?.width, f?.height], angle % 180 ? dims.reverse() : dims);
      }
    }
    const plan = `plan "F" { schedule fixtures
      room id=r at (0,0) size 6000x6000
      wall exterior thickness 200 { (6000,0) (6000,6000) }
      furniture ${alias} in r anchor right ${box === "—" ? "size 500x500" : ""}
    }`;
    const d = describe(plan);
    check(
      alias + " schedule",
      d.schedule_fixtures?.map((f) => f.family) ?? [],
      aliases[0] === "floor_lamp" ? [] : [aliases[0]],
    );
    check(alias + " facing", d.furniture[0]?.rotate ?? 0, orientation === "derived" ? 90 : 0);
    const standalone = `plan "F" { room at (0,0) size 10000x10000 furniture ${alias} at (3000,3000) size 900x600 }`;
    check(
      alias + " wall",
      lint(standalone).some((d) => d.code === "W_FIXTURE_FLOATING"),
      wall === "✓",
    );
  }
}
check("fixture spellings", kinds.sort(), manifest.fixtureCategories.slice().sort());
for (const row of furniture.split("\n").filter((l) => l.startsWith("| `lib/"))) {
  const lib = row.split("`")[1],
    world = makeVirtualWorld({ [lib]: read("examples/" + lib) });
  for (const [, name, w, h] of row.matchAll(/`(\w+)` (\d+) × (\d+)/g)) {
    const json = planToJson(`plan "L" {import "${lib}": ${name}\n ${name}(0,0)}`, { world }).json;
    check(lib + "/" + name, [json?.furniture[0]?.width, json?.furniture[0]?.height], [+w, +h]);
  }
}
let gallery = 0;
for (const part of read("docs-site/examples.md").split(/^### /m).slice(1)) {
  const name = part.match(/page="([^"]+)"/)?.[1];
  if (!name) continue;
  gallery++;
  const src = read("docs-site/.vitepress/dist/examples/" + name + ".arch");
  const d = describe(src),
    t = d.totals;
  check(name + " resolved", d.ok, true);
  const match = part.match(/\*\*(\d+) rooms?(?:,| and) ([\d.]+) m²(?:,\s+(\d+) doors?,\s+(\d+) windows?)?/);
  for (const [i, key] of ["rooms", "floor_area_m2", "doors", "windows"].entries()) {
    if (match?.[1 + i]) check(name + " " + key, t[key], Number(match[i + 1]));
  }
  const warnings = lint(src).map((w) => w.code);
  if (/no warnings|clean under|reports no warnings/.test(part)) check(name + " default", warnings, []);
  if (part.includes("accessibility-advisory"))
    check(
      name + " accessible",
      lint(src, { profile: "accessibility-advisory" }).map((w) => w.code),
      [],
    );
  if (name === "furnished-flat") {
    check("pieces", d.furniture.length, 41);
    check("families", new Set(d.furniture.map((f) => familyMap.get(f.category))).size, 38);
  }
  if (process.argv.includes("--details"))
    console.log(
      name,
      (d.levels ?? [d]).map((l) => [
        l.totals.rooms,
        l.totals.floor_area_m2,
        l.totals.doors,
        l.totals.windows,
        l.furniture.length,
        l.totals.outdoor_area_m2,
      ]),
      warnings.join(","),
    );
}
// Unit examples from docs/language-reference.md:380-414. Values in mm.
for (const [literal, x] of Object.entries({
  3: 3,
  "3mm": 3,
  "3cm": 30,
  "3m": 3000,
  "3.5m": 3500,
  "40cm": 400,
  "3.333m": 3333,
  "0.0005m": 0.5,
  "12ft": 3658,
  "6in": 152,
  "12ft6in": 3810,
  "1in": 25,
  "1ft1in": 330,
  "0.5in": 13,
  "3 * 1in": 75,
  "3in": 76,
})) {
  const d = describe('plan "U" {room at (' + literal + ",0) size 3000x3000}");
  check(literal, d.rooms[0]?.bbox.x, x);
}
check("datum", manifest.datum, {
  storeyHeight: 3000,
  doorHead: 2100,
  windowSill: 900,
  windowHead: 2100,
  casedOpeningHead: 3000,
  maxHeight: 100000,
});
for (const host of ["", "height 2200", "height 2700"]) {
  const d = describe(`plan "D" {
    wall id=w exterior thickness 200 ${host} { (0,0) (6000,0) }
    door on w at 1000 width 900 window on w at 3000 width 900 opening on w at 5000 width 900
  }`);
  check(
    "height gate " + host,
    [d.heights?.storey_height, d.doors[0]?.head, d.windows[0]?.sill, d.windows[0]?.head, d.openings[0]?.head],
    host ? [3000, 2100, 900, 2100, Number(host.slice(7))] : Array(5).fill(undefined),
  );
}
for (const n of [-10000001, -10000000, -9999999, 0, 9999999, 10000000, 10000001]) {
  const d = describe('plan "D" {site {datum ' + n + ' "Sample"} room at (0,0) size 2000x2000}');
  check(
    "absolute datum " + n,
    [d.heights?.datum_absolute, d.diagnostics.map((x) => x.code)],
    Math.abs(n) > 1e7 ? [undefined, ["E_SITE_DATUM"]] : [n, []],
  );
}
// Probe the CLI itself with read-only calls and stdout drawings.
const ex = "examples/one-room.arch";
const run = (...args) => execFileSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8", timeout: 15000 });
for (const args of [
  ["compile", ex, "-f", "txt", "-o", "-"],
  ["preview", ex, "--ascii"],
]) {
  const row = run(...args).split("\n")[0];
  check("unicode default " + args[0], [Array.from(row).length, row.includes("─")], [80, true]);
  const ascii = run(...args, "--charset", "ascii", "--cols", "55").split("\n")[0];
  check("ascii " + args[0], [ascii.length, /^[ -~]*$/.test(ascii)], [55, true]);
}
const svg = run("compile", ex, "--accessible", "-o", "-");
check(
  "accessible prefix",
  ["arch-title", "arch-desc"].map((id) => svg.includes('id="' + id + '"')),
  [true, true],
);
for (const waste of [undefined, -0.001, 0, 50, 100, 100.001]) {
  const r = spawnSync(
    process.execPath,
    [
      "dist/cli.js",
      "describe",
      ex,
      "--facts",
      "quantities",
      "--json",
      ...(waste === undefined ? [] : ["--waste", String(waste)]),
    ],
    { encoding: "utf8", timeout: 15000 },
  );
  if (r.error) throw r.error;
  if (waste < 0 || waste > 100) check("waste refused " + waste, r.status, 3);
  else {
    const q = JSON.parse(r.stdout).quantities;
    // A 5 x 4 m shell with 0.1 m on each inside edge gives 4.8 * 3.8 = 18.24.
    check(
      "waste " + waste,
      [r.status, q?.waste_pct, q?.floor_area_with_waste_m2],
      [0, waste, waste === undefined ? undefined : (1824 * (100 + waste)) / 10000],
    );
  }
}
// Check the complete abridged response in the agent guide against the published studio.
// In abridged arrays with ids, match by id and allow omitted fields.
function compareExcerpt(key, actual, excerpt) {
  if (Array.isArray(excerpt) && excerpt[0]?.id) {
    for (const item of excerpt)
      compareExcerpt(
        key + "." + item.id,
        actual?.find((r) => r.id === item.id),
        item,
      );
  } else if (excerpt && typeof excerpt === "object" && !Array.isArray(excerpt)) {
    for (const [name, value] of Object.entries(excerpt)) compareExcerpt(key + "." + name, actual?.[name], value);
  } else check(key, actual, excerpt);
}
const sample = read("docs-site/agents.md").split("For the [studio example]")[1].split("```json")[1].split("```")[0];
compareExcerpt("studio", cli("describe", "examples/studio.arch"), JSON.parse(sample));
const lesson = (n) => read("docs/lessons/repair-a-room/step-" + n + ".arch");
const suggestion = lesson(2).replace(/(door .*d_bath.*)/, "$1\n door at (6400, 3000) width 900");
for (const [s, codes] of [
  [lesson(1), []],
  [lesson(2), ["W_ROOM_DISCONNECTED"]],
  [suggestion, ["W_OPENING_AT_JUNCTION"]],
  [lesson(3), []],
]) {
  check(
    "lesson",
    lint(s).map((d) => d.code),
    codes,
  );
}
console.log({ commands: commands.length, flagCount, families, kinds: kinds.length, gallery, tests, differences });

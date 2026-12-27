// Use a Markdown parser on the sources, with separate passes over site copies and examples.
import { readFileSync as read, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import MarkdownIt from "markdown-it";
import {
  compile,
  describe,
  lint,
  makeVirtualWorld,
  planFromJson,
  planToJson,
  rankFixes,
  applyFixes,
  validateIntent,
} from "../dist/index.js";
const md = new MarkdownIt({ html: true });
const files = execFileSync(
  "git",
  ["ls-files", "--", ":(glob)docs/*.md", ":(glob)docs-site/*.md", "docs/adr/*.md", "spec.llm.md"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n");
const world = makeVirtualWorld({
  "lib/doors.arch": read("examples/lib/doors.arch", "utf8"),
  "museum-wing.arch": read("examples/museum-wing.arch", "utf8"),
  "lib/fixtures.arch": read("examples/lib/fixtures.arch", "utf8"),
  "lib/furniture.arch": read("examples/lib/furniture.arch", "utf8"),
  "lib.arch": 'plan "L" {component bed() {}}',
  "wing.arch": 'plan "Wing" {section A (500,-900)->(500,1900) look east room id=r at (0,0) size 1000x1000}',
});
const kitchen = `room id=r_kitchen at (0,0) size 4000x4000
  room id=r_bed at (4000,0) size 4000x3000
  room id=r_bath at (4000,3000) size 3000x3000
  wall id=north exterior thickness 200 { (4000,0) (0,0) }
  wall id=w_west exterior thickness 200 { (0,4000) (0,0) }
  wall id=bottom exterior thickness 200 { (4000,6000) (7000,6000) }
  wall id=right exterior thickness 200 { (7000,6000) (7000,3000) }`;
const context = {
  "docs/furniture.md:34": kitchen,
  "docs/furniture.md:644": kitchen,
  "docs/furniture.md:127": "room id=living at (0,0) size 6000x4000 room id=bed at (6000,0) size 4000x4000",
  "docs/error-codes.md:457": "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }",
};
// Supply missing surroundings only. A failure to trigger a code may just mean the
// snippet illustrates a repair, or the rule belongs to another host or backend.
const surrounds = {
  W_DIM_INSIDE: "room at (0,0) size 7000x6000",
  W_DOORWAY_BLOCKED: "room at (0,0) size 6000x3000 wall exterior thickness 100 { (0,3000) (8000,3000) }",
  W_FIXTURE_WRONG_ROOM: "room id=bath at (3000,0) size 3000x3000",
  W_FIXTURE_BACK_TO_ROOM: "room at (0,0) size 6000x6000 wall exterior thickness 200 { (0,6000) (6000,6000) }",
  W_FURNITURE_WALL_COLLISION: "wall partition thickness 100 { (0,3000) (4000,3000) }",
  W_NO_ENTRANCE: "room at (0,0) size 4000x3000",
  W_ROOM_NOT_ENCLOSED:
    "room id=bath at (0,0) size 4000x6000 wall exterior thickness 200 { (4000,0) (0,0) (0,6000) (4000,6000) }",
  W_ROOM_NOT_EQUATOR_FACING: "wall id=north_wall exterior thickness 200 { (0,0) (4000,0) }",
  W_SCALE_OVERFLOW: "room at (0,0) size 20000x5000",
  W_SWING_OBSTRUCTED:
    "room at (0,0) size 4000x4000 wall exterior thickness 200 { (4000,0) (4000,4000) } furniture bed at (2400,1200) size 1500x2000",
  W_PATH_TOO_NARROW: "room at (0,0) size 4000x3000 wall exterior thickness 200 { (4000,0) (4000,3000) }",
  W_ROOM_UNREACHABLE:
    "room at (0,0) size 4000x3000 wall exterior thickness 200 { (0,0) (4000,0) } door at (2000,0) width 900 wall exterior door at (6500,0) width 900",
  E_INTENT_FIXTURE_COUNT: "room id=r_bath at (0,0) size 3000x3000 uses bath",
  E_INTENT_GROSS_AREA: "wall exterior thickness 200 { (0,0) (9800,0) (9800,6600) (0,6600) close }",
  E_INTENT_TOTAL_AREA: "room at (0,0) size 13000x4000",
  E_INTENT_ROOM_COUNT: "for i in 0..5 { room at (i*3000,0) size 3000x3000 uses bedroom }",
};
for (const kind of ["DOOR", "OPENING", "WINDOW"])
  surrounds["W_" + kind + "_OFF_WALL"] = "wall exterior thickness 200 { (0,0) (5000,0) }";
const gross = { grossInternalAreaM2: { min: 63, max: 77, source: "about 70 m²" } };
const briefs = {
  E_INTENT_FIXTURE_COUNT: { roomsInclude: [{ concept: "bathroom", fixtures: [{ category: "wc", min: 1, max: 1 }] }] },
  E_INTENT_ROOM_DIMENSION: {
    roomDimensions: [{ room: "bed1", widthMm: { min: 3000, source: "bedroom at least 3 m wide" } }],
  },
  E_INTENT_GROSS_AREA: gross,
  E_INTENT_UNMEASURED: gross,
  E_INTENT_TOTAL_AREA: { totalAreaM2: { min: 37.8, max: 46.2, source: "about 42 m²" } },
  E_INTENT_ROOM_COUNT: { rooms: 4 },
  E_INTENT_INFEASIBLE: {
    roomsInclude: [
      { concept: "bedroom", count: { min: 3 }, areaM2: { min: 12, source: "12 m²" } },
      { concept: "living-room", count: { min: 1 }, areaM2: { min: 10, source: "10 m²" } },
    ],
    totalAreaM2: { max: 40, source: "at most 40 m²" },
  },
};
const counts = {},
  unmatched = [],
  rejected = [],
  seen = new Set(),
  replay = [];
function inc(k) {
  counts[k] = (counts[k] || 0) + 1;
}
const code = (d) => d.code;
function run(file) {
  const text = read(file, "utf8"),
    lines = text.split("\n");
  let section,
    fixed = false,
    prev;
  for (const t of md.parse(text, {})) {
    if (t.type === "inline" && /^[EW]_[A-Z_0-9]+$/.test(t.content)) {
      section = t.content;
      fixed = false;
    }
    if (t.type === "inline" && t.content === "**Fixed.**") fixed = true;
    if (t.type !== "fence") continue;
    const arch = /^arch(?:\s|$)/.test(t.info);
    if (!arch && (t.info || !/^\s*plan\s+"/.test(t.content))) continue;
    const part = t.content.trim(),
      site = file.startsWith("docs-site/.vitepress/");
    const line = t.map[0] + 1,
      key = file + ":" + line;
    if (site) {
      inc("served fences including repeats");
      if (seen.has(part)) continue;
      inc("additional served bodies");
    }
    seen.add(part);
    const catalog = file === "docs/error-codes.md";
    const isStatic = t.info.includes("static");
    const extra = file.startsWith("docs/adr/") || file === "spec.llm.md";
    inc(
      !arch
        ? "untyped plans"
        : site
          ? "additional served arch"
          : extra
            ? "site dependencies"
            : catalog
              ? "catalog"
              : isStatic
                ? "other static"
                : "live",
    );
    let src = /^\s*plan\s+"/m.test(part) ? part : `plan "Audit" {\n${context[key] || ""}\n${part}\n}`;
    if (key === "docs/whats-new.md:765") src = prev.replace(/}\s*$/, part + "\n}");
    if (key === "docs/language-reference.md:5404") src = src.replaceAll("{ … }", "{}");
    if (key === "docs/edit-one-room.md:88")
      src = read("docs/from-an-image.md", "utf8")
        .split("```arch")[1]
        .split("```")[0]
        .trim()
        .replace(/}$/, part + "\n}");
    if (catalog && section === "E_FURN_FLUSH" && !fixed)
      src = src.replace("furniture wc", "room id=bath at (0,0) size 3000x3000\nfurniture wc");
    if (catalog && section === "E_CALL_DEPTH" && !fixed) src = src.replace(/}$/, "let z = f(0)\n}");
    if (catalog && section === "E_RECURSION" && !fixed) src = src.replace(/}$/, "r(1)\n}");
    if (file.endsWith("/dist/features.md") && part.startsWith("room id=bath")) {
      const plan = read("examples/relational.arch", "utf8");
      if (!plan.includes(part)) throw Error("Missing relation in features illustration");
      src = plan;
    }
    if (catalog && !fixed && surrounds[section]) src = src.replace("{\n", "{\n" + surrounds[section] + "\n");
    prev = src;
    let diagnostics;
    if (catalog && part.startsWith("{")) {
      const j = planFromJson(JSON.parse(part.split("   #")[0]));
      diagnostics = j.diagnostics;
      if (j.source) diagnostics = diagnostics.concat(compile(j.source).diagnostics);
      inc("json examples");
    } else {
      const opts = { world, noCache: true };
      if (part.includes("--overlay headroom")) opts.overlays = ["headroom"];
      const c = compile(src, opts);
      const profile = /# lint --profile ([\w-]+)/.exec(part)?.[1];
      diagnostics = c.diagnostics.concat(lint(src, { world, ...(profile ? { profile } : {}) }));
      if (section === "E_JSON_DERIVED_IN_INSTANCE" && catalog) diagnostics.push(...planToJson(src).diagnostics);
      if (catalog && !fixed) {
        if (briefs[section]) diagnostics.push(...validateIntent(src, briefs[section]).violations);
        if (section === "E_UNKNOWN_PROFILE")
          diagnostics.push(...lint('plan "X" {}', { profile: "uk-residental-advisory" }));
        if (section === "E_RULESET_VALUE")
          diagnostics.push(...lint('plan "X" {}', { ruleset: { doorwayLandingMm: Number.NaN } }));
        const own = diagnostics.filter((d) => d.code === section);
        // Apply one ranked machine suggestion for each occurrence of this heading.
        // Ignore unproven, conflicting or foreign-file edits.
        const suggestions = own.flatMap((d) => (d.file ? [] : rankFixes(d.fixes ?? []).slice(0, 1)));
        const report = applyFixes(src, suggestions);
        if (report.applied.length) {
          inc("machine replay cases");
          const after = compile(report.output, opts).diagnostics.concat(
            lint(report.output, { world, ...(profile ? { profile } : {}) }),
          );
          const remaining = after.filter((d) => d.code === section);
          const fresh = after.filter((d) => d.severity === "error" && !diagnostics.some((x) => x.code === d.code));
          if (remaining.length >= own.length || fresh.length)
            replay.push([key, section, report.output, after.map(code)]);
        }
      }
      if (!catalog && !site && !c.errors.length) {
        const d = describe(src, { world });
        if (process.argv.includes("--details"))
          console.log(
            key,
            lines[line]?.slice(0, 40),
            [d.totals.rooms, d.totals.floor_area_m2, d.totals.net_floor_area_m2, d.totals.doors, d.totals.windows],
            diagnostics.map(code).join(","),
          );
      }
    }
    const errors = diagnostics.filter((d) => d.severity === "error").map(code);
    if (catalog) {
      const raised = diagnostics.some((d) => d.code === section);
      if (fixed) {
        inc("fixed");
        if (raised || errors.length) rejected.push([key, section, diagnostics.map(code)]);
      } else if (!raised) unmatched.push([key, section, diagnostics.map(code)]);
    } else if (errors.length) rejected.push([key, t.info, [...new Set(errors)]]);
  }
}
for (const file of files) run(file);
const root = "docs-site/.vitepress/dist";
for (const file of readdirSync(root).filter((f) => f.endsWith(".md"))) run(root + "/" + file);
for (const file of readdirSync("examples").filter((f) => f.endsWith(".arch"))) {
  inc("gallery");
  const c = compile(read("examples/" + file, "utf8"), { noCache: true, world });
  if (c.errors.length) rejected.push([file, "gallery", c.errors]);
}
console.log(counts);
console.log("Machine replay for inspection:", JSON.stringify(replay));
console.log("Inspect in context:", JSON.stringify(rejected));
console.log(
  "Catalog without heading diagnostic in this harness:",
  unmatched.length,
  unmatched.map((m) => m[1]).join(" "),
);
if (process.argv.includes("--details")) for (const row of unmatched) console.log(JSON.stringify(row));

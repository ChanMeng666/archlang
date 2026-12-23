// Copy this file to your project's root and run node installed_proof.mjs there.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";

// gen:doors workshop
const workshop = `plan "Workshop" {
  units mm
  grid 50
  room id=shop at (0,0) size 4000x3000 label "Workshop"
  walls from rooms exterior 200 partition 100
  window id=light on shop.top width 1200
}`;
// end workshop

// gen:doors deskpad
// There is no `reads` here on purpose: ArchLang then says it cannot tell what this element depends on.
const deskpad = {
  kind: "deskpad",
  keyword: "deskpad",
  idPrefix: () => "deskpad",
  parse(ctx) {
    ctx.eatKeyword("deskpad");
    const id = ctx.parseIdOpt();
    ctx.eatKeyword("at");
    const at = ctx.parsePoint();
    ctx.eatKeyword("wide");
    const wide = ctx.parseExpr();
    ctx.eatKeyword("deep");
    return { kind: "deskpad", id, at, wide, deep: ctx.parseExpr() };
  },
  resolve(node, ctx) {
    const { x, y } = ctx.snapPt(ctx.evalPt(node.at));
    const w = ctx.snap(ctx.evaluate(node.wide));
    const h = ctx.snap(ctx.evaluate(node.deep));
    if (!(w > 0 && h > 0)) {
      ctx.diag({
        severity: "error",
        code: "DESKPAD_SIZE",
        message: `deskpad "${ctx.id}" needs positive dimensions`,
        span: node.span,
      });
    }
    const points = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    return { kind: "deskpad", id: ctx.id, span: node.span, points, w, h };
  },
  transform: (e, t) => ({ ...e, id: t.id, points: e.points.map((p) => t.point(p)) }),
  bounds: (e) => e.points,
  measures: (e) => [e.w, e.h],
  drawCost: () => 1,
  render: (e) => [
    {
      layer: "furniture",
      prim: { t: "polygon", pts: e.points },
      paint: { fill: "none", stroke: "#1565c0", width: 20 },
    },
  ],
};

const statement = "deskpad id=mine at (600,800) wide 1400 deep 700";
const before = workshop.replace("\n}", `\n  ${statement}\n}`);
// end deskpad
export { before as workshopPlan, deskpad };
const edits = {
  none: before,
  wider: before.replace("wide 1400", "wide 1600"),
  window: before.replace("width 1200", "width 1400"),
  removed: before.replace(statement, ""),
};
const invalid = before.replace("wide 1400", "wide 0");

// Millimetres by hand, independent of the plugin. Absence is an empty set of matching elements.
const original = [
  [600, 800],
  [2000, 800],
  [2000, 1500],
  [600, 1500],
];
const wider = [
  [600, 800],
  [2200, 800],
  [2200, 1500],
  [600, 1500],
];
const mine = (r) => r.id === "mine" && r.kind === "deskpad";
const unknown = (r) => mine(r) && r.reason === "reads-undeclared";
const clean = (r) => r.diagnostics?.every((d) => d.severity !== "error");

export function inspect(host) {
  const checks = {};
  // A thrown call fails only the checks that need it. Keep missing evidence distinct from [].
  function check(name, read, matches) {
    try {
      const actual = read();
      const status = matches(actual) ? "proved" : "not proved";
      checks[name] = { status, actual: actual ?? null };
    } catch (error) {
      checks[name] = { status: "failed", error: String(error) };
    }
  }

  const opts = { plugins: [host.registerElement(deskpad)] };
  check(
    "error",
    () => host.compile(invalid, opts).diagnostics,
    (ds) =>
      ds?.some(
        (d) =>
          d.severity === "error" &&
          d.code === "DESKPAD_SIZE" &&
          d.message.includes('"mine"') &&
          invalid.slice(d.span?.start, d.span?.end) === statement.replace("1400", "0"),
      ),
  );
  check(
    "missingDefinition",
    () =>
      host
        .compile(before)
        .diagnostics?.filter((d) => d.severity === "error")
        .map((d) => [d.code, before.slice(d.span?.start, d.span?.end)]),
    (errors) => same(errors, [["E_PARSE", "deskpad"]]),
  );
  check(
    "depends",
    () => {
      const r = host.describe(before, { ...opts, facts: ["depends"] });
      return r.ok === true ? r.depends?.unknown : null;
    },
    (rows) => rows?.some(unknown),
  );
  check(
    "projection",
    () => {
      const withDesk = host.planToJson(before, opts);
      const without = host.planToJson(edits.removed, opts);
      return {
        sameDocument: clean(withDesk) && clean(without) && !!withDesk.json && same(withDesk.json, without.json),
        dropped: withDesk.dropped ?? null,
      };
    },
    (r) =>
      r.sameDocument &&
      r.dropped?.some(
        (d) => d.clause === "extension" && d.text === "deskpad" && d.count === 1 && same(d.ids, ["mine"]),
      ),
  );

  for (const [edit, after] of Object.entries(edits)) {
    const removed = edit === "removed";
    const windowOnly = edit === "window";
    const change = removed ? "removed" : edit === "wider" ? "changed" : null;
    check(
      `${edit}.geometry`,
      () => {
        const r = host.resolvePlan(after, opts);
        return clean(r)
          ? r.ir?.elements
              ?.filter((e) => e.id === "mine" || e.kind === "deskpad")
              .map((e) => (mine(e) ? e.points?.map((p) => [p.x, p.y]) : null))
          : null;
      },
      (desks) =>
        removed
          ? checks["none.geometry"].status === "proved" && same(desks, [])
          : same(desks, [change ? wider : original]),
    );
    check(
      `${edit}.diff`,
      () => {
        const { ok, summary, openings } = host.diffPlans(before, after, opts);
        return { ok, summary, openings };
      },
      (r) =>
        r.ok === true &&
        (windowOnly
          ? r.summary?.length === 1 &&
            r.openings?.some(
              (o) =>
                o.id === "light" &&
                o.kind === "window" &&
                o.change === "resized" &&
                o.widthBeforeMm === 1200 &&
                o.widthAfterMm === 1400,
            )
          : same(r.summary, []) && same(r.openings, [])),
    );

    // One comparison, three questions. In particular, ok does not answer the lock question.
    let report;
    try {
      report = host.impact(before, after, { ...opts, lock: ["mine"] });
    } catch (error) {
      for (const part of ["impact", "unknown", "lock"])
        checks[`${edit}.${part}`] = { status: "failed", error: String(error) };
      continue;
    }
    check(
      `${edit}.impact`,
      () => ({ ok: report?.ok, changed: report?.changed?.map((c) => [c.id, c.kind, c.change]) }),
      (r) =>
        r.ok === true &&
        same(r.changed, windowOnly ? [["light", "window", "resized"]] : change ? [["mine", "deskpad", change]] : []),
    );
    check(
      `${edit}.unknown`,
      () => (report?.ok === true ? report.unknown : null),
      (rows) => rows?.some((r) => unknown(r) && r.side === (removed ? "before" : "after")),
    );
    check(
      `${edit}.lock`,
      () => (report?.ok === true ? report.lock : null),
      (l) =>
        checks["none.geometry"].status === "proved" &&
        checks[`${edit}.geometry`].status === "proved" &&
        l?.checked === true &&
        same(l.locked, ["mine"]) &&
        same(l.refused, []) &&
        l.ok === !change &&
        (change
          ? l.violations?.length === 1 &&
            l.violations.some(
              (v) =>
                mine(v) && v.code === "E_LOCKED_ELEMENT_CHANGED" && v.change === (removed ? "vanished" : "changed"),
            )
          : same(l.violations, [])),
    );
  }
  return checks;
}

export const loadHost = () => import("@chanmeng666/archlang");
export const exitCode = (checks) => (Object.values(checks).every((c) => c.status === "proved") ? 0 : 1);

// The native call also settles the letter case of a Windows path.
const real = realpathSync.native;

// Where the package was found is in the answer even when reading on fails (`null`: not found at all).
export function installation() {
  const found = { resolved: null };
  try {
    return locate(found);
  } catch (error) {
    return { ...found, status: "failed", error: String(error) };
  }
}

function locate(found) {
  found.resolved = fileURLToPath(import.meta.resolve("@chanmeng666/archlang"));
  const resolved = real(found.resolved);
  found.resolved = resolved;
  const modules = join(real(process.cwd()), "node_modules");
  const expected = join(modules, "@chanmeng666", "archlang");
  // Anchor the check before following links. Only the package may link into a local pnpm store.
  const installed = existsSync(expected) ? real(expected) : undefined;
  const own = installed?.startsWith(modules + sep) && real(modules) === modules && resolved.startsWith(installed + sep);
  if (!own) return { resolved, status: "not proved", expected };
  return { resolved, version: JSON.parse(readFileSync(join(installed, "package.json"), "utf8")).version };
}

async function main() {
  let info;
  try {
    info = installation();
    if (info.status) {
      console.log(JSON.stringify(info));
      return 1;
    }
    const checks = inspect(await loadHost());
    console.log(JSON.stringify({ ...info, checks }, null, 2));
    return exitCode(checks);
  } catch (error) {
    console.log(JSON.stringify({ ...info, status: "failed", error: String(error) }));
    return 1;
  }
}

// Keep this file copyable. Like scripts/direct-run.ts, resolve both paths even with --preserve-symlinks-main.
export function isDirectRun(url = import.meta.url) {
  if (!process.argv[1]) return false;
  try {
    return real(fileURLToPath(url)) === real(process.argv[1]);
  } catch {
    return false;
  }
}

if (isDirectRun()) process.exitCode = await main();

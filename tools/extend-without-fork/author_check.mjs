// Copy beside installed_proof.mjs. Supply trusted definitions by ordinary local import.
import { isDeepStrictEqual as same } from "node:util";
import { deskpad, installation, isDirectRun, loadHost } from "./installed_proof.mjs";

// The tree diamond with a written id, a radius expression and a refusal.
const tree = {
  kind: "tree",
  keyword: "tree",
  idPrefix: () => "tree",
  parse(c) {
    c.eatKeyword("tree");
    const id = c.parseIdOpt();
    const at = c.parsePoint();
    c.eatKeyword("r");
    return { kind: "tree", id, at, r: c.parseExpr() };
  },
  reads: (n) => ({ exprs: [n.at.x, n.at.y, n.r] }),
  resolve(n, c) {
    const at = c.snapPt(c.evalPt(n.at));
    const r = c.snap(c.evaluate(n.r));
    if (r <= 0) c.diag({ severity: "error", code: "TREE_SIZE", message: "Use a positive radius", span: n.span });
    return { kind: "tree", id: c.id, span: n.span, at, r };
  },
  transform: (e, t) => ({ ...e, id: t.id, at: t.point(e.at) }),
  bounds: ({ at: { x, y }, r }) => [
    { x: x - r, y: y - r },
    { x: x + r, y: y + r },
  ],
  measures: (e) => [e.r],
  drawCost: () => 1,
  render({ at: { x, y }, r }) {
    const pts = [
      { x, y: y - r },
      { x: x + r, y },
      { x, y: y + r },
      { x: x - r, y },
    ];
    return [
      { layer: "furniture", prim: { t: "polygon", pts }, paint: { fill: "#2e7d32", stroke: "#1b5e20", width: 10 } },
    ];
  },
};

const plan = (body) => `plan "Probe" { units mm ${body} }`;
const desk = (w) => plan(`deskpad id=mine at (600,800) wide ${w} deep 700`);
const grove = (r) => plan(`let P = ${r} tree id=tree_1 (1000,1000) r P`);
const record = { host: "1.74.1", licence: "MIT", uninstall: "omit definition: E_PARSE, remove statement: compiles" };

export const samples = [
  {
    ...record,
    element: deskpad,
    version: "example-1",
    id: "mine",
    success: desk(1400),
    refusal: desk(0),
    error: "DESKPAD_SIZE",
    plain: plan(""),
    points: "600,800 2000,800 2000,1500 600,1500",
    edit: desk(1600),
    moved: "600,800 2200,800 2200,1500 600,1500",
    placed: plan(
      "component bay() { deskpad id=mine at (0,0) wide 1400 deep 700 } place bay() as a at (3000,1200) rotate 90",
    ),
    turned: "3000,1200 3000,2600 2300,2600 2300,1200",
  },
  {
    ...record,
    element: tree,
    version: "example-1",
    id: "tree_1",
    success: grove(400),
    refusal: grove(0),
    error: "TREE_SIZE",
    plain: plan("let P = 400"),
    points: "1000,600 1400,1000 1000,1400 600,1000",
    edit: grove(500),
    moved: "1000,500 1500,1000 1000,1500 500,1000",
    param: "P",
    placed: plan("component grove() { tree (1000,500) r 300 } place grove() as a at (20000,0) mirror x"),
    turned: "19000,200 19300,500 19000,800 18700,500",
  },
];

const errors = (r) => r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
const list = (v) => (Array.isArray(v) ? v : [v]);
const at = (p) => `${p.x},${p.y}`;

// Mirror the writers' rounding, a half going away from zero, without importing compiler internals.
const rounded = (v, places) => (Math.sign(v) * Math.round(Math.abs(v) * places)) / places;
// DXF flips Y before printing it. edges() flips the printed value back.
function exportVertices(points) {
  // These counts come from the author's local expectations, never from the plugin's output.
  const svg = new Array(points.length);
  const dxf = [];
  for (let i = 0; i < svg.length; i++) {
    const vertices = points[i].split(" ");
    const mark = new Array(vertices.length);
    let first;
    let previous;
    for (let j = 0; j < mark.length; j++) {
      const [x, y] = vertices[j].split(",");
      mark[j] = `${rounded(x, 100)},${rounded(y, 100)}`;
      const point = `${rounded(x, 1e4)},${rounded(y, 1e4)}`;
      if (previous) dxf.push(previous + ">" + point);
      else first = point;
      previous = point;
    }
    if (mark.length !== 2) dxf.push(previous + ">" + first);
    svg[i] = mark.join(" ");
  }
  return { svg, dxf };
}

// Missing public evidence is different from an observed mismatch or a hook that threw.
class Unobserved extends Error {}

function unmeasured(what, measure) {
  const reason = "unmeasured " + what;
  if (measure) throw new Unobserved(reason);
  return reason;
}

// Everything the element drew, read from annotate's element tags. A furniture polygon is measured,
// and a furniture line where the sample's `points` is a list (`lines`). Anything else is listed by
// layer and shape, so the row cannot pass without it.
// Derived walls and elements draw under other tags, beyond these measurements.
const drawn = (nodes, element, lines, measure) => [
  ...["yieldsWalls", "yieldsElements"]
    .filter((k) => typeof element[k] === "function")
    .map((k) => unmeasured(k, measure)),
  ...nodes.map((n) => {
    if (n.layer === "furniture" && n.prim.t === "polygon") return n.prim.pts.map(at).join(" ");
    if (n.layer === "furniture" && n.prim.t === "line" && lines) return `${at(n.prim.a)} ${at(n.prim.b)}`;
    return unmeasured(`${n.layer} ${n.prim.t}`, measure);
  }),
];

// The shape of one SVG polygon or line, as the samples write it.
const shape = (tag) =>
  / points="([^"]+)"/.exec(tag)?.[1] ??
  / x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/
    .exec(tag)
    ?.slice(1)
    .join(",")
    .replace(/^([^,]+,[^,]+),/, "$1 ");
const marks = (svg) => svg.match(/<(?:polygon|line) [^>]*>/g) ?? [];
// The annotated SVG names each mark's element. The plain one must hold the same mark, as often:
// another element can draw the same outline.
function inSvg(plainSvg, taggedSvg, wanted, id, kind) {
  const bare = (tag) => tag.replace(/ data-[a-z-]+="[^"]*"/g, "");
  const count = (tags, tag) => tags.filter((t) => t === tag).length;
  const [plain, tagged] = [marks(plainSvg), marks(taggedSvg)];
  const own = tagged.find(
    (t) => shape(t) === wanted && t.includes(` data-arch-id="${id}"`) && t.includes(` data-arch-kind="${kind}"`),
  );
  if (!own) return plain.some((t) => shape(t) === wanted) ? "drawn by another element" : "missing outline";
  return count(plain, bare(own)) < count(tagged.map(bare), bare(own)) ? "missing outline" : wanted;
}

// These plans export one A-FURN LINE per edge, and one per line. DXF y is up.
function edges(dxf) {
  const entities = dxf.replaceAll("\r", "").split("\nENTITIES\n")[1].split("\n0\nENDSEC")[0];
  return entities
    .split(/(?:^|\n)0\nLINE\n/)
    .slice(1)
    .flatMap((line) => {
      const fields = line.split("\n");
      const codes = new Map();
      for (let i = 0; i < fields.length && fields[i] !== "0"; i += 2) codes.set(fields[i], fields[i + 1]);
      return codes.get("8") === "A-FURN"
        ? [`${codes.get("10")},${-codes.get("20")}>${codes.get("11")},${-codes.get("21")}`]
        : [];
    });
}

// Compare inputs before byKeyword loses shadowed definitions. Only an explicit,
// same-kind replacement of the named definition is intentional here.
function registration(host, plugins, element, replaces) {
  const seen = new Set(host.createRegistry().order);
  const registry = host.createRegistry(plugins);
  if (!plugins.includes(element)) return ["definition missing"];
  const conflicts = [];
  let replaced = false;
  for (const def of plugins) {
    host.registerElement(def);
    if (seen.has(def)) continue;
    for (const prior of seen) {
      if (prior.keyword !== def.keyword && prior.kind !== def.kind) continue;
      if (
        def === element &&
        prior === replaces &&
        prior.kind === def.kind &&
        prior.keyword === def.keyword &&
        registry.byKeyword.get(def.keyword) === def
      ) {
        replaced = true;
        continue;
      }
      conflicts.push(
        `${def.keyword}: ${prior.kind} vs ${def.kind}, selected ${registry.byKeyword.get(def.keyword)?.kind}`,
      );
    }
    seen.add(def);
  }
  if (replaces && !replaced) conflicts.push("replacement mismatch");
  return conflicts;
}

function recorder(host, rows) {
  return function probe(check, api, declared, expected, read, skip, matches = same) {
    const missing = api.split(" ").filter((k) => typeof host[k] !== "function");
    const row = { check, api, available: !missing.length, declared, expected };
    rows.push(row);
    if (missing.length) return Object.assign(row, { status: "not supported", reason: "missing " + missing.join(", ") });
    if (skip) return Object.assign(row, { status: "not run", reason: skip });
    try {
      row.actual = read() ?? null;
      row.status = matches(row.actual, expected) ? "verified" : "failed";
    } catch (e) {
      row.status = e instanceof Unobserved ? "not supported" : "failed";
      row.reason = e instanceof Unobserved ? e.message : String(e);
    }
    return row;
  };
}

// Extrema of a known polygon and its lines. A conservative declaration may be larger.
function extent(points) {
  if (!points.length) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

function covers(box, wanted) {
  return (
    !!box &&
    !!wanted &&
    box.left <= wanted.left &&
    box.top <= wanted.top &&
    box.right >= wanted.right &&
    box.bottom >= wanted.bottom
  );
}

export function check(host, sample, { measure = false } = {}) {
  const { element, id, success, refusal, points, edit, moved, placed, turned, plain, changedParam, refusedText } =
    sample;
  const param = changedParam ? [...new Set([...list(sample.param ?? []), changedParam])] : sample.param;
  const expectUnnamedLock = measure && sample.expectUnnamedLock === true;
  const opts = { plugins: sample.plugins ?? [element] };
  // Tags change the SVG, so only the drawing rows compile with them. SVG and DXF read the plain result.
  const tagged = { ...opts, annotate: true };
  const rows = [];
  const probe = recorder(host, rows);
  const hook = (name) => typeof element[name] === "function";
  const target = (e) => e.id === id && e.kind === element.kind;
  const register = () => registration(host, opts.plugins, element, sample.replaces);
  const mode = sample.replaces ? "replacement" : "registration";
  // A deliberate replacement of a built-in: without the plugin, the built-in reads the statement again.
  const builtin = sample.replaces && host.createRegistry?.().order.includes(sample.replaces);
  const several = Array.isArray(points);
  const reg = probe(mode, "registerElement createRegistry", true, [], register);
  const blocked = reg.status !== "verified" && "registration not verified";
  let result;
  function compile() {
    result = host.compile(success, opts);
    return errors(result);
  }
  let resolved;
  function identity() {
    resolved = host.resolvePlan(success, opts);
    const e = resolved.ir?.elements.find(target);
    return e && [e.kind, e.id];
  }
  let unsupportedOutline;
  function drawing(name, source, declared, expected, skip, objectId) {
    let own;
    let instance;
    function outline() {
      const r = host.compile(source, tagged);
      const codes = errors(r);
      if (codes.length) return codes;
      if (!r.scene?.nodes) throw new Unobserved("no annotated scene");
      own = r.scene.nodes.filter((n) => n.elementKind === element.kind);
      if (measure && (!own.length || own.some((n) => !n.elementId)))
        throw new Unobserved("no tagged marks for " + element.kind);
      return drawn(own, element, several, measure);
    }
    const missing = !expected || !list(expected).length;
    const row = probe(name, "compile", declared, list(expected), outline, skip || (missing && "no expected vertices"));
    if (!measure) return row.status === "verified" ? row.actual : undefined;
    if (name === "draw" && row.status === "not supported") unsupportedOutline = row.reason;

    // Only the exact marks compared with the author's vertices, on one storey.
    // Both hooks see the resolved object in the frame of this particular drawing.
    const prefix = name === "draw" ? "" : name + " ";
    const stop = row.status !== "verified" && "outline not verified";
    const subject = probe(
      prefix + "object",
      "resolvePlan",
      !!objectId,
      objectId ?? null,
      () => {
        const plan = source === success ? resolved : host.resolvePlan(source, opts);
        if (plan?.levels?.length !== 0 || !plan.ir) throw new Unobserved("need one flat plan");
        if (!objectId) throw new Unobserved("no expected symbol id");
        const other = own.find((n) => n.elementId !== objectId);
        if (other) return other.elementId;
        instance = plan.ir.elements.find((el) => el.kind === element.kind && el.id === objectId);
        return instance?.id;
      },
      stop,
    );
    const unavailable = subject.status !== "verified" && "no verified symbol";
    const pts = unavailable ? [] : own.flatMap(({ prim }) => (prim.t === "polygon" ? prim.pts : [prim.a, prim.b]));
    probe(
      prefix + "bounds",
      "resolvePlan",
      hook("bounds"),
      extent(pts),
      () => extent(element.bounds(instance)),
      unavailable,
      covers,
    );
    probe(
      prefix + "drawCost",
      "resolvePlan",
      hook("drawCost"),
      unavailable ? null : own.length,
      () => {
        if (!hook("drawCost")) throw new Unobserved("no declared drawCost");
        return element.drawCost(instance);
      },
      unavailable,
      (cost, minimum) => Number.isFinite(cost) && cost >= minimum,
    );
    return unavailable ? undefined : row.actual;
  }
  function dependencies(source) {
    const { ok, depends } = host.describe(source, { ...opts, facts: ["depends"] });
    const row = depends?.elements?.find(target);
    if (row?.omitted) throw new Unobserved("dependency lists omitted (" + row.omitted + ") for " + id);
    const facts = ok && (depends?.unknown?.find(target)?.reason ?? row?.params);
    if (!facts) throw new Unobserved("no dependency facts for " + id);
    return facts;
  }
  // A missing baseline lock must not hide the edited plan's explanation.
  const compare = (after) => host.impact(success, after, { ...opts, lock: [id] });
  let edited;
  const editReport = () => (edited ??= compare(edit));
  function lockOn(after) {
    const { ok, lock } = after === edit ? editReport() : compare(after);
    if (!ok || !lock?.checked) throw new Unobserved("no checked lock for " + id);
    if (expectUnnamedLock) {
      // E_LOCK_UNNAMED also covers an absent id. Require this object's spans on both sides.
      const [refusal] = lock.refused;
      if (
        lock.ok !== false ||
        !same(lock.locked, [id]) ||
        lock.violations.length ||
        lock.refused.length !== 1 ||
        refusal.id !== id ||
        !Array.isArray(refusal.before?.span) ||
        !Array.isArray(refusal.after?.span)
      )
        return lock;
      return [refusal.code];
    }
    if (!same(lock.locked, [id]) || lock.refused.length || lock.ok !== (after === success))
      return lock?.refused?.length ? lock.refused.map((r) => r.code) : lock;
    return lock.violations.map((v) => (target(v) && !["appeared", "vanished"].includes(v.change) ? v.code : v));
  }
  function projection() {
    const a = host.planToJson(success, opts);
    const b = host.planToJson(plain, opts);
    if (!a.json || !b.json || errors(a).length || errors(b).length) return "invalid projection";
    const listed = () => Object.values(a.json).some((rows) => Array.isArray(rows) && rows.some((e) => e?.id === id));
    if (builtin) return [listed() ? "in the document" : "missing", id];
    const loss = a.dropped?.find((d) => d.clause === "extension" && d.text === element.keyword && d.ids?.includes(id));
    return [same(a.json, b.json) ? "same document" : "different", loss ? id : "unreported"];
  }
  const noPoints = (!points || !list(points).length) && "no expected vertices";
  const vertices = exportVertices(noPoints ? [] : list(points));
  function svg() {
    const tags = host.compile(success, tagged).svg;
    const found = vertices.svg.map((p) => inSvg(result.svg, tags, p, id, element.kind));
    return several ? found : found[0];
  }
  const dxf = () => edges(host.toDxf(result.scene));
  const lint = () => host.lint(success, opts).map((d) => d.code);
  function without() {
    if (builtin)
      return host.createRegistry().byKeyword.get(element.keyword) === sample.replaces ? "built-in" : "not restored";
    // An unknown word can raise more than its E_PARSE: `marker (0,0)` also reads as an unknown component.
    const codes = errors(host.compile(success));
    return codes.includes("E_PARSE") ? ["E_PARSE"] : codes;
  }
  const omit = () => [without(), errors(host.compile(plain))];
  // One mistake can be reported once per dimension. What counts is that nothing else is.
  let rejected;
  const reject = () => {
    rejected = host.compile(refusal, opts);
    return [...new Set(errors(rejected))];
  };
  const compiled = probe("compile", "compile", !!success, [], compile, blocked);
  const stop = compiled.status !== "verified" && "success plan did not compile";
  probe("parse", "resolvePlan", hook("parse"), [element.kind, id], identity, stop);
  const refusalRow = probe(
    "refusal",
    "compile",
    !!refusal,
    [sample.error],
    reject,
    blocked || (!refusal && "no refusal"),
  );
  if (measure) {
    // Diagnostic spans index JS strings (UTF-16). Compare both ends, including after non-ASCII text.
    const start = refusal?.indexOf(refusedText);
    const unique = refusedText && start >= 0 && start === refusal.lastIndexOf(refusedText);
    const location = () =>
      rejected.diagnostics
        .filter((d) => d.severity === "error")
        .map(({ span }) => {
          if (!span) throw new Unobserved("no diagnostic span");
          return [span.start, span.end, refusal.slice(span.start, span.end)];
        });
    probe(
      "location",
      "compile",
      !!refusedText,
      unique ? [start, start + refusedText.length, refusedText] : null,
      location,
      (refusalRow.status !== "verified" && "refusal not verified") || (!unique && "need unique refusedText"),
      (actual, expected) => actual.length > 0 && actual.every((span) => same(span, expected)),
    );
  }
  probe("lint", "lint", true, sample.lint ?? [], lint, stop);
  const draw = drawing("draw", success, hook("render"), points, stop, id);
  // A placement that leaves the outline where it was cannot show that transform ran.
  const placement =
    blocked ||
    (!placed && "no placement") ||
    (same(list(turned), list(points)) && "placement does not move the outline");
  drawing("transform", placed, hook("transform"), turned, placement, sample.placedId);
  // Only an explicit null with no edit expectations opts out of the edit checks.
  if (!measure || edit !== null || param || moved || expectUnnamedLock) checkEdit();
  function checkEdit() {
    const change = drawing("edit", edit, !!edit, moved, blocked || (!edit && "no edit"), id);
    const noChange = (!draw || !change || same(draw, change)) && "no verified geometry change";
    const noParam = noChange || (!param && hook("reads") && "no parameter edit");
    function reads(step, source) {
      const row = probe(
        step,
        "describe",
        hook("reads"),
        param ? [...list(param)].sort() : builtin && !hook("reads") ? [] : "reads-undeclared",
        () => dependencies(source),
        noParam,
      );
      if (row.actual === "reads-undeclared" || row.actual === "no-statement") {
        row.status = "not supported";
        row.reason = row.actual;
      }
    }
    reads("reads", success);
    if (changedParam) reads("reads after edit", edit);
    const lock = () => [success, edit].map(lockOn);
    if (expectUnnamedLock)
      probe("lock refusal", "impact", !!id, [["E_LOCK_UNNAMED"], ["E_LOCK_UNNAMED"]], lock, noChange);
    else probe("lock", "impact", !!id, [[], ["E_LOCKED_ELEMENT_CHANGED"]], lock, noChange);
    if (changedParam) {
      // Even a valid, incomplete reads() can leave the lock working and the edit unexplained.
      probe(
        "explanation",
        "impact",
        hook("reads"),
        { root: "let", why: [["param", changedParam]] },
        () => {
          const report = editReport();
          const change = report?.ok && report.changed?.find(target);
          if (!change?.root || !Array.isArray(change.why)) throw new Unobserved("no impact explanation for " + id);
          return { root: change.root, why: change.why.map((s) => [s.via, s.name]) };
        },
        noChange,
      );
    }
  }
  const noOutline = stop || noPoints || unsupportedOutline;
  probe("SVG", "compile", !!points, several ? vertices.svg : (vertices.svg[0] ?? null), svg, noOutline);
  probe("DXF", "toDxf", !!points, vertices.dxf, dxf, noOutline);
  const noTwin = stop || (!plain && "no plain twin");
  probe(
    "projection loss",
    "planToJson",
    !!plain,
    [builtin ? "in the document" : "same document", id],
    projection,
    noTwin,
  );
  probe("omit plugin", "compile", !!plain, [builtin ? "built-in" : ["E_PARSE"], []], omit, noTwin);
  return rows;
}

export function styles(host) {
  const rows = [];
  const probe = recorder(host, rows);
  const wall = "wall exterior thickness 200";
  const line = "{ (0,0) (4000,0) }";
  probe("theme", "registerTheme compile", true, [[], false, true], () => {
    const source = plan(`theme neon {} ${wall} ${line}`);
    const theme = host.registerTheme("neon", { bg: "#00ff88" });
    const r = host.compile(source, { themes: [theme] });
    return [errors(r), host.compile(source).svg.includes("#00ff88"), r.svg.includes("#00ff88")];
  });
  let calls = 0;
  const fill = probe("fill", "registerHatch compile", true, [[], true, true], () => {
    const hatch = host.registerHatch("weave", {
      natural: 0,
      dxfPattern: "ANSI31",
      build(id) {
        calls++;
        return `<pattern id="${id}" width="8" height="8"><path stroke="#abcdef" d="M0 0L8 8"/></pattern>`;
      },
    });
    const r = host.compile(plan(`${wall} material weave ${line}`), { hatches: [hatch] });
    return [r.diagnostics.map((d) => d.code), calls > 0, r.svg.includes("#abcdef")];
  });
  if (!calls && fill.actual?.[0].includes("W_UNKNOWN_MATERIAL")) fill.status = "not supported";
  return rows;
}

export function report(host, info, examples = samples) {
  const pairs = examples.map(({ element, version, host, licence, uninstall, success, refusal }) => ({
    kind: element.kind,
    keyword: element.keyword,
    hooks: Object.keys(element).filter((k) => typeof element[k] === "function"),
    version,
    host,
    hostMatches: host === info.version,
    licence,
    uninstall,
    success,
    refusal,
  }));
  const rows = examples.flatMap((s, i) => check(host, s).map((row) => ({ sample: pairs[i].kind, ...row })));
  rows.push(...styles(host).map((row) => ({ sample: "wall", ...row })));
  return { ...info, pairs, rows };
}

export function table({ resolved, version, pairs, rows }) {
  return [
    `@chanmeng666/archlang ${version}  ${resolved}`,
    ...pairs.map((p) => "Author record " + JSON.stringify(p)),
    "sample | check | API | available | declared | status | expected | observed or reason",
    ...rows.map((r) =>
      [
        r.sample,
        r.check,
        r.api,
        r.available,
        r.declared,
        r.status,
        JSON.stringify(r.expected),
        r.reason ?? JSON.stringify(r.actual),
      ].join(" | "),
    ),
  ].join("\n");
}

if (isDirectRun(import.meta.url)) {
  try {
    const info = installation();
    if (!info.version) throw new Error("Installed version not proved: " + JSON.stringify(info));
    const data = report(await loadHost(), info);
    console.log(process.argv.includes("--json") ? JSON.stringify(data, null, 2) : table(data));
    process.exitCode =
      data.pairs.every((p) => p.hostMatches) && data.rows.every((r) => r.status === "verified") ? 0 : 1;
  } catch (e) {
    console.error(String(e));
    process.exitCode = 2;
  }
}

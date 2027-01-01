// A host-side example. Run with node --import tsx tools/cross-storey/review.mjs after npm run build.
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import { coreTools, writeReceipt } from "../../packages/web-component/examples/streamdown/src/agreement.ts";
import { fenced, Handoff } from "../../packages/web-component/examples/streamdown/src/continue-from.ts";
import { coreReader, recheck, seal, select } from "../../packages/web-component/examples/streamdown/src/recheck.ts";
import { isDirectRun } from "../../scripts/direct-run.ts";
import { IMPACT_RULES, PLAN_SKIPS } from "../editor-host/changes.mjs";
import { digest, installedVersion } from "../editor-host/handoff.mjs";
import { runRevision } from "../editor-host/host.mjs";
import { folderStore } from "../editor-host/shared-set.mjs";

// The browser reader needs Web Crypto on Node 18 too.
if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });

export const parent = readFileSync(new URL("parent.arch", import.meta.url), "utf8");
const west = {
  id: "west-clear",
  name: "West",
  words: "Keep West at least 4320 mm clear and keep its hard minimum in the plan.",
  source: "Client brief, item 1",
  reason: "Space between the finished wall faces",
  measure: { room: "west", label: "West", storey: 1, basis: "shorter-clear-span", minMm: 4320, written: true },
};
const brief = {
  confirmed: [
    west.words,
    "Lock the ground floor shell.",
    "Keep the 900 mm door on mid centred at y = 4000 mm.",
    "Retain both station desks upstairs, first.desk and second.desk.",
  ],
  open: [],
};

// Per inspection. Reserve the inventory in full before looking up either id. Finding one
// near the front of a partial list proves nothing about the rest of that storey.
const inventoryBudget = 64;
const met = { status: "satisfied" };
const failed = (reason) => ({ status: "violated", reason });
const missing = (reason, next) => ({ status: "unverified", reason, next });
const retry = (why) => missing(why, "Run the full comparison again on both storeys.");
const clipped = (s) => (s?.length > 96 ? `${s.slice(0, 95)}…` : s);
const covered = (part, level) =>
  part?.status === "compared" && part.before?.includes(level) && part.after?.includes(level);
const bothStoreys = (part) => covered(part, 1) && covered(part, 2);

// The receipt separates the number measured from what the plan still promises in writing.
function roomRows(checked, change) {
  const goal = checked.goal?.[0];
  const condition = checked.fresh?.conditions[0];
  const target = { level: 1, id: "west", source: west.source, minimumMm: west.measure.minMm };
  return [
    {
      ...target,
      clause: west.id,
      fields: "goal.mm",
      basis: west.measure.basis,
      measured: goal?.mm ?? null,
      ...(goal?.status === "met"
        ? met
        : goal?.status === "unmet"
          ? failed("below minimum")
          : missing(clipped(goal?.why) ?? "no reading", "Check West's id, label and enclosing walls, then remeasure.")),
    },
    {
      ...target,
      clause: "written-minimum",
      fields: "conditions.inPlan",
      basis: "hard keep min clear",
      measured: condition?.inPlan ?? null,
      writes: clipped(condition?.writes),
      ...(!covered(change?.coverage?.keeps, 1)
        ? retry(change?.coverage?.keeps?.reason ?? "keeps not compared")
        : condition?.inPlan === "held"
          ? met
          : ["weaker", "missing"].includes(condition?.inPlan)
            ? failed(condition.inPlan)
            : retry("written minimum not checked")),
    },
  ];
}

const retryInventory = () => missing("inventory budget", "Compare the complete inventory by hand before accepting.");

function groundRows(change, ground) {
  const lock = change?.lock;
  const violation = lock?.violations.find((v) => v.id === "shell");
  const refusal = lock?.refused.find((v) => v.id === "shell");
  const cut = ground?.ir?.elements.length > inventoryBudget || ground?.ir?.walls.length > inventoryBudget;
  const read = !cut && covered(change?.coverage?.elements, 1) && ground?.level === 1;
  const wall = read && ground.ir.walls.find((w) => w.id === "shell");
  const door = read && ground.ir.elements.find((e) => e.id === "link" && e.kind === "door");
  const vertical = door?.host && door.host.a.x === door.host.b.x;
  const gap = cut ? retryInventory() : retry(change?.coverage?.elements?.reason ?? "ground floor not compared");
  function shellLock() {
    if (!read) return gap;
    if (!lock?.checked || !lock.locked.includes("shell")) return retry("lock not checked");
    if (refusal) return missing(refusal.code, "Check the written id on both walls.");
    if (violation) return failed(violation.code);
    return lock.ok && wall ? met : retry("no lock verdict");
  }
  return [
    {
      clause: "shell-lock",
      level: 1,
      id: "shell",
      source: "Client brief, item 2",
      span: wall?.span ?? null,
      fields: "impact.lock, wall.material",
      basis: "explicit lock on the lowest storey",
      measured: wall?.material ?? null,
      change: clipped(violation?.detail),
      ...shellLock(),
    },
    {
      clause: "door-opening",
      level: 1,
      id: "link",
      source: "Client brief, item 3",
      span: door?.span ?? null,
      fields: "door.host.wallId, door.at, door.width",
      basis: "opening centre and jambs in plan mm",
      expected: { host: "mid", y: 4000, width: 900 },
      measured: door
        ? {
            host: clipped(door.host?.wallId),
            x: door.at.x,
            y: door.at.y,
            width: door.width,
            jambs: vertical ? [door.at.y - door.width / 2, door.at.y + door.width / 2] : null,
          }
        : null,
      ...(!read
        ? gap
        : !door
          ? failed("missing door")
          : door.host?.wallId === "mid" && vertical && door.width === 900 && door.at.y === 4000
            ? met
            : failed("opening changed")),
    },
  ];
}

// A room that only gains or loses net area has no row in `changed`. It stands in `net_areas`.
const countOf = (storey) => (storey?.changed.length ?? 0) + (storey?.net_areas?.length ?? 0);

// A comparison with no changed row can have read everything or nothing. Never inspect the
// upper inventory on the strength of the lowest storey's rows (including a passing lock).
function desks(change, facts) {
  const part = change?.coverage?.other_storeys;
  const read =
    covered(part, 2) && !part.not_read?.some((field) => field === "furniture" || field.startsWith("furniture."));
  const upper = read && facts?.levels?.find((s) => s.level === 2);
  const inventory = upper?.furniture;
  const origins = upper?.provenance?.elements;
  return ["first", "second"].map((instance) => {
    const id = `${instance}.desk`;
    const target = {
      clause: id,
      level: 2,
      instance,
      id,
      source: "Client brief, item 4",
      fields: "other_storeys, furniture.id, instance, component, category, provenance.file",
      basis: "one desk from station per placement",
      notComparedWithParent: ["component definition", "source file"],
    };
    if (!inventory) return { ...target, measured: null, ...retry(part?.reason ?? "upper furniture not read") };
    if (inventory.length > inventoryBudget || origins?.length > inventoryBudget)
      return { ...target, measured: null, ...retryInventory() };
    const piece = inventory.find((p) => p.id === id);
    if (!piece) return { ...target, measured: null, ...failed("missing original") };
    const origin = origins?.find((e) => e.id === id && e.kind === "furniture");
    if (!origin || origin.omitted || origin.how === "unknown")
      return { ...target, measured: null, ...retry(origin?.omitted ?? "origin not read") };
    const measured = {
      instance: clipped(piece.instance),
      component: clipped(piece.component),
      category: clipped(piece.category),
      file: clipped(origin.file) ?? "entry",
    };
    const same = piece.instance === instance && piece.component === "station" && piece.category === "desk";
    return { ...target, measured, ...(same ? met : failed("replacement")) };
  });
}

function firstSkip(coverage) {
  for (const family of coverage?.families ?? []) {
    const cut = family.skipped?.find((s) => !PLAN_SKIPS.includes(s.reason));
    if (cut) return cut;
  }
}

// Use the editor's runRevision with the actual import world. diagnosticList compiles bare
// source, so for files with imports we use its plan-skip list and the receipt's comparison.
function diagnostics(record, coverage) {
  const { state, toHandle } = record.verdict;
  const cut = firstSkip(coverage);
  return {
    state,
    count: toHandle.length,
    findings: toHandle.slice(0, 8).map(({ stage, code, severity, level }) => ({ stage, code, severity, level })),
    complete: record.check.ran && Boolean(coverage) && !cut,
    ...(!record.check.ran || !coverage
      ? missing(record.check.reason ?? "no coverage", "Resolve any compile errors and run lint with coverage.")
      : cut
        ? retry(cut.reason)
        : {}),
  };
}

function clauseRows(checked, change, ground, facts) {
  return [...roomRows(checked, change), ...groundRows(change, ground), ...desks(change, facts)];
}

async function assess(pins, presented, { version, rules, compare, check }, receipt) {
  if (typeof pins.commission.parent?.source !== "string") {
    const gap = missing("original not read", "Reopen the original plan and its imports.");
    return {
      result: {
        original: "missing",
        version: gap,
        agreement: "stop",
        qualified: false,
        preview: { ground: null, upper: null, newFindings: null },
        rows: clauseRows({}).map((row) => ({ ...row, ...gap })),
      },
      receipt: receipt === undefined ? "none" : { stale: ["not compared"] },
    };
  }
  const { source, revision } = presented;
  const parsed = !core.parse(source).diagnostics.some((d) => d.severity === "error");
  // Share the compiler's answers within one reading only. The reader opens a fresh world
  // for the delivery, even when the text of the entry point has not changed.
  let compiled, lint, change, facts, world;
  const reader = coreReader(
    {
      ...core,
      compile(s, opts) {
        const drawing = core.compile(s, opts);
        if (s === source) compiled = drawing;
        return drawing;
      },
      lint(s, opts) {
        const findings = core.lintWithCoverage(s, opts);
        if (s === source) lint = findings;
        return findings.diagnostics;
      },
      describe(s, opts) {
        const summary = core.describe(s, { ...opts, facts: ["provenance"] });
        if (s === source) {
          facts = summary;
          world = opts.world;
        }
        return summary;
      },
      impact(a, b, opts) {
        change = compare(a, b, { ...opts, lock: ["shell"] });
        return change;
      },
    },
    version,
  );
  const open = check ? reader : () => ({ tools: { name: coreTools(core, version).name } });
  const checked = await recheck({ ...pins, presented, open, rules, receipt });
  const record = runRevision(revision, source, {
    compile: () => compiled ?? core.compile(source, { world: core.makeVirtualWorld(presented.imports ?? {}) }),
    lint: lint ? () => lint.diagnostics : null,
  });
  const ground = change?.ok && world && core.resolvePlan(source, { world }).levels[0];
  const rows = clauseRows(checked, change, ground, facts);
  const findings = diagnostics(record, lint?.coverage);
  const matches = checked.selection === "matches" && revision === pins.revision;
  const current = checked.original === "intact" && !checked.pins.length && checked.inputs === "as-declared";
  const versionCheck =
    !Number.isSafeInteger(revision) || revision < 1
      ? missing("no delivery revision", "Reopen the file with its recorded revision.")
      : !matches
        ? failed(revision !== pins.revision ? "revision" : "source or imports")
        : !current
          ? missing("unconfirmed inputs, tool or rules", "Recheck the sealed request with its files and tool.")
          : met;
  const coverage = change?.ok ? change.coverage : undefined;
  const comparison = checked.fresh?.comparison;
  // The agreement adds broken keeps to the new diagnostics. Neither can stand in for the other.
  const newFindings =
    bothStoreys(coverage?.diagnostics) && bothStoreys(coverage?.keeps) ? (comparison?.added?.length ?? null) : null;
  const qualified =
    parsed &&
    current &&
    matches &&
    checked.next === "continue" &&
    findings.complete &&
    newFindings !== null &&
    rows.every((r) => r.status === "satisfied");
  return {
    fresh: current ? checked.fresh : undefined,
    result: {
      revision: Number.isSafeInteger(revision) ? revision : null,
      sourceHash: checked.presented.sourceHash,
      importsHash: digest(checked.presented.imports),
      version: versionCheck,
      original:
        checked.original === "intact" ? "intact" : { rewritten: checked.original.rewritten.slice(0, 4).map(clipped) },
      selection:
        typeof checked.selection === "string"
          ? checked.selection
          : { differs: checked.selection.differs.slice(0, 4).map(clipped) },
      pins: checked.pins,
      inputs:
        typeof checked.inputs === "string"
          ? checked.inputs
          : {
              differ: checked.inputs.differ.slice(0, 4).map(clipped),
              notRead: checked.inputs.notRead.slice(0, 4).map(clipped),
            },
      parsed,
      diagnostics: findings,
      agreement: checked.next,
      reasons: checked.reasons.slice(0, 4).map(clipped),
      preview: {
        ground: covered(coverage?.elements, 1) ? countOf(change) : null,
        upper: covered(coverage?.other_storeys, 2) ? countOf(change.other_storeys?.find((s) => s.level === 2)) : null,
        newFindings,
        gaps: comparison?.gaps?.slice(0, 4).map(clipped),
      },
      rows,
      qualified,
    },
    receipt: checked.receipt,
  };
}

// Host operation, performed when a person chooses. Only the files and revision come from the
// selected draft. No later report, file or save acknowledgement can change the choice or brief.
export async function choose(draft, version = installedVersion()) {
  const { source, revision, imports } = structuredClone(draft);
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error("A choice needs a positive revision");
  const chosen = { source, revision, imports };
  const host = new Handoff({ conversation: "two-floors", compiler: version, brief });
  host.receive({ id: "original", revision: 1, text: fenced("arch", parent) });
  host.choose(await host.refOf("original", parent));
  const { request } = await host.prepare("Move the partition and retain the four items in the brief.");
  const commission = {
    entries: [west],
    tradeoffs: [],
    open: [],
    parent: { source: parent },
    rules: IMPACT_RULES,
    tool: coreTools(core, version).name,
  };
  const pins = {
    request,
    revision,
    seal: await seal(commission),
    selection: await select(request, { kind: "person" }, chosen),
  };

  // All callbacks are the host's. read() opens the actual delivery, including its dependencies.
  // No write or overwrite is attempted. A failed read cannot borrow the selected draft's text.
  return async function review(options = {}) {
    const {
      read,
      canSave = false,
      receipt,
      compare = core.impact,
      check = true,
      installed = version,
      rules = IMPACT_RULES,
    } = options;
    // Only omission means the host is still using the original kept at selection.
    const original = Object.hasOwn(options, "original") ? options.original : commission.parent;
    const tools = { version: installed, rules, compare, check: check === true };
    // A reopened original must still match the seal made at selection. Keep the recovery copy separate.
    const context = { ...pins, commission: { ...commission, parent: structuredClone(original) } };
    const now = await assess(context, chosen, tools, receipt);
    let files;
    try {
      files = await read?.();
    } catch {
      // Reported separately from the check of the selected draft.
    }
    const back = typeof files?.source === "string" ? await assess(context, structuredClone(files), tools) : null;
    const readback = back?.result ?? missing("delivery not read", "Reopen the saved plan and its imports.");
    const stale = now.receipt !== "none" && now.receipt !== "confirmed";
    const ready = canSave === true && !stale && now.result.qualified && readback.qualified === true;
    const adopt = ready && source !== parent;
    return {
      report: {
        tool: pins.seal.tool,
        rules: pins.seal.rules,
        parentHash: pins.seal.parent,
        previous: now.receipt,
        checked: now.result,
        canSave: canSave === true,
        read: Boolean(back),
        readback,
        ready,
        adopt,
      },
      // Keep these out of the display. The sole portable receipt is the existing one.
      receipt: now.fresh && writeReceipt(now.fresh),
      draft: adopt ? structuredClone(chosen) : { source: parent, revision: 1 },
    };
  };
}

// Command only. The host's review above never writes output or sets an exit status.
export async function runDemo(store) {
  const review = await choose({ source: parent, revision: 1 });
  const { report } = await review({ canSave: true, read: () => ({ source: store.read("parent.arch"), revision: 1 }) });
  console.log(JSON.stringify(report, null, 2));
  if (report.ready !== true) process.exitCode = 1;
}

if (isDirectRun(import.meta.url)) {
  if (process.argv.length > 2) throw new Error("This example takes no arguments.");
  const store = folderStore(fileURLToPath(new URL(".", import.meta.url)));
  await runDemo(store);
}

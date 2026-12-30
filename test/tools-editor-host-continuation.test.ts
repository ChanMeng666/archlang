/** A second process may move the partition but must keep the last confirmed door width (AF104). */
import type { SpawnSyncOptionsWithStringEncoding } from "node:child_process";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { beforeAll, expect, it, vi } from "vitest";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import { compile, describe, impact, lint } from "../src/index.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { mkTmp } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { example, review } from "../tools/editor-host/continuation.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { digest } from "../tools/editor-host/handoff.mjs";

// Keep Node's real launcher. A one-shot preload lets a receiver stop before it reads
// the delivery, without giving deliveries or the example an option to run arbitrary code.
const child = vi.hoisted(() => ({ pid: 0, preload: "", observedTimeoutMs: 0 }));
vi.mock("node:child_process", async (original) => {
  const real = await original<typeof import("node:child_process")>();
  return {
    ...real,
    spawnSync(file: string, args: string[], options: SpawnSyncOptionsWithStringEncoding) {
      const probe = child.preload ? ["--import", `data:text/javascript,${encodeURIComponent(child.preload)}`] : [];
      child.preload = "";
      const run = real.spawnSync(file, [...probe, ...args], options);
      child.pid = run.pid;
      child.observedTimeoutMs = options.timeout ?? 0;
      return run;
    },
  };
});

const { host, good, rollback, stale } = example();
const parent: string = host.source;
const moved = parent.replace("split = 5000", "split = 4500");
const locks = { checked: true, locked: ["entry", "east"], ok: true };
const local = (delivery: unknown, read = () => host) => review(read, delivery, { separate: false });

// The shards have no dist/. Stage the actual programs unchanged beside one package made from source.
// Each call to the staged host starts its own Node receiver with an independent order.
let handOver: typeof review;
beforeAll(async () => {
  const dir = mkTmp("continuation-");
  cpSync("tools/editor-host", join(dir, "host"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@chanmeng666/archlang", exports: "./core.mjs" }));
  await build({
    entryPoints: ["src/index.ts"],
    bundle: true,
    platform: "node",
    packages: "external",
    format: "esm",
    outfile: join(dir, "core.mjs"),
  });
  handOver = (await import(/* @vite-ignore */ join(dir, "host", "continuation.mjs"))).review;
}, 15000);

it("accepts only the change to split and keeps the warning on the editable source", async () => {
  await settleWorkerRpc();
  const row = handOver(() => host, good);
  const fixed = {
    entry: { measured: { x: 9000, y: 7900 }, ok: true },
    east: { measured: { x: 11900, y: 4000 }, ok: true },
    "inside.between": { measured: ["bedroom", "living"], ok: true },
    "inside.swingInto": { measured: "bedroom", ok: true },
    "inside.widthMm": { expected: 1049, measured: 1049, ok: true },
  };
  expect(row).toMatchObject({
    answer: "next-draft",
    checks: {
      parent: digest(parent),
      locks,
      before: { ...fixed, "inside.centre": { measured: { x: 5000, y: 4000 } } },
      after: {
        ...fixed,
        partition: { measured: { a: { x: 4500, y: 100 }, b: { x: 4500, y: 7900 }, thickness: 100 }, ok: true },
        "inside.centre": { measured: { x: 4500, y: 4000 } },
      },
      insideMoveMm: -500,
      bedroomNoWindow: true,
    },
    next: moved,
  });
  expect(lint(row.next).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
}, 90_000);

it("refuses a rollback even though both fixed openings pass their locks", async () => {
  await settleWorkerRpc();
  expect(rollback.draft).toBe(moved.replace("width 1049", "width 900"));
  const row = handOver(() => host, rollback);
  expect(row).toMatchObject({
    answer: "refused",
    reason: { code: "requirement", field: "after.inside.widthMm" },
    checks: {
      locks,
      after: {
        "inside.centre": { measured: { x: 4500, y: 4000 }, ok: true },
        "inside.widthMm": { expected: 1049, measured: 900, ok: false },
      },
    },
    next: parent,
  });
  expect(row).not.toHaveProperty("draft");
}, 90_000);

it("refuses an old order and both of its matching files before comparing the doors", async () => {
  await settleWorkerRpc();
  expect(stale.parent).toBe(parent.replace("width 1049", "width 900"));
  expect(stale.order).toMatchObject({ parent: digest(stale.parent), confirmed: { widthMm: 900 } });
  expect(handOver(() => host, stale)).toEqual({
    answer: "refused",
    reason: { code: "wrong-parent", field: "parent" },
    checks: {},
    next: parent,
  });
}, 90_000);

it("runs the receiver in another process without inheriting the host environment", async () => {
  await settleWorkerRpc();
  child.pid = 0;
  child.preload = "if (process.env.AF104_HOST_ONLY) process.exit(3)";
  vi.stubEnv("AF104_HOST_ONLY", "present");
  try {
    expect(handOver(() => host, good)).toMatchObject({ answer: "next-draft", next: moved });
    expect(child.pid).toBeGreaterThan(0);
    expect(child.pid).not.toBe(process.pid);
    expect(child.observedTimeoutMs).toBe(60_000);
  } finally {
    vi.unstubAllEnvs();
  }
}, 90_000);

it("keeps the host source if the receiver exits before reading the delivery", async () => {
  await settleWorkerRpc();
  child.preload = 'import { writeSync } from "node:fs"; writeSync(2, "stopped"); process.exit(7)';
  expect(handOver(() => host, good)).toMatchObject({
    answer: "refused",
    reason: { code: "no-answer", field: "receiver", found: "exit 7", stderr: "stopped" },
    next: parent,
  });
}, 90_000);

it.each([
  ["", "no output"],
  ["{", "unreadable output"],
  ["null", "unreadable output"],
  ['{"answer":"next-draft"}', "unreadable output"],
])(
  "refuses a receiver that exits successfully with %j",
  async (output, found) => {
    await settleWorkerRpc();
    child.preload = `import { writeSync } from "node:fs"; writeSync(1, ${JSON.stringify(output)}); process.exit(0)`;
    expect(handOver(() => host, good)).toEqual({
      answer: "refused",
      reason: { code: "no-answer", field: "receiver", found, stderr: "" },
      checks: {},
      next: parent,
    });
  },
  90_000,
);

it("the same pair really did pass under the earlier host record", () => {
  const earlier = { source: stale.parent, order: stale.order, now: 1 };
  expect(local(stale, () => earlier)).toMatchObject({
    answer: "next-draft",
    checks: { after: { "inside.widthMm": { expected: 900, measured: 900, ok: true } } },
    next: rollback.draft,
  });
}, 10000);

it("locking the whole inside door would refuse the legal 500 mm move", () => {
  const change = impact(parent, moved, { lock: ["entry", "east", "inside"] });
  expect(change.lock).toMatchObject({
    checked: true,
    ok: false,
    refused: [],
    violations: [{ id: "inside", kind: "door", change: "moved", code: "E_LOCKED_ELEMENT_CHANGED" }],
  });
  expect(describe(moved).doors.find((d) => d.id === "inside")).toMatchObject({
    centreline_at: { x: 4500, y: 4000 },
    between: ["bedroom", "living"],
    width: 1049,
  });
}, 10000);

it("catches a moved entrance and a resized window under the two exterior locks", () => {
  for (const [draft, code, field] of [
    [moved.replace("2900 from end", "2899 from end"), "requirement", "after.entry"],
    [moved.replace("width 1800", "width 1799"), "lock-changed", "locks"],
  ] as const) {
    expect(local({ ...good, draft })).toMatchObject({
      answer: "refused",
      reason: { code, field },
      checks: { locks: { checked: true, locked: ["entry", "east"], ok: false } },
      next: parent,
    });
  }
}, 10000);

it("checks the host's decision against the parent and the actual destination against the grant", () => {
  const order = structuredClone(host.order);
  order.confirmed.widthMm = 1050;
  expect(local({ ...good, order }, () => ({ ...host, order }))).toMatchObject({
    answer: "refused",
    reason: { field: "before.inside.widthMm" },
    checks: { before: { "inside.widthMm": { expected: 1050, measured: 1049, ok: false } } },
    next: parent,
  });
  const draft = moved.replace("split = 4500", "split = 4501");
  expect(local({ ...good, draft })).toMatchObject({
    answer: "refused",
    reason: { field: "after.partition" },
    next: parent,
  });
  const other = structuredClone(host.order);
  other.move.toMm = 4501;
  expect(local({ ...good, draft, order: other }, () => ({ ...host, order: other }))).toMatchObject({
    answer: "next-draft",
    checks: { insideMoveMm: -499 },
    next: draft,
  });
}, 10000);

it.each([
  ["swing into living", "requirement", "living"],
  ["sliding", "unverified", null],
  ["swing into missing", "unverified", null],
])(
  "checks the open leaf and rejects an uncertain or reversed swing (%s)",
  (clause, code, measured) => {
    const draft = moved.replace("swing into bedroom", clause);
    expect(local({ ...good, draft })).toMatchObject({
      answer: "refused",
      reason: { code, field: "after.inside.swingInto" },
      checks: { after: { "inside.swingInto": { measured, ok: false } } },
      next: parent,
    });
  },
  10_000,
);

it("reports a depth change before trying to infer the swing from the original floors", () => {
  const draft = moved.replaceAll("x 7800", "x 7700");
  expect(local({ ...good, draft })).toMatchObject({
    answer: "refused",
    reason: { code: "requirement", field: "after.rooms" },
    checks: { after: { rooms: { measured: false, ok: false } } },
    next: parent,
  });
}, 10_000);

it("attributes the entrance swing warning to entry and still verifies inside", () => {
  const draft = moved.replace("swing into living", "swing into bedroom");
  expect(local({ ...good, draft })).toMatchObject({
    answer: "refused",
    reason: { code: "unverified", field: "after.entry.swingInto" },
    checks: { after: { "inside.swingInto": { measured: "bedroom", ok: true } } },
    next: parent,
  });
}, 10_000);

it("cannot clear the swing check from a truncated list of warnings", () => {
  const draft = moved.replace("  grid 1\n", "  grid 1\n".repeat(MAX_DIAGNOSTICS + 2));
  const { diagnostics, errors } = compile(draft);
  expect(errors).toEqual([]);
  expect(diagnostics.at(-1)?.code).toBe("W_DIAGNOSTIC_LIMIT");
  expect(local({ ...good, draft })).toMatchObject({
    answer: "refused",
    reason: { code: "unverified", field: "after.inside.swingInto" },
    checks: { after: { "inside.swingInto": { measured: null, ok: false } } },
    next: parent,
  });
}, 10_000);

it("does not borrow missing terms, a confirmation or permission from the sender", () => {
  for (const [field, missing] of [
    ["request", { request: null }],
    ["request.swingInto", { request: { ...host.order.request, swingInto: null } }],
    ["confirmed.widthMm", { confirmed: null }],
    ["confirmed.door", { confirmed: { ...host.order.confirmed, door: "entry" } }],
    ["move", { move: null }],
    ["expires", { expires: host.now }],
  ] as const) {
    const order = { ...host.order, ...missing };
    expect(local(good, () => ({ ...host, order }))).toMatchObject({
      answer: "refused",
      reason: { field },
      next: parent,
    });
  }
  expect(local({ ...good, parent: `${parent}\n` })).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-parent", field: "parent" },
    next: parent,
  });
  expect(local({ ...good, order: { ...host.order, confirmed: stale.order.confirmed } })).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-order", field: "order" },
    next: parent,
  });
  expect(local({ ...good, approved: true })).toMatchObject({
    answer: "refused",
    reason: { code: "unexpected-field" },
    next: parent,
  });
});

it("distinguishes missing time from reaching the expiry", () => {
  for (const [record, code, field] of [
    [{ ...host, now: undefined }, "missing-time", "now"],
    [{ ...host, order: { ...host.order, expires: undefined } }, "missing-time", "expires"],
    [{ ...host, now: host.order.expires }, "expired", "expires"],
  ] as const) {
    expect(local(good, () => record)).toEqual({
      answer: "refused",
      reason: { code, field },
      checks: {},
      next: parent,
    });
  }
});

it("keeps the newer host text when its own order already names a different parent", () => {
  const source = `${parent}\n`;
  expect(review(() => ({ ...host, source }), good)).toEqual({
    answer: "refused",
    reason: { code: "changed-draft", field: "parent" },
    checks: {},
    next: source,
  });
}, 90_000);

it("rechecks the exact source, terms and expiry at adoption and keeps the current text", () => {
  for (const [code, change] of [
    ["changed-draft", { source: `${parent}\n` }],
    ["changed-order", { order: stale.order }],
    ["expired", { now: host.order.expires }],
  ] as const) {
    let reads = 0;
    const current = { ...host, ...change };
    const row = local(good, () => (++reads === 1 ? host : current));
    expect(row).toMatchObject({ answer: "refused", reason: { code }, next: current.source });
    expect(row).not.toHaveProperty("draft");
  }
}, 10000);

it("keeps the accepted source on extra text, a second storey or an unreadable plan", () => {
  const level = moved
    .replace("  room id=bedroom", "  level 1 {\n  room id=bedroom")
    .replace("1800\n}", "1800\n  }\n  level 2 { room id=other at (0,0) size 3000x3000 }\n}");
  expect(describe(level).levels).toHaveLength(2);
  for (const [draft, code] of [
    [`${moved}\n`, "outside-move"],
    [level, "unverified"],
    ["", "unverified"],
    [moved.padEnd(65537), "unverified"],
  ] as const) {
    expect(local({ ...good, draft })).toMatchObject({ answer: "refused", reason: { code }, next: parent });
  }
}, 10000);

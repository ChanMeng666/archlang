/** AF41: two npm releases of the same kitchen, a bill of pieces, a door order and a Python handoff. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import * as core from "../src/index.js";
// @ts-expect-error Plain JavaScript recipes outside the TypeScript program.
import { runRevision } from "../tools/editor-host/host.mjs";
// @ts-expect-error Plain JavaScript recipe.
import { observe } from "../tools/receiver/record.mjs";
// @ts-expect-error Plain JavaScript recipe.
import * as receiver from "../tools/receiver/receive.mjs";

const { auditPolicy, compare, entryRule, estimate, hobGate, readRecord, simulateRemoval } = receiver;

const folder = new URL("../tools/receiver/", import.meta.url);
const file = (name: string) => fileURLToPath(new URL(name, folder));
const old = readRecord("1.70.0");
const current = readRecord("1.81.0");
const code = "W_HOB_NO_LANDING";
const kitchen = current.with;
const bare = current.without;
const edit = (width: number) => kitchen.source.replace("let entry_w = 900", `let entry_w = ${width}`);

it("reads the two published runs offline, including the other warning and the old manual fallback", () => {
  const result = spawnSync(process.execPath, [file("receive.mjs")], { encoding: "utf8", timeout: 4000 });
  expect(result.status, result.stderr).toBe(0);
  const { rows, simulatedRemoval } = JSON.parse(result.stdout);
  const missing = "W_ROOM_MISSING_DEFINING";
  const manual = { status: "no-check", action: "manual-review" };
  const common = { drawn: true, compile: [], entry: "too-narrow" };
  expect(rows).toEqual([
    { ...common, name: "without", version: "1.70.0", lint: [missing], hob: manual },
    {
      ...common,
      name: "without",
      version: "1.81.0",
      lint: [missing, code],
      hob: { status: "warning", action: "block" },
    },
    { ...common, name: "with", version: "1.70.0", lint: [], hob: manual },
    { ...common, name: "with", version: "1.81.0", lint: [], hob: { status: "no-finding", action: "allow" } },
  ]);
  expect(simulatedRemoval.denyList.problem).toBe("removed-key");
  expect(old.hobCodes).not.toContain(code);
  expect(current.hobCodes).toContain(code);
  for (const record of [old, current]) {
    expect(record.integrity).toBe(receiver.integrity[record.version]);
    expect(record.without.plan.furniture).toEqual(record.with.plan.furniture.slice(0, 2));
    // Hand measurement, top wall's inside face at 100. The stove spans 1700..2300.
    expect(record.with.plan.units).toBe("mm");
    expect(record.with.plan.furniture).toMatchObject([
      { id: "sink", category: "kitchen_sink", x: 200, y: 100, width: 800, height: 600 },
      { id: "burner", category: "stove", x: 1700, y: 100, width: 600, height: 600 },
      { id: "west", category: "counter", x: 1200, y: 100, width: 500, height: 600 },
      { id: "east", category: "counter", x: 2300, y: 100, width: 500, height: 600 },
    ]);
  }
}, 5_000);

// Read only the fields the receiver uses. Later exports may add metadata to any row.
const pieces = (plan: core.PlanJson) =>
  plan.furniture.map(({ id, category, room, x, y, width, height, rotate = 0 }) => ({
    id,
    category,
    room,
    x,
    y,
    width,
    height,
    rotate,
  }));
const openings = (plan: core.PlanJson) => plan.openings.map(({ id, kind, x, y, width }) => ({ id, kind, x, y, width }));
type Feature = { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } };
function receivedFeature({ properties, geometry }: Feature) {
  const { layer, id, category, room, kind, width_mm } = properties;
  const { type, coordinates } = geometry;
  if (layer === "furniture") return { layer, id, category, room, type, coordinates };
  if (layer === "opening" && id === "entry") return { layer, id, kind, width_mm, type, coordinates };
  return { layer, id };
}

it("exercises the recorder on source separately from the npm runs and pastes the actual hint", () => {
  for (const fixed of [bare, kitchen]) {
    const { row } = observe(core, runRevision, fixed.source);
    expect(row.compile).toEqual({ ran: true, diagnostics: [] });
    expect(row.plan).toMatchObject({ version: fixed.plan.version, units: fixed.plan.units });
    expect(pieces(row.plan)).toEqual(pieces(fixed.plan));
    expect(openings(row.plan)).toEqual(openings(fixed.plan));
    expect(row.geo).toMatchObject({ type: fixed.geo.type, units: fixed.geo.units });
    expect(row.geo.features.map(receivedFeature)).toEqual(fixed.geo.features.map(receivedFeature));
    expect(row.hob).toEqual(fixed.hob);
    expect(row.check.ran).toBe(true);
  }
  const diagnostic = bare.check.diagnostics.find((d: { code: string }) => d.code === code);
  expect(bare.source.slice(diagnostic.span.start, diagnostic.span.end)).toContain("id=burner stove");
  const statements = Array.from((diagnostic.hints[0] as string).matchAll(/`(furniture [^`]+)`/g), (m) => m[1]);
  expect(statements).toHaveLength(2);
  const pasted = bare.source.replaceAll("}", statements.join("\n") + "\n}");
  expect(core.compile(pasted).diagnostics).toEqual([]);
  expect(core.lint(pasted)).toEqual([]);
});

it("keeps quantity, piece ids and USD cents, including a missing price distinct from a free piece", () => {
  expect(kitchen.estimate).toEqual({
    currency: "USD",
    lines: [
      { category: "kitchen_sink", ids: ["sink"], unit: "piece", quantity: 1, unitCents: null, amountCents: null },
      { category: "stove", ids: ["burner"], unit: "piece", quantity: 1, unitCents: 42000, amountCents: 42000 },
      { category: "counter", ids: ["west", "east"], unit: "piece", quantity: 2, unitCents: 8500, amountCents: 17000 },
    ],
    missing: ["kitchen_sink"],
    subtotalCents: 59000,
    totalCents: null,
  });
  expect(bare.estimate.subtotalCents).toBe(42000);
  const free = estimate(
    bare.plan,
    new Map([
      ["kitchen_sink", 0],
      ["stove", 42000],
    ]),
  );
  expect(free).toMatchObject({ missing: [], totalCents: 42000 });
  const sink = bare.plan.furniture[0];
  expect(() => estimate({ ...bare.plan, furniture: [sink, sink] })).toThrow("repeated");
  expect(() => estimate({ ...bare.plan, furniture: Array(3000).fill(sink) })).toThrow("small kitchen");
});

it.each([{ quantity: 1 }, { unit: "m" }, { ids: ["west", "burner"] }])(
  "rejects a changed bill even if the subtotal looks right (%j)",
  (change) => {
    const wrong = readRecord("1.81.0");
    Object.assign(wrong.with.estimate.lines[2], change);
    expect(() => compare(old, wrong)).toThrow("wrong estimate");
  },
);

it("rejects a substituted draft, a shifted footprint and a missing feature", () => {
  const wrong = readRecord("1.70.0");
  wrong.with.source = bare.source;
  expect(() => compare(wrong, current)).toThrow("wrong source");
  const shifted = readRecord("1.81.0");
  shifted.with.plan.furniture[1].x++;
  expect(() => compare(old, shifted)).toThrow("different plan");
  const lost = readRecord("1.81.0");
  lost.with.geo.features.pop();
  expect(() => compare(old, lost)).toThrow("different geo");
});

it("catches both stale host decisions and distinguishes a missing run from unrelated findings", () => {
  const problem = { problem: "removed-key", key: code, action: "manual-review" };
  expect(simulateRemoval(current)).toEqual({
    denyList: { ...problem, hostAction: "allow" },
    cached: { ...problem, hostAction: "block" },
  });
  expect(auditPolicy(old.hobCodes, current.hobCodes, "W_HOB_FRIDGE_GAP", "allow")).toBeNull();
  expect(auditPolicy(old.hobCodes, current.hobCodes, "W_HOB_TYPO", "allow")).toEqual({
    problem: "unknown-key",
    key: "W_HOB_TYPO",
    hostAction: "allow",
    action: "manual-review",
  });
  const skipped = { status: "not-run", action: "manual-review" };
  expect(hobGate(current.hobCodes, { ran: false, diagnostics: null }, kitchen.furniture, kitchen.plan)).toEqual(
    skipped,
  );
  expect(hobGate(current.hobCodes, kitchen.check, { status: "skipped" }, kitchen.plan)).toEqual(skipped);
  const diagnostics = [{ code: "W_HOB_FRIDGE_GAP" }, { code: "W_HOB_NO_LANDING_EXTRA" }];
  expect(hobGate(current.hobCodes, { ran: true, diagnostics }, kitchen.furniture, kitchen.plan).status).toBe(
    "no-finding",
  );
  const unavailable = observe({ ...core, lintWithCoverage: undefined }, runRevision, kitchen.source);
  expect(unavailable.row.check.ran).toBe(false);
  expect(unavailable.row.hob).toEqual(skipped);
  const silent = readRecord("1.81.0");
  silent.without.check.diagnostics = [];
  expect(() => compare(old, silent)).toThrow("Bare hob");
});

const manual = { status: "not-judged", action: "manual-review" };

it("withholds approval at a side wall even when the furniture family ran", () => {
  const source = bare.source.replace("offset 2000", "offset 400").replace("offset 600", "offset 2000");
  const { row } = observe(core, runRevision, source);
  expect(row.plan.furniture).toMatchObject([
    { id: "sink", x: 1600 },
    { id: "burner", x: 100 },
  ]);
  expect(row.furniture.status).toBe("ran");
  expect(row.check.ran).toBe(true);
  expect(row.check.diagnostics).not.toContainEqual(expect.objectContaining({ code }));
  expect(row.hob).toEqual(manual);
});

it("withholds approval when the plan has no hob", () => {
  const source = bare.source.replace("  furniture id=burner stove against k.top offset 2000 size 600x600\n", "");
  const { row } = observe(core, runRevision, source);
  expect(row.plan.furniture).toMatchObject([{ id: "sink" }]);
  expect(row.furniture.status).toBe("ran");
  expect(row.check.ran).toBe(true);
  expect(row.hob).toEqual(manual);
});

it("blocks a real landing warning even with partial family coverage", () => {
  const family = { ...bare.furniture, status: "partial" };
  expect(hobGate(current.hobCodes, bare.check, family, bare.plan)).toEqual({ status: "warning", action: "block" });
  expect(hobGate(current.hobCodes, kitchen.check, family, kitchen.plan).action).toBe("manual-review");
});

it("requires exactly one hob with touching runs of at least 305 and 381 mm, in either order", () => {
  const [, stove, west, east] = kitchen.plan.furniture;
  const quiet = (...furniture: unknown[]) =>
    hobGate(current.hobCodes, kitchen.check, kitchen.furniture, { ...kitchen.plan, furniture });
  const allow = { status: "no-finding", action: "allow" };
  const left = { ...west, x: 1395, width: 305 };
  const right = { ...east, width: 381 };
  expect(quiet(stove, left, right)).toEqual(allow);
  expect(quiet(stove, { ...left, x: 1319, width: 381 }, { ...right, width: 305 })).toEqual(allow);
  expect(quiet(stove, { ...left, x: 1396, width: 304 }, right)).toEqual(manual);
  expect(quiet(stove, left, { ...right, width: 380 })).toEqual(manual);
  expect(quiet(stove, left, { ...right, x: 2301 })).toEqual(manual);
  expect(quiet(stove, left, { ...right, y: 700 })).toEqual(manual);
  expect(quiet(stove, left, right, { ...stove, id: "second", category: "cooktop" })).toEqual(manual);
  expect(quiet(stove, left, { ...right, category: "bar_counter" })).toEqual(manual);
  expect(quiet(stove, left, { ...right, x: 2500, width: 181 }, { ...right, id: "extra", width: 200 })).toEqual(allow);
  const turned = { ...stove, rotate: 90, x: 100, y: 1700 };
  expect(
    quiet(
      turned,
      { ...west, x: 100, y: 1395, width: 600, height: 305 },
      { ...east, x: 100, y: 2300, width: 600, height: 381 },
    ),
  ).toEqual(allow);
});

it("applies the local order to the right door, including either side of 1000 mm", () => {
  for (const width of [999, 1000, 1050]) {
    const { row } = observe(core, runRevision, edit(width));
    expect(row.entry).toEqual({
      id: "entry",
      widthMm: width,
      minimumMm: 1000,
      status: width === 999 ? "too-narrow" : "meets-order",
    });
    expect(pieces(row.plan)).toEqual(pieces(kitchen.plan));
  }
  const door = kitchen.plan.openings[0];
  for (const openings of [
    [],
    [door, door],
    [{ ...door, id: "other" }],
    [{ ...door, kind: "window" }],
    [{ ...door, width: null }],
  ]) {
    expect(entryRule({ ...kitchen.plan, openings }).status).toBe("not-checked");
  }
  expect(entryRule({ ...kitchen.plan, units: "m" }).status).toBe("not-checked");
});

const python = process.platform === "win32" ? "python" : "python3";
const available =
  spawnSync(python, ["-I", "-S", "-c", "import sys; sys.exit(sys.version_info < (3, 6))"], { timeout: 3000 }).status ===
  0;
if (!available) console.warn("tools/receiver: Python 3 unavailable, skipping the standard-library reader");
const read = (record: unknown) =>
  spawnSync(python, ["-I", "-S", file("read.py")], {
    input: JSON.stringify(record),
    encoding: "utf8",
    timeout: 4000,
  });

it.skipIf(!available)(
  "a second process reads both formats and continues from the selected source",
  () => {
    for (const record of [old, current]) {
      const result = read(record);
      expect(result.status, result.stderr).toBe(0);
      const received = JSON.parse(result.stdout);
      expect(received).toEqual({
        version: record.version,
        pieces: 4,
        entryMm: 900,
        pointMetres: [2, -3.2],
        draft: edit(1000),
      });
      const { row } = observe(core, runRevision, received.draft);
      expect(row.entry.status).toBe("meets-order");
      expect(row.check.diagnostics).toEqual([]);
      expect(pieces(row.plan)).toEqual(pieces(record.with.plan));
      expect(openings(row.plan)[1]).toEqual(openings(record.with.plan)[1]);
    }
  },
  5_000,
);

function expectRefusal(record: unknown, reason: string) {
  const result = read(record);
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain(reason);
}

it.skipIf(!available)(
  "Python rejects the wrong units, count, object, and y direction",
  () => {
    const wrong = readRecord("1.81.0");
    const geo = wrong.with.geo;
    geo.units = "mm";
    expectRefusal(wrong, "local metres");
    geo.units = "m";
    const last = geo.features.pop();
    expectRefusal(wrong, "feature count");
    geo.features.push(last);
    last.properties.id = "west";
    expectRefusal(wrong, "repeated feature");
    last.properties.id = "east";
    geo.features[1].geometry.coordinates[1] = 3.2;
    expectRefusal(wrong, "wrong entry point");
  },
  5_000,
);

it.skipIf(!available)(
  "Python rejects a changed category, a shifted furniture ring and a changed door width",
  () => {
    const wrong = readRecord("1.81.0");
    const features = wrong.with.geo.features;
    const counter = features.find((f: Feature) => f.properties.id === "west");
    const door = features.find((f: Feature) => f.properties.id === "entry");
    door.properties.width_mm = 1000;
    expectRefusal(wrong, "wrong width");
    door.properties.width_mm = 900;
    counter.properties.category = "stove";
    expectRefusal(wrong, "wrong piece");
    counter.properties.category = "counter";
    for (const point of counter.geometry.coordinates[0]) point[0] += 0.1;
    expectRefusal(wrong, "wrong footprint");
  },
  5_000,
);

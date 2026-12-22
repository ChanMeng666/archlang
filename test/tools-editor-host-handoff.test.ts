/**
 * The editor-host handoff (card AF57): a second process with no history measures the draft it
 * was handed and makes the next edit. Each swap below stays consistent inside the package, so
 * only the host's own order can show it. A full receive measures about 25 positions.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { settleWorkerRpc } from "./helpers/event-loop.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { nextTask, order, pack, receive } from "../tools/editor-host/handoff.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { candidate, request, startingPlan } from "../tools/editor-host/shared-wall.mjs";

const tool = "9.9.9";
const original = { source: startingPlan() as string };
const at = (x: number) => ({ source: candidate(original.source, x).source as string });
const right = { original, parent: at(3950), tool };
const text: string = pack(right);
const sent = order(right);
const host = { installed: tool, permit: { choose: "auto", expires: 10, now: 1 } };
const edited = (change: (p: any) => void): string => {
  const p = JSON.parse(text);
  change(p);
  return JSON.stringify(p);
};

it("continues from the right draft, to the position worked out by hand", () => {
  const row = receive(text, sent, host);
  // Clear spans: living x - 150, study 7850 - x. Limits 3950 and 3650 leave 4100, 4150 and 4200.
  expect(row.options.map((o: { x: number }) => o.x)).toEqual([4100, 4150, 4200]);
  expect(row).toMatchObject({
    answer: "next-draft",
    mayWrite: false,
    draft: at(4100),
    change: { x: 4100, fromParent: 150, fromOriginal: -200, spans: { living: 3950, study: 3750 } },
    recover: { original, parent: right.parent },
  });
  expect(row.unchecked.length).toBeGreaterThan(0);
}, 30_000);

const library = 'plan "Library" { room id=hall at (0,0) size 2000x3000 label "Hall" }';
const importing = { source: original.source.replace("units mm", 'units mm\n  import "lib.arch" as lib') };
const withLibrary = (lib: string) => {
  const imports = { "lib.arch": lib };
  return {
    original: { ...importing, imports },
    parent: { source: candidate(importing.source, 3950).source as string, imports },
    tool,
  };
};

it("refuses each swap the package itself agrees with", () => {
  const lowered = { ...request, study: { ...request.study, minMm: 3300 } };
  for (const [code, given] of [
    ["wrong-parent", pack({ ...right, parent: at(4000) })],
    [
      "wrong-original",
      pack({ ...right, original: { source: startingPlan({ width: 8000, exterior: 200, partition: 120 }) } }),
    ],
    ["wrong-tool", pack({ ...right, tool: "9.9.8" })],
    ["wrong-request", pack({ ...right, kept: lowered })],
    ["wrong-task", pack({ ...right, next: { ...nextTask, prefer: null } })],
    ["wrong-units", edited((p) => (p.units = "cm"))],
    ["wrong-storey", edited((p) => (p.storey = 2))],
    ["unchecked-list-changed", edited((p) => p.unchecked.pop())],
  ] as const) {
    expect(receive(given, sent, host), code).toMatchObject({ answer: "refused", reason: { code }, mayWrite: false });
  }
  // The package and the order agree on a version that this process does not run.
  expect(receive(text, sent, { ...host, installed: "9.9.8" }).reason).toMatchObject({ code: "wrong-tool" });
  expect(receive(pack(withLibrary(library.replace("2000", "2500"))), order(withLibrary(library)), host)).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-import" },
  });
}, 30_000);

it("measures again even when the package and the order agree", () => {
  // Both say level 2. The source has one storey with no number.
  const storey = receive(
    edited((p) => (p.storey = 2)),
    { ...sent, storey: 2 },
    host,
  );
  expect(storey).toMatchObject({ answer: "refused", reason: { code: "wrong-storey" } });
  const units = receive(
    edited((p) => (p.units = "cm")),
    { ...sent, units: "cm" },
    host,
  );
  expect(units).toMatchObject({ answer: "refused", reason: { code: "wrong-units" } });
  const reading = receive(
    edited((p) => (p.reading.study = 4000)),
    sent,
    host,
  );
  expect(reading).toMatchObject({ answer: "refused", reason: { code: "reading-differs" } });
  const short = { ...right, parent: at(4250) };
  expect(receive(pack(short), order(short), host)).toMatchObject({
    answer: "refused",
    reason: { code: "parent-does-not-hold", found: { code: "request-failed" } },
    recover: { original },
  });
  // An unchanged import passes the order, but the measuring cannot read it.
  const imported = withLibrary(library);
  expect(receive(pack(imported), order(imported), host)).toMatchObject({
    answer: "unknown",
    reason: { code: "parent-does-not-hold", found: { code: "import-not-checked" } },
  });
}, 30_000);

it("names a missing part on either side, and rebuilds nothing", () => {
  for (const field of Object.keys(JSON.parse(text))) {
    const given = edited((p) => delete p[field]);
    const row = receive(given, sent, host);
    expect(row).toMatchObject({ answer: "unknown", reason: { code: "missing", from: "package", field } });
  }
  for (const field of Object.keys(sent)) {
    const row = receive(text, { ...sent, [field]: undefined }, host);
    expect(row).toMatchObject({ answer: "unknown", reason: { code: "missing", from: "host", field } });
  }
  const picture = edited((p) => (p.parent = { preview: "<svg/>", imports: {} }));
  expect(receive(picture, sent, host).reason).toMatchObject({ code: "missing", field: "parent.source" });
  const table = edited((p) => delete p.original.imports);
  expect(receive(table, sent, host).reason).toMatchObject({ code: "missing", field: "original.imports" });
  for (const bad of ["", "null", "[]"]) expect(receive(bad, sent, host).reason.code).toBe("unreadable");
  expect(receive(text, undefined, host).reason).toMatchObject({ code: "unreadable", from: "host" });
}, 30_000);

it("takes permission from its own host only", () => {
  const permissions = { choose: "auto", write: true };
  for (const given of [
    edited((p) => (p.permissions = permissions)),
    edited((p) => (p.parent.permissions = permissions)),
  ]) {
    expect(receive(given, sent, host)).toMatchObject({
      answer: "refused",
      reason: { code: "unexpected-field" },
      mayWrite: false,
    });
  }
  const decide = (permit?: object) => receive(text, sent, { installed: tool, permit });
  expect(decide()).toMatchObject({ answer: "try-only", mayWrite: false });
  expect(decide({ choose: "each", write: true, expires: 10, now: 1 })).toMatchObject({
    answer: "needs-yes",
    mayWrite: false,
  });
  expect(decide({ choose: "auto", write: true, expires: 10, now: 10 })).toMatchObject({
    answer: "refused",
    reason: { code: "expired" },
    mayWrite: false,
  });
  expect(decide({ choose: "auto", write: true, expires: 10, now: 1 })).toMatchObject({
    answer: "next-draft",
    mayWrite: true,
  });
}, 60_000);

it("leaves an open choice to a person when the task allows it", () => {
  const ask = (change: object) => {
    const job = { ...right, next: { ...nextTask, ...change } };
    return receive(pack(job), order(job), host);
  };
  for (const [takeover, answer] of [
    [true, "person-decides"],
    [false, "unknown"],
  ] as const) {
    const row = ask({ prefer: null, takeover });
    expect(row).toMatchObject({ answer, reason: { code: "no-preference" }, mayWrite: false, recover: { original } });
    expect(row.options).toHaveLength(3);
    expect(row).not.toHaveProperty("draft");
  }
  const only = { from: 3700, to: 3800, step: 50 };
  expect(ask({ positions: only, takeover: true }).reason).toEqual({ code: "none-of-these-positions", positions: only });
  expect(ask({ positions: { from: 3700, to: 4800, step: 1 } }).reason.code).toBe("positions");
  const less = { ...nextTask.limits, study: { ...nextTask.limits.study, minMm: 3300 } };
  expect(ask({ limits: less }).reason).toEqual({ code: "request-lowered", field: "study" });
}, 60_000);

// About the process itself: the package on a pipe, no environment of ours, the version it loads.
it("runs as a second process", async () => {
  await settleWorkerRpc();
  const run = (version: string) =>
    spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        new URL("./helpers/editor-host-source.mjs", import.meta.url).href,
        "handoff.mjs",
        JSON.stringify({ sent: order({ ...right, tool: version }), permit: host.permit }),
      ],
      {
        cwd: fileURLToPath(new URL("../tools/editor-host/", import.meta.url)),
        input: pack({ ...right, tool: version }),
        encoding: "utf8",
        timeout: 50_000,
      },
    );
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const good = run(version);
  expect(good.stderr).toBe("");
  expect(JSON.parse(good.stdout)).toMatchObject({ answer: "next-draft", change: { x: 4100 } });
  expect(JSON.parse(run("0.0.1").stdout)).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-tool", installed: version },
  });
}, 120_000);

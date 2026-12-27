/**
 * The editor-host handoff (card AF57): a second process with no history measures the draft it
 * was handed and makes the next edit. Each swap below stays consistent inside the package, so
 * only the host's own order can show it. A full receive measures about 25 positions.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { entriesRun } from "./helpers/entry-loaded.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { handTo, nextTask, order, pack, receive } from "../tools/editor-host/handoff.mjs";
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

it("refuses another format before interpreting its fields as version 1", () => {
  const format = "editor-host-handoff/2";
  for (const given of [
    JSON.stringify({ format, drafts: [] }),
    JSON.stringify({ format, drafts: [[[[[[[["source"]]]]]]]] }),
    edited((p) => {
      p.format = format;
      p.next.positions.step = null;
    }),
  ]) {
    expect(receive(given, sent, host)).toEqual({
      answer: "refused",
      reason: { code: "wrong-format" },
      mayWrite: false,
    });
  }
});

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

it("allows nothing on a permit with a gap in it", () => {
  const full = { choose: "auto", write: true, expires: 10, now: 1 };
  const { expires: _expires, ...noExpiry } = full;
  const { now: _now, ...noTime } = full;
  for (const [permit, code] of [
    [{ choose: "auto", write: true }, "expired"],
    [noExpiry, "expired"],
    [noTime, "expired"],
    [{ ...full, expires: null }, "expired"],
    [{ ...full, now: null }, "expired"],
    [{ ...full, expires: Number.POSITIVE_INFINITY }, "expired"],
    [{ ...full, now: Number.NaN }, "expired"],
    [{ ...full, trial: false }, "no-trial"],
    [{ ...full, trial: null }, "no-trial"],
    [{ ...full, tries: 0 }, "tries-exhausted"],
    [{ ...full, tries: null }, "tries-exhausted"],
    [{ ...full, trail: false }, "unexpected-field"],
    [{ ...full, limits: request }, "unexpected-field"],
    [{}, "expired"],
    [null, "unreadable"],
    ["auto", "unreadable"],
  ] as const) {
    // As handTo() sends it: NaN and Infinity cross as null.
    for (const given of [permit, JSON.parse(JSON.stringify(permit))]) {
      const row = receive(text, sent, { installed: tool, permit: given });
      expect(row, JSON.stringify(permit)).toMatchObject({ answer: "refused", reason: { code }, mayWrite: false });
      for (const field of ["draft", "change", "options"]) expect(row).not.toHaveProperty(field);
    }
  }
  for (const [gap, answer] of [
    [{ choose: null }, "try-only"],
    [{ write: null }, "next-draft"],
  ] as const) {
    const row = receive(text, sent, { installed: tool, permit: { ...full, ...gap } });
    expect(row).toMatchObject({ answer, mayWrite: false });
  }
}, 60_000);

it("counts every position as a try", () => {
  const ask = (tries: number) => receive(text, sent, { installed: tool, permit: { ...host.permit, tries } });
  expect(ask(22)).toMatchObject({ answer: "refused", reason: { code: "tries-exhausted" }, mayWrite: false });
  expect(ask(23)).toMatchObject({ answer: "next-draft", change: { x: 4100 } });
}, 30_000);

it("names the number of positions needed and lets one try cover one position and its checks", () => {
  const ask = (to: number) => {
    const job = { ...right, next: { ...nextTask, positions: { from: 4100, to, step: 50 } } };
    return receive(pack(job), order(job), { installed: tool, permit: { ...host.permit, tries: 1 } });
  };
  expect(ask(4150)).toMatchObject({
    answer: "refused",
    reason: { code: "tries-exhausted", positions: 2, tries: 1 },
    mayWrite: false,
  });
  expect(ask(4100)).toMatchObject({ answer: "next-draft", change: { x: 4100 } });
});

it("answers unknown for a request or a task with a gap both sides agree on", () => {
  const ask = (kept: object, next: object) => {
    const job = { ...right, kept, next };
    // pack() measures under the request, so a broken one goes into a package made with a whole one.
    const given = edited((p) => Object.assign(p, { request: kept, next }));
    return receive(given, order(job), host);
  };
  const low = (limits: any, minMm: unknown) => ({ ...limits, study: { ...limits.study, minMm } });
  const { limits, ...noLimits } = nextTask;
  const { positions, ...noPositions } = nextTask;
  const { study: _study, ...noStudy } = request;
  for (const [kept, next, code, field] of [
    [low(request, null), { ...nextTask, limits: low(limits, null) }, "missing", "request.study.minMm"],
    [request, { ...nextTask, limits: low(limits, null) }, "missing", "next.limits.study.minMm"],
    [low(request, "3650"), nextTask, "malformed", "request.study.minMm"],
    [low(request, 0), { ...nextTask, limits: low(limits, 0) }, "malformed", "request.study.minMm"],
    [noStudy, nextTask, "missing", "request.study.minMm"],
    [{ ...request, fixed: null }, nextTask, "missing", "request.fixed"],
    [{ ...request, connectingDoor: 1 }, nextTask, "malformed", "request.connectingDoor"],
    [request, noLimits, "missing", "next.limits.living.minMm"],
    [request, noPositions, "missing", "next.positions.from"],
    [request, { ...nextTask, positions: { ...positions, from: null } }, "missing", "next.positions.from"],
    [request, { ...nextTask, positions: { ...positions, step: "50" } }, "malformed", "next.positions.step"],
  ] as const) {
    expect(ask(kept, next), field).toMatchObject({
      answer: "unknown",
      reason: { code, from: "package", field },
      mayWrite: false,
    });
  }
  // A number no edit can write.
  const huge = { ...nextTask, positions: { from: 1e21, to: 1e21, step: 50 } };
  expect(ask(request, huge)).toMatchObject({ answer: "refused", reason: { code: "positions" } });
}, 30_000);

it("measures where the wall stands, however the number is written", () => {
  const written = (x: string) => ({ source: original.source.replace("wall_x = 4300", `wall_x = ${x}`) });
  for (const [first, second] of [
    ["4300", "3.95m"],
    ["4300", "395cm"],
    ["4.3m", "3950"],
    ["430cm", "3.95m"],
  ] as const) {
    const job = { original: written(first), parent: written(second), tool };
    expect(receive(pack(job), order(job), host), `${first} to ${second}`).toMatchObject({
      answer: "next-draft",
      change: { x: 4100, fromParent: 150, fromOriginal: -200 },
    });
  }
}, 60_000);

it("says so when the rooms share no upright wall line", () => {
  // One room above the other: the wall between them lies flat. The windows are on walls that stay. Both clear spans are read as before.
  const flat = original.source
    .replace("size wall_x x 5000", "size 5000 x wall_x")
    .replace("at (wall_x,0) size (8000 - wall_x) x 5000", "at (0,wall_x) size 5000 x (8000 - wall_x)")
    .replace("living.bottom", "living.top")
    .replace("living.left", "living.top")
    .replace("study.right", "study.bottom");
  const job = { original: { source: flat }, parent: { source: candidate(flat, 3950).source as string }, tool };
  expect(JSON.parse(pack(job)).reading).toEqual({ living: 3800, study: 3900 });
  expect(receive(pack(job), order(job), host)).toMatchObject({
    answer: "unknown",
    reason: { code: "wall-not-measured" },
    mayWrite: false,
    recover: { original: job.original, parent: job.parent },
  });
}, 30_000);

it("names a misspelled preference and a tie, and shows no draft it refused", () => {
  const ask = (job: any) => receive(pack(job), order(job), host);
  expect(ask({ ...right, next: { ...nextTask, prefer: "least-mvoe", takeover: true } })).toMatchObject({
    answer: "unknown",
    reason: { code: "unknown-preference", prefer: "least-mvoe" },
  });
  // 4100 and 4200 are both 50 from 4150.
  const positions = { from: 4100, to: 4200, step: 100 };
  for (const [takeover, answer] of [
    [true, "person-decides"],
    [false, "unknown"],
  ] as const) {
    const row = ask({ ...right, parent: at(4150), next: { ...nextTask, positions, takeover } });
    expect(row).toMatchObject({ answer, reason: { code: "tie", positions: [4100, 4200] }, mayWrite: false });
  }
  // Back at the first drawing: every limit holds, but the grant finds no edit in it.
  const wide = (limits: any) => ({ ...limits, study: { ...limits.study, minMm: 3300 } });
  const back = { limits: wide(nextTask.limits), positions: { from: 4300, to: 4300, step: 50 } };
  const row = ask({ ...right, parent: at(4250), kept: wide(request), next: { ...nextTask, ...back } });
  expect(row).toMatchObject({ answer: "refused", reason: { code: "outside-edit" }, recover: { original } });
  for (const field of ["draft", "change", "options"]) expect(row).not.toHaveProperty(field);
}, 60_000);

it("stops at a source with level blocks, whatever the label says", () => {
  const rooms = original.source.indexOf("  room id=living");
  const storeys = (rest: string) => {
    const [head, body] = [original.source.slice(0, rooms), original.source.slice(rooms, -2)];
    const source = `${head}  level 1 {\n${body}  }\n${rest}}\n`;
    return { original: { source }, parent: { source: candidate(source, 3950).source as string }, tool };
  };
  const one = storeys("");
  expect(receive(pack(one), order(one), host)).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-storey" },
    mayWrite: false,
  });
  const two = storeys("  level 2 {\n    room id=attic at (0,0) size 4000x3000\n  }\n");
  expect(receive(pack(two), order(two), host)).toMatchObject({
    answer: "unknown",
    reason: { code: "parent-does-not-hold", found: { code: "multiple-storeys" } },
    mayWrite: false,
  });
}, 30_000);

it("answers for a package nested too deep to read", () => {
  const deep = `${"[".repeat(100_000)}${"]".repeat(100_000)}`;
  const given = text.replace('"next":{', `"next":{"deep":${deep},`);
  expect(given).not.toBe(text);
  expect(receive(given, sent, host)).toMatchObject({
    answer: "unknown",
    reason: { code: "unreadable", from: "package" },
    mayWrite: false,
  });
});

// tsx and the source loader, so that the second process needs no build.
const loaders = ["--import", "tsx", "--import", new URL("./helpers/editor-host-source.mjs", import.meta.url).href];

it("hands over through handTo() without the host's own variables", async () => {
  await settleWorkerRpc();
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const job = { ...right, tool: version };
  // Loaded first in the second process: it stops there if a variable of this one came along.
  const code = "if (process.env.EDITOR_HOST_SECRET) process.exit(3);";
  const probe = ["--import", `data:text/javascript,${encodeURIComponent(code)}`];
  process.env.EDITOR_HOST_SECRET = "ours";
  try {
    expect(spawnSync(process.execPath, [...probe, "-e", "0"]).status).toBe(3);
    const execArgv = [...probe, ...loaders];
    expect(handTo(pack(job), order(job), host.permit, { execArgv })).toMatchObject({
      answer: "next-draft",
      change: { x: 4100 },
      mayWrite: false,
    });
    expect(handTo(pack(job), order(job), null, { execArgv })).toMatchObject({
      answer: "refused",
      reason: { code: "unreadable", from: "permit" },
    });
  } finally {
    delete process.env.EDITOR_HOST_SECRET;
  }
}, 120_000);

it("reports the child's exit even when the package does not fit in the pipe", () => {
  const execArgv = ["--import", "data:text/javascript,process.exit(7)"];
  const large = handTo(text + " ".repeat(4_000_000), sent, host.permit, { execArgv });
  expect(large).toMatchObject({ answer: "unknown", reason: { code: "no-answer", found: "exit 7" }, mayWrite: false });
});

it("answers when the second process does not", () => {
  const stopped = handTo(text, sent, host.permit, { execArgv: ["--import", "data:text/javascript,process.exit(7)"] });
  expect(stopped).toMatchObject({ answer: "unknown", reason: { code: "no-answer", found: "exit 7" }, mayWrite: false });
  // It ends well and says nothing, or nothing a host can read.
  for (const [print, found] of [
    ["", "no output"],
    ["{", "unreadable output"],
    ["null", "unreadable output"],
  ] as const) {
    const code = `import{writeSync}from"node:fs";writeSync(1,${JSON.stringify(print)});process.exit(0)`;
    const silent = handTo(text, sent, host.permit, {
      execArgv: ["--import", `data:text/javascript,${encodeURIComponent(code)}`],
    });
    expect(silent, print).toMatchObject({ answer: "unknown", reason: { code: "no-answer", found }, mayWrite: false });
  }
  // Too long for a command line, so nothing starts at all.
  const unstarted = handTo(text, { ...sent, tool: "x".repeat(4_000_000) }, host.permit);
  expect(unstarted).toMatchObject({ answer: "unknown", reason: { code: "no-answer" }, mayWrite: false });
  expect(unstarted.reason.found).toMatch(/^E[A-Z0-9]+$/);
}, 30_000);

// About the process itself: the package on a pipe, a clean stderr, the version it reads, and that it
// ran the source, not a built dist/, which would answer the same.
it("runs as a second process", async () => {
  await settleWorkerRpc();
  const run = (version: string, env = process.env) =>
    spawnSync(
      process.execPath,
      [...loaders, "handoff.mjs", JSON.stringify({ sent: order({ ...right, tool: version }), permit: host.permit })],
      {
        cwd: fileURLToPath(new URL("../tools/editor-host/", import.meta.url)),
        input: pack({ ...right, tool: version }),
        encoding: "utf8",
        timeout: 50_000,
        env,
      },
    );
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const { result: good, entries } = entriesRun((env) => run(version, env));
  expect(entries).toEqual(["src/index.ts"]);
  expect(good.stderr).toBe("");
  expect(JSON.parse(good.stdout)).toMatchObject({ answer: "next-draft", change: { x: 4100 } });
  expect(JSON.parse(run("0.0.1").stdout)).toMatchObject({
    answer: "refused",
    reason: { code: "wrong-tool", installed: version },
  });
}, 120_000);

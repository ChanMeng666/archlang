/** release:ship refuses a PR the owner's yes and the review do not cover, and reads only the newest run of the workflow it waits for. */

import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import { SATELLITES } from "../scripts/release-prepare.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ship from "../scripts/release-ship.mjs";

const { later, merge, ownersYes, PACKAGES, parseArgs, prRefusals, runState, tagRelease, waitRun } = ship;

const SHA = "a".repeat(40);
const WORDS = "发布新版本";
const pull = (over: object = {}) => ({
  number: 7,
  state: "open",
  merged: false,
  draft: false,
  body: `Release\n\nOwner's yes for 1.76.0: "${WORDS}"\n`,
  base: { ref: "main" },
  head: { ref: "release/1.76.0", sha: SHA, repo: { full_name: "ChanMeng666/archlang" } },
  ...over,
});
const review = (over: object = {}) => ({ author_association: "OWNER", body: `reviewed ${SHA}\n\nmerge`, ...over });
const refusals = (pr: object, comments: object[] = [review()]) => prRefusals(pr, comments, { sha: SHA, yes: WORDS });

describe("release:ship", () => {
  it("ships a reviewed release PR that quotes the owner, and one already merged", () => {
    expect(refusals(pull())).toEqual([]);
    expect(refusals(pull({ state: "closed", merged: true }))).toEqual([]);
  });

  const withdrawn = review({ body: `withdrawn ${SHA}\r\nReason` });
  it("refuses a withdrawal after approval for the same head", () => {
    expect(refusals(pull(), [review(), withdrawn])).toEqual([expect.stringContaining("withdrawn")]);
    expect(refusals(pull(), [withdrawn])).toEqual([expect.stringContaining("withdrawn")]);
  });

  it.each([
    `withdrawn ${SHA}: B1 found`,
    `withdrawn ${SHA}\r\nB1 found`,
    `Withdrawn ${SHA}`,
    `\n  withdrawn: ${SHA}`,
    `\`withdrawn ${SHA}\``,
    `withdrawn \`${SHA.slice(0, 7)}\``,
    `WITHDRAWN ${SHA.toUpperCase()}`,
    "withdrawn",
    "Withdrawn, see B1",
    `withdrawn ${SHA.slice(0, 6)}`,
    `withdrawn ${SHA}0`,
    `withdrawn ${"b".repeat(40)}`,
  ])("honours the train withdrawal %j until the owner approves again", (body) => {
    const held = [review(), review({ body })];
    expect(refusals(pull(), held)).toEqual([expect.stringMatching(/withdraw/i)]);
    expect(refusals(pull(), [...held, review({ author_association: "COLLABORATOR" })])).toHaveLength(1);
    expect(refusals(pull(), [...held, review()])).toEqual([]);
  });

  it("treats an old comment edited into a withdrawal as a hold", () => {
    const created_at = "2026-12-01T00:00:00Z";
    const approval = review({ created_at: "2026-12-02T00:00:00Z" });
    const old = { ...withdrawn, created_at, updated_at: created_at };
    expect(refusals(pull(), [old, approval])).toEqual([]);
    const edited = { ...old, updated_at: "2026-12-03T00:00:00Z" };
    expect(refusals(pull(), [edited, approval])).toEqual([expect.stringMatching(/withdraw/i)]);
  });

  it("explains how to resolve an edited hold and re-approve the full release head", () => {
    const hold = {
      ...withdrawn,
      body: `withdrawn ${SHA.slice(0, 7)}`,
      author_association: "COLLABORATOR",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-02T00:00:00Z",
    };
    const later = review({ created_at: "2026-12-03T00:00:00Z" });
    for (const body of [hold.body, "withdrawn ???", `withdrawn ${SHA} ${"x".repeat(60_000)}`]) {
      const [message] = refusals(pull(), [withdrawn, { ...hold, body }, later]);
      expect(message).toContain("edited withdrawal");
      expect(message).toContain("author prefix the comment with `Resolved: `");
      expect(message).toContain("the owner must post");
      expect(message).toContain("release PR #7");
      expect(message).toContain(`first line \`reviewed ${SHA}\``);
      expect(message.length).toBeLessThan(700);
    }
    const resolved = { ...hold, body: `Resolved: ${hold.body}` };
    expect(refusals(pull(), [resolved, { ...later, author_association: "COLLABORATOR" }])).toHaveLength(1);
    expect(refusals(pull(), [resolved, later])).toEqual([]);
    expect(refusals(pull(), [withdrawn])[0]).not.toContain("edited withdrawal");
  });

  it("requires a review of the current head without asking to clear another known pin's hold", () => {
    const other = "b".repeat(40);
    const thread = [
      review({ body: `reviewed ${other}` }),
      review({ body: `withdrawn ${other}`, updated_at: "2026-12-02T00:00:00Z" }),
    ];
    const [message] = refusals(pull(), thread);
    expect(message).toContain(`first line \`reviewed ${SHA}\``);
    expect(message).not.toContain("Resolved:");
    expect(refusals(pull(), [...thread, review()])).toEqual([]);
  });

  it("honours collaborator holds but only the owner's exact first line can approve", () => {
    const hold = { ...withdrawn, author_association: "COLLABORATOR" };
    expect(refusals(pull(), [review(), hold])).toHaveLength(1);
    expect(refusals(pull(), [review(), hold, review()])).toEqual([]);
    expect(refusals(pull(), [review({ author_association: "COLLABORATOR" })])).toHaveLength(1);
    for (const body of [` reviewed ${SHA}`, `reviewed ${SHA}: ok`, `Reviewed ${SHA}`, `reviewed ${SHA.slice(0, 7)}`])
      expect(refusals(pull(), [review({ body })]), body).toHaveLength(1);
  });

  it("accepts review after withdrawal, including a renewed review", () => {
    expect(refusals(pull(), [withdrawn, review()])).toEqual([]);
    expect(refusals(pull(), [review(), withdrawn, review()])).toEqual([]);
  });

  it("uses the owner's creation times across pages, then comment order for ties", () => {
    const early = { created_at: "2026-12-01T00:00:00Z" };
    const late = { created_at: "2026-12-01T00:01:00Z" };
    expect(refusals(pull(), [{ ...withdrawn, ...late }, review(early)])).toEqual([
      expect.stringContaining("withdrawn"),
    ]);
    expect(refusals(pull(), [review(late), { ...withdrawn, ...early }])).toEqual([]);
    expect(refusals(pull(), [review(early), { ...withdrawn, ...early }])).toEqual([
      expect.stringContaining("withdrawn"),
    ]);
    const noise = [
      { ...withdrawn, author_association: "NONE" },
      review({ body: `not withdrawn ${SHA}` }),
      review({ body: `FYI\nwithdrawn ${SHA}` }),
    ];
    expect(refusals(pull(), [review(), ...noise])).toEqual([]);
    expect(refusals(pull(), [review(), withdrawn, review({ author_association: "NONE" })])).toHaveLength(1);
  });

  it.each([
    ["no quote of the owner", pull({ body: "Release" }), [review()], /yes for 1\.76\.0/],
    ["an empty body", pull({ body: null }), [review()], /yes for/],
    ["an earlier release's yes", pull({ body: `Owner's yes for 1.75.0: "${WORDS}"` }), [review()], /yes for 1\.76\.0/],
    [
      "words that only contain those given",
      pull({ body: `Owner's yes for 1.76.0: "先不要${WORDS}"` }),
      [review()],
      /yes for/,
    ],
    ["closed unmerged", pull({ state: "closed" }), [review()], /closed/],
    ["draft", pull({ draft: true }), [review()], /draft/],
    ["another base", pull({ base: { ref: "next" } }), [review()], /base/],
    ["a fork", pull({ head: { ...pull().head, repo: { full_name: "x/archlang" } } }), [review()], /repository/],
    ["an ordinary branch", pull({ head: { ...pull().head, ref: "fix/x" } }), [review()], /release\/<version>/],
    ["a moved head", pull({ head: { ...pull().head, sha: "b".repeat(40) } }), [review()], /not the reviewed/],
    ["no review", pull(), [], /reviewed/],
    ["a nonbreaking space after the head", pull(), [review({ body: `reviewed ${SHA}\u00a0` })], /reviewed/],
    ["a review of another head", pull(), [review({ body: `reviewed ${"b".repeat(40)}` })], /reviewed/],
    ["a stranger's review", pull(), [review({ author_association: "NONE" })], /reviewed/],
    ["a review line that is not first", pull(), [review({ body: `ok\nreviewed ${SHA}` })], /reviewed/],
  ] as [string, object, object[], RegExp][])("refuses %s", (_, pr, comments, why) => {
    const got = refusals(pr, comments);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(why);
  });

  it("reads the owner's words for one version only", () => {
    const body = "x\r\nOwner's yes for 1.75.0: 「旧」\r\nOwner's yes for 1.76.0: 「新的 \"话\"」\r\n";
    expect(ownersYes(body, "1.76.0")).toBe('新的 "话"');
    expect(ownersYes(body, "1.77.0")).toBeUndefined();
    expect(ownersYes(null, "1.76.0")).toBeUndefined();
  });

  it("asks for the number, the full head and the owner's words", () => {
    expect(parseArgs(["7", "--sha", SHA, "--yes", WORDS])).toEqual({ pr: 7, sha: SHA, yes: WORDS, out: undefined });
    expect(() => parseArgs(["--sha", SHA, "--yes", WORDS])).toThrow(/number/);
    expect(() => parseArgs(["7", "--sha", "abc123", "--yes", WORDS])).toThrow(/40/);
    expect(() => parseArgs(["7", "--sha", SHA])).toThrow(/owner's words/);
    expect(parseArgs(["7", "--sha", SHA, "--yes", "发"]).yes).toBe("发");
  });

  it("judges the newest run of the named workflow", () => {
    const run = (id: number, conclusion: string | null, path = "release.yml") => ({
      id,
      path: `.github/workflows/${path}`,
      status: conclusion === null ? "in_progress" : "completed",
      conclusion,
    });
    expect(runState([], "release.yml").state).toBe("waiting");
    expect(runState([run(1, "success"), run(2, null)], "release.yml").state).toBe("waiting");
    expect(runState([run(2, "success"), run(1, "failure")], "release.yml").state).toBe("green");
    expect(runState([run(1, "cancelled")], "release.yml").state).toBe("red");
    expect(runState([run(1, "success", "ci.yml")], "release.yml").state).toBe("waiting");
  });

  it("prepares every independently bumped npm package that release:ship waits for", () => {
    // The release sets the core version directly and pins the MCP shim with it.
    // The CJK font moves by hand together with its exact core pin and hash.
    const separate = new Set([".", "packages/mcp", "packages/font-cjk"]);
    const prepared = new Set<string>(SATELLITES.map(({ dir }) => dir));
    expect(PACKAGES.filter((dir: string) => !separate.has(dir) && !prepared.has(dir))).toEqual([]);
  });

  it("reads back the packages release.yml verifies, and names files that exist", () => {
    const root = new URL("../", import.meta.url);
    const text = (p: string) => readFileSync(new URL(p, root), "utf8");
    const verify = text(".github/workflows/release.yml").replace(/\r\n/g, "\n").split("\n  verify:\n")[1]!;
    const listed = /run: node scripts\/check-npm-version\.mjs --wait (.+)/.exec(verify)?.[1]?.split(" ");
    expect([...PACKAGES].sort()).toEqual([...(listed ?? [])].sort());
    for (const f of ["release.yml", "publish-openvsx.yml", "ci.yml"])
      expect(existsSync(new URL(`.github/workflows/${f}`, root)), f).toBe(true);
    expect(text(".github/workflows/release.yml")).toContain("name: openai-plugin");
    expect([later("1.10.0", "1.9.9"), later("1.9.9", "1.9.9")]).toEqual([true, false]);
  });
});

const MERGE = "c".repeat(40);
const ciRun = (id: number, conclusion: string | null, path = "ci.yml") => ({
  id,
  path: `.github/workflows/${path}`,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  html_url: `run/${id}`,
});

/** A GitHub that answers from `state`, and records every write. `state.pulls`/`state.runs` advance one per read. */
function fakeGitHub(over: Record<string, unknown> = {}) {
  const state = {
    pulls: [pull({ mergeable_state: "clean" })] as Record<string, unknown>[],
    runs: [[ciRun(1, "success")]] as object[][],
    tags: [] as object[],
    comments: [[review()]] as object[][],
    npm: "1.75.0",
    main: { red: false } as object,
    ...over,
  };
  const writes: { path: string; body: unknown }[] = [];
  const next = <T>(list: T[]): T => (list.length > 1 ? list.shift()! : list[0]!);
  const gh = (args: string[], input?: string): string => {
    const path = args.find((a) => a.startsWith("repos/"))!.replace("repos/ChanMeng666/archlang/", "");
    if (args.includes("-X")) {
      writes.push({ path, body: JSON.parse(input!) });
      return JSON.stringify({ sha: MERGE });
    }
    if (path.startsWith("contents/package.json")) return '{"version":"1.76.0"}';
    if (path.startsWith("issues/7/comments")) return JSON.stringify(next(state.comments));
    if (path === "pulls/7") return JSON.stringify(next(state.pulls));
    if (path.startsWith("actions/runs")) return JSON.stringify({ workflow_runs: next(state.runs) });
    if (path.startsWith("git/matching-refs")) return JSON.stringify(state.tags);
    if (path.startsWith("git/tags/")) return JSON.stringify({ object: { sha: MERGE } });
    throw new Error(`unexpected read ${path}`);
  };
  const io = { gh, sleep: async () => {}, npmLatest: async () => state.npm, mainState: () => state.main };
  return { io, writes };
}

describe("release:ship, the steps that write", () => {
  const args = { pr: 7, sha: SHA, yes: WORDS };
  const clean = pull({ mergeable_state: "clean" });

  it("merges exactly the reviewed head once CI is green and GitHub agrees", async () => {
    const { io, writes } = fakeGitHub({
      pulls: [clean, pull({ mergeable_state: "blocked" }), pull({ mergeable_state: "blocked" }), clean],
      runs: [[ciRun(1, null)], [ciRun(1, "success")]],
    });
    expect(await merge(args, io)).toEqual({ version: "1.76.0", commit: MERGE });
    expect(writes).toEqual([{ path: "pulls/7/merge", body: { sha: SHA, merge_method: "merge" } }]);
  });

  it("refuses a withdrawal on the next page during the CI wait before writing anything", async () => {
    const page = [review(), ...Array.from({ length: 99 }, () => review({ body: "status" }))];
    const { io, writes } = fakeGitHub({
      comments: [[review()], page, [review({ body: `withdrawn ${SHA}` })]],
      runs: [[ciRun(1, null)], [ciRun(1, "success")]],
    });
    await expect(merge(args, io)).rejects.toThrow(/withdrawn/);
    expect(writes).toEqual([]);
  });

  it("waits for CI even when GitHub already calls the PR clean", async () => {
    const { io, writes } = fakeGitHub({ runs: [[ciRun(1, null)], [ciRun(1, "failure")]] });
    await expect(merge(args, io)).rejects.toThrow(/CI failed/);
    expect(writes).toEqual([]);
  });

  it("goes on from a PR that is already merged, without merging again", async () => {
    const done = pull({ state: "closed", merged: true, merge_commit_sha: MERGE });
    for (const npm of ["1.75.0", "1.76.0"]) {
      const { io, writes } = fakeGitHub({ pulls: [done], npm });
      expect(await merge(args, io)).toEqual({ version: "1.76.0", commit: MERGE });
      expect(writes).toEqual([]);
    }
  });

  const moved = pull({ mergeable_state: "clean", head: { ...pull().head, sha: "b".repeat(40) } });
  it.each([
    ["the head moves while it waits", { pulls: [clean, moved] }, /head moved/],
    ["main moved on", { pulls: [clean, pull({ mergeable_state: "behind" })] }, /behind/],
    ["someone closes the PR", { pulls: [clean, pull({ state: "closed" })] }, /closed/],
    ["the PR's CI is red", { runs: [[ciRun(1, "failure")]] }, /CI failed/],
    ["CI was cancelled", { runs: [[ciRun(1, "cancelled")]] }, /CI failed/],
    ["another required check never clears", { pulls: [clean, pull({ mergeable_state: "blocked" })] }, /blocked/],
    ["main cannot be read", { main: { red: undefined, why: "timeout" } }, /cannot tell/],
    ["npm has this version", { npm: "1.76.0" }, /not later/],
    [
      "an old merged PR after a later release",
      { npm: "1.77.0", pulls: [pull({ state: "closed", merged: true, merge_commit_sha: MERGE })] },
      /later 1\.77\.0/,
    ],
  ] as [string, Record<string, unknown>, RegExp][])("writes nothing when %s", async (_, over, why) => {
    const { io, writes } = fakeGitHub(over);
    await expect(merge(args, io)).rejects.toThrow(why);
    expect(writes).toEqual([]);
  });

  it("does not merge while main is red", async () => {
    const { io, writes } = fakeGitHub({
      main: { red: true, running: 0, run: { id: 3, sha: MERGE, state: "failure", url: "run/3" } },
    });
    await expect(merge(args, io)).rejects.toThrow(/main is red/);
    expect(writes).toEqual([]);
  });

  it("rechecks the release head after merge CI, immediately before creating a tag", async () => {
    const hold = review({ body: `Withdrawn ${SHA.slice(0, 7)}: blocker` });
    const { io, writes } = fakeGitHub({
      pulls: [pull({ merged: true, state: "closed", merge_commit_sha: MERGE })],
      comments: [[review()], [review(), hold]],
    });
    expect(await merge(args, io)).toEqual({ version: "1.76.0", commit: MERGE });
    await waitRun(MERGE, "ci.yml", 1, io);
    expect(() => tagRelease("v1.76.0", MERGE, io, args)).toThrow(/withdraw/i);
    expect(writes).toEqual([]);
  });

  const merged = pull({ state: "closed", merged: true, merge_commit_sha: MERGE });
  const tag = { ref: "refs/tags/v1.76.0", object: { type: "commit", sha: MERGE } };
  const held = [review(), review({ body: `withdrawn ${SHA}` })];

  function release(over: Record<string, unknown>, live = "1.75.0", onStage?: () => void) {
    const { io, writes } = fakeGitHub({
      pulls: [merged],
      runs: [[ciRun(1, "success"), ciRun(2, "success", "release.yml"), ciRun(3, "success", "publish-openvsx.yml")]],
      ...over,
    });
    const steps: string[] = [];
    const report: string[] = [];
    const waits: string[] = [];
    const errors: string[] = [];
    const run = (entry = ship.main, overrides: object = {}, extra: string[] = []) =>
      entry(["7", "--sha", SHA, "--yes", WORDS, ...extra], {
        ...io,
        error: (line: string) => errors.push(line),
        sleep: async (_ms: number, signal: AbortSignal) => {
          await new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => {
              steps.push("polling stopped");
              resolve();
            });
          });
        },
        waitRun: (commit: string, path: string, minutes: number, polling = io) => {
          waits.push(`${commit} ${path} ${minutes}`);
          return waitRun(commit, path, minutes, polling);
        },
        verify: async (
          name: string,
          _version: string,
          advise: (text: string) => void,
          missing: (name: string) => void,
        ) => {
          steps.push(`verify ${name}`);
          if (over.missingBundle) advise("gh run rerun --job <id>");
          if (typeof over.missingStore === "string") missing(over.missingStore);
          return !over.missingBundle && !over.missingStore;
        },
        clawhub: (args: string[]) => {
          if (args[0] === "inspect") steps.push("inspect");
          if (args[0] === "skill") steps.push(args.join(" "));
          return { status: 0, stdout: live };
        },
        stageSkill: (name: string) => {
          steps.push(`stage ${name}`);
          onStage?.();
          return "staged";
        },
        openaiZip: (commit: string) => {
          steps.push(`ZIP ${commit}`);
          return { ok: true, note: "OpenAI ZIP ready" };
        },
        report: (line: string) => report.push(line),
        ...overrides,
      });
    return { run, writes, steps, report, waits, errors, gh: io.gh };
  }

  const publishRuns = (npm: string, stores: string | null) => [
    [ciRun(1, "success"), ciRun(2, npm, "release.yml"), ciRun(3, stores, "publish-openvsx.yml")],
  ];

  it.each(["Open VSX", "VS Code Marketplace"])(
    "finishes the other steps and reports a missing %s",
    async (store) => {
      const r = release({ runs: publishRuns("success", "failure"), missingStore: `${store} 1.4.0` });
      expect(await r.run(ship.cli)).toBe(1);
      expect(r.errors).toEqual(["release-ship: a channel or step above is not done"]);
      expect(r.steps).toEqual([
        "verify v1.76.0",
        "inspect",
        "stage v1.76.0",
        'skill publish "staged" --slug archlang --name ArchLang --version 1.76.0',
        `ZIP ${MERGE}`,
      ]);
      const summary = r.report.join("\n");
      expect(summary).toContain(`Missing: ${store} 1.4.0`);
      expect(summary).not.toContain("Both stores already serve the new version");
      expect(summary).toContain("publish-openvsx.yml failed: run/3");
      expect(summary).toContain("gh run rerun 3 --failed");
      expect(summary).toContain("same release:ship command");
      expect(summary).toContain("ClawHub: 1.76.0 submitted");
      expect(summary).toContain("Upload the ZIP");
    },
    5_000,
  );

  it("requires a green store run even if read-back succeeds, then resumes without publishing twice", async () => {
    const state = { tags: [tag], npm: "1.76.0", runs: publishRuns("success", "failure") };
    const failed = release(state, "1.76.0");
    await expect(failed.run()).rejects.toThrow(/not done/);
    expect(failed.report.join("\n")).toContain("gh run rerun 3 --failed");
    expect(failed.report.join("\n")).not.toContain("Missing:");
    expect(failed.report.join("\n")).toContain("Both stores already serve the new version.");
    const resumed = release({ ...state, runs: publishRuns("success", "success") }, "1.76.0");
    expect(await resumed.run(ship.cli)).toBe(0);
    expect(resumed.errors).toEqual([]);
    expect(resumed.writes).toEqual([]);
    expect(resumed.steps).toEqual(["verify v1.76.0", "inspect", `ZIP ${MERGE}`]);
    expect(resumed.report.join("\n")).not.toMatch(/failed|rerun|Missing:/);
  }, 5_000);

  it.each(["success", "failure"])(
    "stops at release.yml failure with store result %s",
    async (stores) => {
      const r = release({ tags: [tag], runs: publishRuns("failure", stores) });
      await expect(r.run()).rejects.toThrow(/^release\.yml failed: run\/2\n +gh run rerun 2 --failed/);
      expect([r.writes, r.steps]).toEqual([[], []]);
      expect(r.report).toEqual(stores === "failure" ? ["publish-openvsx.yml failed: run/3"] : []);
    },
    5_000,
  );

  it("reports only the failed release when it cancels the store timer", async () => {
    const r = release({ tags: [tag], runs: publishRuns("failure", null) });
    const timer = vi.fn((ms: number, signal: AbortSignal) => sleep(ms, undefined, { signal }));
    expect(await r.run(ship.cli, { sleep: timer })).toBe(1);
    await setImmediate(); // The cancelled timer can reject after cli returns.
    expect(timer).toHaveBeenCalledOnce();
    expect(timer.mock.calls[0]![1].aborted).toBe(true);
    expect(r.errors).toEqual([expect.stringContaining("release.yml failed: run/2")]);
    expect([r.writes, r.steps, r.report]).toEqual([[], [], []]);
  }, 5_000);

  it("still reports a separate store error after stopping the poll", async () => {
    const r = release({ tags: [tag], runs: publishRuns("failure", null) });
    const fail = (_ms: number, signal: AbortSignal) =>
      new Promise<void>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("separate store failure")));
      });
    expect(await r.run(ship.cli, { sleep: fail })).toBe(1);
    await setImmediate();
    expect(r.report).toEqual(["separate store failure"]);
  }, 5_000);

  const pluginZip = "archlang-plugin-1.76.0.zip";
  async function fetchZip(out: string | undefined, extract: (file: string) => void, stores = "success") {
    const r = release({ tags: [tag], runs: publishRuns("success", stores) }, "1.76.0");
    let command: string[] = [];
    const gh = (args: string[]) => {
      if (args[0] !== "run") return r.gh(args);
      command = args;
      extract(join(args.at(-1)!, pluginZip));
      return "";
    };
    const extra = out === undefined ? [] : ["--out", out];
    const status = await r.run(ship.cli, { gh, openaiZip: ship.openaiZip }, extra);
    expect(command.slice(0, -1)).toEqual([
      "run",
      "download",
      "2",
      "-R",
      "ChanMeng666/archlang",
      "-n",
      "openai-plugin",
      "-D",
    ]);
    return { status, download: command.at(-1)!, summary: r.report.join("\n") };
  }

  it("cleans up the download and staging file when the ZIP destination is occupied", async () => {
    const out = mkdtempSync(join(tmpdir(), "ship out-"));
    const occupied = join(out, pluginZip);
    mkdirSync(occupied);
    writeFileSync(join(occupied, "keep"), "unrelated");
    const result = await fetchZip(out, (file) => writeFileSync(file, "fresh", { flag: "wx" }));
    expect(result.status).toBe(1);
    expect(readFileSync(join(occupied, "keep"), "utf8")).toBe("unrelated");
    expect(result.summary).toContain("npm run build:openai-plugin");
    expect(result.summary).not.toMatch(/ZIP ready|Upload the ZIP/);
    expect({ downloadLeft: existsSync(result.download), files: readdirSync(out) }).toEqual({
      downloadLeft: false,
      files: [pluginZip],
    });
  }, 5_000);

  it.each([
    { signal: "SIGINT", rejects: true },
    { signal: "SIGTERM", rejects: true },
    { signal: "SIGINT", rejects: false },
    { signal: "SIGTERM", rejects: false },
  ])(
    "discards the partial ZIP on $signal (child rejects = $rejects)",
    async ({ signal, rejects }) => {
      const out = mkdtempSync(join(tmpdir(), "ship out-"));
      const previous = join(out, pluginZip);
      writeFileSync(previous, "previous");
      const signals = new EventEmitter();
      const kill = vi.fn();
      const startDownload = (args: string[]) => {
        writeFileSync(join(args.at(-1)!, pluginZip), "partial", { flag: "wx" });
        const done = Promise.resolve().then(() => {
          signals.emit(signal);
          if (rejects) {
            const error = new Error(`Command failed: gh ${args.join(" ")}`);
            throw Object.assign(error, { signal, stderr: "killed" });
          }
        });
        return Object.assign(done, { child: { kill } });
      };
      const r = release({ tags: [tag] }, "1.76.0");
      expect(await r.run(ship.cli, { signals, startDownload, openaiZip: ship.openaiZip }, ["--out", out])).toBe(1);
      expect(kill).toHaveBeenCalledOnce();
      expect(signals.eventNames()).toEqual([]);
      expect(r.report.join("\n")).toContain("ZIP download interrupted");
      expect(r.report.join("\n")).not.toMatch(/ZIP ready|Upload the ZIP|Command failed|archlang-openai-|killed/);
      expect(readdirSync(out)).toEqual([pluginZip]);
      expect(readFileSync(previous, "utf8")).toBe("previous");
    },
    5_000,
  );

  it.each([
    ["stderr", "artifact expired try again"],
    ["path", "cannot write <download>"],
    ["signal", "download terminated by signal"],
    ["buffer", "download output exceeded the buffer limit"],
  ])(
    "keeps a rejected download on one line without the scratch path (%s)",
    async (kind, detail) => {
      const out = mkdtempSync(join(tmpdir(), "ship out-"));
      const r = release({ tags: [tag] }, "1.76.0");
      let scratch = "";
      const startDownload = (args: string[]) => {
        scratch = args.at(-1)!;
        const error = new Error(`Command failed: gh ${args.join(" ")}\nprivate detail`);
        const stderr = kind === "stderr" ? "  artifact expired\r\ntry again\n" : "";
        return Promise.reject(
          Object.assign(error, {
            stderr: kind === "path" ? `cannot write ${scratch}` : stderr,
            signal: kind === "signal" ? "SIGTERM" : null,
            code: kind === "buffer" ? "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" : 1,
          }),
        );
      };
      expect(await r.run(ship.cli, { startDownload, openaiZip: ship.openaiZip }, ["--out", out])).toBe(1);
      const output = [...r.report, ...r.errors].join("\n");
      expect(scratch).not.toBe("");
      expect(output).not.toContain(scratch);
      expect(output).not.toMatch(/Command failed|private detail|Upload the ZIP/);
      expect(output.split("\n")).toContain(
        `- OpenAI: no new ZIP in --out (gh run download 2: ${detail}); build it from v1.76.0: npm run build:openai-plugin`,
      );
      expect(existsSync(scratch)).toBe(false);
      expect(readdirSync(out)).toEqual([]);
    },
    5_000,
  );

  it.each([false, true])(
    "removes a new --out only if still empty after failure (sibling = %s)",
    async (sibling) => {
      const out = join(mkdtempSync(join(tmpdir(), "ship out-")), "new");
      const result = await fetchZip(out, (file) => {
        writeFileSync(file, "partial", { flag: "wx" });
        if (sibling) writeFileSync(join(out, "keep"), "unrelated");
        throw new Error("download failed");
      });
      expect(result.status).toBe(1);
      expect(existsSync(result.download)).toBe(false);
      expect(existsSync(out)).toBe(sibling);
      expect(result.summary).not.toContain("Could not clean up");
      if (sibling) expect(readFileSync(join(out, "keep"), "utf8")).toBe("unrelated");
    },
    5_000,
  );

  it.each(["ETIMEDOUT", "ENOSPC"])(
    "keeps the previous ZIP and unrelated files on %s",
    async (code) => {
      const out = mkdtempSync(join(tmpdir(), "ship 输出-"));
      const other = ".archlang-openai-ABC123.zip";
      writeFileSync(join(out, other), "unrelated");
      writeFileSync(join(out, pluginZip), "previous");
      const result = await fetchZip(out, (file) => {
        writeFileSync(file, "partial", { flag: "wx" });
        throw Object.assign(new Error(code), { code });
      });
      expect(result.status).toBe(1);
      expect(result.summary).toContain(`no new ZIP in --out (${code})`);
      expect(result.summary).not.toMatch(/ZIP ready|Upload the ZIP/);
      expect(existsSync(result.download)).toBe(false);
      expect(readdirSync(out).sort()).toEqual([other, pluginZip]);
      expect(readFileSync(join(out, pluginZip), "utf8")).toBe("previous");
      expect(readFileSync(join(out, other), "utf8")).toBe("unrelated");
    },
    5_000,
  );

  it("without --out keeps the reported ZIP and discards failed downloads", async () => {
    const ready = await fetchZip(undefined, (file) => writeFileSync(file, "complete", { flag: "wx" }));
    const path = join(ready.download, pluginZip);
    expect(ready.status).toBe(0);
    expect(ready.summary).toContain(`OpenAI ZIP ready at ${path} (`);
    expect(ready.summary).toContain("Upload the ZIP");
    const failed = await fetchZip(undefined, (file) => {
      writeFileSync(file, "partial", { flag: "wx" });
      throw new Error("download interrupted");
    });
    expect(failed.status).toBe(1);
    expect(failed.summary).toContain("OpenAI: no ZIP (download interrupted)");
    expect(failed.summary).not.toMatch(/ZIP ready|Upload the ZIP/);
    expect(existsSync(failed.download)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe("complete");
  }, 5_000);

  it("resumes with --out by replacing only the downloaded plugin ZIP", async () => {
    const out = mkdtempSync(join(tmpdir(), "ship out-"));
    const file = pluginZip;
    const other = join(out, "archlang-plugin-1.75.0.zip");
    writeFileSync(other, "keep");
    const download = async (stores: string, content: string) => {
      const result = await fetchZip(
        out,
        (path) => {
          // gh run download opens the destination exclusively.
          writeFileSync(path, content, { flag: "wx" });
          if (content === "partial") throw new Error("download interrupted");
        },
        stores,
      );
      if (content !== "partial") expect(result.summary).toContain(`OpenAI ZIP ready at ${join(out, file)} (`);
      expect(existsSync(result.download)).toBe(false);
      expect(readdirSync(out).sort()).toEqual(["archlang-plugin-1.75.0.zip", file]);
      return result.status;
    };
    expect(await download("failure", "first")).toBe(1);
    expect(readFileSync(join(out, file), "utf8")).toBe("first");
    expect(await download("success", "second")).toBe(0);
    expect(readFileSync(join(out, file), "utf8")).toBe("second");
    expect(await download("success", "partial")).toBe(1);
    expect(readFileSync(join(out, file), "utf8")).toBe("second");
    expect(readFileSync(other, "utf8")).toBe("keep");
  }, 5_000);

  it("reports the failed store run before read-back can throw", async () => {
    const r = release({ tags: [tag], runs: publishRuns("success", "failure") });
    await expect(
      r.run(ship.main, {
        verify: ship.verify,
        channels: () => {
          expect(r.report).toEqual(["publish-openvsx.yml failed: run/3"]);
          throw new Error("manifest read failed (502)");
        },
      }),
    ).rejects.toThrow("manifest read failed (502)");
    expect(r.report.join("\n")).not.toContain("rerun");
  }, 5_000);

  it("keeps the store link and ZIP fallback when the ZIP run lookup fails", async () => {
    const r = release({ tags: [tag], runs: publishRuns("success", "failure") });
    let readingZip = false;
    const gh = (args: string[]) => {
      if (readingZip && args.at(-1)?.includes("/actions/runs")) throw new Error("502 reading runs");
      return r.gh(args);
    };
    const verify = async () => {
      readingZip = true;
      return true;
    };
    expect(await r.run(ship.cli, { gh, verify, openaiZip: ship.openaiZip })).toBe(1);
    const summary = r.report.join("\n");
    expect(summary).toContain("publish-openvsx.yml failed: run/3");
    expect(summary).toContain("OpenAI: no ZIP (502 reading runs)");
    expect(summary).toContain("npm run build:openai-plugin");
    expect(summary).not.toContain("Upload the ZIP");
  }, 5_000);

  it("checks for a new hold after ClawHub and ZIP before either retry hint", async () => {
    const comments = [[review()]];
    const r = release({ tags: [tag], comments, runs: publishRuns("success", "failure"), missingBundle: true });
    const openaiZip = () => {
      comments[0] = held;
      return { ok: true, note: "OpenAI ZIP ready" };
    };
    expect(await r.run(ship.cli, { openaiZip })).toBe(1);
    const summary = [...r.report, ...r.errors].join("\n");
    expect(summary).toContain("ClawHub: 1.76.0 submitted");
    expect(summary).toContain("Review hold after tagging");
    expect(summary).toContain("Do not upload");
    expect(summary).not.toMatch(/No new ClawHub|gh run rerun|--failed|Upload the ZIP|same release:ship command/);
  }, 5_000);

  it.each([true, false])(
    "explains store timeouts with a previously observed run: %s",
    async (seen) => {
      const pending = ciRun(3, null, "publish-openvsx.yml");
      const runs = [[ciRun(1, "success")], [ciRun(2, "success", "release.yml")], seen ? [pending] : [], []];
      const r = release({ tags: [tag], runs });
      vi.useFakeTimers();
      try {
        const sleep = async () => vi.advanceTimersByTime(31 * 60_000);
        expect(await r.run(ship.cli, { sleep })).toBe(1);
      } finally {
        vi.useRealTimers();
      }
      const summary = r.report.join("\n");
      expect(summary).toContain("publish-openvsx.yml: still waiting");
      if (seen) {
        expect(summary).toContain("run/3");
        expect(summary).not.toContain("did not start");
      } else {
        expect(summary).toContain("Check why publish-openvsx.yml did not start");
        expect(summary).not.toContain("run/3");
      }
      expect(summary).not.toMatch(/gh run rerun|--failed/);
      expect(r.steps).toContain(`ZIP ${MERGE}`);
    },
    5_000,
  );

  it.each(["Open VSX 1.4.0", "jsDelivr 1.76.0"])(
    "reports real channel probe failures for %s",
    async (missingName) => {
      const names = [...PACKAGES, "GitHub Release", "VS Code Marketplace 1.4.0", "Open VSX 1.4.0", "jsDelivr 1.76.0"];
      const checks = names.map((name) => [name, async () => name !== missingName]);
      const r = release({ tags: [tag], runs: publishRuns("success", "failure") });
      vi.useFakeTimers();
      try {
        const sleep = async () => vi.advanceTimersByTime(11 * 60_000);
        expect(await r.run(ship.cli, { verify: ship.verify, channels: () => checks, sleep })).toBe(1);
      } finally {
        vi.useRealTimers();
      }
      const summary = r.report.join("\n");
      expect(summary).toContain(`Missing: ${missingName}`);
      expect(summary.includes("Both stores already serve the new version")).toBe(missingName.startsWith("jsDelivr"));
    },
    5_000,
  );

  it("keeps the release.yml recovery step in the release checklist", () => {
    const checklist = readFileSync(new URL("../.claude/commands/release-check.md", import.meta.url), "utf8");
    const section = checklist.slice(checklist.indexOf("## After the tag"), checklist.indexOf("- **Tag the moment"));
    expect(section.replaceAll(/\s+/g, " ")).toContain(
      "`release.yml` failure stops it. With approval, fix or rerun the failed steps and repeat `release:ship` unchanged.",
    );
  });

  it("stops polling a pending store run when release.yml fails", async () => {
    const runs = [
      [ciRun(1, "success")],
      [ciRun(2, "failure", "release.yml")],
      [ciRun(3, null, "publish-openvsx.yml")],
      [ciRun(3, "success", "publish-openvsx.yml")],
    ];
    const r = release({ tags: [tag], runs });
    await expect(r.run()).rejects.toThrow(/release\.yml failed: run\/2/);
    expect(r.steps).toEqual(["polling stopped"]);
  }, 5_000);

  it("keeps failed jobs stopped on a held resume or loss of approval before ClawHub", async () => {
    for (const comments of [[held], [[review()], held], [[review()], null]]) {
      const alreadyHeld = comments[0] === held;
      const r = release({ comments, tags: [tag], runs: publishRuns("success", "failure"), missingBundle: true });
      expect(await r.run(ship.cli)).toBe(1);
      expect(r.writes).toEqual([]);
      expect(r.steps).toEqual(["verify v1.76.0", "inspect", ...(alreadyHeld ? [] : ["stage v1.76.0"]), `ZIP ${MERGE}`]);
      const summary = [...r.report, ...r.errors].join("\n");
      expect(summary).toContain("Review hold after tagging");
      expect(summary).toContain("publish-openvsx.yml failed: run/3");
      expect(summary).toContain("Leave failed jobs stopped");
      expect(summary).toContain("Do not upload");
      expect(summary).not.toMatch(/gh run rerun|--failed|Upload the ZIP|same release:ship command/);
    }
  }, 5_000);

  it("keeps a withdrawn release stopped up to the tag, including on resume with no matching tag", async () => {
    for (const over of [
      { comments: [[review()], held] },
      { comments: [held] },
      { comments: [held], tags: [{ ...tag, object: { type: "commit", sha: SHA } }] },
      { comments: [held], tags: [{ ...tag, ref: `${tag.ref}-rc` }] },
      { comments: [held], tags: [tag], pulls: [clean] },
      { comments: [held], tags: [tag], pulls: [{ ...merged, draft: true }] },
      { comments: [[]], tags: [tag] },
    ]) {
      const r = release(over);
      await expect(r.run()).rejects.toThrow(/may not ship/);
      expect([r.writes, r.steps, r.report]).toEqual([[], [], []]);
    }
  }, 5_000);

  it("finishes read-back and instructions but withholds ClawHub after a withdrawal on a new or existing tag", async () => {
    for (const fresh of [true, false]) {
      const comments = [[review()]];
      const r = fresh
        ? release({ comments }, "1.75.0", () => {
            comments[0] = held; // After verification and staging, just before the last possible write.
          })
        : release({
            comments: [held],
            tags: [{ ...tag, object: { type: "tag", sha: "d".repeat(40) } }],
            npm: "1.76.0",
          });
      await expect(r.run()).rejects.toThrow(/ClawHub/);
      expect(r.writes).toEqual(fresh ? [{ path: "git/refs", body: { ref: tag.ref, sha: MERGE } }] : []);
      expect(r.waits).toEqual([`${MERGE} ci.yml 40`, `${MERGE} release.yml 60`, `${MERGE} publish-openvsx.yml 30`]);
      expect(r.steps).toEqual(["verify v1.76.0", "inspect", ...(fresh ? ["stage v1.76.0"] : []), `ZIP ${MERGE}`]);
      const summary = r.report.join("\n");
      expect(summary).toContain(`withdrawn ${SHA}`);
      expect(summary).toContain("release PR #7");
      expect(summary).toContain("ClawHub publication skipped");
      expect(summary).toContain("registry workflows are unaffected");
      expect(summary).toContain("OpenAI ZIP ready");
      expect(summary).toContain("Do not upload");
      expect(summary).toContain(".vsix");
      expect(summary).toContain("arch-plan-demo.html");
    }
  }, 5_000);

  it("reports a held tag before failed workflow URLs and gives no retry command", async () => {
    const runs = [
      [ciRun(1, "success"), ciRun(2, "failure", "release.yml"), ciRun(3, "failure", "publish-openvsx.yml")],
    ];
    for (const comments of [[held], [[review()], held], [[review()], null]]) {
      const r = release({ comments, tags: [tag], runs });
      const message = await r.run().then(
        () => {
          throw new Error("a failed workflow must stop release:ship");
        },
        (e: Error) => e.message,
      );
      expect(message.split("\n")[0]).toContain(comments.at(-1) === null ? "Could not verify" : `withdrawn ${SHA}`);
      expect(message).toContain("release.yml failed: run/2");
      expect(message).toContain("publish-openvsx.yml failed: run/3");
      expect([message, ...r.report].join("\n")).not.toMatch(/gh run rerun|--failed|then this command/);
      expect([r.writes, r.steps]).toEqual([[], []]);
    }
    const redCi = release({ comments: [held], tags: [tag], runs: [[ciRun(4, "failure")]] });
    await expect(redCi.run()).rejects.toThrow(/withdrawn .*\nci\.yml failed: run\/4$/);
    const approved = release({ tags: [tag], runs });
    await expect(approved.run()).rejects.toThrow(/gh run rerun 2 --failed/);
  }, 5_000);

  it("only suggests retrying a missing bundle while approval stands", async () => {
    for (const comments of [[held], [[review()], held], [[review()]]]) {
      const r = release({ comments, tags: [tag], missingBundle: true }, "1.76.0");
      const blocked = comments.at(-1) === held;
      await expect(r.run()).rejects.toThrow(blocked ? /ClawHub/ : /not done/);
      expect(r.report.includes("gh run rerun --job <id>")).toBe(!blocked);
    }
  }, 5_000);

  it("holds the skill on an unreadable post-tag review and still reports the ZIP", async () => {
    const r = release({ comments: [[review()], null], tags: [tag] });
    await expect(r.run()).rejects.toThrow(/ClawHub/);
    expect(r.writes).toEqual([]);
    expect(r.steps).toEqual(["verify v1.76.0", "inspect", "stage v1.76.0", `ZIP ${MERGE}`]);
    expect(r.report.join("\n")).toContain(`Could not verify approval of ${SHA} on release PR #7`);
  }, 5_000);

  it("reports a skill already live without staging or publishing it on a held resume", async () => {
    const r = release({ comments: [held], tags: [tag] }, "1.76.0");
    await expect(r.run()).rejects.toThrow(/review hold/);
    expect(r.writes).toEqual([]);
    expect(r.steps).toEqual(["verify v1.76.0", "inspect", `ZIP ${MERGE}`]);
    expect(r.report.join("\n")).toContain("ClawHub: 1.76.0 is live");
    expect(r.report.join("\n")).toContain(`withdrawn ${SHA}`);
  }, 5_000);

  it("still publishes the skill after a fresh owner approval and never writes the existing tag again", async () => {
    const r = release({ comments: [[...held, review()]], tags: [tag] });
    await r.run();
    expect(r.writes).toEqual([]);
    expect(r.steps).toEqual([
      "verify v1.76.0",
      "inspect",
      "stage v1.76.0",
      'skill publish "staged" --slug archlang --name ArchLang --version 1.76.0',
      `ZIP ${MERGE}`,
    ]);
    expect(r.report.join("\n")).toContain("ClawHub: 1.76.0 submitted");
    expect(r.report.join("\n")).toContain("Upload the ZIP");
  }, 5_000);

  it("creates the tag on the merge commit, keeps one already there, and refuses one elsewhere", () => {
    const tag = (type: string, sha: string) => [{ ref: "refs/tags/v1.76.0", object: { type, sha } }];
    const fresh = fakeGitHub({ tags: [{ ref: "refs/tags/v1.76.0-rc", object: { type: "commit", sha: SHA } }] });
    tagRelease("v1.76.0", MERGE, fresh.io, args);
    expect(fresh.writes).toEqual([{ path: "git/refs", body: { ref: "refs/tags/v1.76.0", sha: MERGE } }]);
    for (const tags of [tag("commit", MERGE), tag("tag", "d".repeat(40))]) {
      const kept = fakeGitHub({ tags });
      tagRelease("v1.76.0", MERGE, kept.io, args);
      expect(kept.writes).toEqual([]);
    }
    const elsewhere = fakeGitHub({ tags: tag("commit", SHA) });
    expect(() => tagRelease("v1.76.0", MERGE, elsewhere.io, args)).toThrow(/already exists/);
    expect(elsewhere.writes).toEqual([]);
  });

  it("stops on a red run, and goes on when the same run is rerun to green", async () => {
    const red = fakeGitHub({ runs: [[ciRun(9, "failure", "release.yml")]] });
    await expect(waitRun(MERGE, "release.yml", 1, red.io)).rejects.toThrow(/gh run rerun 9 --failed/);
    const rerun = fakeGitHub({ runs: [[], [ciRun(9, null, "release.yml")], [ciRun(9, "success", "release.yml")]] });
    await expect(waitRun(MERGE, "release.yml", 1, rerun.io)).resolves.toBeUndefined();
  });
});

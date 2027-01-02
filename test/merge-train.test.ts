/** scripts/merge-train.mjs: land several reviewed PRs with one full CI run, the three laws kept. */

import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as train from "../scripts/merge-train.mjs";
import { commit, configure, git, gitTemplate, makePair, readRef, writeRef } from "./helpers/git-template.js";
import { mkTmp } from "./helpers/tmp.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

const {
  approvedAt,
  cleanupPlan,
  conflictedWith,
  dropRemedy,
  forbidden,
  hasLandedComment,
  headIsFresh,
  isGhRead,
  isTransientGh,
  isTrainBranch,
  judgeRun,
  keepWaiting,
  landVerdict,
  latestCiRun,
  law3,
  main,
  memberVerdict,
  onlyUnknown,
  parseArgs,
  parseRecord,
  renderBody,
  renderRecord,
  reviewOf,
  trainBranch,
  trainTitle,
  unlinkedCiRun,
  WAIT_REPORT_POLLS,
  waitSummary,
  withdrawalRefusal,
} = train;

/**
 * The pure cores on literal inputs (the record, every precondition and landing refusal, law 3's
 * exemptions, the cleanup order), then the script in process on throwaway git repositories (`mkTmp`):
 * a local `origin` with PR branches and `refs/pull/<n>/head`, a fake `gh`, a fake regenerator.
 * No network, no `gen:all`.
 */

const REPO = "o/r";
const sha = (c: string) => c.repeat(40).slice(0, 40);
const A = sha("a");
const B = sha("b");
const C = sha("c");
const H = sha("d");
const M = sha("e");

const owner = (body: string, authorAssociation = "OWNER", createdAt?: string) => ({
  authorAssociation,
  body,
  ...(createdAt ? { createdAt } : {}),
});

const openPr = (over: Record<string, unknown> = {}) => ({
  number: 7,
  state: "OPEN",
  isDraft: false,
  baseRefName: "main",
  headRefName: "feat/x",
  headRefOid: A,
  headRepository: { name: "r" },
  headRepositoryOwner: { login: "o" },
  isCrossRepository: false,
  title: "feat: x",
  comments: [owner(`reviewed ${A}`)],
  ...over,
});
const ciRun = (over: Record<string, unknown> = {}) => ({
  id: 10,
  head_sha: A,
  event: "pull_request",
  head_branch: "feat/x",
  head_repository: { full_name: REPO },
  pull_requests: [{ number: 7, base: { ref: "main" } }],
  status: "completed",
  conclusion: "success",
  ...over,
});
const runs = (...rs: unknown[]) => ({ workflow_runs: rs });
const jobs = (...js: [string, string][]) => ({
  total_count: js.length,
  jobs: js.map(([name, conclusion]) => ({ name, status: "completed", conclusion })),
});
const BENCH = "Benchmark (informational)";

describe("pure cores", () => {
  it("names a train branch by its UTC stamp", () => {
    expect(trainBranch(new Date(Date.UTC(2026, 10, 5, 3, 4, 9)))).toBe("train/20261105-030409");
    expect(isTrainBranch("train/20261105-030409")).toBe(true);
    expect(isTrainBranch("train/x")).toBe(false);
    expect(isTrainBranch("feat/ft2-merge-train")).toBe(false);
  });

  it("refuses pushes to main in any spelling, force and bulk pushes", () => {
    const branch = "train/20261105-030409";
    expect(forbidden("git", ["push", "-q", "origin", `refs/heads/${branch}:refs/heads/${branch}`])).toBeNull();
    expect(forbidden("git", ["push", "-q", "origin", "--delete", "refs/heads/fix/main"])).toBeNull();
    for (const a of ["main", "refs/heads/main", "heads/main", "HEAD:main", "x:refs/heads/main", "x:heads/main"])
      expect(forbidden("git", ["push", "origin", a])).toMatch(/naming main/);
    expect(forbidden("git", ["push", "origin", "--delete", "refs/heads/main"])).toMatch(/naming main/);
    for (const a of ["+refs/heads/x:refs/heads/x", "+x:main"])
      expect(forbidden("git", ["push", "origin", a])).toMatch(/force/);
    for (const a of [
      "-f",
      "-qf",
      "-fu",
      "--force",
      "--force-with-lease",
      "--force-with-lease=x",
      "--mirror",
      "--all",
      "--prune",
      "--tags",
    ])
      expect(forbidden("git", ["push", a, "origin", "x"])).toMatch(/force|bulk/);
    expect(forbidden("git", ["push", "-q", "-u", "origin", "x"])).toBeNull();
  });

  it("refuses gh --admin, --auto, any merge but a plain --merge, and an api call that is not a GET", () => {
    for (const a of ["--admin", "--auto"]) expect(forbidden("gh", ["pr", "merge", "1", "--merge", a])).toBe(`gh ${a}`);
    for (const a of ["--squash", "-s", "--rebase", "-r", "--delete-branch", "-d"])
      expect(forbidden("gh", ["pr", "merge", "1", "--merge", a])).toBe(`gh pr merge ${a}`);
    expect(forbidden("gh", ["pr", "merge", "1", "--match-head-commit", A])).toMatch(/without --merge/);
    expect(forbidden("gh", ["pr", "merge", "1", "--merge", "--match-head-commit", A])).toBeNull();
    expect(forbidden("gh", ["api", "repos/o/r/pulls"])).toBeNull();
    expect(forbidden("gh", ["api", "-X", "GET", "repos/o/r/pulls"])).toBeNull();
    for (const extra of [
      ["-X", "POST"],
      ["--method", "DELETE"],
      ["-XPATCH"],
      ["--method=PUT"],
      ["-f", "a=b"],
      ["-F", "a=b"],
      ["--field=a=b"],
      ["--raw-field", "a=b"],
      ["--input", "x.json"],
      ["-fbody=x"],
      ["-Fbody=x"],
      ["--input=file"],
      ["-X", "GET", "-fbody=x"],
    ])
      expect(forbidden("gh", ["api", "repos/o/r/pulls", ...extra])).toMatch(/gh api/);
  });

  it("an approval is a comment whose FIRST line is exactly `reviewed <sha>`, the newest one counting", () => {
    expect(reviewOf([owner(`reviewed ${A}`)])).toBe(A);
    expect(reviewOf([owner(`reviewed ${A}  \nround 2 notes`)])).toBe(A);
    expect(reviewOf([owner(`reviewed ${A}`, "COLLABORATOR")])).toBe(A);
    // Refused forms: trailing text on the line, a sha on a later line, a short sha, other wording.
    for (const body of [
      `reviewed ${A}: do-not-merge, fix B1 first`,
      `reviewed ${A} (round 2)`,
      `notes\nreviewed ${A}`,
      `reviewed ${A.slice(0, 39)}`,
      `Reviewed ${A}`,
      ` reviewed ${A}`,
      `I reviewed ${A}`,
    ])
      expect(reviewOf([owner(body)]), body).toBeNull();
    // Only the owner and collaborators (a user-owned repository has no members).
    for (const who of ["MEMBER", "CONTRIBUTOR", "NONE"]) expect(reviewOf([owner(`reviewed ${A}`, who)])).toBeNull();
    // The newest approval wins: a later one for another SHA unpins the earlier.
    const later = [
      owner(`reviewed ${A}`, "OWNER", "2026-11-15T01:00:00Z"),
      owner(`reviewed ${B}`, "OWNER", "2026-11-15T02:00:00Z"),
    ];
    expect(reviewOf(later)).toBe(B);
    expect(approvedAt(later, A)).toBe(false);
    expect(reviewOf([...later].reverse())).toBe(B);
    // A later comment that is no approval does not unpin.
    expect(reviewOf([owner(`reviewed ${A}`), owner("needs fixes: see above")])).toBe(A);
  });

  it("`withdrawn <sha>` takes a pin back, the newest comment naming the SHA counting", () => {
    const at = (body: string, hour: number, who = "OWNER") => owner(body, who, `2026-11-15T0${hour}:00:00Z`);
    const pin = at(`reviewed ${A}`, 1);
    const gone = at(`withdrawn ${A}`, 2);
    for (const cs of [
      [pin, gone],
      [gone, pin],
    ]) {
      expect(reviewOf(cs)).toBeNull();
      expect(approvedAt(cs, A)).toBe(false);
      expect(withdrawalRefusal(cs, A, "it")).toContain("it was withdrawn");
    }
    // Approved again; the same second falls back to the order of the list.
    expect(reviewOf([pin, gone, at(`reviewed ${A}`, 3)])).toBe(A);
    expect(withdrawalRefusal([pin, gone, at(`reviewed ${A}`, 3)], A, "it")).toBeNull();
    expect(reviewOf([pin, at(`withdrawn ${A}`, 1)])).toBeNull();
    const edited = { ...gone, includesCreatedEdit: true };
    expect(reviewOf([pin, edited, at(`reviewed ${A}`, 3)])).toBeNull();
    // Withdrawing the newest pin never brings an older SHA's back; withdrawing the older leaves the newest.
    const two = [pin, at(`reviewed ${B}`, 3)];
    expect(reviewOf([...two, at(`withdrawn ${B}`, 4)])).toBeNull();
    expect(reviewOf([...two, at(`withdrawn ${A}`, 4)])).toBe(B);
    // A later reference to an old pin cannot make an unreadable first line less strict.
    expect(reviewOf([...two, at(`withdrawn ???\nSee ${A}`, 4)])).toBeNull();
    expect(reviewOf([...two, at(`withdrawn ${A} and ${B}`, 4)])).toBeNull();
    // Read generously: a reason after it, any case, blanks, backticks, the start of the SHA.
    for (const body of [
      `withdrawn ${A}: B1 found`,
      `withdrawn ${A}\r\nB1 found`,
      `Withdrawn ${A}`,
      `\n  withdrawn: ${A}`,
      `\`withdrawn ${A}\``,
      `withdrawn \`${A.slice(0, 7)}\``,
      `WITHDRAWN ${A.toUpperCase()}`,
    ])
      expect(withdrawalRefusal([pin, at(body, 2)], A, "it"), body).toContain("it was withdrawn");
    // Unreadable or mistyped: held, saying so, until a newer approval of the head.
    for (const body of [
      "withdrawn",
      "Withdrawn, see B1",
      `withdrawn ${A.slice(0, 6)}`,
      `withdrawn ${A}0`,
      `withdrawn ${M}`,
    ]) {
      const cs = [pin, at(body, 2)];
      expect(withdrawalRefusal(cs, A, "it"), body).toContain("names no commit approved here");
      expect(reviewOf(cs), body).toBeNull();
      expect(reviewOf([...cs, at(`reviewed ${A}`, 3)]), body).toBe(A);
      expect(reviewOf([...cs, at(`reviewed ${B}`, 3)]), body).toBe(B);
    }
    for (const body of [`not withdrawn ${A}`, `notes\nwithdrawn ${A}`])
      expect(reviewOf([pin, at(body, 2)]), body).toBe(A);
    expect(reviewOf([pin, at(`withdrawn ${A}`, 2, "CONTRIBUTOR")])).toBe(A);
  });

  it("only listed gh reads are retried, on transient errors only", () => {
    for (const c of ["api repos/o/r/pulls", "repo view --json x", "pr view 1", "pr list --base x"])
      expect(isGhRead(c.split(" ")), c).toBe(true);
    for (const c of ["pr create", "pr comment 1", "pr merge 1 --merge", "pr close 1", "repo edit", "run rerun 1"])
      expect(isGhRead(c.split(" ")), c).toBe(false);
    for (const e of [
      "gh: Bad Gateway (HTTP 502)",
      "HTTP 504: 504 Gateway Timeout (https://api.github.com/graphql)",
      "non-200 OK status code: 503 Service Unavailable",
      "net/http: TLS handshake timeout",
      "read: connection reset by peer",
    ])
      expect(isTransientGh(e), e).toBe(true);
    for (const e of ["gh: Not Found (HTTP 404)", "HTTP 401: Bad credentials", "no such PR", "", undefined])
      expect(isTransientGh(e), String(e)).toBe(false);
  });

  it("a wait line counts the unfinished checks; its key ignores which ones they are", () => {
    const checks = (...names: string[]) => names.map((n) => `check "${n}" is queued`);
    const run = "the train head: CI run 10 is in_progress";
    const many = waitSummary([run, ...checks("a", "b", "c", "d")]);
    expect(many.text).toBe(`${run}; 4 checks not finished (a, b, c, …)`);
    const one = waitSummary([run, ...checks("d")]);
    expect(one.text).toBe(`${run}; 1 check not finished (d)`);
    expect(one.key).toBe(many.key);
    expect(waitSummary([run]).key).not.toBe(many.key);
    expect(waitSummary([run.replace("in_progress", "queued"), ...checks("d")]).key).not.toBe(many.key);
  });

  it("only the landing's own comment, for this merge, counts as left already", () => {
    const has = (body: string) => hasLandedComment([owner("hi"), owner(body)], 9, M);
    expect(has(`landed by train #9 (${M})`)).toBe(true);
    expect(has(`landed by train #9 (${M})\n`)).toBe(true);
    for (const body of ["landed by train #9 (not really)", `landed by train #9 (${A})`, `landed by train #9 (${M}) ?`])
      expect(has(body), body).toBe(false);
    expect(hasLandedComment(undefined, 9, M)).toBe(false);
  });

  it("takes the newest pull_request run of the PR's own branch on that SHA, that names the PR", () => {
    const got = latestCiRun(
      runs(
        ciRun({ id: 3 }),
        ciRun({ id: 9, head_branch: "other" }),
        ciRun({ id: 8, event: "push" }),
        ciRun({ id: 5, conclusion: "failure" }),
        ciRun({ id: 11, head_repository: { full_name: "fork/r" } }),
        ciRun({ id: 12, pull_requests: [{ number: 8, base: { ref: "main" } }] }),
        ciRun({ id: 13, pull_requests: [{ number: 7, base: { ref: "dev" } }] }),
        ciRun({ id: 14, pull_requests: [] }),
      ),
      { sha: A, branch: "feat/x", repo: REPO, pr: 7 },
    );
    expect(got.id).toBe(5);
    expect(latestCiRun(null, { sha: A, branch: "feat/x", repo: REPO, pr: 7 })).toBeNull();
  });

  it("a run that names no PR is reported as that, and still refuses", () => {
    const mine = { sha: A, branch: "feat/x", repo: REPO, pr: 7 };
    const empty = runs(ciRun({ id: 14, pull_requests: [] }), ciRun({ id: 15, event: "push", pull_requests: [] }));
    expect(latestCiRun(empty, mine)).toBeNull();
    const unlinked = unlinkedCiRun(empty, mine);
    expect(unlinked.id).toBe(14);
    expect(unlinkedCiRun(runs(ciRun({ pull_requests: null })), mine).id).toBe(10);
    // A run that names another PR is another PR's, not an unlinked one.
    expect(unlinkedCiRun(runs(ciRun({ pull_requests: [{ number: 8 }] })), mine)).toBeNull();
    const v = memberVerdict({ pr: openPr(), repo: REPO, tier: "medium", run: null, jobs: null, unlinked });
    expect(v.ok).toBe(false);
    expect(v.reasons.join()).toContain("CI run 14 (success) names no pull request");
    expect(v.reasons.join()).not.toContain("no CI run yet");
    expect(judgeRun(ciRun(), null, "x", unlinked)).toEqual({ ok: true, note: null });
  });

  it("a run that failed only on Benchmark passes, said plainly; any other failure does not", () => {
    expect(judgeRun(ciRun(), null, "x")).toEqual({ ok: true, note: null });
    const bench = judgeRun(
      ciRun({ conclusion: "failure" }),
      jobs(["Node 22", "success"], ["Node 18 tests 1/3", "skipped"], [BENCH, "failure"]),
      "x",
    );
    expect(bench.ok).toBe(true);
    expect(bench.note).toContain(`only because ${BENCH} failed`);
    expect(bench.note).toContain("main's push run will run in full");
    expect(
      judgeRun(ciRun({ conclusion: "failure" }), jobs(["Node 22", "failure"], [BENCH, "failure"]), "x").failed,
    ).toContain("failed: Node 22, Benchmark");
    expect(judgeRun(ciRun({ conclusion: "failure" }), null, "x").failed).toContain("could not be read");
    expect(
      judgeRun(
        ciRun({ conclusion: "failure" }),
        { total_count: 9, jobs: [{ name: BENCH, status: "completed", conclusion: "failure" }] },
        "x",
      ).failed,
    ).toContain("not on one page");
    expect(judgeRun(ciRun({ conclusion: "cancelled" }), null, "x").failed).toContain("concluded cancelled");
    expect(judgeRun(ciRun({ status: "queued", conclusion: null }), null, "x").pending).toContain("is queued");
    expect(judgeRun(null, null, "x").pending).toContain("no CI run yet");
  });

  it("boards a reviewed, green PR at its head; a low-tier PR needs no review comment", () => {
    expect(memberVerdict({ pr: openPr(), repo: REPO, tier: "medium", run: ciRun(), jobs: null })).toEqual({
      ok: true,
      pinned: A,
      reasons: [],
      note: null,
    });
    expect(
      memberVerdict({ pr: openPr({ comments: [] }), repo: REPO, tier: "low", run: ciRun(), jobs: null }).pinned,
    ).toBe(A);
    const bench = memberVerdict({
      pr: openPr(),
      repo: REPO,
      tier: "medium",
      run: ciRun({ conclusion: "failure" }),
      jobs: jobs([BENCH, "failure"]),
    });
    expect(bench.ok).toBe(true);
    expect(bench.note).toContain("only because");
  });

  it("refuses every precondition by name", () => {
    const why = (over: Record<string, unknown>, tier = "medium", run: unknown = ciRun()) =>
      memberVerdict({ pr: openPr(over), repo: REPO, tier, run, jobs: null }).reasons.join("; ");
    expect(why({ comments: null }, "low")).toContain("cannot read member withdrawals");
    expect(why({ state: "CLOSED" })).toContain("not open (CLOSED)");
    expect(why({ state: "MERGED" })).toContain("not open (MERGED)");
    expect(why({ isDraft: true })).toContain("a draft");
    expect(why({ baseRefName: "release" })).toContain("targets release, not main");
    expect(why({ isCrossRepository: true })).toContain("a fork PR");
    expect(why({ headRepositoryOwner: { login: "someone" } })).toContain("a fork PR");
    expect(why({ headRefName: "train/20261105-030409" })).toContain("a train PR");
    // A review of an older head does not pin the new one (law 1).
    expect(why({ comments: [owner(`reviewed ${B}`)] }, "high")).toContain(`newest approval is not \`reviewed ${A}\``);
    expect(why({ comments: [owner(`reviewed ${A}: do-not-merge`)] })).toContain("newest approval is not");
    expect(why({ comments: [owner(`reviewed ${A}`, "CONTRIBUTOR")] })).toContain("newest approval is not");
    expect(why({}, "medium", ciRun({ status: "in_progress", conclusion: null }))).toContain("is in_progress");
    expect(why({}, "medium", ciRun({ conclusion: "failure" }))).toContain("concluded failure");
    expect(why({}, "medium", null)).toContain("no CI run yet");
    // A withdrawn head boards at no tier, reviewed before or not.
    const gone = owner(`withdrawn ${A}`);
    for (const tier of ["low", "medium", "high"])
      for (const comments of [[owner(`reviewed ${A}`), gone], [gone]])
        expect(why({ comments }, tier), tier).toMatch(/its head was withdrawn|its head is held/);
    // A withdrawn commit synced to a new head: that head needs its own approval, at low tier too.
    const synced = { headRefOid: B, comments: [owner(`reviewed ${A}`), gone] };
    const onB = ciRun({ head_sha: B });
    expect(why(synced, "low", onB)).toContain("its head needs its own approval, at any tier");
    expect(why({ headRefOid: B, comments: [gone] }, "low", onB)).toContain("its head is held by a withdrawal");
    expect(why({ ...synced, comments: [...synced.comments, owner(`reviewed ${B}`)] }, "low", onB)).toBe("");
    // Approved again, then synced: nothing stands.
    expect(why({ ...synced, comments: [...synced.comments, owner(`reviewed ${A}`)] }, "low", onB)).toBe("");
    expect(why({}, null as unknown as string)).toContain("risk tier could not be read");
    expect(
      memberVerdict({ pr: openPr({ isDraft: true }), repo: REPO, tier: "low", run: ciRun(), jobs: null }).pinned,
    ).toBeNull();
  });

  it("a train head is fresh: never the base, never a member's head", () => {
    const members = [
      { number: 1, pinned: A },
      { number: 2, pinned: C },
    ];
    expect(headIsFresh({ head: H, base: B, members })).toBeNull();
    expect(headIsFresh({ head: B, base: B, members })).toContain("is the base");
    expect(headIsFresh({ head: C, base: B, members })).toContain("also member #2's head");
  });

  it("law 3 is waived for low-tier members only, or one member whose tree is the train head's", () => {
    const med = { number: 1, tier: "medium" };
    expect(law3({ members: [med], headTree: A, memberTree: A }).required).toBe(false);
    expect(law3({ members: [med], headTree: A, memberTree: B }).required).toBe(true);
    expect(law3({ members: [med], headTree: null, memberTree: null }).required).toBe(true);
    expect(law3({ members: [med, { number: 2, tier: "low" }], headTree: A, memberTree: A }).required).toBe(true);
    const lows = [
      { number: 1, tier: "low" },
      { number: 2, tier: "low" },
    ];
    expect(law3({ members: lows, headTree: A, memberTree: null })).toEqual({
      required: false,
      why: "every member is low tier",
    });
    expect(
      law3({
        members: [
          { number: 1, tier: "low" },
          { number: 2, tier: "high" },
        ],
        headTree: A,
        memberTree: null,
      }).required,
    ).toBe(true);
  });

  it("law 3 is waived for one member when main brought and the merge changed only low-tier paths", () => {
    const med = { number: 1, tier: "medium" };
    const records = { paths: ["docs/plans/x/cards.md"] };
    const one = (changed: unknown, brought: unknown = records) =>
      law3({ members: [med], headTree: A, memberTree: B, changed, brought });
    expect(one({ paths: ["docs/plans/x/cards.md", ".claude/rules/y.md"] })).toEqual({
      required: false,
      why: "one member, main brought only low-tier paths, and the train tree differs from its reviewed tree only in low-tier paths (2)",
    });
    expect(one({ paths: ["docs/plans/x.md", "src/a.ts"] })).toEqual({
      required: true,
      why: "one member, but the merged tree differs from the pinned one in src/a.ts",
    });
    // Either condition alone proves nothing: main brought code, the merge changed only records (a
    // resolution that dropped main's code changes no path against the pin).
    expect(one(records, { paths: ["docs/plans/x.md", "src/b.ts"] })).toEqual({
      required: true,
      why: "one member, but main brought src/b.ts",
    });
    // Fail closed: an unread, broken or empty answer on either side asks for the review.
    expect(one({ error: `commit ${C} is missing` }).why).toBe(
      `one member, but where the merged tree differs from the pinned one could not be read (commit ${C} is missing)`,
    );
    expect(one(records, { error: "2 merge bases" }).why).toBe(
      "one member, but what main brought could not be read (2 merge bases)",
    );
    for (const bad of [undefined, null, { paths: "docs/plans/x.md" }, { paths: ["docs/plans/x.md", ""] }]) {
      expect(one(bad).required).toBe(true);
      expect(law3({ members: [med], headTree: A, memberTree: B, changed: records, brought: bad }).required).toBe(true);
    }
    // An empty `changed` for different trees is a broken answer; an empty `brought` is a main that brought
    // nothing (treeDiff answers `[]` only for equal trees).
    expect(one({ paths: [] }).why).toBe("one member, but no path is listed, yet the trees differ");
    expect(one(records, { paths: [] }).required).toBe(false);
    // Several members: a review, whatever the paths.
    const two = [med, { number: 2, tier: "medium" }];
    expect(law3({ members: two, headTree: A, memberTree: null, changed: records, brought: records }).required).toBe(
      true,
    );
  });

  it("a dropped PR names what it conflicted with, and the remedy follows", () => {
    expect(conflictedWith(["src/a.ts"], ["src/m.ts"], [{ number: 1, files: ["src/a.ts"] }])).toEqual([1]);
    expect(conflictedWith(["src/a.ts"], ["src/a.ts"], [{ number: 1, files: ["src/b.ts"] }])).toEqual(["main"]);
    expect(conflictedWith(["src/a.ts"], ["src/a.ts"], [{ number: 1, files: ["src/a.ts"] }])).toEqual(["main", 1]);
    expect(conflictedWith(["x"], [], [])).toEqual(["main"]);
    expect(dropRemedy(["main"], 3)).toBe(
      "run `gh api -X POST repos/ChanMeng666/archlang/actions/workflows/sync.yml/dispatches -f ref=main -f 'inputs[pr]=3'` or `npm run sync:main -- --push`, then follow its `law 3:` line",
    );
    expect(dropRemedy([1, 4], 3)).toBe(
      "land after #1, #4, then run `gh api -X POST repos/ChanMeng666/archlang/actions/workflows/sync.yml/dispatches -f ref=main -f 'inputs[pr]=3'` or `npm run sync:main -- --push`, then follow its `law 3:` line",
    );
  });

  const rec = {
    v: 1,
    repo: REPO,
    branch: "train/20261105-030409",
    base: B,
    head: H,
    exempt: false,
    stray: [],
    members: [
      { number: 1, branch: "feat/a", pinned: A, tier: "medium", title: "feat: a <!-- train-record:end --> & more" },
      { number: 2, branch: "docs/b", pinned: C, tier: "low", title: "docs: b" },
    ],
    dropped: [{ number: 3, reason: "hand conflicts with the train", files: ["src/a.ts"], with: [1] }],
  };

  it("the record round-trips through the body, whatever a title or the focus holds, CRLF included", () => {
    const law = { required: true, why: "2 members merged together" };
    const focusText = "#1 feat: a <!-- train-record:begin --> <!-- train-record:end -->\n  head: x";
    const { body, cut } = renderBody({ rec, law, focusText });
    expect(cut).toBe(false);
    expect(parseRecord(body)).toEqual(rec);
    expect(parseRecord(body.replace(/\n/g, "\r\n"))).toEqual(rec);
    // The record comes first, before the human list and the focus.
    expect(body.indexOf("<!-- train-record:begin -->")).toBeLessThan(body.indexOf("Members, in merge order"));
    expect(body).toContain("&lt;!-- train-record:begin --&gt;");
    expect(body).toContain(`reviewed ${H}`);
    expect(body).toContain("#3 hand conflicts with the train: `src/a.ts` (conflicts with #1); needs: land after #1");
    expect(parseRecord(`text\n${renderRecord(rec)}\nmore`)).toEqual(rec);
    expect(parseRecord(renderRecord({ ...rec, stray: undefined })).stray).toEqual([]);
    expect(trainTitle(rec.members)).toBe("train: #1 #2");
  });

  it("a long focus is cut in the body, the record kept whole", () => {
    const focusText = "x".repeat(50);
    const { body, cut } = renderBody({ rec, law: { required: true, why: "w" }, focusText, cap: 10 });
    expect(cut).toBe(true);
    expect(body).toContain("xxxxxxxxxx\n… (cut here; the full focus is in a comment below)");
    expect(body).not.toContain("x".repeat(11));
    expect(parseRecord(body)).toEqual(rec);
  });

  it("a missing, doubled or malformed record is refused, never guessed", () => {
    const block = renderRecord(rec);
    expect(() => parseRecord("no record")).toThrow(/no train record/);
    expect(() => parseRecord(`${block}\n${block}`)).toThrow(/more than one/);
    expect(() => parseRecord(block.replace("<!-- train-record:end -->", ""))).toThrow(/not closed/);
    const bad = (over: Record<string, unknown>) => () => parseRecord(renderRecord({ ...rec, ...over }));
    expect(bad({ head: "abc" })).toThrow(/base or head/);
    expect(bad({ branch: "feat/x" })).toThrow(/branch/);
    expect(bad({ members: [] })).toThrow(/members/);
    expect(bad({ members: [{ ...rec.members[0], branch: "train/20261105-030409" }] })).toThrow(/branch/);
    expect(bad({ members: [{ ...rec.members[0], branch: "refs/heads/main" }] })).toThrow(/branch/);
    expect(bad({ members: [rec.members[0], rec.members[0]] })).toThrow(/twice/);
    expect(bad({ members: [{ ...rec.members[0], pinned: "x" }] })).toThrow(/pinned/);
    expect(bad({ dropped: [{ ...rec.dropped[0], with: ["elsewhere"] }] })).toThrow(/dropped/);
    expect(bad({ stray: "x" })).toThrow(/stray/);
    expect(bad({ v: 2 })).toThrow(/version/);
  });

  const memberView = (pinned: string, branch: string, over: Record<string, unknown> = {}) => ({
    ...openPr({ headRefOid: pinned, headRefName: branch, comments: [owner(`reviewed ${pinned}`)] }),
    ...over,
  });
  /** Facts that land: every refusal below changes one of them. */
  const facts = () => ({
    rec: rec as typeof rec,
    train: {
      state: "OPEN",
      isCrossRepository: false,
      headRefName: rec.branch,
      baseRefName: "main",
      headRefOid: H,
      mergeStateStatus: "CLEAN",
      comments: [owner(`reviewed ${H}`)],
    },
    mainSha: B,
    members: {
      1: memberView(A, "feat/a"),
      2: memberView(C, "docs/b", { comments: [] }),
    } as Record<number, Record<string, unknown>>,
    derived: { 1: { tier: "medium", contained: true }, 2: { tier: "low", contained: true } } as Record<
      number,
      { tier: string | null; contained: boolean }
    >,
    ciRun: ciRun({ head_sha: H, head_branch: rec.branch }),
    jobs: null as unknown,
    checks: {
      total_count: 3,
      check_runs: [
        { name: "Node 22", status: "completed", conclusion: "success" },
        { name: "Node 18 tests 1/3", status: "completed", conclusion: "skipped" },
        { name: BENCH, status: "completed", conclusion: "failure" },
      ],
    },
    headTree: null as string | null,
    memberTree: null as string | null,
    changed: null as unknown,
    brought: null as unknown,
  });
  type Facts = ReturnType<typeof facts>;
  const refusedBy = (change: (f: Facts) => void) => {
    const f = facts();
    change(f);
    return landVerdict(f);
  };
  const msgs = (v: { refusals: { msg: string }[] }) => v.refusals.map((r) => r.msg).join("; ");

  it("lands when every law holds", () => {
    const v = landVerdict(facts());
    expect(v).toMatchObject({ ok: true, refusals: [], pending: [], notes: [] });
    expect(v.law.required).toBe(true);
  });

  it("refuses to land on each broken fact of the train, by name", () => {
    expect(msgs(refusedBy((f) => (f.train.state = "CLOSED")))).toContain("the train PR is CLOSED");
    expect(msgs(refusedBy((f) => (f.train.isCrossRepository = true)))).toContain("from a fork");
    expect(msgs(refusedBy((f) => (f.train.headRefName = "train/20261105-030410")))).toContain("branch is");
    expect(msgs(refusedBy((f) => (f.train.baseRefName = "dev")))).toContain("targets dev");
    expect(msgs(refusedBy((f) => (f.train.headRefOid = M)))).toContain("abandon and rebuild");
    expect(msgs(refusedBy((f) => (f.mainSha = M)))).toContain("main is at");
    expect(msgs(refusedBy((f) => (f.train.mergeStateStatus = "BEHIND")))).toContain("BEHIND: rebuild");
    expect(msgs(refusedBy((f) => (f.train.mergeStateStatus = "DIRTY")))).toContain("DIRTY: rebuild");
    expect(msgs(refusedBy((f) => (f.train.mergeStateStatus = "BLOCKED")))).toContain("mergeStateStatus is BLOCKED");
    // A hand-built train whose head is a member's head: the check names would read that PR's run.
    const shared = refusedBy((f) => {
      f.rec = { ...rec, head: A };
      f.train.headRefOid = A;
      f.train.comments = [owner(`reviewed ${A}`)];
      f.ciRun = ciRun({ head_sha: A, head_branch: rec.branch });
    });
    expect(msgs(shared)).toBe(
      `the train head ${A} is also member #1's head: it must be a fresh merge commit; abandon and rebuild`,
    );
    expect(msgs(refusedBy((f) => (f.ciRun = ciRun({ head_sha: H, conclusion: "failure" }))))).toContain(
      "concluded failure",
    );
    expect(
      msgs(
        refusedBy((f) => (f.checks.check_runs[0] = { name: "Node 22", status: "completed", conclusion: "failure" })),
      ),
    ).toContain('check "Node 22" concluded failure');
    expect(msgs(refusedBy((f) => (f.checks.total_count = 200)))).toContain("not on one page");
  });

  it("re-derives each member instead of trusting the record", () => {
    expect(msgs(refusedBy((f) => (f.members[1] = { state: "MERGED" })))).toContain("member #1 is MERGED");
    expect(msgs(refusedBy((f) => delete f.members[2]))).toContain("member #2 is undefined");
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(M, "feat/a"))))).toContain(`not its pinned ${A}`);
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(A, "feat/other"))))).toContain(
      "branch is feat/other, not the recorded feat/a",
    );
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(A, "feat/a", { isDraft: true }))))).toContain(
      "member #1 is a draft",
    );
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(A, "feat/a", { baseRefName: "dev" }))))).toContain(
      "targets dev",
    );
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(A, "feat/a", { isCrossRepository: true }))))).toContain(
      "a fork PR",
    );
    expect(msgs(refusedBy((f) => (f.members[1] = memberView(A, "feat/a", { comments: [] }))))).toContain("(law 1)");
    expect(
      msgs(
        refusedBy(
          (f) =>
            (f.members[1] = memberView(A, "feat/a", { comments: [owner(`reviewed ${A}`), owner(`reviewed ${M}`)] })),
        ),
      ),
    ).toContain("(law 1)");
    // The record says low; recomputed it is medium: refused, and its missing review is not waived.
    expect(msgs(refusedBy((f) => (f.derived[2] = { tier: "medium", contained: true })))).toContain(
      "tier medium now, not the recorded low",
    );
    expect(msgs(refusedBy((f) => (f.derived[1] = { tier: null, contained: true })))).toContain(
      "could not be recomputed",
    );
    expect(msgs(refusedBy((f) => (f.derived[1] = { tier: "medium", contained: false })))).toContain(
      `pinned ${A} is not in the train head`,
    );
  });

  it("law 3: refused without the train head's approval, unless low-tier only or one member's tree", () => {
    const v = refusedBy((f) => (f.train.comments = [owner(`reviewed ${A}`)]));
    expect(v.refusals).toEqual([expect.objectContaining({ kind: "review" })]);
    const trailing = refusedBy((f) => (f.train.comments = [owner(`reviewed ${H} but wait for B1`)]));
    expect(trailing.refusals).toEqual([expect.objectContaining({ kind: "review" })]);
    const one = refusedBy((f) => {
      f.rec = { ...rec, members: rec.members.slice(0, 1) };
      f.train.comments = [];
      f.headTree = M;
      f.memberTree = M;
    });
    expect(one.ok).toBe(true);
    const differs = refusedBy((f) => {
      f.rec = { ...rec, members: rec.members.slice(0, 1) };
      f.train.comments = [];
      f.headTree = M;
      f.memberTree = A;
    });
    expect(msgs(differs)).toContain("law 3");
    const lowPaths = refusedBy((f) => {
      f.rec = { ...rec, members: rec.members.slice(0, 1) };
      f.train.comments = [];
      f.headTree = M;
      f.memberTree = A;
      f.changed = { paths: ["docs/plans/x/cards.md"] };
      f.brought = { paths: ["docs/plans/y/cards.md"] };
    });
    expect(lowPaths.ok).toBe(true);
    const codeBrought = refusedBy((f) => {
      f.rec = { ...rec, members: rec.members.slice(0, 1) };
      f.train.comments = [];
      f.headTree = M;
      f.memberTree = A;
      f.changed = { paths: ["docs/plans/x/cards.md"] };
      f.brought = { paths: ["src/b.ts"] };
    });
    expect(msgs(codeBrought)).toContain("main brought src/b.ts");
    const lowOnly = refusedBy((f) => {
      f.rec = { ...rec, members: [{ ...rec.members[0], tier: "low" }, rec.members[1]] } as typeof rec;
      f.derived[1] = { tier: "low", contained: true };
      f.train.comments = [];
    });
    expect(lowOnly.ok).toBe(true);
    expect(lowOnly.law.why).toBe("every member is low tier");
  });

  it("a withdrawn member pin or train head refuses, whatever the tier or law 3's waiver; an unlinked run is pending", () => {
    const gone = (s: string) => owner(`withdrawn ${s}`);
    const medium = refusedBy((f) => (f.members[1] as { comments: unknown[] }).comments.push(gone(A)));
    expect(msgs(medium)).toContain("member #1's pin was withdrawn");
    const low = refusedBy((f) => (f.members[2] as { comments: unknown[] }).comments.push(gone(C)));
    expect(msgs(low)).toContain("member #2's pin was withdrawn");
    const synced = refusedBy((f) =>
      (f.members[2] as { comments: unknown[] }).comments.push(owner(`reviewed ${A}`), gone(A)),
    );
    expect(msgs(synced)).toContain("member #2's pin needs its own approval, at any tier");
    expect(msgs(refusedBy((f) => f.train.comments.push(gone(H))))).toContain("the train head was withdrawn");
    const waived = refusedBy((f) => {
      f.rec = { ...rec, members: [rec.members[1]] as unknown as typeof rec.members };
      f.train.comments = [gone(H)];
    });
    expect(waived.law.required).toBe(false);
    expect(msgs(waived)).toContain("the train head was withdrawn");
    const unlinked = landVerdict({ ...facts(), ciRun: null, unlinked: ciRun({ id: 14, pull_requests: [] }) });
    expect(unlinked.ok).toBe(false);
    expect(unlinked.pending.join()).toContain("CI run 14 (success) names no pull request");
  });

  it("directs a fresh approval to the PR for each full pin without treating an edited withdrawal as cleared", () => {
    const f = facts();
    const edited = { ...owner(`withdrawn ${A.slice(0, 7)}`), includesCreatedEdit: true };
    Object.assign(f.train, { number: 99 });
    f.members[1]!.comments = [edited, owner(`reviewed ${A}`)];
    const why = msgs(landVerdict(f));
    expect(why).toContain("edited withdrawal");
    expect(why).toContain("author prefix the comment with `Resolved: `");
    expect(why).toContain("the owner or a collaborator");
    expect(why).toContain("member PR #1");
    expect(why).toContain(`first line \`reviewed ${A}\``);
    f.members[1]!.comments = [owner(`Resolved: ${edited.body}`), owner(`reviewed ${A}`, "COLLABORATOR")];
    expect(landVerdict(f).ok).toBe(true);
    f.train.comments.push(owner(`withdrawn ${H}`, "OWNER", "2026-01-01T00:00:02Z"));
    const train = msgs(landVerdict(f));
    expect(train).toContain("train PR #99");
    expect(train).toContain(`first line \`reviewed ${H}\``);
    expect(train).toContain(`first line \`reviewed ${C}\``);
    expect(train).toContain("member PR #2");
  });

  it("a missing comment list leaves withdrawals unknown", () => {
    expect(refusedBy((f) => delete f.members[2]?.comments).ok).toBe(false);
    expect(
      refusedBy((f) => {
        f.rec = { ...rec, members: [rec.members[1]] as unknown as typeof rec.members };
        Object.assign(f.train, { comments: null });
      }).ok,
    ).toBe(false);
  });

  it("a train review cannot restore a member pin withdrawn on the train, even at low tier", () => {
    const at = (body: string, sec: number) => owner(body, "OWNER", `2026-01-01T00:00:0${sec}Z`);
    for (const [n, pin] of [
      [1, A],
      [2, C],
    ] as const) {
      const f = facts();
      const pr = f.members[n] as { comments: unknown[] };
      const withdrawal = at(`withdrawn ${pin.slice(0, 7)}`, 2);
      f.train.comments = [withdrawal, at(`reviewed ${H}`, 3)];
      pr.comments = [at(`reviewed ${pin}`, 1)];
      expect(msgs(landVerdict(f))).toContain(`member #${n}'s pin was withdrawn on the train`);
      pr.comments.push(at(`reviewed ${pin}`, 2));
      expect(landVerdict(f).ok).toBe(false); // No order across PRs within a second.
      pr.comments.push(at(`reviewed ${pin}`, 4));
      expect(landVerdict(f).ok).toBe(true);
      f.train.comments.push(owner(`withdrawn ${pin}`, "CONTRIBUTOR"));
      expect(landVerdict(f).ok).toBe(true);
      f.train.comments.push(owner(`withdrawn ${pin}`), owner(`reviewed ${H}`));
      expect(landVerdict(f).ok).toBe(false); // No timestamp to prove the re-approval came later.
    }
  });

  it("requires fresh member approvals for every pin named or held by a train withdrawal", () => {
    for (const body of [
      "withdrawn",
      `withdrawn ${M}`,
      `withdrawn ${H}`,
      `withdrawn ${A}, ${C}`,
      `withdrawn\n${A}\n${C}`,
      `withdrawn ${A} ${M}`,
    ]) {
      const f = facts();
      f.train.comments = [owner(body), owner("reviewed " + H)];
      const why = msgs(landVerdict(f));
      for (const n of [1, 2]) expect(why, body).toContain(`member #${n}'s pin was withdrawn on the train`);
    }
  });

  it("a Benchmark-only failure lands, with the note; CI still running is pending, never green", () => {
    const bench = refusedBy((f) => {
      f.ciRun = ciRun({ head_sha: H, head_branch: rec.branch, conclusion: "failure" });
      f.jobs = jobs(["Node 22", "success"], ["Windows tests 1/3", "success"], [BENCH, "failure"]);
    });
    expect(bench.ok).toBe(true);
    expect(bench.notes.join("\n")).toContain("main's push run will run in full");
    const queued = refusedBy((f) => {
      f.ciRun = ciRun({ head_sha: H, status: "queued", conclusion: null });
      f.checks = { total_count: 0, check_runs: [] };
    });
    expect(queued.ok).toBe(false);
    expect(queued.pending).toEqual(["the train head: CI run 10 is queued", "no check-runs on the train head yet"]);
    expect(keepWaiting(queued)).toBe(true);
    const noRun = refusedBy((f) => (f.ciRun = null as unknown as ReturnType<typeof ciRun>));
    expect(noRun.pending).toEqual(["the train head: no CI run yet"]);
    const codeql = refusedBy((f) => {
      f.checks.check_runs.push({ name: "Analyze", status: "in_progress", conclusion: "" });
      f.checks.total_count = f.checks.check_runs.length;
    });
    expect(codeql.pending).toEqual(['check "Analyze" is in_progress']);
    const reviewAndQueued = refusedBy((f) => {
      f.ciRun = ciRun({ head_sha: H, status: "in_progress", conclusion: null });
      f.train.comments = [];
    });
    expect(keepWaiting(reviewAndQueued)).toBe(true);
    const movedAndQueued = refusedBy((f) => {
      f.ciRun = ciRun({ head_sha: H, status: "in_progress", conclusion: null });
      f.mainSha = M;
    });
    expect(keepWaiting(movedAndQueued)).toBe(false);
  });

  it("an UNKNOWN merge state is pending, re-read briefly even without --wait", () => {
    const unknown = refusedBy((f) => (f.train.mergeStateStatus = "UNKNOWN"));
    expect(unknown.ok).toBe(false);
    expect(unknown.refusals).toEqual([]);
    expect(unknown.pending).toEqual(["mergeStateStatus is UNKNOWN (GitHub is computing it)"]);
    expect(onlyUnknown(unknown)).toBe(true);
    expect(keepWaiting(unknown)).toBe(true);
    const alsoQueued = refusedBy((f) => {
      f.train.mergeStateStatus = "UNKNOWN";
      f.ciRun = ciRun({ head_sha: H, status: "queued", conclusion: null });
    });
    expect(onlyUnknown(alsoQueued)).toBe(false);
  });

  it("cleanup: nothing unless merged; a branch goes only when MERGED, at the pin, no PR's base or head", () => {
    const m = (over: Record<string, unknown>) => ({
      number: 1,
      state: "MERGED",
      pinned: A,
      remoteTip: A,
      dependents: [],
      heads: [],
      commented: false,
      ...over,
    });
    expect(cleanupPlan({ merged: false, members: [m({})] })).toEqual([
      { number: 1, deleteBranch: false, comment: false, note: "the train PR did not merge: untouched" },
    ]);
    const plan = cleanupPlan({
      merged: true,
      members: [
        m({}),
        m({ number: 2, state: "OPEN" }),
        m({ number: 3, remoteTip: null }),
        m({ number: 4, remoteTip: B }),
        m({ number: 5, dependents: [9] }),
        m({ number: 6, heads: [8] }),
        m({ number: 7, commented: true }),
      ],
    });
    expect(plan.map((p: { deleteBranch: boolean; comment: boolean }) => [p.deleteBranch, p.comment])).toEqual([
      [true, true],
      [false, false],
      [false, true],
      [false, true],
      [false, true],
      [false, true],
      [true, false],
    ]);
    expect(plan[1].note).toContain("untouched");
    expect(plan[3].note).toContain(`moved to ${B}`);
    expect(plan[4].note).toContain("base of open PR #9");
    expect(plan[5].note).toContain("head of open PR #8");
  });

  it("parses the three modes and refuses mixed or unknown flags", () => {
    expect(parseArgs(["12", "#13", "--json"])).toMatchObject({ mode: "build", prs: [12, 13], json: true });
    expect(parseArgs(["--land", "40", "--wait"])).toMatchObject({ mode: "land", pr: 40, wait: true });
    expect(parseArgs(["--abandon", "#40"])).toMatchObject({ mode: "abandon", pr: 40 });
    expect(() => parseArgs([])).toThrow(/name the PRs/);
    expect(() => parseArgs(["1", "1"])).toThrow(/twice/);
    expect(() => parseArgs(["--land", "1", "2"])).toThrow(/train PR only/);
    expect(() => parseArgs(["--abandon", "1", "--wait"])).toThrow(/--wait/);
    expect(() => parseArgs(["1", "--force"])).toThrow(/unknown argument --force/);
    expect(() => parseArgs(["--land", "1", "--abandon", "2"])).toThrow(/once/);
    expect(parseArgs(["12"])).toMatchObject({ fixesRedMain: false });
    expect(parseArgs(["12", "--fixes-red-main"])).toMatchObject({ mode: "build", fixesRedMain: true });
    expect(parseArgs(["--land", "40", "--fixes-red-main"])).toMatchObject({ mode: "land", fixesRedMain: true });
    expect(() => parseArgs(["--abandon", "40", "--fixes-red-main"])).toThrow(/--fixes-red-main goes with/);
    // The three steps of a build in two jobs (train.yml).
    expect(parseArgs(["1", "--hand-over", "d", "--fixes-red-main"])).toMatchObject({ mode: "build", handOver: "d" });
    expect(parseArgs(["1", "--from", "d", "--ready", "f"])).toMatchObject({ mode: "build", from: "d", ready: "f" });
    expect(parseArgs(["--open", "f", "--json"])).toMatchObject({ mode: "open", open: "f", json: true });
    for (const [argv, why] of [
      [["1", "--from", "d"], /go together/],
      [["1", "--ready", "f"], /go together/],
      [["1", "--from", "d", "--ready", "f", "--hand-over", "e"], /two jobs/],
      [["1", "--hand-over", "d", "--dry-run"], /--dry-run/],
      [["1", "--from", "d", "--ready", "f", "--dry-run"], /--dry-run/],
      [["--land", "1", "--hand-over", "d"], /go with a build/],
      [["--open", "f", "1"], /alone/],
      [["--open", "f", "--fixes-red-main"], /alone/],
      [["1", "--hand-over", "--json"], /takes a path/],
      [["1", "--hand-over", "a", "--hand-over", "b"], /twice/],
    ] as [string[], RegExp][])
      expect(() => parseArgs(argv), argv.join(" ")).toThrow(why);
  });
});

// ---- the script on throwaway repositories --------------------------------------------------------

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

type Files = Record<string, string>;
type Pr = Record<string, unknown> & { number: number; headRefName: string; headRefOid: string };

const CHANGELOG_BASE = "# Changelog\n\n## [Unreleased]\n\n- base entry\n\n## [1.0.0] - 2026-01-01\n\n- old entry\n";
const withEntry = (e: string) => CHANGELOG_BASE.replace("- base entry\n", `- base entry\n${e}\n`);
const BASE: Files = {
  ".claude/hooks/generated-artifacts.json": JSON.stringify({ artifacts: { "gen/out.txt": "gen:x" }, partial: [] }),
  "CHANGELOG.md": CHANGELOG_BASE,
  "gen/out.txt": "count 0\n",
  "src/a.ts": "export const a = 1;\n",
};

const copyBase = gitTemplate((root) => {
  makePair(root, BASE, "merge-train");
  return {} as Record<number, Pr>;
}, "work");

function setup(copy = copyBase) {
  const root = mkTmp("archlang-merge-train-");
  roots.push(root);
  return at(root, copy(root));
}

function at(root: string, prs: Record<number, Pr>) {
  const origin = join(root, "origin");
  const work = join(root, "work");
  /** A PR branch cut from the base, pushed with its `refs/pull/<n>/head`. */
  const pr = (number: number, branch: string, files: Files) => {
    git(work, "checkout", "-q", "-b", branch, "origin/main");
    commit(work, files, `pr ${number}`);
    const head = readRef(work, `refs/heads/${branch}`);
    git(work, "push", "-q", "origin", `${branch}:${branch}`, `${branch}:refs/pull/${number}/head`);
    prs[number] = {
      number,
      state: "OPEN",
      isDraft: false,
      baseRefName: "main",
      headRefName: branch,
      headRefOid: head,
      headRepository: { name: "r" },
      headRepositoryOwner: { login: "o" },
      isCrossRepository: false,
      title: `title of #${number}`,
      labels: [],
      comments: [owner(`reviewed ${head}`)],
      mergeStateStatus: "BEHIND",
    };
  };
  return { root, origin, work, git, commit, prs, pr };
}

const copyOne = gitTemplate((root) => {
  const r = at(root, copyBase(root));
  r.pr(1, "feat/a", { "src/a.ts": "export const a = 2;\n" });
  return r.prs;
}, "work");

const copyTwo = gitTemplate((root) => {
  const r = at(root, copyOne(root));
  r.pr(2, "feat/b", { "src/b.ts": "export const b = 2;\n" });
  return r.prs;
}, "work");

/** The shapes of every `gh` call the script may make; anything else fails the test that made it. */
const GH_SHAPES: RegExp[] = [
  /^repo view --json nameWithOwner$/,
  /^pr view \d+ --json [\w,]+$/,
  /^api repos\/o\/r\/actions\/workflows\/ci\.yml\/runs\?(branch=main&event=push&per_page=10|head_sha=[0-9a-f]{40}&event=pull_request&per_page=100)$/,
  /^api repos\/o\/r\/actions\/runs\/\d+\/jobs\?filter=latest&per_page=100$/,
  /^api repos\/o\/r\/commits\/[0-9a-f]{40}\/check-runs\?per_page=100$/,
  /^api repos\/o\/r\/git\/commits\/[0-9a-f]{40}$/,
  /^pr create --base main --head train\/\d{8}-\d{6} --title train:( #\d+)+ --body-file \S+$/,
  /^pr comment \d+ --body withdrawn [0-9a-f]{40}\n\nCarried from train #\d+\.$/,
  /^pr list --head train\/\d{8}-\d{6} --base main --state open --json [\w,]+$/,
  /^pr comment \d+ --body landed by train #\d+ \([0-9a-f]{40}\)$/,
  /^pr comment \d+ --body-file \S+$/,
  /^pr list --(base|head) \S+ --state open --json number$/,
  /^pr merge \d+ --merge --match-head-commit [0-9a-f]{40}$/,
  /^pr close \d+ --comment .+$/,
];

/** `[tree, ...parents]` of a commit, which its SHA fixes: read once in this file. */
const commits = new Map<string, string[]>();
function commitOf(repo: string, sha: string) {
  const known = commits.get(sha) ?? git(repo, "log", "-1", "--format=%T %P", sha).split(" ");
  commits.set(sha, known);
  return known;
}

/** A fake `gh` over the PR table: every call recorded, the merge and `main`'s push runs scripted. */
function fakeGh(
  r: ReturnType<typeof setup>,
  script: { merge?: () => { status: number; stderr?: string }; mainRuns?: unknown[]; noChecks?: boolean } = {},
) {
  const calls: string[][] = [];
  const ok = (v: unknown) => ({ status: 0, stdout: typeof v === "string" ? v : JSON.stringify(v), stderr: "" });
  const prOf = (s: string) => Object.values(r.prs).find((p) => p.headRefOid === s);
  const gh = (args: string[]) => {
    calls.push(args);
    const [a, b] = args;
    if (a === "repo") return ok({ nameWithOwner: REPO });
    if (a === "api") {
      const path = args[1] ?? "";
      const head = /head_sha=([0-9a-f]{40})/.exec(path)?.[1];
      if (path.includes("branch=main&event=push"))
        return ok({
          workflow_runs: script.mainRuns ?? [
            { id: 1, run_number: 1, head_sha: A, status: "completed", conclusion: "success" },
          ],
        });
      if (head) {
        const p = prOf(head);
        return ok(
          runs(
            ciRun({
              id: 20,
              head_sha: head,
              head_branch: p?.headRefName,
              pull_requests: [{ number: p?.number, base: { ref: "main" } }],
            }),
          ),
        );
      }
      const checks = /commits\/([0-9a-f]{40})\/check-runs/.exec(path);
      if (checks && script.noChecks) return ok({ total_count: 0, check_runs: [] });
      if (checks)
        return ok({ total_count: 1, check_runs: [{ name: "Node 22", status: "completed", conclusion: "success" }] });
      const commit = /git\/commits\/([0-9a-f]{40})$/.exec(path)?.[1];
      if (commit) {
        const [tree, ...parents] = commitOf(r.origin, commit);
        return ok({
          sha: commit,
          tree: { sha: tree },
          parents: parents.map((p) => ({ sha: p })),
        });
      }
    }
    if (a === "pr" && b === "view") {
      const p = r.prs[Number(args[2])];
      return p ? ok(p) : { status: 1, stdout: "", stderr: "no such PR" };
    }
    if (a === "pr" && b === "create") {
      const body = readFileSync(args[args.indexOf("--body-file") + 1] as string, "utf8");
      const head = args[args.indexOf("--head") + 1] as string;
      r.prs[99] = {
        number: 99,
        state: "OPEN",
        baseRefName: "main",
        headRefName: head,
        headRefOid: readRef(r.origin, `refs/heads/${head}`),
        isCrossRepository: false,
        mergeStateStatus: "CLEAN",
        comments: [],
        body,
      };
      return ok("https://github.com/o/r/pull/99\n");
    }
    if (a === "pr" && b === "merge") {
      const res = script.merge?.() ?? { status: 1, stderr: "not scripted" };
      return { status: res.status, stdout: "", stderr: res.stderr ?? "" };
    }
    if (a === "pr" && b === "comment") {
      const p = r.prs[Number(args[2])] as Pr;
      const i = args.indexOf("--body");
      if (i >= 0) (p.comments as unknown[]).push(owner(args[i + 1] as string, "OWNER", NOW().toISOString()));
      return ok("");
    }
    if (a === "pr" && b === "list") return ok([]);
    if (a === "pr" && b === "close") {
      (r.prs[Number(args[2])] as Pr).state = "CLOSED";
      return ok("");
    }
    return { status: 1, stdout: "", stderr: `fake gh: unexpected ${args.join(" ")}` };
  };
  /** Every call matched a known shape (a new kind of call must be added here, and reviewed). */
  const shapesOk = () => calls.filter((c) => !GH_SHAPES.some((s) => s.test(c.join(" "))));
  return { gh, calls, shapesOk };
}

const NOW = () => new Date(Date.UTC(2026, 10, 15, 1, 2, 3));
const BRANCH = "train/20261115-010203";

// About 150 git processes: a few seconds on Linux, more on Windows (the main-only Windows leg runs it).
describe("the train on a throwaway repository", { timeout: 90_000 }, () => {
  it("builds (a scripted conflict boards, a hand conflict drops), refuses a failed merge's cleanup, lands, resumes", async () => {
    await settleWorkerRpc();
    const r = setup();
    r.pr(1, "feat/a", {
      "src/a.ts": "export const a = 2;\n",
      "CHANGELOG.md": withEntry("- a entry"),
      "gen/out.txt": "count a\n",
    });
    r.pr(2, "feat/b", { "CHANGELOG.md": withEntry("- b entry"), "gen/out.txt": "count b\n" });
    r.pr(3, "feat/c", { "src/a.ts": "export const a = 3;\n" });
    r.pr(4, "feat/d", {
      "src/d.ts": 'import { a } from "./a.js";\nexport const d = a;\n',
      "CHANGELOG.md": withEntry("- d entry"),
    });
    r.commit(r.origin, { "src/m.ts": "export const m = 1;\n" }, "main moves");
    const base = r.git(r.origin, "rev-parse", "HEAD");
    r.git(r.work, "checkout", "-q", "--detach");

    const lines = { out: [] as string[], err: [] as string[] };
    const runMain = (argv: string[], gh: (a: string[]) => unknown, extra: Record<string, unknown> = {}) => {
      lines.out = [];
      lines.err = [];
      return main(argv, {
        cwd: r.work,
        out: (l: string) => lines.out.push(l),
        err: (l: string) => lines.err.push(l),
        gh,
        now: NOW,
        sleep: () => {},
        memberPoll: { intervalMs: 0, attempts: 2 },
        ...extra,
      });
    };
    const fake = fakeGh(r);
    const regen = (wt: string) => {
      writeFileSync(join(wt, "gen/out.txt"), "regenerated\n");
      return true;
    };
    const code = runMain(["1", "2", "3", "4", "--json"], fake.gh, { runGen: regen });
    expect(code, lines.err.join("\n")).toBe(0);
    const j = JSON.parse(lines.out.join("\n"));
    expect(j).toMatchObject({
      trainPr: 99,
      branch: BRANCH,
      base,
      regenerated: ["gen/out.txt"],
      law3: { required: true },
    });
    expect(j.members.map((m: { number: number }) => m.number)).toEqual([1, 2, 4]);
    expect(j.members[0]).toEqual({
      number: 1,
      branch: "feat/a",
      pinned: r.prs[1]?.headRefOid,
      tier: "medium",
      title: "title of #1",
    });
    // #3 conflicts with member #1, not with main: it waits for #1.
    expect(j.dropped).toEqual([
      {
        number: 3,
        reason: "hand conflicts with the train",
        files: ["src/a.ts"],
        with: [1],
        needs:
          "land after #1, then run `gh api -X POST repos/ChanMeng666/archlang/actions/workflows/sync.yml/dispatches -f ref=main -f 'inputs[pr]=3'` or `npm run sync:main -- --push`, then follow its `law 3:` line",
      },
    ]);
    expect(j.focus["2"].scripted.sort()).toEqual(["CHANGELOG.md", "gen/out.txt"]);
    expect(j.focus["1"]).toMatchObject({ overlap: [], hand: [], importLinked: ["src/d.ts"] });
    expect(j.focus["1"].changedExports).toEqual(["src/d.ts: d", "src/m.ts: m"]);

    // The pushed tip: GitHub's merge subjects on the first-parent line, the regeneration on top.
    expect(r.git(r.origin, "rev-parse", `refs/heads/${BRANCH}`)).toBe(j.head);
    expect(r.git(r.origin, "log", "--first-parent", "--format=%s", `${base}..${j.head}`).split("\n")).toEqual([
      "chore(train): regenerate the generated artifacts",
      "Merge pull request #4 from o/feat/d",
      "Merge pull request #2 from o/feat/b",
      "Merge pull request #1 from o/feat/a",
    ]);
    expect(r.git(r.origin, "log", "-1", "--format=%b", `${j.head}~1`)).toBe("title of #4");
    expect(r.git(r.origin, "show", `${j.head}:gen/out.txt`)).toBe("regenerated");
    const changelog = r.git(r.origin, "show", `${j.head}:CHANGELOG.md`);
    for (const e of ["- a entry", "- b entry", "- d entry"]) expect(changelog).toContain(e);
    expect(r.git(r.origin, "show", `${j.head}:src/a.ts`)).toBe("export const a = 2;");
    const record = parseRecord(r.prs[99]?.body);
    expect(record).toMatchObject({ branch: BRANCH, base, head: j.head, stray: [] });
    expect(record.dropped).toEqual([
      { number: 3, reason: "hand conflicts with the train", files: ["src/a.ts"], with: [1] },
    ]);
    const wt = join(r.work, ".claude", "worktrees", "train-20261115-010203");
    expect(existsSync(wt)).toBe(true);

    await yieldToEventLoop();
    // Land while main is red: refused before the merge, naming the run and the override.
    (r.prs[99] as Pr).comments = [owner(`reviewed ${j.head}`)];
    const redRun = { id: 7, run_number: 2, head_sha: base, status: "completed", conclusion: "failure" };
    const redRuns = [{ ...redRun, html_url: "https://example.test/runs/7" }];
    const red = fakeGh(r, { mainRuns: redRuns });
    expect(runMain(["--land", "99"], red.gh)).toBe(2);
    expect(lines.err.join("\n")).toMatch(/main is red: .*run 7 .*https:\/\/example\.test\/runs\/7.*`--fixes-red-main`/);
    expect(red.calls.filter((c) => c[1] === "merge")).toEqual([]);
    // With --wait and CI still pending, a red main refuses before the wait, not after it.
    let slept = 0;
    const pending = fakeGh(r, { mainRuns: redRuns, noChecks: true });
    const waitArgs = { sleep: () => slept++, wait: { intervalMs: 0, timeoutMs: 0 } };
    expect(runMain(["--land", "99", "--wait"], pending.gh, waitArgs)).toBe(2);
    expect(lines.err.join("\n")).toContain("main is red");
    expect(slept).toBe(0);

    await yieldToEventLoop();
    // Land, declared the fix, with the merge failing: refused cleanup, everything still in place.
    const failing = fakeGh(r, { merge: () => ({ status: 1, stderr: "Head branch was modified" }), mainRuns: redRuns });
    expect(runMain(["--land", "99", "--fixes-red-main"], failing.gh)).toBe(1);
    expect(lines.err.join("\n")).toContain("nothing was cleaned up");
    // No FT1 script in this repository: the proof is "unknown", printed, and not a refusal.
    expect(lines.err.join("\n")).toContain("proves: unknown (scripts/ci-proven.mjs is not in this checkout");
    expect(failing.calls.filter((c) => c[1] === "comment" || c[1] === "list")).toEqual([]);
    const refs = ["feat/a", "feat/b", "feat/d", BRANCH].map((b) => `refs/heads/${b}`);
    const heads = r.git(r.origin, "rev-parse", ...refs).split("\n");
    for (const [i, ref] of refs.entries()) expect(heads[i], ref).toMatch(/^[0-9a-f]{40}$/);
    expect(existsSync(wt)).toBe(true);
    expect(failing.calls.find((c) => c[1] === "merge")).toEqual([
      "pr",
      "merge",
      "99",
      "--merge",
      "--match-head-commit",
      j.head,
    ]);

    await yieldToEventLoop();
    // A BLOCKED merge state with CI green: `--wait` re-reads it (bounded, BLOCKED_POLL) before refusing;
    // without `--wait` it refuses at once. The merge itself still fails here, so nothing lands for real.
    const blockedThen = (states: string[]) => {
      const inner = fakeGh(r, { merge: () => ({ status: 1, stderr: "Head branch was modified" }) });
      let views = 0;
      const gh = (a: string[]) => {
        if (a[0] === "pr" && a[1] === "view" && a[2] === "99")
          (r.prs[99] as Pr).mergeStateStatus = states[Math.min(views++, states.length - 1)] as string;
        return inner.gh(a);
      };
      return { gh, calls: inner.calls };
    };
    const blockedMsg = "the train PR's mergeStateStatus is BLOCKED";
    let sleeps: number[] = [];
    const sleep = (ms: number) => void sleeps.push(ms);
    const lagging = blockedThen(["BLOCKED", "BLOCKED", "CLEAN"]);
    expect(runMain(["--land", "99", "--wait"], lagging.gh, { sleep })).toBe(1);
    expect(sleeps).toEqual([10_000, 10_000]);
    expect(lagging.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
    sleeps = [];
    const stuck = blockedThen(["BLOCKED"]);
    expect(runMain(["--land", "99", "--wait"], stuck.gh, { sleep })).toBe(2);
    expect(sleeps).toEqual(Array(6).fill(10_000));
    expect(lines.err.join("\n")).toContain(blockedMsg);
    expect(stuck.calls.filter((c) => c[1] === "merge")).toEqual([]);
    sleeps = [];
    const noWait = blockedThen(["BLOCKED", "CLEAN"]);
    expect(runMain(["--land", "99"], noWait.gh, { sleep })).toBe(2);
    expect(sleeps).toEqual([]);
    expect(lines.err.join("\n")).toContain(blockedMsg);
    expect(noWait.calls.filter((c) => c[1] === "merge")).toEqual([]);
    (r.prs[99] as Pr).mergeStateStatus = "CLEAN";

    await yieldToEventLoop();
    // Land for real: GitHub's merge (simulated on origin), #1 and #2 marked merged, #4 not; a file nobody
    // expected in the train's worktree keeps it in place.
    writeFileSync(join(wt, "unexpected.txt"), "an agent's edit\n");
    const landing = fakeGh(r, {
      merge: () => {
        r.git(r.origin, "merge", "-q", "--no-ff", "-m", `Merge pull request #99 from o/${BRANCH}`, j.head);
        Object.assign(r.prs[99] as Pr, { state: "MERGED", mergeCommit: { oid: r.git(r.origin, "rev-parse", "HEAD") } });
        (r.prs[1] as Pr).state = "MERGED";
        (r.prs[2] as Pr).state = "MERGED";
        return { status: 0 };
      },
    });
    const proofCalls: unknown[][] = [];
    const proof = (...a: unknown[]) => {
      proofCalls.push(a);
      return { status: 1, stdout: "proves: no (a job was skipped)\n", stderr: "" };
    };
    expect(runMain(["--land", "99", "--json"], landing.gh, { proof })).toBe(1);
    const landed = JSON.parse(lines.out.join("\n"));
    const [mergeSha, firstParent, secondParent] = r.git(r.origin, "rev-parse", "main", "main^1", "main^2").split("\n");
    // The train's own run (id 20 in the fake) is the one asked about; a "no" still lands.
    expect(proofCalls).toEqual([[20, REPO]]);
    expect(landed).toMatchObject({ trainPr: 99, merged: true, mergeSha, proof: "proves: no (a job was skipped)" });
    expect(firstParent).toBe(base);
    expect(secondParent).toBe(j.head);
    const rows = (x: { members: { number: number; branchDeleted: boolean; commented: boolean }[] }) =>
      x.members.map((m) => [m.number, m.branchDeleted, m.commented]);
    expect(rows(landed)).toEqual([
      [1, true, true],
      [2, true, true],
      [4, false, false],
    ]);
    expect(lines.err.join("\n")).toContain("MEMBER #4 IS NOT MARKED MERGED");
    expect(lines.err.join("\n")).toContain("unexpected.txt");
    expect(r.git(r.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").sort()).toEqual([
      "feat/c",
      "feat/d",
      "main",
    ]);
    expect(landing.calls.filter((c) => c[1] === "comment").map((c) => [c[2], c[4]])).toEqual([
      ["1", `landed by train #99 (${mergeSha})`],
      ["2", `landed by train #99 (${mergeSha})`],
    ]);
    expect(existsSync(wt)).toBe(true);

    await yieldToEventLoop();
    // Resume: the train reads MERGED at the recorded head; the cleanup runs again, idempotently.
    unlinkSync(join(wt, "unexpected.txt"));
    (r.prs[4] as Pr).state = "MERGED";
    const resuming = fakeGh(r);
    expect(runMain(["--land", "99", "--json"], resuming.gh)).toBe(0);
    expect(lines.err.join("\n")).toContain("resuming the cleanup");
    expect(rows(JSON.parse(lines.out.join("\n")))).toEqual([
      [1, false, false],
      [2, false, false],
      [4, true, true],
    ]);
    expect(resuming.calls.filter((c) => c[1] === "merge")).toEqual([]);
    expect(r.git(r.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").sort()).toEqual([
      "feat/c",
      "main",
    ]);
    expect(existsSync(wt)).toBe(false);
    expect(r.git(r.work, "branch", "--list", BRANCH)).toBe("");
    for (const f of [fake, failing, landing, resuming]) expect(f.shapesOk()).toEqual([]);
  }, 120_000);

  it("a package's CHANGELOG boards as the root one does: a union, and a drop for an entry in a released section", () => {
    const three = "packages/archlang-3d/CHANGELOG.md";
    const r = setup();
    r.commit(r.origin, { [three]: CHANGELOG_BASE }, "a package changelog");
    r.git(r.work, "fetch", "-q", "origin", "main");
    r.pr(1, "feat/a", { [three]: withEntry("- a entry") });
    r.pr(2, "feat/b", { [three]: withEntry("- b entry") });
    const err: string[] = [];
    const out: string[] = [];
    const build = (...prs: string[]) => {
      err.length = 0;
      out.length = 0;
      return main([...prs, "--json", "--dry-run"], {
        cwd: r.work,
        out: (l: string) => out.push(l),
        err: (l: string) => err.push(l),
        gh: fakeGh(r).gh,
        now: NOW,
        runGen: () => true,
      });
    };
    expect(build("1", "2"), err.join("\n")).toBe(0);
    const j = JSON.parse(out.join("\n"));
    expect(j.members.map((m: { number: number }) => m.number)).toEqual([1, 2]);
    expect(j.focus["2"].scripted).toEqual([three]);
    // A release on main moves the base entry into its section: #1's line would land there too.
    const released = CHANGELOG_BASE.replace("## [Unreleased]\n", "## [Unreleased]\n\n## [1.1.0] - 2026-02-01\n");
    r.commit(r.origin, { [three]: released }, "release 1.1.0");
    expect(build("1")).toBe(2);
    expect(err.join("\n")).toContain(`${three}:`);
    expect(err.join("\n")).toContain('added under "## [1.1.0] - 2026-02-01": - a entry');
    expect(err.join("\n")).toContain("nothing boarded");
  });

  const copyPercent = gitTemplate((root) => {
    const r = at(root, copyBase(root));
    r.pr(1, "feat/a", { "80%.ts": "first\n" });
    r.pr(2, "feat/b", { "80%.ts": "second\n" });
    return r.prs;
  }, "work");

  it.each([true, false])("preserves percentages in the PR and escapes them once in logs (dry run: %s)", (dry) => {
    const r = setup(copyPercent);
    r.prs[1]!.title = "80% done";
    const out: string[] = [];
    const err: string[] = [];
    const code = main(dry ? ["1", "2", "--dry-run"] : ["1", "2"], {
      cwd: r.work,
      out: (l: string) => out.push(l),
      err: (l: string) => err.push(l),
      gh: fakeGh(r).gh,
      now: NOW,
      runGen: () => true,
    });
    const log = out.join("\n");
    expect(code, err.join("\n")).toBe(0);
    expect(log).toContain("#1 80%25 done");
    expect(log).toContain("80%25.ts");
    expect(log).not.toContain("%2525");
    if (!dry) {
      const body = r.prs[99]!.body as string;
      expect(body).toContain("#1 80% done");
      expect(body).toContain("hand conflicts with the train: `80%.ts`");
      expect(body).not.toContain("%25");
    }
  });

  it.skipIf(process.platform === "win32")("escapes a dropped file in both train logs", () => {
    const r = setup();
    const path = "pr%0A\n::warning::x";
    r.pr(1, "feat/a", { [path]: "first\n" });
    r.pr(2, "feat/b", { [path]: "second\n" });
    const out: string[] = [];
    const err: string[] = [];
    const code = main(["1", "2", "--dry-run"], {
      cwd: r.work,
      out: (l: string) => out.push(l),
      err: (l: string) => err.push(l),
      gh: fakeGh(r).gh,
      now: NOW,
      runGen: () => true,
    });
    expect(code, err.join("\n")).toBe(0);
    for (const log of [out, err]) {
      expect(log.join("\n")).toContain("pr%250A%0A%3A%3Awarning%3A%3Ax");
      expect(log.join("\n")).not.toContain(path);
    }
  });

  it("one up-to-date member still gets its own merge commit: a fresh head, law 3 waived by tree", () => {
    const r = setup(copyOne);
    const out: string[] = [];
    const err: string[] = [];
    const fake = fakeGh(r);
    const code = main(["1", "--dry-run", "--json"], {
      cwd: r.work,
      out: (l: string) => out.push(l),
      err: (l: string) => err.push(l),
      gh: fake.gh,
      now: NOW,
      runGen: () => true,
    });
    expect(code, err.join("\n")).toBe(0);
    const j = JSON.parse(out.join("\n"));
    const pinned = r.prs[1]?.headRefOid;
    expect(j.head).not.toBe(pinned);
    expect(j.law3).toMatchObject({ required: false, why: "one member, and the train tree is its reviewed tree" });
    const [tree, reviewed, parent] = r
      .git(r.work, "rev-parse", `${j.head}^{tree}`, `${pinned}^{tree}`, `${j.head}^2`)
      .split("\n");
    expect(tree).toBe(reviewed);
    expect(parent).toBe(pinned);
    // --dry-run pushed nothing and left no worktree.
    expect(r.git(r.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads/train")).toBe("");
    expect(existsSync(join(r.work, ".claude", "worktrees", "train-20261115-010203"))).toBe(false);
    expect(fake.shapesOk()).toEqual([]);
  });

  it("TRAIN_NODE_MODULES=install: its own npm ci in the worktree, no link; a bad value or Windows refuses", () => {
    const r = setup(copyOne);
    const wt = join(r.work, ".claude", "worktrees", "train-20261115-010203");
    // A primary install the default mode would link: install mode must ignore it.
    mkdirSync(join(r.work, "node_modules", "pkg"), { recursive: true });
    const run = (env: Record<string, string>) => {
      const err: string[] = [];
      const installed: string[] = [];
      const linked: boolean[] = [];
      const tokens: (string | undefined)[] = [];
      const fake = fakeGh(r);
      const saved = process.env.GH_TOKEN;
      process.env.GH_TOKEN = "train-token-sentinel";
      let code: number;
      try {
        code = main(["1", "--dry-run", "--json"], {
          cwd: r.work,
          out: () => {},
          err: (l: string) => err.push(l),
          gh: fake.gh,
          now: NOW,
          env,
          install: (root: string) => {
            installed.push(root);
            tokens.push(process.env.GH_TOKEN);
            // What npm leaves: a real node_modules holding a workspace link back into the tree, and a
            // workspace's own node_modules with a bin link.
            mkdirSync(join(root, "node_modules", "@scope"), { recursive: true });
            symlinkSync(join(root, "src"), join(root, "node_modules", "@scope", "ws"), "junction");
            mkdirSync(join(root, "playground", "node_modules", ".bin"), { recursive: true });
            symlinkSync(join(root, "src"), join(root, "playground", "node_modules", ".bin", "x"), "junction");
            return true;
          },
          runGen: (root: string) => {
            linked.push(lstatSync(join(root, "node_modules")).isSymbolicLink());
            tokens.push(process.env.GH_TOKEN);
            return true;
          },
        });
        // withoutSecrets put the token back.
        tokens.push(process.env.GH_TOKEN);
      } finally {
        if (saved === undefined) delete process.env.GH_TOKEN;
        else process.env.GH_TOKEN = saved;
      }
      return { code, err, installed, linked, tokens };
    };
    const bad = run({ TRAIN_NODE_MODULES: "copy" });
    expect(bad.code).toBe(1);
    expect(bad.err.join("\n")).toMatch(/TRAIN_NODE_MODULES must be one of link, install/);
    expect(bad.installed).toEqual([]);
    const res = run({ TRAIN_NODE_MODULES: "install" });
    if (process.platform === "win32") {
      expect(res.code).toBe(1);
      expect(res.err.join("\n")).toMatch(/for Linux and macOS/);
      expect(res.installed).toEqual([]);
    } else {
      expect(res.code, res.err.join("\n")).toBe(0);
      expect(res.installed).toHaveLength(1);
      expect(res.installed[0]?.replace(/\\/g, "/")).toMatch(/\/\.claude\/worktrees\/train-20261115-010203$/);
      expect(res.linked).toEqual([false]);
      // npm ci and gen:all never see the token; the default (link) mode leaves gen:all's environment alone.
      expect(res.tokens).toEqual([undefined, undefined, "train-token-sentinel"]);
      // The dry run removed the worktree, its own node_modules included, and nothing in the tree it linked to.
      expect(existsSync(wt)).toBe(false);
      expect(existsSync(join(r.work, "node_modules", "pkg"))).toBe(true);
    }
    // The default still links the primary's install.
    const dflt = run({});
    expect(dflt.code, dflt.err.join("\n")).toBe(0);
    expect(dflt.installed).toEqual([]);
    expect(dflt.linked).toEqual([true]);
    expect(dflt.tokens).toEqual(["train-token-sentinel", "train-token-sentinel"]);
    expect(existsSync(join(r.work, "node_modules", "pkg"))).toBe(true);
  });

  /**
   * `train.yml`'s build on two machines: `built()` is the job without the token, its container replaced by `box`;
   * `check()` and `open()` are the other job, in a clone of its own.
   */
  type TwoJobs = {
    labels?: unknown[];
    /** Files on `main` before the PRs, and more files of each PR (a third one has only these). */
    base?: Files;
    more?: Record<number, Files>;
    flags?: string[];
    mainRuns?: unknown[];
    /** Start from a copy of one finished first job: `built()` gives its result. Only for the default fixture. */
    handed?: boolean;
  };
  const copyJobs = gitTemplate(
    (root, base: TwoJobs["base"], more: TwoJobs["more"]) => {
      const r = at(root, copyBase(root));
      if (base) {
        r.commit(r.origin, base, "more of the base");
        r.git(r.work, "fetch", "-q", "origin");
      }
      r.pr(1, "feat/a", { "src/a.ts": "export const a = 2;\n", "gen/out.txt": "count 1\n", ...more?.[1] });
      r.pr(2, "feat/b", { "src/b.ts": "export const b = 2;\n", "gen/out.txt": "count 1b\n", ...more?.[2] });
      if (more?.[3]) r.pr(3, "feat/c", more[3]);
      r.git(r.work, "checkout", "-q", "--detach");
      const second = join(root, "second");
      r.git(root, "clone", "-q", "--template=", "-c", "core.autocrlf=false", r.origin, second);
      configure(second, "merge-train");
      return r.prs;
    },
    "work",
    "second",
  );

  type Ran = { code: number; out: string; err: string };
  const copyHanded = gitTemplate(
    (root) => {
      const r = at(root, copyJobs(root, undefined, undefined));
      return { prs: r.prs, first: jobsOn(r, {}).built() };
    },
    "work",
    "second",
  );

  function twoJobs(over: TwoJobs = {}) {
    if (!over.handed)
      return jobsOn(
        setup((root) => copyJobs(root, over.base, over.more)),
        over,
      );
    let first: Ran | undefined;
    const r = setup((root) => {
      const copy = copyHanded(root);
      first = copy.first;
      return copy.prs;
    });
    const j = jobsOn(r, over);
    return { ...j, built: () => first as Ran };
  }

  function jobsOn(r: ReturnType<typeof setup>, over: TwoJobs) {
    const argv = [...Object.keys(r.prs), ...(over.flags ?? [])];
    if (over.labels) (r.prs[2] as Pr).labels = over.labels;
    const second = join(r.root, "second");
    const dir = join(r.root, "handover");
    const ready = join(r.root, "ready.json");
    const fake = fakeGh(r, over.mainRuns ? { mainRuns: over.mainRuns } : {});
    const clean = { ran: 3, failures: [], unloaded: [] };
    const b64 = (t: string) => Buffer.from(t).toString("base64");
    const run = (cwd: string, argv: string[], extra: Record<string, unknown> = {}): Ran => {
      const out: string[] = [];
      const err: string[] = [];
      const code = main(argv, {
        cwd,
        out: (l: string) => out.push(l),
        err: (l: string) => err.push(l),
        gh: fake.gh,
        env: {},
        sleep: () => {},
        // The job with the token has no way to run any of these.
        runGen: () => expect.unreachable("gen:all in the job with the token"),
        guards: () => expect.unreachable("guards in the job with the token"),
        install: () => expect.unreachable("npm ci in the job with the token"),
        box: { prepare: () => expect.unreachable("a container in the job with the token") },
        ...extra,
      });
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    const built = (report: unknown = { files: { "gen/out.txt": b64("regenerated\n") }, guards: clean }) =>
      run(r.work, [...argv, "--hand-over", dir], {
        now: NOW,
        env: { TRAIN_NODE_MODULES: "container" },
        box: { prepare: () => true, run: () => JSON.stringify(report), remove: () => {} },
      });
    const check = () => run(second, [...argv, "--from", dir, "--ready", ready]);
    const open = () => run(second, ["--open", ready]);
    const trains = () => {
      // No train has been pushed while the directory of its refs is absent; else git lists them.
      const store = join(r.origin, ".git");
      const loose = !existsSync(join(store, "packed-refs")) && !existsSync(join(store, "reftable"));
      if (loose && !existsSync(join(store, "refs", "heads", "train"))) return "";
      return r.git(r.origin, "for-each-ref", "--format=%(objectname)", "refs/heads/train");
    };
    return { r, second, dir, ready, fake, run, built, check, open, trains, b64, clean };
  }
  const linux = process.platform !== "win32";

  it.runIf(linux)("two jobs: the first hands over, the second makes the same train, pushes it and opens its PR", () => {
    const j = twoJobs({ labels: [{ name: "changelog-exempt" }] });
    const secrets: (string | undefined)[] = [];
    const saved = process.env.GH_TOKEN;
    process.env.GH_TOKEN = "train-token-sentinel";
    let first: ReturnType<typeof j.built>;
    try {
      first = j.run(j.r.work, ["1", "2", "--hand-over", j.dir], {
        now: NOW,
        env: { TRAIN_NODE_MODULES: "container" },
        install: () => {
          secrets.push(process.env.GH_TOKEN);
          return true;
        },
        box: {
          prepare: (o: { install: (d: string) => boolean }) => o.install("clone"),
          run: ({ wt }: { wt: string }) => {
            secrets.push(process.env.GH_TOKEN);
            // The checkout's worktree holds the merged tip, and no node_modules.
            expect(readFileSync(join(wt, "src/b.ts"), "utf8")).toContain("b = 2");
            expect(existsSync(join(wt, "node_modules"))).toBe(false);
            const files = { "gen/out.txt": j.b64("regenerated\n"), "src/a.ts": j.b64("stolen\n") };
            return JSON.stringify({ files, guards: j.clean });
          },
          remove: () => {},
        },
      });
    } finally {
      if (saved === undefined) delete process.env.GH_TOKEN;
      else process.env.GH_TOKEN = saved;
    }
    expect(first.code, first.err).toBe(0);
    expect(secrets).toEqual([undefined, undefined]);
    expect(first.err).toContain("no committed list names (left out): src/a.ts");
    expect(first.err).toContain("3 read-only guards passed");
    expect(first.out).toContain(`built: ${BRANCH} (not pushed`);
    expect(readdirSync(j.dir).sort()).toEqual(["manifest.json", "train.bundle"]);
    // The first job wrote nothing to GitHub.
    const writes = () => j.fake.calls.filter((c) => c[0] === "pr" && c[1] !== "view");
    expect(writes()).toEqual([]);
    expect(j.trains()).toBe("");

    const second = j.check();
    expect(second.code, second.err).toBe(0);
    expect(second.out).toContain("law 3: post `reviewed ");
    expect(second.out).toContain("regenerated: gen/out.txt");
    expect(writes()).toEqual([]);
    expect(j.trains()).toBe("");
    const { head } = JSON.parse(readFileSync(join(j.dir, "manifest.json"), "utf8"));
    expect(second.err).toContain(`the hand-over is this build: ${head}`);

    const third = j.open();
    expect(third.code, third.err).toBe(0);
    expect(third.out).toBe("train PR #99: https://github.com/o/r/pull/99");
    expect(j.trains()).toBe(head);
    expect(writes().map((c) => c.slice(0, 2).join(" "))).toEqual(["pr create"]);
    expect(writes()[0]?.slice(-2)).toEqual(["--label", "changelog-exempt"]);
    expect(j.r.git(j.r.origin, "show", `${head}:gen/out.txt`)).toBe("regenerated");
    expect(j.r.git(j.r.origin, "show", `${head}:src/a.ts`)).toBe("export const a = 2;");
    // The record a landing reads is this job's own.
    expect(parseRecord(j.r.prs[99]?.body)).toMatchObject({
      branch: BRANCH,
      head,
      members: [{ number: 1 }, { number: 2 }],
    });
    // Pushed once: the same file again is refused.
    expect(j.open()).toMatchObject({ code: 2, err: expect.stringContaining("is on origin already") });
  });

  it.runIf(linux)(
    "two jobs: the same train again when nothing was regenerated, and with a union, a drop or a red main",
    async () => {
      await settleWorkerRpc();
      const nothing = { files: {}, guards: { ran: 3, failures: [], unloaded: [] } };
      const red = [{ id: 7, run_number: 7, head_sha: A, status: "completed", conclusion: "failure" }];
      const cases: [string, TwoJobs, unknown, (j: ReturnType<typeof twoJobs>, out: string, err: string) => void][] = [
        ["no file regenerated", {}, nothing, (_j, out) => expect(out).not.toContain("regenerated:")],
        [
          "both entries of a CHANGELOG",
          { more: { 1: { "CHANGELOG.md": withEntry("- a entry") }, 2: { "CHANGELOG.md": withEntry("- b entry") } } },
          undefined,
          ({ r, trains }, _out, err) => {
            expect(err).toContain("#2: resolved CHANGELOG.md (union of both sides)");
            const text = r.git(r.origin, "show", `${trains()}:CHANGELOG.md`);
            for (const e of ["- a entry", "- b entry"]) expect(text).toContain(e);
          },
        ],
        [
          "a member dropped",
          { more: { 3: { "src/a.ts": "export const a = 3;\n" } } },
          undefined,
          ({ r, dir }, out) => {
            expect(out).toMatch(/dropped: #3 \(hand conflicts with the train: src\/a\.ts\)/);
            const { members } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
            expect(members.map((m: { number: number }) => m.number)).toEqual([1, 2]);
            expect(parseRecord(r.prs[99]?.body)).toMatchObject({ dropped: [{ number: 3 }] });
          },
        ],
        [
          "the fix of a red main",
          { flags: ["--fixes-red-main"], mainRuns: red },
          undefined,
          (_j, _out, err) => expect(err).toContain("going on, as --fixes-red-main declares"),
        ],
      ];
      for (const [what, over, report, also] of cases) {
        await yieldToEventLoop();
        const j = twoJobs(over);
        const first = j.built(report ?? undefined);
        expect(first.code, `${what}\n${first.err}`).toBe(0);
        const second = j.check();
        expect(second.code, `${what}\n${second.err}`).toBe(0);
        expect(j.open().code, what).toBe(0);
        expect(j.trains(), what).toBe(JSON.parse(readFileSync(join(j.dir, "manifest.json"), "utf8")).head);
        also(j, second.out, second.err);
      }
      // Undeclared, the red main stops the second job as it stops the first.
      const j = twoJobs({ mainRuns: red });
      expect(j.built()).toMatchObject({ code: 2, err: expect.stringContaining("main is red") });
    },
  );

  it.runIf(linux)("names a regenerated file that drift covers only in part, in the focus and in the PR's body", () => {
    const sources = ["src/context-size.ts", "src/spec-topics.ts"];
    const artifacts: Files = { "gen/out.txt": "gen:x", "gen/part.md": "gen:y" };
    for (const path of sources) artifacts[path] = "gen:src";
    const list = { artifacts, partial: ["gen/part.md"] };
    const j = twoJobs({
      base: {
        "gen/part.md": "by hand\n<!-- x -->1<!-- /x -->\n",
        ".claude/hooks/generated-artifacts.json": JSON.stringify(list),
      },
    });
    // The text outside the markers changed too: its generator would keep it.
    const files: Files = {
      "gen/out.txt": j.b64("regenerated\n"),
      "gen/part.md": j.b64("stolen\n<!-- x -->2<!-- /x -->\n"),
    };
    for (const path of sources) files[path] = j.b64("export const generated = true;\n");
    const first = j.built({ files, guards: j.clean });
    const second = j.check();
    const line = "not covered by drift: read its whole diff: gen/part.md";
    for (const res of [first, second]) {
      expect(res.code, res.err).toBe(0);
      expect(res.out.split("re-review focus:")[1]?.trim().startsWith(line)).toBe(true);
      expect(res.out).toContain("law 3: post `reviewed ");
      expect(res.out).not.toContain("read its whole diff: gen/out.txt");
      for (const path of sources)
        expect(res.out.split("re-review focus:")[1]).toContain(`read its whole diff: ${path}`);
    }
    expect(j.open().code).toBe(0);
    const body = String(j.r.prs[99]?.body).split("<details>")[0];
    expect(body).toContain(line);
    for (const path of sources) expect(body).toContain(`read its whole diff: ${path}`);
  });

  it.runIf(linux)(
    "two jobs: a PR that cannot be created leaves its body in the log and says to delete the branch",
    () => {
      const j = twoJobs({ handed: true });
      expect(j.built().code).toBe(0);
      expect(j.check().code).toBe(0);
      const gh = (args: string[]) =>
        args[1] === "create" ? { status: 1, stdout: "", stderr: "HTTP 422" } : j.fake.gh(args);
      const res = j.run(j.second, ["--open", j.ready], { gh });
      expect(res.code).toBe(1);
      const { body } = JSON.parse(readFileSync(j.ready, "utf8"));
      for (const l of body.split("\n")) expect(res.err).toContain(l);
      expect(res.err).toContain(`before any new run, delete the branch: git push origin --delete refs/heads/${BRANCH}`);
    },
  );

  it.runIf(linux)("two jobs: the first stops on a red guard, a failed gen:all or a report it cannot read", () => {
    const j = twoJobs();
    const failure = { file: "test/g.test.ts", test: "scan", message: "red", diff: "" };
    const red = j.built({ files: {}, guards: { ran: 1, failures: [failure], unloaded: [] } });
    expect(red).toMatchObject({ code: 2, err: expect.stringContaining("1 read-only guard test(s) fail") });
    const odd = j.built({ files: {}, guards: { ran: 1, failures: [{ file: "../../etc/passwd" }], unloaded: [] } });
    expect(odd).toMatchObject({ code: 1, err: expect.stringContaining("report is malformed: a guard's file") });
    expect(j.built({ files: [] })).toMatchObject({ code: 1, err: expect.stringContaining("report is malformed") });
    expect(existsSync(j.dir)).toBe(false);
  });

  it.runIf(linux)("two jobs: the second refuses a train that GitHub's facts no longer make", async () => {
    await settleWorkerRpc();
    const cases: [string, (j: ReturnType<typeof twoJobs>) => void, RegExp][] = [
      [
        "a pin withdrawn",
        ({ r }) =>
          ((r.prs[1] as Pr).comments = [
            owner(`reviewed ${r.prs[1]?.headRefOid}`),
            owner(`withdrawn ${r.prs[1]?.headRefOid}`),
          ]),
        /#1: its head was withdrawn/,
      ],
      [
        "main moved",
        ({ r }) => r.commit(r.origin, { "src/m.ts": "m\n" }, "main moves"),
        /main moved from .* dispatch again/,
      ],
      ["a title changed", ({ r }) => ((r.prs[2] as Pr).title = "another title"), /not the merges made here/],
      ["a member closed", ({ r }) => ((r.prs[2] as Pr).state = "CLOSED"), /#2: not open/],
    ];
    for (const [what, change, why] of cases) {
      await yieldToEventLoop();
      const j = twoJobs({ handed: true });
      expect(j.built().code, what).toBe(0);
      change(j);
      const res = j.check();
      expect(res.code, what).toBe(2);
      expect(res.err, what).toMatch(why);
      expect(existsSync(j.ready), what).toBe(false);
      expect(j.trains(), what).toBe("");
    }
  });

  it.runIf(linux)("checks the final list before a dry run or hand-over succeeds", () => {
    const off = JSON.stringify({ artifacts: {}, partial: [] });
    const j = twoJobs({ more: { 1: { ".claude/hooks/generated-artifacts.json": off } } });
    const dry = j.run(j.r.work, ["1", "2", "--dry-run"], {
      now: NOW,
      env: { TRAIN_NODE_MODULES: "container" },
      box: {
        prepare: () => true,
        run: () => JSON.stringify({ files: { "gen/out.txt": j.b64("new") }, guards: j.clean }),
        remove: () => {},
      },
    });
    for (const res of [dry, j.built()]) {
      expect(res.code, res.err).toBe(2);
      expect(res.err).toContain("no drift check covers it");
    }
    expect(existsSync(j.dir)).toBe(false);
    expect(j.trains()).toBe("");
  });

  it.runIf(linux)("checks the list after the generator has rewritten that list itself", () => {
    const list = ".claude/hooks/generated-artifacts.json";
    const before = { [list]: "gen:list", "gen/out.txt": "gen:x" };
    const after = { [list]: "gen:list" };
    const j = twoJobs({ base: { [list]: JSON.stringify({ artifacts: before }) } });
    const files = { [list]: j.b64(JSON.stringify({ artifacts: after })), "gen/out.txt": j.b64("new") };
    const res = j.built({ files, guards: j.clean });
    expect(res.code, res.err).toBe(2);
    expect(res.err).toContain(`changes gen/out.txt, which its own ${list} no longer lists`);
    expect(existsSync(j.dir)).toBe(false);
    expect(j.trains()).toBe("");
  });

  it.runIf(linux)("a damaged bundle is a refusal, whether its header or its pack was lost", () => {
    const j = twoJobs({ handed: true });
    expect(j.built().code).toBe(0);
    const file = join(j.dir, "train.bundle");
    const bytes = readFileSync(file);
    for (const length of [0, bytes.length - 32]) {
      writeFileSync(file, bytes.subarray(0, length));
      const res = j.check();
      expect.soft(res.code, res.err).toBe(2);
      expect.soft(res.err).toMatch(/hand-over is refused: .*bundle/);
      expect(existsSync(j.ready)).toBe(false);
      expect(j.trains()).toBe("");
    }
  });

  it.runIf(linux)("two jobs: the second refuses everything else a hand-over could carry", async () => {
    await settleWorkerRpc();
    const j = twoJobs({ handed: true });
    expect(j.built().code).toBe(0);
    const { r, dir } = j;
    const good = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    // The first job's machine, as a member's code that broke out of the container would find it.
    const evil = join(r.root, "evil");
    r.git(r.root, "clone", "-q", "--template=", "-c", "core.autocrlf=false", r.origin, evil);
    configure(evil, "merge-train");
    r.git(evil, "fetch", "-q", "origin", "refs/pull/1/head", "refs/pull/2/head");
    r.git(evil, "fetch", "-q", join(dir, "train.bundle"), `refs/heads/${BRANCH}`);
    const merges = r.git(evil, "rev-parse", "FETCH_HEAD~1");
    const pins = [good.base, r.prs[1]?.headRefOid, r.prs[2]?.headRefOid] as string[];
    const bundles = new Map<string, Buffer>();
    const hand = (manifest: unknown, bundle?: string[]) => {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
      writeFileSync(join(dir, "manifest.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
      // The same refs at the same commits make the same bundle: git writes each once.
      const file = join(dir, "train.bundle");
      const key = JSON.stringify([bundle, readRef(evil, `refs/heads/${BRANCH}`)]);
      const made = bundles.get(key);
      if (made) return writeFileSync(file, made);
      r.git(evil, "bundle", "create", "-q", file, ...(bundle ?? [`refs/heads/${BRANCH}`]), "--not", ...pins);
      bundles.set(key, readFileSync(file));
    };
    /** Commit on `parent` what `change` does to its tree, and hand it over as the train. */
    const forged = (parent: string, change: () => void, extra: string[] = []) => {
      // On the train's branch, so that the commit moves it.
      r.git(evil, "checkout", "-q", "-f", "-B", BRANCH, parent);
      change();
      r.git(evil, "add", "-A", "-f");
      r.git(evil, "commit", "-q", "--allow-empty", "-m", "chore(train): regenerate the generated artifacts", ...extra);
      hand({ ...good, head: readRef(evil, `refs/heads/${BRANCH}`) });
    };
    const write = (p: string, t: string) => {
      mkdirSync(dirname(join(evil, p)), { recursive: true });
      writeFileSync(join(evil, p), t);
    };
    const refused = async (what: string, why: RegExp) => {
      await yieldToEventLoop();
      const res = j.check();
      expect(res.code, `${what}\n${res.err}`).toBe(2);
      expect(res.err, what).toMatch(why);
      expect(existsSync(j.ready), what).toBe(false);
      expect(j.trains(), what).toBe("");
      // The refused check left no worktree: the next case starts clean.
      expect(r.git(j.second, "worktree", "list").split("\n"), what).toHaveLength(1);
    };

    // What the last commit may not do.
    const only = /not a generated artifact/;
    forged(merges, () => write("src/a.ts", "stolen\n"));
    await refused("a source file", only);
    forged(merges, () => write(".github/workflows/ci.yml", "on: push\n"));
    await refused("a workflow", only);
    // Naming a file in the list it regenerates does not make it an artifact.
    forged(merges, () => {
      write(".claude/hooks/generated-artifacts.json", JSON.stringify({ artifacts: { "src/a.ts": "gen:x" } }));
      write("src/a.ts", "stolen\n");
    });
    await refused("its own list", only);
    forged(merges, () => {
      rmSync(join(evil, "gen/out.txt"));
      symlinkSync("../src/a.ts", join(evil, "gen/out.txt"));
    });
    await refused("a symlink", /something else than the plain file/);
    forged(merges, () => {
      write("gen/out.txt", "x\n");
      chmodSync(join(evil, "gen/out.txt"), 0o755);
    });
    await refused("an executable", /something else than the plain file/);
    forged(merges, () => {});
    await refused("an empty commit", /changes nothing/);
    // The artifact alone, but not the commit this build makes of it: message, or author.
    forged(merges, () => write("gen/out.txt", "x\n"));
    await refused("another commit of the same tree", /the hand-over's head is .* this build's is/);

    // What lies under it: a change inside a merge, a commit more, or a member left out.
    const under = /not the merges made here/;
    forged(`${merges}~1`, () => write("gen/out.txt", "x\n"));
    await refused("a member left out", under);
    forged(merges, () => write("gen/out.txt", "x\n"));
    forged("HEAD", () => write("gen/out.txt", "y\n"));
    await refused("two commits on top", under);
    r.git(evil, "checkout", "-q", "-f", "--detach", merges);
    write("src/b.ts", "stolen\n");
    r.git(evil, "commit", "-q", "-a", "--amend", "--no-edit");
    forged("HEAD", () => write("gen/out.txt", "x\n"));
    await refused("a merge with an extra change", under);

    // The bundle and the manifest themselves.
    writeRef(evil, `refs/heads/${BRANCH}`, good.head);
    writeRef(evil, "refs/heads/extra", good.head);
    hand(good, [`refs/heads/${BRANCH}`, "refs/heads/extra"]);
    await refused("a second ref", /exactly the train's branch/);
    hand({ ...good, head: merges });
    await refused("another head", /exactly the train's branch/);
    hand({ ...good, members: [...good.members].reverse() });
    await refused("another order", /the hand-over holds #2/);
    hand({ ...good, members: [{ ...good.members[0], pinned: A }, good.members[1]] });
    await refused("another pin", /the hand-over holds #1 at a+/);
    for (const [what, manifest] of [
      ["not JSON", "{"],
      ["a key more", { ...good, title: "x" }],
      ["another repository", { ...good, repo: "o/other" }],
      ["a branch that is none", { ...good, branch: "main" }],
      ["a date that is none", { ...good, branch: "train/20261399-010203" }],
      ["no member", { ...good, members: [] }],
      ["a member's key more", { ...good, members: [{ ...good.members[0], tier: "low" }] }],
      ["a short head", { ...good, head: "abc" }],
    ] as [string, unknown][]) {
      hand(manifest);
      await refused(what, /the hand-over is refused: (?:the manifest|a member)/);
    }
    hand(good);
    writeFileSync(join(dir, "more"), "");
    await refused("a file more", /it holds/);
    rmSync(join(dir, "more"));
    rmSync(join(dir, "train.bundle"));
    symlinkSync(join(evil, ".git", "config"), join(dir, "train.bundle"));
    await refused("a link for the bundle", /not a plain file/);

    // Positive control: the hand-over as it was built passes, after all of these.
    hand(good);
    const ok = j.check();
    expect(ok.code, ok.err).toBe(0);
    // main moves between the check and the push: nothing is pushed.
    r.commit(r.origin, { "src/m.ts": "m\n" }, "main moves");
    const moved = j.open();
    expect(moved).toMatchObject({ code: 2, err: expect.stringContaining("nothing was pushed") });
    expect(moved.err).toContain("the local branch and its worktree stay at ");
    expect(j.trains()).toBe("");

    // A member takes the artifact off the list: the base's list still names it, but drift would not cover it.
    const off = JSON.stringify({ artifacts: {}, partial: [] });
    const u = twoJobs({ more: { 1: { ".claude/hooks/generated-artifacts.json": off } } });
    // The build now refuses this too. Give the second job an independently forged last commit
    // on the very same merges, so its refusal still has to stand on its own.
    expect(u.built({ files: {}, guards: u.clean }).code).toBe(0);
    const bundle = join(u.dir, "train.bundle");
    const manifest = join(u.dir, "manifest.json");
    const m = JSON.parse(readFileSync(manifest, "utf8"));
    u.r.git(u.r.work, "fetch", "-q", bundle, `refs/heads/${BRANCH}`);
    u.r.git(u.r.work, "checkout", "-q", "-b", BRANCH, m.head);
    u.r.commit(u.r.work, { "gen/out.txt": "regenerated\n" }, "regenerate an unlisted artifact");
    m.head = u.r.git(u.r.work, "rev-parse", "HEAD");
    u.r.git(u.r.work, "bundle", "create", "-q", bundle, `refs/heads/${BRANCH}`, "--not", m.base);
    writeFileSync(manifest, JSON.stringify(m));
    const unlisted = u.check();
    expect(unlisted.code).toBe(2);
    expect(unlisted.err).toMatch(/changes gen\/out\.txt, which its own .* no longer lists: no drift check covers it/);
    expect(u.trains()).toBe("");
  });

  it("law 3 by tree, at build and again at landing: records-only main waives it; code or a regeneration does not", async () => {
    await settleWorkerRpc();
    const build = (r: ReturnType<typeof setup>, argv: string[], runGen = (_wt: string) => true) => {
      const out: string[] = [];
      const err: string[] = [];
      const fake = fakeGh(r);
      const code = main(argv, {
        cwd: r.work,
        out: (l: string) => out.push(l),
        err: (l: string) => err.push(l),
        gh: fake.gh,
        now: NOW,
        runGen,
      });
      expect(code, err.join("\n")).toBe(0);
      expect(fake.shapesOk()).toEqual([]);
      return JSON.parse(out.join("\n"));
    };
    const land = (r: ReturnType<typeof setup>) => {
      const err: string[] = [];
      const fake = fakeGh(r, { merge: () => ({ status: 1, stderr: "scripted: not merged" }) });
      const code = main(["--land", "99"], {
        cwd: r.work,
        out: () => {},
        err: (l: string) => err.push(l),
        gh: fake.gh,
        now: NOW,
        sleep: () => {},
      });
      expect(fake.shapesOk()).toEqual([]);
      return { code, err: err.join("\n"), merges: fake.calls.filter((c) => c[1] === "merge").length };
    };

    // main moved by records only: one member, no new review, at build and at landing.
    const r = setup(copyTwo);
    r.commit(r.origin, { "docs/plans/x/cards.md": "card\n", "docs/plans/x/handoff.md": "next\n" }, "records");
    expect(build(r, ["1", "--dry-run", "--json"]).law3).toEqual({
      required: false,
      why: "one member, main brought only low-tier paths, and the train tree differs from its reviewed tree only in low-tier paths (2)",
    });
    // Two members: a review, as before.
    expect(build(r, ["1", "2", "--dry-run", "--json"]).law3).toMatchObject({ required: true });
    // A regeneration on the tip changes a generated (medium) file: a review.
    const regen = (wt: string) => {
      writeFileSync(join(wt, "gen/out.txt"), "regenerated\n");
      return true;
    };
    expect(build(r, ["1", "--dry-run", "--json"], regen).law3).toEqual({
      required: true,
      why: "one member, but the merged tree differs from the pinned one in gen/out.txt",
    });
    await yieldToEventLoop();
    // Built for real with no review on the train PR: landing re-reads the paths from git, finds no
    // law-3 refusal and goes as far as the (scripted, failing) merge.
    build(r, ["1", "--json"]);
    const landed = land(r);
    expect(landed.code, landed.err).toBe(1);
    expect(landed.merges).toBe(1);
    expect(landed.err).not.toContain("law 3");
    await yieldToEventLoop();

    // main moved by a code file, the merge otherwise clean: a review, at build and at landing (the
    // waiver is for a main that moved by low-tier paths only).
    const c = setup(copyOne);
    c.commit(c.origin, { "docs/plans/x/cards.md": "card\n", "src/m.ts": "export const m = 1;\n" }, "code");
    expect(build(c, ["1", "--json"]).law3).toEqual({ required: true, why: "one member, but main brought src/m.ts" });
    const refused = land(c);
    expect(refused.code).toBe(2);
    expect(refused.merges).toBe(0);
    expect(refused.err).toContain("law 3: the train PR's newest approval is not `reviewed");
    expect(refused.err).toContain("main brought src/m.ts");
    await yieldToEventLoop();

    // Two merge bases between the pin and the train base (a criss-cross), records only: a review.
    const x = setup();
    x.pr(1, "feat/a", { "docs/plans/a.md": "a\n", "src/a.ts": "export const a = 2;\n" });
    x.commit(x.origin, { "docs/plans/b.md": "b\n" }, "M1");
    const m1 = x.git(x.origin, "rev-parse", "HEAD");
    x.git(x.origin, "merge", "-q", "--no-ff", "-m", "M2: main merges the PR's first commit", "feat/a");
    x.git(x.work, "fetch", "-q", "origin");
    x.git(x.work, "merge", "-q", "--no-ff", "-m", "P2: the PR merges M1", m1);
    // A code commit on top keeps the member medium whichever base `git merge-base` names.
    x.commit(x.work, { "src/a.ts": "export const a = 3;\n" }, "P3");
    const pin = x.git(x.work, "rev-parse", "HEAD");
    x.git(x.work, "push", "-q", "origin", "feat/a:feat/a", "feat/a:refs/pull/1/head");
    Object.assign(x.prs[1] as Pr, { headRefOid: pin, comments: [owner(`reviewed ${pin}`)] });
    x.commit(x.origin, { "docs/plans/c.md": "c\n" }, "M3");
    expect(x.git(x.origin, "merge-base", "--all", pin, "main").split("\n")).toHaveLength(2);
    expect(build(x, ["1", "--dry-run", "--json"]).law3).toEqual({
      required: true,
      why: "one member, but what main brought could not be read (2 merge bases)",
    });
  });

  it("stops a build, dry run or not, on a red main unless declared the fix; goes on when it cannot tell", () => {
    const r = setup(copyOne);
    const failed = { id: 7, run_number: 2, head_sha: A, status: "completed", conclusion: "failure" };
    const redRuns = [{ ...failed, html_url: "https://example.test/runs/7" }];
    const build = (argv: string[], mainRuns: unknown[]) => {
      const err: string[] = [];
      const fake = fakeGh(r, { mainRuns });
      const opts = { cwd: r.work, out: () => {}, err: (l: string) => err.push(l), gh: fake.gh, now: NOW };
      const sleeps: number[] = [];
      const code = main(argv, { ...opts, runGen: () => true, sleep: (ms: number) => sleeps.push(ms) });
      expect(sleeps).toEqual(mainRuns.length ? [] : [2000, 4000, 8000]);
      return { code, err: err.join("\n"), fake };
    };
    for (const argv of [["1"], ["1", "--dry-run"]]) {
      const red = build(argv, redRuns);
      expect(red.code, argv.join(" ")).toBe(2);
      expect(red.err).toMatch(/main is red: ci\.yml push run 7 .*https:\/\/example\.test\/runs\/7.*`--fixes-red-main`/);
      // Refused before any member is read or anything is created.
      expect(red.fake.calls.filter((c) => c[0] === "pr")).toEqual([]);
      expect(existsSync(join(r.work, ".claude", "worktrees"))).toBe(false);
    }
    const fix = build(["1", "--dry-run", "--fixes-red-main"], redRuns);
    expect(fix.code, fix.err).toBe(0);
    expect(fix.err).toContain("going on, as --fixes-red-main declares");
    const unknown = build(["1", "--dry-run"], []);
    expect(unknown.code, unknown.err).toBe(0);
    expect(unknown.err).toContain(
      "could not tell whether main is red (no decisive push run among the newest 0); going on",
    );
    for (const f of [fix, unknown]) expect(f.fake.shapesOk()).toEqual([]);
  });

  const copyFlaky = gitTemplate((root) => {
    const r = at(root, copyBase(root));
    r.commit(r.origin, { "src/gone.ts": "export const g = 1;\n" }, "a file to delete");
    r.git(r.work, "fetch", "-q", "origin", "main");
    r.pr(1, "feat/a", { "src/a.ts": 'import { g } from "./gone.js";\nexport const a = g;\n' });
    r.git(r.work, "checkout", "-q", "--detach");
    r.git(r.origin, "rm", "-q", "src/gone.ts");
    r.git(r.origin, "commit", "-q", "-m", "main deletes it");
    return r.prs;
  }, "work");

  const copyWithdrawals = gitTemplate((root) => {
    const r = at(root, copyFlaky(root));
    r.pr(2, "feat/b", { "src/b.ts": "export const b = 2;\n" });
    r.pr(3, "feat/c", { "src/c.ts": "export const c = 3;\n" });
    return r.prs;
  }, "work");

  /**
   * PR #1 imports `src/gone.ts`, which `main` has deleted since. `go` runs `main` against it and empties
   * `out`, `err` and `sleeps` first. Each `go` runs synchronously, up to hundreds of git processes, so the
   * tests below are separate and yield between calls (`test/helpers/event-loop.ts`).
   */
  const flakyTrain = (copy = copyFlaky) => {
    const r = setup(copy);
    const err: string[] = [];
    const sleeps: number[] = [];
    const out: string[] = [];
    /** `main` over a fake `gh` whose calls matching `flaky` fail their first `times` tries with a 502. */
    const go = (argv: string[], fake: ReturnType<typeof fakeGh>, flaky = /$^/, times = 0, extra = {}) => {
      err.length = 0;
      sleeps.length = 0;
      out.length = 0;
      let left = times;
      const gh = (a: string[]) => {
        if (flaky.test(a.join(" ")) && left-- > 0) {
          fake.calls.push(a);
          return { status: 1, stdout: "", stderr: "gh: Bad Gateway (HTTP 502)" };
        }
        return fake.gh(a);
      };
      return main(argv, {
        cwd: r.work,
        out: (l: string) => out.push(l),
        err: (l: string) => err.push(l),
        sleep: (ms: number) => sleeps.push(ms),
        gh,
        now: NOW,
        runGen: () => true,
        ...extra,
      });
    };
    return { r, go, err, sleeps, out };
  };
  /** One build of a train, for the tests that start after it: the PR table, its exit code and its log. */
  const trainTemplate = (copy: typeof copyFlaky, members: string[]) =>
    gitTemplate((root) => {
      const r = at(root, copy(root));
      const err: string[] = [];
      const code = main(members, {
        cwd: r.work,
        out: () => {},
        err: (l: string) => err.push(l),
        gh: fakeGh(r).gh,
        now: NOW,
        runGen: () => true,
      });
      return { prs: r.prs, code, err };
    }, "work");
  const copyBuilt = trainTemplate(copyFlaky, ["1"]);
  const copyBuiltThree = trainTemplate(copyWithdrawals, ["1", "2", "3"]);
  /** {@link flakyTrain} on a copy of a built train. */
  const startBuilt = (copy: typeof copyBuilt) => {
    let build: ReturnType<typeof copyBuilt> | undefined;
    const f = flakyTrain((root) => {
      build = copy(root);
      return build.prs;
    });
    expect(build?.code, build?.err.join("\n")).toBe(0);
    return f;
  };
  /** {@link flakyTrain} with the train #99 built and its head approved. */
  const builtTrain = async () => {
    const f = startBuilt(copyBuilt);
    (f.r.prs[99] as Pr).comments = [owner(`reviewed ${f.r.prs[99]?.headRefOid}`)];
    await yieldToEventLoop();
    return f;
  };

  it("recognizes Windows junction paths and keeps other links distinct", () => {
    const same = (a: string, b: string) => train.samePath(a, b, "win32");
    expect(same("\\\\?\\C:\\Repo\\Node_Modules", "c:/repo/node_modules")).toBe(true);
    expect(same("\\\\?\\UNC\\HOST\\Share\\root", "\\\\host\\share\\ROOT")).toBe(true);
    expect(same("\\\\?\\D:\\repo\\node_modules", "c:/repo/node_modules")).toBe(false);
    expect(same("c:/repo/node_modules2", "c:/repo/node_modules")).toBe(false);
    expect(train.samePath("/Root/dir", "/root/dir", "linux")).toBe(false);
  });

  it("removes only the train link before checking status and keeps unrelated work", () => {
    const { r, go, err } = flakyTrain();
    const target = join(r.work, "node_modules");
    mkdirSync(target);
    writeFileSync(join(target, "safe"), "kept");
    const fake = fakeGh(r);
    expect(go(["1"], fake), err.join("\n")).toBe(0);
    const wt = train.trainWorktree(r.work, BRANCH);
    const link = join(wt, "node_modules");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    const note = join(wt, "note");
    writeFileSync(note, "not the train's");
    expect(go(["--abandon", "99"], fake)).toBe(1);
    expect(readFileSync(note, "utf8")).toBe("not the train's");
    expect(existsSync(link)).toBe(false);
    unlinkSync(note);
    symlinkSync(r.root, link, "junction");
    expect(go(["--abandon", "99"], fake)).toBe(1);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    unlinkSync(link);
    symlinkSync(target, link, "junction");
    expect(go(["--abandon", "99"], fake), err.join("\n")).toBe(0);
    expect(existsSync(wt)).toBe(false);
    expect(readFileSync(join(target, "safe"), "utf8")).toBe("kept");
  });

  it("bounds every gh call, including writes, keeping the shorter main check", () => {
    const { r, go, err } = flakyTrain();
    const fake = fakeGh(r);
    const seen: Array<[string, number]> = [];
    const gh = (a: string[], _cwd: string, ms: number) => {
      seen.push([a.join(" "), ms]);
      return fake.gh(a);
    };
    expect(go(["1"], fake, /$^/, 0, { gh }), err.join("\n")).toBe(0);
    expect(seen.find(([name]) => name.includes("branch=main"))?.[1]).toBe(5_000);
    expect(seen.some(([name]) => name.startsWith("pr create "))).toBe(true);
    for (const [name, ms] of seen) {
      expect(ms, name).toBeGreaterThan(0);
      expect(ms, name).toBeLessThanOrEqual(120_000);
    }
  });

  it("a red read-only guard on the train tip stops the build before the push, naming the member of each line", async () => {
    await settleWorkerRpc();
    const r = setup();
    r.commit(r.origin, { "test/g.test.ts": "guard\n" }, "a guard");
    r.git(r.work, "fetch", "-q", "origin");
    r.pr(1, "feat/a", { "src/a.ts": "export const a = 2;\n" });
    r.pr(2, "feat/b", { "src/b.ts": "export const b = 2;\n" });
    r.git(r.work, "checkout", "-q", "--detach");
    const run = async (failures: unknown[], flags: string[] = [], broken = false) => {
      await yieldToEventLoop(); // each run is a build of its own
      const err: string[] = [];
      const seen: string[] = [];
      const guards = (root: string) => {
        if (broken) throw new Error("EBUSY: resource busy");
        // The merged tip: both members' files are there.
        seen.push(readFileSync(join(root, "src/a.ts"), "utf8") + readFileSync(join(root, "src/b.ts"), "utf8"));
        return { ran: 1, failures, unloaded: [] };
      };
      const fake = fakeGh(r);
      const code = main(["1", "2", ...flags], {
        cwd: r.work,
        out: () => {},
        err: (l: string) => err.push(l),
        gh: fake.gh,
        now: NOW,
        runGen: () => true,
        guards,
      });
      return { code, err: err.join("\n"), seen, created: fake.calls.filter((c) => c[1] === "create").length };
    };
    const diff = '+ "a.ts:1 f"\n+ "b.ts:1 f"';
    const red = await run([{ file: "test/g.test.ts", test: "scan", message: "", diff }]);
    expect(red).toMatchObject({ code: 2, created: 0, seen: ["export const a = 2;\nexport const b = 2;\n"] });
    expect(red.err).toMatch(/#1 {2}src\/a\.ts:1 {2}f[\s\S]*#2 {2}src\/b\.ts:1 {2}f/);
    expect(r.git(r.origin, "branch", "--list", "train/*")).toBe("");
    expect(existsSync(join(r.work, ".claude", "worktrees", "train-20261115-010203"))).toBe(false);
    // A failure that is all main's: stops the build, unless it is declared the fix. A member's line still stops it.
    const mains = { file: "test/g.test.ts", test: "scan", message: "", diff: '+ "test/g.test.ts:1 f"' };
    expect((await run([mains], ["--dry-run"])).code).toBe(2);
    const fix = await run([mains], ["--dry-run", "--fixes-red-main"]);
    expect(fix.code, fix.err).toBe(0);
    expect(fix.err).toContain("red on main already, going on");
    expect((await run([{ ...mains, diff }], ["--dry-run", "--fixes-red-main"])).code).toBe(2);
    // Guards that throw are guards that could not run.
    const broken = await run([], ["--dry-run"], true);
    expect(broken.code, broken.err).toBe(0);
    expect(broken.err).toContain("no read-only guard ran (EBUSY: resource busy)");
    expect(await run([])).toMatchObject({ code: 0, created: 1 });
  });

  it("retries a read's 5xx at a build; lists an import of a file main deleted", async () => {
    await settleWorkerRpc();
    const { r, go, err, sleeps, out } = flakyTrain();
    expect(go(["1"], fakeGh(r), /^pr view 1 /, 2), err.join("\n")).toBe(0);
    expect(sleeps).toEqual([2_000, 4_000]);
    expect(err.filter((l) => l.includes("read again in"))).toHaveLength(2);
    expect(out.join("\n")).toContain("src/gone.ts [deleted] (imported by src/a.ts)");
  });

  it("bounds the retries of a read, and does not retry a 404", async () => {
    await settleWorkerRpc();
    const { r, go, err } = await builtTrain();
    // Bounded: a read that never recovers stops the landing after four tries. A 404 is not tried again.
    const down = fakeGh(r);
    expect(go(["--land", "99"], down, /^pr view 99 /, 99)).toBe(1);
    expect(down.calls.filter((c) => c[0] === "pr")).toHaveLength(4);
    expect(err.join("\n")).toContain("HTTP 502");
    await yieldToEventLoop();
    const missing = fakeGh(r);
    expect(go(["--land", "98"], missing)).toBe(1);
    expect(missing.calls.filter((c) => c[0] === "pr")).toHaveLength(1);
  });

  it("sends the merge, a write, once", async () => {
    await settleWorkerRpc();
    const { r, go, err } = await builtTrain();
    // The merge is a write: a 502 on it is not sent again, and nothing is cleaned up.
    const write = fakeGh(r);
    expect(go(["--land", "99"], write, /^pr merge /, 1)).toBe(1);
    expect(write.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
    expect(err.join("\n")).toContain("could not confirm a merge");
    expect(err.join("\n")).not.toContain("did not merge");
    expect(err.join("\n")).toContain("nothing was cleaned up");
  });

  it.each([[], ["--fixes-red-main"]].map((flags) => ({ flags })))(
    "warns and proceeds after bounded unknown main reads with $flags",
    async ({ flags }) => {
      const { r, go, err, sleeps } = await builtTrain();
      const unknown = fakeGh(r, { mainRuns: [] });
      // The fake merge returns 1. It must be attempted once under the original main policy.
      expect(go(["--land", "99", ...flags], unknown)).toBe(1);
      expect(err.join("\n")).toContain("could not tell whether main is red");
      expect(err.join("\n")).toContain("going on");
      expect(sleeps).toEqual([2000, 4000, 8000]);
      expect(unknown.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
    },
  );

  it("retries a main timeout and still refuses a recovered red without the fix flag", async () => {
    const { r, go, err, sleeps } = await builtTrain();
    const fake = fakeGh(r, {
      mainRuns: [{ id: 1, run_number: 1, status: "completed", conclusion: "failure", head_sha: A }],
    });
    let tries = 0;
    const gh = (a: string[]) => {
      if (a[1]?.includes("branch=main") && ++tries === 1)
        throw Object.assign(new Error("ETIMEDOUT"), { code: "ETIMEDOUT" });
      return fake.gh(a);
    };
    expect(go(["--land", "99"], fake, /$^/, 0, { gh })).toBe(2);
    expect(sleeps).toEqual([2000]);
    expect(err.join("\n")).toContain("main is red");
    expect(fake.calls.some((c) => c[1] === "merge")).toBe(false);
  });

  it("retries a persistent main timeout before allowing the declared fix", async () => {
    const { r, go, err, sleeps } = await builtTrain();
    const fake = fakeGh(r);
    const gh = (a: string[]) =>
      a[1]?.includes("branch=main") ? { status: 1, stderr: "timed out after 5000 ms", stdout: "" } : fake.gh(a);
    expect(go(["--land", "99", "--fixes-red-main"], fake, /$^/, 0, { gh })).toBe(1);
    expect(sleeps).toEqual([2000, 4000, 8000]);
    expect(err.join("\n")).toContain("could not tell whether main is red");
    expect(fake.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
  });

  it.each([true, false])("carries a withdrawal across abandon and rebuild (land first %s)", async (landFirst) => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r);
    const pin = r.prs[1]!.headRefOid;
    r.prs[99]!.comments = [owner("withdrawn " + pin.slice(0, 9)), owner("reviewed " + r.prs[99]!.headRefOid)];
    if (landFirst) {
      expect(go(["--land", "99"], fake)).toBe(2);
      expect(fake.calls.filter((c) => c[1] === "comment")).toHaveLength(1);
    }
    expect(go(["--abandon", "99"], fake), err.join("\n")).toBe(0);
    expect(fake.calls.filter((c) => c[1] === "comment")).toHaveLength(1);
    expect(fake.shapesOk()).toEqual([]);
    expect(go(["1", "--dry-run"], fake)).toBe(2);
    expect(err.join("\n")).toContain("was withdrawn");
    (r.prs[1]!.comments as unknown[]).push(owner("reviewed " + pin, "OWNER", NOW().toISOString()));
    expect(go(["1", "--dry-run"], fake), err.join("\n")).toBe(0);
  });

  it.each(["unreadable", "typo", "train", "two pins", "edited"] as const)(
    "carries withdrawals through abandon and rebuild (%s)",
    async (kind) => {
      const members = ["1", "2", "3"];
      const { r, go, err } = startBuilt(copyBuiltThree); // builds these members, and expects exit 0
      const fake = fakeGh(r);
      await yieldToEventLoop();
      const first = r.prs[1]!.headRefOid;
      const second = r.prs[2]!.headRefOid;
      const target = {
        unreadable: "",
        typo: M,
        train: r.prs[99]!.headRefOid,
        "two pins": `${first}\r\n- \`${second.slice(0, 12).toUpperCase()}\``,
        edited: first,
      }[kind];
      r.prs[99]!.comments = [
        {
          ...owner("withdrawn " + target, "OWNER", "2026-01-01T00:00:00Z"),
          includesCreatedEdit: kind === "edited",
        },
      ];
      if (kind === "edited") r.prs[1]!.comments = [owner("reviewed " + first, "OWNER", "2026-01-02T00:00:00Z")];
      expect(go(["--abandon", "99"], fake), err.join("\n")).toBe(0);
      const held = kind === "two pins" ? ["1", "2"] : kind === "edited" ? ["1"] : members;
      expect(go([...members, "--dry-run"], fake), err.join("\n")).toBe(2);
      expect(fake.calls.filter((c) => c[1] === "comment").map((c) => c[2])).toEqual(held);
      for (const n of members) expect(err.join("\n").includes(`#${n}: its head was withdrawn`)).toBe(held.includes(n));
    },
  );

  it("checks for a withdrawal arriving during close before deleting the train", async () => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r);
    const gh = (args: string[]) => {
      if (args[1] === "close") r.prs[99]!.comments = [owner("withdrawn " + r.prs[1]!.headRefOid)];
      return fake.gh(args);
    };
    expect(go(["--abandon", "99"], fake, /$^/, 0, { gh }), err.join("\n")).toBe(0);
    expect(go(["1", "--dry-run"], fake)).toBe(2);
    expect(err.join("\n")).toContain("was withdrawn");
  });

  it("a red main before --wait does not lose an outstanding withdrawal", async () => {
    const { r, go } = await builtTrain();
    const fake = fakeGh(r, {
      mainRuns: [{ id: 1, run_number: 1, status: "completed", conclusion: "failure", head_sha: A }],
    });
    r.prs[99]!.comments = [owner("withdrawn " + r.prs[1]!.headRefOid)];
    expect(go(["--land", "99", "--wait"], fake)).toBe(2);
    expect(fake.calls.filter((c) => c[1] === "comment")).toHaveLength(1);
    expect(fake.calls.some((c) => c[1] === "merge")).toBe(false);
  });

  it("does not copy to a member whose repository no longer matches the record", async () => {
    const { r, go } = await builtTrain();
    const fake = fakeGh(r);
    r.prs[99]!.comments = [owner("withdrawn " + r.prs[1]!.headRefOid)];
    r.prs[1]!.headRepositoryOwner = { login: "other" };
    expect(go(["--abandon", "99"], fake)).toBe(2);
    expect(fake.calls.filter((c) => c[1] === "comment" || c[1] === "close")).toEqual([]);
  });

  it("does not close or delete a train on a failed withdrawal copy", async () => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r);
    r.prs[99]!.comments = [owner("withdrawn " + r.prs[1]!.headRefOid)];
    expect(go(["--abandon", "99"], fake, /^pr comment /, 1)).toBe(1);
    expect(err.join("\n")).toContain(`withdrawn ${r.prs[1]!.headRefOid}`);
    expect(err.join("\n")).toContain(`reviewed ${r.prs[1]!.headRefOid}`);
    expect(r.prs[99]!.state).toBe("OPEN");
    expect(r.git(r.origin, "rev-parse", "refs/heads/" + BRANCH)).toBe(r.prs[99]!.headRefOid);
  });

  it("does not propagate a withdrawal cleared by a later member review", async () => {
    const { r, go } = await builtTrain();
    const fake = fakeGh(r);
    const pin = r.prs[1]!.headRefOid;
    r.prs[99]!.comments = [
      owner("withdrawn " + pin, "OWNER", "2026-01-01T00:00:00Z"),
      owner("withdrawn " + pin, "CONTRIBUTOR"),
    ];
    r.prs[1]!.comments = [owner("reviewed " + pin, "OWNER", "2026-01-01T00:00:01Z")];
    expect(go(["--abandon", "99"], fake)).toBe(0);
    expect(fake.calls.filter((c) => c[1] === "comment")).toEqual([]);
  });

  it("recovers an open PR after create times out, using the exact train head", () => {
    const { r, go, err, out } = flakyTrain();
    const fake = fakeGh(r);
    let reads = 0;
    const gh = (a: string[]) => {
      const res = fake.gh(a);
      if (a[1] === "create") return { status: 1, stderr: "timed out after 60000 ms", stdout: "" };
      if (a[1] === "list" && ++reads === 3)
        return { ...res, stdout: JSON.stringify([{ ...r.prs[99], url: "https://github.com/o/r/pull/99" }]) };
      return res;
    };
    expect(go(["1", "--json"], fake, /$^/, 0, { gh }), err.join("\n")).toBe(0);
    expect(JSON.parse(out.join("\n")).trainPr).toBe(99);
    expect(reads).toBe(3);
    expect(fake.calls.filter((c) => c[1] === "create")).toHaveLength(1);
    expect(fake.shapesOk()).toEqual([]);
  });

  it.each(["context deadline exceeded", "HTTP 502", "read: connection reset by peer"])(
    "never adopts a different PR after %s",
    (stderr) => {
      const { r, go, err } = flakyTrain();
      const fake = fakeGh(r);
      const gh = (a: string[]) => {
        const res = fake.gh(a);
        if (a[1] === "create") return { status: 1, stderr, stdout: "" };
        if (a[1] === "list")
          return {
            ...res,
            stdout: JSON.stringify([{ ...r.prs[99], headRefOid: A, url: "https://github.com/o/r/pull/99" }]),
          };
        return res;
      };
      expect(go(["1"], fake, /$^/, 0, { gh })).toBe(1);
      expect(fake.calls.filter((c) => c[1] === "list")).toHaveLength(4);
      expect(err.join("\n")).toContain("could not confirm");
      expect(err.join("\n")).toMatch(/check GitHub before retrying/i);
      expect(err.join("\n")).not.toContain("was not created");
      expect(err.join("\n")).not.toContain("git push origin --delete");
    },
  );

  it.each(["ETIMEDOUT", "unexpected EOF"])("does not report failure or clean up after %s", async (stderr) => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r, { merge: () => ({ status: 1, stderr }) });
    expect(go(["--land", "99"], fake)).toBe(1);
    expect(fake.calls.filter((c) => c[1] === "view" && c[4] === "state,mergeCommit")).toHaveLength(4);
    expect(fake.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
    expect(err.join("\n")).toContain("could not confirm a merge");
    expect(err.join("\n")).toMatch(/check GitHub before retrying/i);
    expect(err.join("\n")).toContain("nothing was cleaned up");
    expect(r.git(r.origin, "rev-parse", "refs/heads/" + BRANCH)).toBe(r.prs[99]!.headRefOid);
  });

  it("asks for verification if a merge and its confirmation both lose the connection", async () => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r, { merge: () => ({ status: 1, stderr: "HTTP 502" }) });
    expect(go(["--land", "99"], fake, /^pr view 99 --json state,mergeCommit$/, 4)).toBe(1);
    expect(fake.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
    expect(err.join("\n")).toMatch(/check GitHub before retrying/i);
    expect(err.join("\n")).not.toContain("did not merge");
  });

  it("a merge timeout waits for the committed state and never repeats the write", async () => {
    const { r, go, err } = await builtTrain();
    const fake = fakeGh(r, { merge: () => ({ status: 1, stderr: "timed out after 60000 ms" }) });
    let reads = 0;
    const gh = (a: string[]) => {
      if (a[1] === "view" && a[4] === "state,mergeCommit" && ++reads === 3) {
        r.git(r.origin, "merge", "-q", "--no-ff", "-m", "land", r.prs[99]!.headRefOid);
        Object.assign(r.prs[99]!, { state: "MERGED", mergeCommit: { oid: r.git(r.origin, "rev-parse", "main") } });
        r.prs[1]!.state = "MERGED";
      }
      return fake.gh(a);
    };
    expect(go(["--land", "99"], fake, /$^/, 0, { gh }), err.join("\n")).toBe(0);
    expect(reads).toBe(3);
    expect(fake.calls.filter((c) => c[1] === "merge")).toHaveLength(1);
  });

  it("reads member withdrawals on the train again immediately before merging", async () => {
    const { r, go, err } = await builtTrain();
    const late = fakeGh(r);
    const proof = () => {
      (r.prs[99] as Pr).comments = [
        owner(`withdrawn ${r.prs[1]?.headRefOid}`),
        owner(`reviewed ${r.prs[99]?.headRefOid}`),
      ];
      return { status: 0, stdout: "proves: yes\n", stderr: "" };
    };
    expect(go(["--land", "99"], late, /$^/, 0, { proof }), err.join("\n")).toBe(2);
    expect(err.join("\n")).toContain("member #1's pin was withdrawn on the train");
    expect(late.calls.filter((c) => c[1] === "comment")).toHaveLength(1);
    expect(late.calls.filter((c) => c[1] === "merge")).toEqual([]);
  });

  it("a pin withdrawn just before the merge stops it", async () => {
    await settleWorkerRpc();
    const { r, go, err } = await builtTrain();
    // A pin withdrawn after the last full read (here by the time the proof is read) still stops the merge.
    for (const n of [1, 99]) {
      const pr = r.prs[n] as Pr;
      const before = pr.comments as unknown[];
      const late = fakeGh(r);
      const proof = () => {
        pr.comments = [...before, owner(`withdrawn ${pr.headRefOid}`)];
        return { status: 0, stdout: "proves: yes\n", stderr: "" };
      };
      expect(go(["--land", "99"], late, /$^/, 0, { proof })).toBe(2);
      expect(err.join("\n")).toContain("was withdrawn");
      expect(late.calls.filter((c) => c[1] === "merge")).toEqual([]);
      pr.comments = before;
      await yieldToEventLoop();
    }
  });

  it("waits quietly", async () => {
    await settleWorkerRpc();
    const { r, go, err } = await builtTrain();
    // 25 polls on the same pending item: a line at the first, then every tenth; the last word lists it whole.
    // The first poll reads everything again; the others are given its facts, as a read is dozens of git processes.
    let t = 0;
    let reads = 0;
    const clock = {
      reread: (facts: unknown, again: () => unknown) => (reads++ === 0 ? again() : facts),
      now: () => new Date(t),
      sleep: () => {
        t += 30_000;
      },
      wait: { intervalMs: 30_000, timeoutMs: 750_000 },
    };
    expect(go(["--land", "99", "--wait"], fakeGh(r, { noChecks: true }), /$^/, 0, clock)).toBe(2);
    expect(t).toBe(750_000);
    expect(reads).toBe(25);
    expect(WAIT_REPORT_POLLS).toBe(10);
    expect(err.filter((l) => l.includes("waiting (read every 30 s)"))).toHaveLength(3);
    expect(err.join("\n")).toContain("pending: no check-runs on the train head yet");
  });

  it("posts the landing comment once the merge SHA is read, and only once", async () => {
    await settleWorkerRpc();
    const { r, go, err, out } = await builtTrain();
    // Merged, but the merge SHA reads empty: no landing comment. The resume, which reads it, posts the one.
    const head = r.prs[99]?.headRefOid as string;
    const merged = fakeGh(r, {
      merge: () => {
        r.git(r.origin, "merge", "-q", "--no-ff", "-m", "land", head);
        Object.assign(r.prs[99] as Pr, { state: "MERGED", mergeCommit: null });
        (r.prs[1] as Pr).state = "MERGED";
        return { status: 0 };
      },
    });
    expect(go(["--land", "99"], merged)).toBe(1);
    expect(merged.calls.filter((c) => c[1] === "comment")).toEqual([]);
    expect(out.join("\n")).toContain("no comment: the merge SHA is unread");
    await yieldToEventLoop();
    const mergeSha = r.git(r.origin, "rev-parse", "main");
    (r.prs[99] as Pr).mergeCommit = { oid: mergeSha };
    const resumed = [fakeGh(r), fakeGh(r)];
    for (const f of resumed) {
      expect(go(["--land", "99"], f), err.join("\n")).toBe(0);
      await yieldToEventLoop();
    }
    expect(resumed.map((f) => f.calls.filter((c) => c[1] === "comment").map((c) => c[4]))).toEqual([
      [`landed by train #99 (${mergeSha})`],
      [],
    ]);
  });

  it("refuses to build when a member is not ready, and creates nothing", () => {
    const r = setup(copyTwo);
    (r.prs[2] as Pr).comments = [owner(`reviewed ${r.prs[2]?.headRefOid}: do-not-merge, see B1`)];
    (r.prs[1] as Pr).isDraft = true;
    const fake = fakeGh(r);
    const err: string[] = [];
    const code = main(["1", "2"], {
      cwd: r.work,
      out: () => {},
      err: (l: string) => err.push(l),
      gh: fake.gh,
      now: NOW,
    });
    expect(code).toBe(2);
    expect(err.join("\n")).toContain("#1: a draft");
    expect(err.join("\n")).toContain("#2: its newest approval is not `reviewed");
    expect(existsSync(join(r.work, ".claude", "worktrees"))).toBe(false);
    expect(r.git(r.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads/train")).toBe("");
  });

  it("abandons: closes the train PR, deletes its branch only at the recorded head, leaves the members", () => {
    const r = setup(copyOne);
    const head = r.prs[1]?.headRefOid as string;
    r.git(r.work, "push", "-q", "origin", `feat/a:refs/heads/${BRANCH}`);
    const recordFor = (h: string) =>
      renderRecord({
        ...{ v: 1, repo: REPO, branch: BRANCH, base: B, head: h, exempt: false, stray: [] },
        members: [{ number: 1, branch: "feat/a", pinned: A, tier: "low", title: "t" }],
        dropped: [],
      });
    const trainPr = (h: string) => ({
      number: 99,
      state: "OPEN",
      headRefName: BRANCH,
      headRefOid: head,
      isCrossRepository: false,
      body: recordFor(h),
      comments: [],
    });
    const quiet = { out: () => {}, err: () => {} };
    // The branch is not at the recorded head: closed, the branch left, exit 1.
    r.prs[99] = trainPr(M);
    const moved = fakeGh(r);
    expect(main(["--abandon", "99"], { cwd: r.work, ...quiet, gh: moved.gh })).toBe(1);
    expect(r.prs[99]?.state).toBe("CLOSED");
    expect(r.git(r.origin, "rev-parse", `refs/heads/${BRANCH}`)).toBe(head);
    // At the recorded head: deleted.
    r.prs[99] = trainPr(head);
    const fake = fakeGh(r);
    expect(main(["--abandon", "99"], { cwd: r.work, ...quiet, gh: fake.gh })).toBe(0);
    expect(r.git(r.origin, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").sort()).toEqual([
      "feat/a",
      "main",
    ]);
    expect(fake.calls.filter((c) => c[1] === "close")).toHaveLength(1);
    // A non-train PR is refused.
    expect(main(["--abandon", "1"], { cwd: r.work, ...quiet, gh: fake.gh })).toBe(2);
    for (const f of [moved, fake]) expect(f.shapesOk()).toEqual([]);
  });
});

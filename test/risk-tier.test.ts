/** scripts/risk-tier.mjs. */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { classify } from "../scripts/risk-tier.mjs";

const ROOT = resolve(__dirname, "..");
const tier = (...files: string[]) => (classify(files) as { tier: string }).tier;

describe("scripts/risk-tier.mjs", () => {
  it("rates internal prose low", () => {
    expect(tier("docs/plans/README.md", ".claude/rules/docs-prose.md")).toBe("low");
    expect(tier("CONTRIBUTING.md", ".github/ISSUE_TEMPLATE/bug.md")).toBe("low");
  });

  it("rates code, tests, examples, published and public text medium", () => {
    expect(tier("src/compile.ts")).toBe("medium");
    expect(tier("test/keep.test.ts")).toBe("medium");
    expect(tier("examples/studio.arch")).toBe("medium");
    expect(tier("packages/mcp/package.json")).toBe("medium");
    expect(tier("README.md")).toBe("medium");
    expect(tier("docs-site/index.md")).toBe("medium");
    expect(tier("docs/overview.md")).toBe("medium");
    expect(tier("docs/adr/0030-3d-as-downstream-package.md")).toBe("medium");
    expect(tier("packages/mcp/README.md")).toBe("medium");
    expect(tier("CHANGELOG.md")).toBe("medium");
  });

  it("rates the review policy itself high", () => {
    expect(tier("docs/agents/commands.md")).toBe("high");
    expect(tier("docs/agents/cloud.md")).toBe("high");
    expect(tier("scripts/risk-tier.mjs")).toBe("high");
    expect(tier("REVIEW.md")).toBe("high");
  });

  it("rates what CI runs and checks high", () => {
    expect(tier(".github/workflows/ci.yml")).toBe("high");
    expect(tier(".github/dependabot.yml")).toBe("high");
    expect(tier(".github/publish-tools/package-lock.json")).toBe("high");
    expect(tier("package.json")).toBe("high");
    expect(tier("vitest.config.ts")).toBe("high");
    expect(tier("scripts/check-test-wiring.mjs")).toBe("high");
    expect(tier("scripts/check-drift.ts")).toBe("high");
    expect(tier("bench/baseline.json")).toBe("high");
    expect(tier("playground/e2e/startup-chunks.baseline.json")).toBe("high");
    expect(tier(".gitleaksignore")).toBe("high");
    expect(tier(".gitleaks.toml")).toBe("high");
  });

  it("rates the DXF gate's expected values and verdicts high by exact path", () => {
    expect(tier("test/helpers/partition-areas.ts")).toBe("high");
    expect(tier("scripts/dxf-expectations.ts")).toBe("high");
    expect(tier("e2e/dxf_readback.py")).toBe("high");
    expect(tier("e2e/dxf_check.py")).toBe("high");
    expect(tier("test/helpers/partition-areas.ts.bak")).toBe("medium");
    expect(tier("test/area-partition.test.ts")).toBe("medium");
    expect(tier("scripts/dxf-expectations.test.ts")).toBe("medium");
    expect(tier("e2e/dxf_check_extra.py")).toBe("medium");
  });

  it("rates generator, CI, nightly and release gates high by exact path", () => {
    expect(tier("scripts/direct-run.ts")).toBe("high");
    expect(tier("scripts/ci-push-range.mjs")).toBe("high");
    expect(tier("scripts/release-ci-run.mjs")).toBe("high");
    expect(tier("scripts/docs-leg.mjs")).toBe("high");
    expect(tier("scripts/release-guard.sh")).toBe("high");
    // It proves the one exception of the secret scan, itself high (`.gitleaks.toml`).
    expect(tier("scripts/gitleaks-selftest.sh")).toBe("high");
    expect(tier("scripts/gitleaks-selftest.sh.bak")).toBe("medium");
    expect(tier("scripts/playwright-flaky.mjs")).toBe("high");
    expect(tier("scripts/playwright-flaky-issues.mjs")).toBe("high");
    expect(tier("scripts/playwright-flaky-issues.mjs.bak")).toBe("medium");
    expect(tier("scripts/nested/playwright-flaky-issues.mjs")).toBe("medium");
    expect(tier("scripts/audit-signatures.mjs")).toBe("high");
    expect(tier("scripts/direct-run.mjs")).toBe("medium");
    expect(tier("scripts/release-guard.sh.bak")).toBe("medium");
    expect(tier("scripts/docs-leg-extra.mjs")).toBe("medium");
    expect(tier("scripts/nested/ci-push-range.mjs")).toBe("medium");
    expect(tier("test/playwright-flaky.test.ts")).toBe("medium");
  });

  it("rates the merge machinery high, but not its tests or the shard-balance table", () => {
    expect(tier("scripts/ci-proven.mjs")).toBe("high");
    expect(tier("scripts/merge-train.mjs")).toBe("high");
    // They decide what runs before a train is pushed, and on the open PRs.
    for (const f of ["scripts/early-tests.mjs", "scripts/new-guards.mjs", "scripts/train-handover.mjs"])
      expect(tier(f)).toBe("high");
    expect(tier("scripts/main-red.mjs")).toBe("high");
    expect(tier("scripts/sync-main.mjs")).toBe("high");
    expect(tier("scripts/sync-pr.mjs")).toBe("high");
    expect(tier("scripts/gate-select.mjs")).toBe("high");
    expect(tier("scripts/nearest-tests.mjs")).toBe("high");
    expect(tier("scripts/workspaces.mjs")).toBe("high");
    expect(tier("scripts/biome-steps.mjs")).toBe("high");
    expect(tier("test/sequencer.ts")).toBe("high");
    // Anchored: a neighbour of a machinery script is not machinery.
    expect(tier("scripts/gate-select-x.mjs")).toBe("medium");
    expect(tier("scripts/merge-train.test.mjs")).toBe("medium");
    // Tests of a high script stay medium, as test/risk-tier.test.ts does; durations move balance only.
    expect(tier("test/sequencer.test.ts")).toBe("medium");
    expect(tier("test/ci-proven.test.ts")).toBe("medium");
    expect(tier("test/merge-train.test.ts")).toBe("medium");
    expect(tier("test/sync-main.test.ts")).toBe("medium");
    expect(tier("test/gate-select.test.ts")).toBe("medium");
    expect(tier("test/e2e-shards.test.ts")).toBe("medium");
    expect(tier("test/.durations.json")).toBe("medium");
  });

  it("rates agent definitions and every .mjs under .claude high", () => {
    expect(tier(".claude/agents/redteam.md")).toBe("high");
    expect(tier(".claude/agents/nested/config.json")).toBe("high");
    expect(tier(".claude/tool.mjs")).toBe("high");
    expect(tier(".claude/commands/command.mjs")).toBe("high");
    expect(tier(".\\.claude\\rules\\nested\\helper.mjs")).toBe("high");
    expect(tier(".claude/rules/helper.mjs.md")).toBe("low");
    expect(tier(".claude/agents-extra/redteam.md")).toBe("medium");
  });

  it("rates commands medium even with shell lines, preserving higher tiers", () => {
    expect(tier(".claude/commands/new-cli-flag.md")).toBe("medium");
    expect(tier(".claude/commands/release-check.md")).toBe("medium");
    expect(tier(".claude/commands/server.json")).toBe("high");
    expect(tier(".claude/rules/example-baseline.json")).toBe("high");
    expect(tier(".claude/agents/redteam.md", ".claude/commands/release-check.md")).toBe("high");
  });

  it("rates permissions, owner rules, frozen artifacts and deploy config high", () => {
    expect(tier(".claude/settings.json")).toBe("high");
    expect(tier(".claude/hooks/local-gate.mjs")).toBe("high");
    expect(tier("AGENTS.md")).toBe("high");
    expect(tier("brand/archlang-logo-master.svg")).toBe("high");
    expect(tier("dataset/canary.ts")).toBe("high");
    expect(tier("packages/mcp/server.json")).toBe("high");
    expect(tier("playground/wrangler.jsonc")).toBe("high");
    expect(tier("playground/public/_headers")).toBe("high");
  });

  it("does not let a path form lower a tier", () => {
    expect(tier("docs\\agents\\iron-laws.md")).toBe("high");
    expect(tier("./AGENTS.md")).toBe("high");
    expect(tier(".github\\workflows\\ci.yml")).toBe("high");
  });

  it("rates no partly generated file low: drift does not cover it whole, so a train that rewrites one needs a review", () => {
    const { partial } = JSON.parse(readFileSync(join(ROOT, ".claude/hooks/generated-artifacts.json"), "utf8"));
    expect(partial.length).toBeGreaterThan(0);
    for (const f of partial) expect(tier(f), f).not.toBe("low");
  });

  it("takes the highest tier any path reaches; an unnamed path is medium", () => {
    expect(tier("docs/plans/README.md", "src/compile.ts")).toBe("medium");
    expect(tier("docs/plans/README.md", ".github/workflows/ci.yml")).toBe("high");
    expect(tier("some-new-dir/thing.bin")).toBe("medium");
  });
});

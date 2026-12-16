/** Cloudflare deploys accept only an exact green main commit selected by trusted event metadata. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const deploy = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
const release = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");

describe("Cloudflare deployment trust boundary", () => {
  it("has no ref-selecting manual trigger", () => {
    expect(deploy).toMatch(/\n {2}repository_dispatch:\n {4}types: \[deploy-main\]/);
    expect(deploy).not.toMatch(/\n {2}workflow_dispatch:/);
    expect(deploy).not.toContain("inputs.sha");
  });

  it("authorizes a canonical current-main commit with exact-commit CI before checkout", () => {
    const authorize = deploy.slice(deploy.indexOf("  authorize:"), deploy.indexOf("\n  deploy:"));
    expect(authorize).toContain('[[ "$sha" =~ ^[0-9a-f]{40}$ ]]');
    expect(authorize).toContain("compare/$sha...$DEFAULT_BRANCH");
    expect(authorize).toContain('--event push --commit "$sha"');
    expect(authorize).toContain(".[0].headSha == $sha");
    expect(authorize).toContain('.[0].conclusion == "success"');
    expect(authorize).toContain('echo "sha=$sha" >> "$GITHUB_OUTPUT"');
  });

  it("makes every deploy job consume only the authorized SHA", () => {
    expect(deploy.match(/^ {4}needs: authorize$/gm)).toHaveLength(2);
    expect([...deploy.matchAll(/^\s+ref: (.+)$/gm)].map((match) => match[1])).toEqual([
      "${{ needs.authorize.outputs.sha }}",
      "${{ needs.authorize.outputs.sha }}",
    ]);
  });

  it("preserves release redeploys without forwarding a ref or SHA", () => {
    expect(release).toContain('gh api --method POST "repos/$REPO/dispatches" -f event_type=deploy-main');
    expect(release).not.toContain("gh workflow run deploy.yml");
    expect(release).toContain("actions: read # confirm main's current tip has successful push CI");
    expect(release).toContain("contents: write # send deploy-main repository_dispatch");
    // The job holds `contents: write`; its checkout must not leave that token in .git/config.
    expect(release.slice(release.indexOf("\n  redeploy:\n"))).toMatch(
      /uses: actions\/checkout@[^\n]+\n {8}with:\n {10}persist-credentials: false\b/,
    );
  });
});

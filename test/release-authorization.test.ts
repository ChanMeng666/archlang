/** Production publication authority stays local to jobs that admit only the repository owner. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const OWNER_GATE = "if: ${{ github.actor == github.repository_owner }}";

function jobBlocks(workflow: string): string[] {
  const jobs = workflow.slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length);
  return jobs.split(/\n(?= {2}[a-z0-9-]+:\n)/).filter((block) => /^ {2}[a-z0-9-]+:\n/.test(block));
}

describe("release workflow authorization", () => {
  for (const file of ["release.yml", "publish-openvsx.yml"]) {
    it(`${file} owner-gates every job with production publication authority`, () => {
      const workflow = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf8");
      const privileged = jobBlocks(workflow).filter(
        (job) => /^ {6}id-token: write\b/m.test(job) || /^ {6}contents: write\b/m.test(job),
      );

      expect(privileged.length).toBeGreaterThan(0);
      for (const job of privileged) expect(job).toContain(`    ${OWNER_GATE}`);
      expect(workflow.slice(0, workflow.indexOf("\njobs:\n"))).not.toMatch(/^ {2}(?:id-token|contents): write\b/m);
    });
  }
});

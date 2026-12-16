/** Production publication authority stays local to jobs that admit only the repository owner. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const OWNER_CHECK = "github.actor == github.repository_owner";
/** A job permission that can publish, write the repository or a release, or start another workflow. */
const PRIVILEGED = /^ {6}(?:id-token|contents|actions): write\b/m;

function jobBlocks(workflow: string): string[] {
  const jobs = workflow.slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length);
  return jobs.split(/\n(?= {2}[a-z0-9-]+:\n)/).filter((block) => /^ {2}[a-z0-9-]+:\n/.test(block));
}

/** True when the job's own `if:` requires the owner: the check alone, or one `&&` term with no `||`. */
function ownerGated(job: string): boolean {
  const cond = /^ {4}if: \$\{\{ (.+) \}\}$/m.exec(job)?.[1];
  if (cond === undefined || cond.includes("||")) return false;
  return cond.split(" && ").some((term) => term.trim() === OWNER_CHECK);
}

describe("release workflow authorization", () => {
  for (const file of ["release.yml", "publish-openvsx.yml"]) {
    it(`${file} owner-gates every job with production publication authority`, () => {
      const workflow = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf8").replace(
        /\r\n/g,
        "\n",
      );
      const privileged = jobBlocks(workflow).filter((job) => PRIVILEGED.test(job));

      expect(privileged.length).toBeGreaterThan(0);
      for (const job of privileged) expect(ownerGated(job), job.split("\n", 1)[0]).toBe(true);
      expect(workflow.slice(0, workflow.indexOf("\njobs:\n"))).not.toMatch(
        /^ {2}(?:id-token|contents|actions): write\b/m,
      );
    });
  }

  it("reads an owner check only as a top-level `&&` term", () => {
    const job = (cond: string) => `  j:\n    if: \${{ ${cond} }}\n`;
    expect(ownerGated(job(OWNER_CHECK))).toBe(true);
    expect(ownerGated(job(`always() && ${OWNER_CHECK}`))).toBe(true);
    expect(ownerGated(job(`always() || ${OWNER_CHECK}`))).toBe(false);
    expect(ownerGated(job("always()"))).toBe(false);
    expect(ownerGated("  j:\n    runs-on: x\n")).toBe(false);
  });
});

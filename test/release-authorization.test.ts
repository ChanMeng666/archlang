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
  for (const file of ["release.yml", "publish-openvsx.yml", "publish-pypi.yml"]) {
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

  it("publish-pypi.yml starts by hand on main only, signs in only in its publish job and holds no secret", () => {
    const text = readFileSync(new URL("../.github/workflows/publish-pypi.yml", import.meta.url), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/^\s*#.*\n/gm, "");
    expect(text).toMatch(/^on:\n {2}workflow_dispatch:\n\n/m);
    const jobs = jobBlocks(text);
    expect(jobs.map((j) => j.split(":", 1)[0]?.trim())).toEqual(["build", "publish"]);
    for (const job of jobs) expect(job).toMatch(/^ {4}if: \$\{\{ github\.ref == 'refs\/heads\/main' && /m);
    expect(jobs.filter((j) => j.includes("id-token: write"))).toEqual([jobs[1]]);
    expect(jobs[1]).toMatch(/^ {4}needs: build$/m);
    expect(jobs[1]).toMatch(/^ {4}environment: pypi$/m);
    expect(text).not.toMatch(/secrets\.|password|UV_PUBLISH_TOKEN|--token/);
    const uses = [...text.matchAll(/uses: (.+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(4);
    for (const u of uses) expect(u).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d/);
    // What the package prints is checked before its files are handed to the job that publishes them.
    const build = jobs[0] ?? "";
    expect(build.indexOf('bin/archlang" --version')).toBeGreaterThan(0);
    expect(build.indexOf('bin/archlang" --version')).toBeLessThan(build.indexOf("actions/upload-artifact@"));
  });

  it("reads an owner check only as a top-level `&&` term", () => {
    const job = (cond: string) => `  j:\n    if: \${{ ${cond} }}\n`;
    expect(ownerGated(job(OWNER_CHECK))).toBe(true);
    expect(ownerGated(job(`always() && ${OWNER_CHECK}`))).toBe(true);
    expect(ownerGated(job(`always() || ${OWNER_CHECK}`))).toBe(false);
    expect(ownerGated(job("always()"))).toBe(false);
    expect(ownerGated("  j:\n    runs-on: x\n")).toBe(false);
  });
});

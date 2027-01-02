/** Production publication authority stays local to jobs that admit only the repository owner. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const OWNER_CHECK = "github.actor == github.repository_owner";
const TRIGGER_CHECK = "github.triggering_actor == github.repository_owner";
/** Permissions that can publish, write the repository or a release, or start another workflow. */
const PRIVILEGED = ["id-token", "contents", "actions", "write-all"];

/** Every write permission `yaml` gives, in any spelling: a block, an inline map, or `write-all`. */
function writes(yaml: string): string[] {
  const code = yaml.replace(/(?:^|[ \t])#.*$/gm, "");
  const scopes = [...code.matchAll(/([a-z-]+)["']?[ \t]*:[ \t]*["']?write\b(?!-)/g)].map((m) => m[1] as string);
  return [...scopes, ...(/\bwrite-all\b/.test(code) ? ["write-all"] : [])];
}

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
      const privileged = jobBlocks(workflow).filter((job) => writes(job).some((w) => PRIVILEGED.includes(w)));

      expect(privileged.length).toBeGreaterThan(0);
      for (const job of privileged) expect(ownerGated(job), job.split("\n", 1)[0]).toBe(true);
      const top = writes(workflow.slice(0, workflow.indexOf("\njobs:\n")));
      expect(top.filter((w) => PRIVILEGED.includes(w))).toEqual([]);
    });
  }

  describe("publish-pypi.yml", () => {
    const text = readFileSync(new URL("../.github/workflows/publish-pypi.yml", import.meta.url), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/^\s*#.*\n/gm, "");
    const jobs = new Map(jobBlocks(text).map((j) => [j.split(":", 1)[0]?.trim(), j]));
    const job = (name: string) => jobs.get(name) ?? "";
    /** What a job gives its token: the lines of its `permissions`. */
    const permissions = (j: string) =>
      /^ {4}permissions:(.*\n(?: {6}.*\n)*)/m.exec(j)?.[1]?.replace(/ #.*/g, "").trim();

    it("starts by hand only, and every job runs on main for the owner alone, a re-run too", () => {
      expect(text).toMatch(/^on:\n {2}workflow_dispatch:\n\n/m);
      expect([...jobs.keys()]).toEqual(["build", "try", "publish"]);
      for (const j of jobs.values())
        expect(/^ {4}if: \$\{\{ (.+) \}\}$/m.exec(j)?.[1]?.split(" && ")).toEqual([
          "github.ref == 'refs/heads/main'",
          OWNER_CHECK,
          TRIGGER_CHECK,
        ]);
    });

    it("gives one write permission in all: the publish job's OIDC token", () => {
      expect(writes(text)).toEqual(["id-token"]);
      expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
      expect(permissions(job("build"))).toBe("contents: read");
      expect(permissions(job("try"))).toBe("{}");
      expect(permissions(job("publish"))?.split(/\n\s*/)).toEqual(["contents: read", "id-token: write"]);
      expect(job("publish")).toMatch(/^ {4}environment: pypi$/m);
      expect(text).not.toMatch(/secrets\.|password|UV_PUBLISH_TOKEN|--token/);
      const uses = [...text.matchAll(/uses: (.+)/g)].map((m) => m[1]);
      expect(uses.length).toBeGreaterThan(5);
      for (const u of uses) expect(u).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d/);
    });

    it("hands the files over before the package runs, and publishes only those, once it has run", () => {
      // Nothing in the job that makes the files runs the package, npx or Node.js.
      expect(job("build")).not.toMatch(/npx|npm|setup-node|archlang"? --version|\*\.whl"?\n.*pip/);
      const order = ['uv" build', "sha256sum", "actions/upload-artifact@"].map((t) => job("build").indexOf(t));
      expect(order[0]).toBeGreaterThan(0);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(job("build").slice(order[2])).not.toContain("run:");

      expect(job("try")).toMatch(/^ {4}needs: build$/m);
      expect(job("try")).toContain('bin/archlang" --version');
      expect(job("try")).not.toMatch(/upload-artifact|actions\/checkout/);

      expect(job("publish")).toMatch(/^ {4}needs: \[build, try\]$/m);
      for (const name of ["try", "publish"])
        expect(job(name)).toMatch(/artifact-ids: \$\{\{ needs\.build\.outputs\.artifact \}\}\n/);
      expect(job("publish")).toMatch(/SUMS: \$\{\{ needs\.build\.outputs\.sums \}\}\n/);
      expect(job("publish").indexOf("diff <(sha256sum")).toBeGreaterThan(0);
      expect(job("publish").indexOf("diff <(sha256sum")).toBeLessThan(job("publish").indexOf('uv" publish'));
      expect(job("publish")).toContain("--attestations always");
    });
  });

  it("finds a write permission in each spelling, and no other", () => {
    expect(writes("permissions: write-all\n")).toEqual(["write-all"]);
    expect(writes("permissions:\n  contents: write # why\n  'packages': 'write'\n")).toEqual(["contents", "packages"]);
    expect(writes("permissions: { id-token: write, contents: read }\n")).toEqual(["id-token"]);
    expect(writes("permissions: read-all\n  # contents: write\n  contents: read # not write-all\n")).toEqual([]);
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

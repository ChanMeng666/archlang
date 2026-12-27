/**
 * `archlang link` — a URL that opens a plan in the hosted playground, for handing to a person.
 *
 * What is pinned:
 *   - the payload round-trips byte for byte over every example, through the Node decoder AND
 *     through the playground's own decoder (the browser half of the scheme), so a minted link
 *     opens the same plan it was minted from;
 *   - there is one Node encoder: `src/cli/share-codec.mjs`. The README generator re-exports it
 *     and nothing else in the repo calls `deflateRawSync`;
 *   - the CLI contract: stdout is the URL (or `{ ok, playground, embed, bytes }` with `--json`),
 *     a plan that does not compile still links with exit 0, `ok:false` + an `errors` count and one
 *     warning line on stderr;
 *   - the URLs carry nothing but the plan: no query string, the fragment alone — on the playground
 *     link, the plan and the `&edit` flag that opens the editor (the playground opens in view mode
 *     without it), with the plan token still parsing in front of it.
 *
 * The browser end of the same claim — the studio link loads `examples/studio.arch` into the
 * editor — is `playground/e2e/cli-link.spec.ts`.
 */

import { exampleNames } from "./helpers/corpus.js";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { b64urlToBytes, srcFromHash } from "../playground/src/share.js";
import { hasEditFlag } from "../playground/src/share-write.js";
import { PLAYGROUND_LIB_DIR, planLinks, playgroundLibs } from "../src/cli/link.js";
import { decodePlanHash, encodePlanHash, PLAYGROUND_EDIT_FLAG, PLAYGROUND_ORIGIN } from "../src/cli/share-codec.mjs";
import { ERROR_CATALOG } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

/** Node 18 ships `DecompressionStream` without "deflate-raw" (added in 21.2); CI runs 18/20/22. */
const HAS_DEFLATE_RAW = (() => {
  if (typeof DecompressionStream === "undefined") return false;
  try {
    new DecompressionStream("deflate-raw");
    return true;
  } catch {
    return false;
  }
})();

const EXAMPLES = exampleNames().sort();
const read = (name: string): string => readFileSync(join("examples", name), "utf8");
/** The `#z=` payload of a minted URL (the playground link carries `&edit` after it). */
const payloadOf = (url: string): string => /^#z=([A-Za-z0-9_-]+)/.exec(new URL(url).hash)?.[1] ?? "";
const STUDIO = read("studio.arch");
const BROKEN = 'plan "X" {\n  romo at (0,0)\n}\n';

describe("the #z= payload round-trips over every example", () => {
  it("covers the corpus", () => {
    expect(EXAMPLES.length).toBeGreaterThan(20);
    expect(EXAMPLES).toContain("studio.arch");
  });

  it.each(EXAMPLES)("%s: encode then decode is byte-identical (Node decoder)", (name) => {
    const source = read(name);
    expect(decodePlanHash(encodePlanHash(source))).toBe(source);
    expect(decodePlanHash(payloadOf(planLinks(source).playground))).toBe(source);
  });

  it.each(EXAMPLES)("%s: the playground's decoder reads what the CLI minted", async (name) => {
    const source = read(name);
    const { playground } = planLinks(source);
    const hash = new URL(playground).hash;
    // The playground's base64url half runs everywhere; the inflate is the Web stream where
    // Node has deflate-raw, exactly as the browser does it.
    expect(b64urlToBytes(payloadOf(playground))).toEqual(new Uint8Array(Buffer.from(payloadOf(playground), "base64")));
    if (HAS_DEFLATE_RAW) expect(await srcFromHash(hash)).toBe(source);
    // …and the same hash asks for edit mode, read by the playground's own rule.
    expect(hasEditFlag(hash)).toBe(true);
  });
});

describe("one Node encoder", () => {
  it("the README generator re-exports the shared codec instead of carrying its own", () => {
    const gen = readFileSync("scripts/gen-permalink.mjs", "utf8");
    expect(gen).toMatch(/from "\.\.\/src\/cli\/share-codec\.mjs"/);
    expect(gen).not.toMatch(/node:zlib/);
    expect(gen).not.toMatch(/https:\/\/playground\.archlang\.uk/);
  });

  it("nothing else in the source tree deflates a plan", () => {
    const roots = [
      "src",
      "scripts",
      "packages/mcp/src",
      "packages/mcp-worker/src",
      "playground/src",
      "playground/scripts",
      "docs-site",
    ];
    const skip = new Set(["node_modules", "dist", ".vitepress"]);
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(e.name)) continue;
        const p = join(dir, e.name).replace(/\\/g, "/");
        if (e.isDirectory()) walk(p);
        else if (/\.(?:[cm]?[jt]s)$/.test(e.name) && /deflateRawSync/.test(readFileSync(p, "utf8"))) hits.push(p);
      }
    };
    for (const r of roots) walk(r);
    expect(hits).toEqual(["src/cli/share-codec.mjs"]);
  });

  it("links point at the production playground and carry nothing but the plan", () => {
    const links = planLinks(STUDIO);
    expect(PLAYGROUND_ORIGIN).toBe("https://playground.archlang.uk");
    for (const [url, path] of [
      [links.playground, "/"],
      [links.embed, "/embed.html"],
    ] as const) {
      const u = new URL(url);
      expect(u.origin).toBe(PLAYGROUND_ORIGIN);
      expect(u.pathname).toBe(path);
      expect(u.search).toBe("");
    }
    // The playground link opens the editor (`&edit`); the embed only draws, so it carries no flag.
    expect(PLAYGROUND_EDIT_FLAG).toBe("edit");
    expect(new URL(links.playground).hash).toMatch(/^#z=[A-Za-z0-9_-]+&edit$/);
    expect(new URL(links.embed).hash).toMatch(/^#z=[A-Za-z0-9_-]+$/);
    expect(payloadOf(links.embed)).toBe(payloadOf(links.playground));
    expect(links.bytes).toBe(Buffer.from(payloadOf(links.playground), "base64").length);
  });
});

describe("archlang link", () => {
  it.each(["p", "宅"])("only links sources the browser can inflate, counting %s in UTF-8", async (name) => {
    const plan = `plan "${name}" {}`;
    const source = plan + " ".repeat(1_048_576 - Buffer.byteLength(plan));
    const at = await run(["link", "-", "--json"], source);
    expect(at.status).toBe(0);
    const links = JSON.parse(at.stdout);
    expect(links.ok).toBe(true);
    for (const url of [links.playground, links.embed]) {
      expect(decodePlanHash(payloadOf(url))).toBe(source);
      if (HAS_DEFLATE_RAW) expect(await srcFromHash(new URL(url).hash)).toBe(source);
    }
    const over = await run(["link", "-", "--json"], source + " ");
    expect(over.status).toBe(2);
    const refusal = JSON.parse(over.stdout);
    expect(refusal).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: expect.stringMatching(/1048577.*1048576/),
      diagnostics: [
        {
          severity: "error",
          code: "E_INPUT_TOO_LARGE",
          message: expect.stringMatching(/1048577.*1048576/),
          fix: ERROR_CATALOG.E_INPUT_TOO_LARGE!.fix,
        },
      ],
    });
    expect(refusal).not.toHaveProperty("playground");
    expect(refusal).not.toHaveProperty("embed");
    const plain = await run(["link", "-"], source + " ");
    expect(plain).toMatchObject({ status: 2, stdout: "" });
    expect(plain.stderr).toContain(refusal.error);
  });

  it("prints the playground URL alone on stdout", async () => {
    const r = await run(["link", "examples/studio.arch"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${planLinks(STUDIO).playground}\n`);
    expect(r.stderr).toBe("");
  });

  it("--json prints { ok, playground, embed, bytes }", async () => {
    const r = await run(["link", "examples/studio.arch", "--json"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ ok: true, ...planLinks(STUDIO) });
    expect(Object.keys(JSON.parse(r.stdout))).toEqual(["ok", "playground", "embed", "bytes"]);
  });

  it("reads stdin with `-`", async () => {
    const r = await run(["link", "-", "--json"], STUDIO);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).playground).toBe(planLinks(STUDIO).playground);
  });

  it("a plan that does not compile still links: exit 0, one warning line on stderr", async () => {
    const r = await run(["link", "-"], BROKEN);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${planLinks(BROKEN).playground}\n`);
    expect(r.stderr).toMatch(/^warning: stdin does not compile \(1 error, first E_PARSE at 2:3\);[^\n]*\n$/);
    const json = await run(["link", "-", "--json"], BROKEN);
    expect(json.status).toBe(0);
    // `ok` and `errors` lead, so an agent reading stdout alone sees the plan is broken.
    expect(JSON.parse(json.stdout)).toEqual({ ok: false, errors: 1, ...planLinks(BROKEN) });
    expect(Object.keys(JSON.parse(json.stdout))).toEqual(["ok", "errors", "playground", "embed", "bytes"]);
    expect(json.stderr).toMatch(/^warning: /);
  });

  it("--quiet drops the warning, not the link", async () => {
    const r = await run(["link", "-", "--quiet"], BROKEN);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${planLinks(BROKEN).playground}\n`);
    expect(r.stderr).toBe("");
  });

  // Card SR8.2: the playground serves `import "lib/<file>.arch"` from the library it bundles
  // (examples/showcase/lib), so the link compiles against the same files and nothing else.
  it("a plan that imports the playground's bundled library links clean", async () => {
    const r = await run(["link", "examples/showcase/kit-of-parts.arch", "--json"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
    const source = readFileSync("examples/showcase/kit-of-parts.arch", "utf8");
    expect(JSON.parse(r.stdout)).toEqual({ ok: true, ...planLinks(source) });
  });

  it("an import the playground does not bundle still warns E_IMPORT_NOT_FOUND", async () => {
    // examples/imports.arch imports examples/lib/, which sits beside it but is no playground module.
    const r = await run(["link", "examples/imports.arch"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(
      /^warning: examples\/imports\.arch does not compile \(\d+ errors?, first E_IMPORT_NOT_FOUND at 9:3\);/,
    );
    const typed = 'plan "T" {\n  units mm\n  import "lib/nope.arch": x\n}\n';
    const t = await run(["link", "-"], typed);
    expect(t.stderr).toMatch(/^warning: stdin does not compile \(1 error, first E_IMPORT_NOT_FOUND at 3:3\);/);
  });

  it("a bundled module that differs from the one beside the plan is named: the link draws the bundled one", async () => {
    const kit = readFileSync("examples/showcase/kit-of-parts.arch", "utf8");
    await withTmpDir(async (dir) => {
      mkdirSync(join(dir, "lib"));
      for (const f of readdirSync("examples/showcase/lib"))
        copyFileSync(join("examples/showcase/lib", f), join(dir, "lib", f));
      writeFileSync(join(dir, "kit.arch"), kit);
      // The same modules beside it: nothing to say.
      const same = await run(["link", join(dir, "kit.arch")]);
      expect(same.stderr).toBe("");
      // An edited bathroom: the link still compiles (against the bundle), and says whose it draws.
      const bath = join(dir, "lib", "bathrooms.arch");
      writeFileSync(bath, `${readFileSync(bath, "utf8")}\n# edited\n`);
      const r = await run(["link", join(dir, "kit.arch"), "--json"]);
      expect(r.status).toBe(0);
      expect(JSON.parse(r.stdout).ok).toBe(true);
      expect(r.stderr).toBe(
        `warning: ${join(dir, "kit.arch")} imports "lib/bathrooms.arch", which the link opens with the playground's own copy, not this one\n`,
      );
      expect((await run(["link", join(dir, "kit.arch"), "--quiet"])).stderr).toBe("");
    });
  });

  // Review of #1131: the bundler decides where `playgroundLibs` lands (a shared dist/chunk-*.js in
  // the build), so it finds the package root by name, from wherever its module sits.
  it("playgroundLibs finds the package root by its name from any depth, and says null without it", async () => {
    const here = playgroundLibs();
    expect(here).not.toBeNull();
    expect(Object.keys(here!)).toEqual(
      readdirSync(PLAYGROUND_LIB_DIR)
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f) => `lib/${f}`),
    );
    for (const at of ["dist/chunk-ABC.js", "dist/cli/link.js", "src/cli/link.ts"])
      expect(playgroundLibs(pathToFileURL(resolve(at)).href), at).toEqual(here);
    await withTmpDir(async (dir) => {
      // An install: node_modules/@chanmeng666/archlang under a project whose own package.json is another's.
      writeFileSync(join(dir, "package.json"), '{"name":"someone-elses-app"}');
      const pkg = join(dir, "node_modules", "@chanmeng666", "archlang");
      mkdirSync(join(pkg, PLAYGROUND_LIB_DIR), { recursive: true });
      writeFileSync(join(pkg, "package.json"), '{"name":"@chanmeng666/archlang"}');
      writeFileSync(join(pkg, PLAYGROUND_LIB_DIR, "a.arch"), "A");
      writeFileSync(join(pkg, PLAYGROUND_LIB_DIR, "notes.txt"), "not a module");
      for (const at of ["dist/chunk-XYZ.js", "dist/cli/link.js", "dist/cli.js"])
        expect(playgroundLibs(pathToFileURL(join(pkg, at)).href), at).toEqual({ "lib/a.arch": "A" });
      // Outside the package, or a package without the library: null, never another package's files.
      expect(playgroundLibs(pathToFileURL(join(dir, "dist", "chunk-XYZ.js")).href)).toBeNull();
      const bare = join(dir, "node_modules", "@chanmeng666", "bare");
      mkdirSync(join(bare, "dist"), { recursive: true });
      writeFileSync(join(bare, "package.json"), '{"name":"@chanmeng666/archlang"}');
      expect(playgroundLibs(pathToFileURL(join(bare, "dist", "chunk-XYZ.js")).href)).toBeNull();
    });
  });

  it("a missing file is an IO error, and no input or an undeclared flag is bad usage", async () => {
    expect((await run(["link", "examples/no-such-plan.arch"])).status).toBe(1);
    expect((await run(["link"])).status).toBe(3);
    expect((await run(["link", "examples/studio.arch", "--level", "2"])).status).toBe(3);
  });
});

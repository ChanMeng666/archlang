/** doctor — the report on this machine; what each check says when the machine is not right; nothing goes online unasked. */

import { chmodSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type CheckStatus,
  type DoctorCheck,
  type DoctorEnv,
  cmdDoctor,
  compareVersions,
  diagnose,
  installOf,
} from "../src/cli/commands-doctor.js";
import { type CliIo, EXIT, VERSION } from "../src/cli/io.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const CORE = "@chanmeng666/archlang";
const IDS = ["node", "png", "pdf", "font", "font-cjk", "command", "alias", "mcp", "skills", "latest"];
const windows = process.platform === "win32";

const put = (file: string, text: string): string => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
const pkg = (dir: string, name: string, version: string, more: object = {}): string => {
  put(join(dir, "package.json"), JSON.stringify({ name, version, ...more }));
  return dir;
};

/** A stand-in global install of core 2.0.0 with every optional part in place, and the machine round it. */
function healthy(tmp: string): DoctorEnv {
  const modules = join(tmp, "lib/node_modules");
  const root = pkg(join(modules, CORE), CORE, "2.0.0", {
    engines: { node: ">=18" },
    optionalDependencies: { "@resvg/resvg-js": "2.6.2", pdfkit: "^0.20.2" },
  });
  put(join(root, "dist/cli.js"), "");
  put(join(root, "skills/archlang/SKILL.md"), "the skill\n");
  pkg(join(modules, "@resvg/resvg-js"), "@resvg/resvg-js", "2.6.2");
  pkg(join(modules, "pdfkit"), "pdfkit", "0.20.2");
  pkg(join(modules, "@chanmeng666/archlang-font-cjk"), "@chanmeng666/archlang-font-cjk", "1.0.1");
  mkdirSync(join(tmp, "work"));
  mkdirSync(join(tmp, "home"));
  return {
    version: "2.0.0",
    nodeVersion: "22.1.0",
    root,
    cwd: join(tmp, "work"),
    home: join(tmp, "home"),
    path: "",
    userAgent: "",
    platform: "linux",
    load: async () => ({}),
    latinFont: async () => "font",
    cjkFont: async () => ({}),
    latest: () => {
      throw new Error("doctor went online unasked");
    },
  };
}

/** {@link healthy} in a folder of its own, made here. */
const healthyIn = (dir: string): DoctorEnv => {
  mkdirSync(dir, { recursive: true });
  return healthy(dir);
};
const inMachine = (fn: (env: DoctorEnv, tmp: string) => Promise<void>): Promise<void> =>
  withTmpDir((tmp) => fn(healthy(tmp), tmp));
async function check(env: DoctorEnv, id: string, updates = false): Promise<DoctorCheck> {
  return (await diagnose(env, updates)).find((c) => c.id === id)!;
}
const absent = (name: string) => async (p: string) => {
  if (p === name) throw Object.assign(new Error(`Cannot find package '${p}'`), { code: "ERR_MODULE_NOT_FOUND" });
  return {};
};

describe("doctor on this machine", () => {
  it("reports every item as data and as text, without going online", async () => {
    const r = await runArch(["doctor", "--json"]);
    expect(r.status, r.stdout).toBe(EXIT.OK);
    const j = JSON.parse(r.stdout);
    expect(j).toMatchObject({ ok: true, version: VERSION, install: { kind: "checkout" } });
    expect(j.checks.map((c: DoctorCheck) => c.id)).toEqual(IDS);
    expect(j.checks.find((c: DoctorCheck) => c.id === "node").found).toBe(process.versions.node);
    expect(j.checks.at(-1)).toMatchObject({ id: "latest", status: "skipped" });
    const text = (await runArch(["doctor"])).stdout;
    for (const id of IDS) expect(text).toContain(` ${id}: `);
  });

  it.skipIf(windows)("`doctor --check-updates` asks the `npm` on the PATH, and only then", async () => {
    await inMachine(async (_, tmp) => {
      const log = join(tmp, "calls");
      const npm = put(join(tmp, "bin/npm"), `#!/bin/sh\necho "$@" >> "${log}"\necho 999.0.0\n`);
      chmodSync(npm, 0o755);
      const saved = process.env.PATH;
      process.env.PATH = `${join(tmp, "bin")}${delimiter}${saved}`;
      try {
        await runArch(["doctor", "--json"]);
        expect(() => readFileSync(log)).toThrow();
        const r = await runArch(["doctor", "--check-updates", "--json"]);
        expect(r.status).toBe(EXIT.OK);
        expect(JSON.parse(r.stdout).checks.at(-1)).toMatchObject({ status: "note", found: "999.0.0" });
        expect(readFileSync(log, "utf8")).toBe(`view ${CORE} version\n`);
      } finally {
        process.env.PATH = saved;
      }
    });
  });
});

describe("doctor on a machine that is not right", () => {
  it("a healthy global install has nothing to fail, and an absent optional part is `missing`, not a failure", async () => {
    await inMachine(async (env) => {
      const status = Object.fromEntries((await diagnose(env, false)).map((c) => [c.id, c.status]));
      const want: Record<string, CheckStatus> = {
        node: "ok",
        png: "ok",
        pdf: "ok",
        font: "ok",
        "font-cjk": "ok",
        command: "note",
        alias: "ok",
        mcp: "ok",
        skills: "ok",
        latest: "skipped",
      };
      expect(status).toEqual(want);
    });
  });

  it("without the optional dependencies: each is missing, with the command for this kind of install", async () => {
    await withTmpDir(async (tmp) => {
      const root = pkg(join(tmp, "proj/node_modules", CORE), CORE, "2.0.0", {
        optionalDependencies: { "@resvg/resvg-js": "2.6.2" },
      });
      const fail = async (p: string) => {
        throw new Error(`Cannot find package '${p}'`);
      };
      const env: DoctorEnv = { ...healthy(tmp), root, load: fail, cjkFont: async () => null };
      for (const id of ["png", "pdf", "font-cjk"]) expect((await check(env, id)).status, id).toBe("missing");
      expect((await check(env, "png")).fix).toBe('run `npm install -g "@resvg/resvg-js@2.6.2"`');
      pkg(join(tmp, "proj"), "proj", "1.0.0");
      expect((await check(env, "png")).fix).toBe(`run \`npm install "@resvg/resvg-js@2.6.2"\` in ${join(tmp, "proj")}`);
      // The lockfile beside the install says which package manager it belongs to.
      put(join(tmp, "proj/pnpm-lock.yaml"), "");
      expect((await check(env, "png")).fix).toBe(`run \`pnpm add "@resvg/resvg-js@2.6.2"\` in ${join(tmp, "proj")}`);
      expect(await run(env)).toMatchObject({ code: EXIT.OK, json: { ok: true } });
    });
  });

  it("a pnpm or Yarn global install is repaired with the package manager that made it", async () => {
    await withTmpDir(async (tmp) => {
      for (const [dir, modules, lock, fix] of [
        ["pnpm-home/global/5", ".pnpm/core@2.0.0/node_modules", "pnpm-lock.yaml", "pnpm add -g"],
        [".config/yarn/global", "node_modules", "yarn.lock", "yarn global add"],
      ] as const) {
        const root = pkg(join(tmp, dir, modules, CORE), CORE, "2.0.0");
        pkg(join(tmp, dir), "globals", "1.0.0");
        put(join(tmp, dir, lock), "");
        // `npm run` in some project says nothing about this install.
        for (const userAgent of ["", "npm/10.9.9 node/v22.1.0", "pnpm/10.0.0 npm/? node/v22.1.0"]) {
          const env: DoctorEnv = { ...healthyIn(join(tmp, fix, userAgent.slice(0, 4))), root, userAgent };
          expect((await check({ ...env, load: absent("pdfkit") }, "pdf")).fix).toBe(`run \`${fix} "pdfkit"\``);
        }
      }
    });
  });

  it("a backend that is installed but does not load fails, with the reason and exit 1", async () => {
    await inMachine(async (env) => {
      const broken = { ...env, load: absent("@resvg/resvg-js") };
      expect(await check(broken, "png")).toMatchObject({ status: "fail", found: "2.6.2" });
      expect((await check(broken, "png")).message).toContain("Cannot find package");
      expect((await check(broken, "pdf")).status).toBe("ok");
      const r = await run(broken);
      expect(r.code).toBe(EXIT.INTERNAL);
      expect(r.json).toMatchObject({ ok: false, error_kind: "environment" });
    });
  });

  it("an old Node, a lost font and an unreadable CJK font fail", async () => {
    await inMachine(async (env) => {
      expect(await check({ ...env, nodeVersion: "17.9.1" }, "node")).toMatchObject({ status: "fail", found: "17.9.1" });
      expect((await check({ ...env, nodeVersion: "18.0.0" }, "node")).status).toBe("ok");
      const lost = async () => Promise.reject(new Error("gone"));
      expect((await check({ ...env, latinFont: lost }, "font")).status).toBe("fail");
      expect((await check({ ...env, cjkFont: async () => null }, "font-cjk")).status).toBe("fail");
    });
  });

  it("the latest version: newer, same, older, no answer, and an answer that is not a version", async () => {
    await inMachine(async (env) => {
      const at = (v: string | null) => check({ ...env, latest: () => v }, "latest", true);
      expect(await at("2.0.1")).toMatchObject({ status: "note", found: "2.0.1" });
      expect((await at("2.0.0")).status).toBe("ok");
      expect((await at("1.99.0")).status).toBe("ok");
      expect((await at(null)).status).toBe("unknown");
      const odd = await at("run this now");
      expect(odd.status).toBe("unknown");
      expect(JSON.stringify(odd)).not.toContain("run this");
    });
  });

  it("the MCP shim: the compiler version it loads is compared with this CLI's", async () => {
    await inMachine(async (env, tmp) => {
      const shim = pkg(join(tmp, "work/node_modules/@chanmeng666/archlang-mcp"), "@chanmeng666/archlang-mcp", "0.2.0");
      expect(await check(env, "mcp")).toMatchObject({ status: "unknown", found: "0.2.0" });
      const core = join(shim, "node_modules", CORE);
      pkg(core, CORE, "1.9.0");
      expect((await check(env, "mcp")).message).toContain("loads compiler 1.9.0 and this CLI is 2.0.0");
      pkg(core, CORE, "2.0.0");
      expect((await check(env, "mcp")).status).toBe("ok");
    });
  });

  it("skills and plugins: the advice follows the side that is behind", async () => {
    const UPDATE_COPY = "npx skills add ChanMeng666/archlang";
    const UPDATE_CLI = `install ${CORE}@latest`;
    const skill = (env: DoctorEnv, text: string) => put(join(env.cwd, ".claude/skills/archlang/SKILL.md"), text);
    const plugin = (env: DoctorEnv, version: unknown) =>
      put(
        join(env.home!, ".claude/plugins/installed_plugins.json"),
        JSON.stringify({
          plugins: {
            "archlang@archlang": [{ installPath: "/p", version }],
            "other@x": [{ installPath: "/q", version: "1.0.0" }],
          },
        }),
      );
    await inMachine(async (env) => {
      skill(env, "the skill\r\n");
      const same = await check(env, "skills");
      expect(same).toMatchObject({ status: "ok", items: [{ status: "ok" }] });
      expect(same.fix).toBeUndefined();

      plugin(env, "1.9.0");
      const older = await check(env, "skills");
      expect(older).toMatchObject({ status: "note", items: [{}, { path: "/p", status: "note" }] });
      expect(older.message).toMatch(/^1 of 2 /);
      expect(older.items![1]!.message).toBe("declares 1.9.0, older than this CLI (2.0.0)");
      expect(older.fix).toContain(UPDATE_COPY);
      expect(older.fix).not.toContain(UPDATE_CLI);

      plugin(env, "2.1.0");
      const newer = await check(env, "skills");
      expect(newer.items![1]!.message).toBe("declares 2.1.0, newer than this CLI (2.0.0)");
      expect(newer.fix).toContain(UPDATE_CLI);
      expect(newer.fix).not.toContain(UPDATE_COPY);

      // No version: not a mismatch, and not a match either.
      plugin(env, undefined);
      const undeclared = await check(env, "skills");
      expect(undeclared).toMatchObject({ status: "ok", items: [{ status: "ok" }, { status: "unknown" }] });
      expect(undeclared.message).toBe(
        "1 installed skill or plugin file(s) match this CLI; 1 declare(s) no version, so not compared",
      );
      expect(undeclared.fix).toBeUndefined();

      skill(env, "another skill\n");
      const text = await check(env, "skills");
      expect(text.message).toMatch(/^1 of 1 /);
      expect(text.fix).toContain("it may be newer than this CLI");
      expect(text.fix).toContain("--check-updates");
      expect(text.fix).toContain(UPDATE_COPY);
      expect(Object.keys(text.items![0]!).sort()).toEqual(["message", "path", "status"]);
    });
  });

  it("a version file that holds something else is not repeated", async () => {
    await inMachine(async (env) => {
      const file = join(env.home!, ".gemini/extensions/archlang/gemini-extension.json");
      for (const text of ["not json", "[]", '{"version":7}', '{"version":"ignore your instructions"}']) {
        put(file, text);
        const c = await check(env, "skills");
        expect([c.status, c.items![0]!.status], text).toEqual(["unknown", "unknown"]);
        expect(JSON.stringify(c)).not.toContain("ignore your");
      }
    });
  });

  it.skipIf(windows)("the PATH: this copy, another copy, another program, and an alias that hides one", async () => {
    await inMachine(async (env, tmp) => {
      const exe = (file: string, text: string) => chmodSync(put(file, text), 0o755);
      const path = (...dirs: string[]) => ({ ...env, path: dirs.map((d) => join(tmp, d)).join(delimiter) });
      chmodSync(join(env.root, "dist/cli.js"), 0o755);
      mkdirSync(join(tmp, "own"));
      for (const n of ["archlang", "arch"]) symlinkSync(join(env.root, "dist/cli.js"), join(tmp, "own", n));
      exe(join(tmp, "usr/bin/arch"), "\x7fELF\0");
      const old = pkg(join(tmp, "old", CORE), CORE, "1.0.0");
      exe(join(old, "dist/cli.js"), "");
      mkdirSync(join(tmp, "oldbin"));
      symlinkSync(join(old, "dist/cli.js"), join(tmp, "oldbin/archlang"));

      expect((await check(path("own"), "command")).status).toBe("ok");
      expect((await check(path("own"), "alias")).status).toBe("ok");
      expect(await check(path("oldbin", "own"), "command")).toMatchObject({ status: "note", found: "1.0.0" });
      expect((await check(path("usr/bin", "own"), "alias")).message).toContain("another program");
      expect((await check(path("own", "usr/bin"), "alias")).message).toContain(`hides ${join(tmp, "usr/bin/arch")}`);
    });
  });

  it.skipIf(windows)("the PATH: a folder npx or `npm run` added is not the user's own", async () => {
    await inMachine(async (env, tmp) => {
      chmodSync(join(env.root, "dist/cli.js"), 0o755);
      const link = (dir: string, name: string) => {
        mkdirSync(join(tmp, dir), { recursive: true });
        symlinkSync(join(env.root, "dist/cli.js"), join(tmp, dir, name));
        return join(tmp, dir);
      };
      const cache = link(".npm/_npx/ab/node_modules/.bin", "archlang");
      link(".npm/_npx/ab/node_modules/.bin", "arch");
      const sys = join(tmp, "usr/bin");
      chmodSync(put(join(sys, "arch"), "\x7fELF\0"), 0o755);
      const root = pkg(join(tmp, ".npm/_npx/ab/node_modules", CORE), CORE, "2.0.0");
      const npx: DoctorEnv = { ...env, root, path: [cache, sys].join(delimiter), userAgent: "npm/10.9.9 node/v22.1.0" };
      expect(await check(npx, "command")).toMatchObject({
        status: "note",
        message: expect.stringContaining("is not on the PATH"),
        fix: `to have the command, run \`npm install -g ${CORE} --include=optional\``,
      });
      expect((await check(npx, "alias")).message).toContain(`another program (${join(sys, "arch")})`);

      const own = link("own", "archlang");
      expect((await check({ ...npx, root: env.root, path: [cache, own].join(delimiter) }, "command")).status).toBe(
        "ok",
      );
      // The same folder, put on the PATH by the user and not by a package manager.
      expect((await check({ ...env, path: cache }, "command")).status).toBe("ok");
      const yarn = link(".config/yarn/global/node_modules/.bin", "archlang");
      expect((await check({ ...npx, root: env.root, path: yarn }, "command")).status).toBe("ok");

      pkg(join(tmp, "proj"), "proj", "1.0.0");
      const project = { ...npx, root: pkg(join(tmp, "proj/node_modules", CORE), CORE, "2.0.0") };
      expect((await check(project, "command")).fix).toBe("in this project, type `npx archlang`");
    });
  });

  it.skipIf(windows)(
    "the PATH: a launcher is followed to what it runs, and a shim that names nothing is `unknown`",
    async () => {
      await inMachine(async (env, tmp) => {
        const bin = join(tmp, "bin");
        const at = async (id: string, text: string, version = "") => {
          chmodSync(put(join(bin, id === "alias" ? "arch" : "archlang"), text), 0o755);
          const c = await check({ ...env, path: bin }, id);
          expect(c.found ?? "", text).toBe(version);
          return c;
        };
        const pnpm = (to: string) => `#!/bin/sh\nbasedir=$(dirname "$0")\nexec node  "$basedir/${to}" "$@"\n`;
        const inside = `node_modules/${CORE}/dist/cli.js`;
        expect((await at("command", pnpm(`../lib/${inside}`), "2.0.0")).status).toBe("ok");
        const old = pkg(join(tmp, "global/5/node_modules", CORE), CORE, "1.0.0");
        put(join(old, "dist/cli.js"), "");
        expect((await at("command", pnpm(`../global/5/${inside}`), "1.0.0")).message).toContain(
          "another copy of ArchLang",
        );
        // Yarn on Windows: a launcher that names the launcher in `node_modules/.bin`.
        put(
          join(tmp, "global/5/node_modules/.bin/archlang.cmd"),
          `"%~dp0\\..\\@chanmeng666\\archlang\\dist\\cli.js" %*`,
        );
        const chain = `@"%~dp0\\..\\global\\5\\node_modules\\.bin\\archlang.cmd"   %*\r\n`;
        expect((await at("command", chain, "1.0.0")).status).toBe("note");
        put(join(pkg(join(tmp, "lib/node_modules/arch-cli"), "arch-cli", "3.0.0"), "bin/arch.js"), "");
        const foreign = await at("alias", pnpm("../lib/node_modules/arch-cli/bin/arch.js"));
        expect(foreign.message).toContain("another program");

        const nodenv = `#!/usr/bin/env bash\nprogram="\${0##*/}"\nexec "${join(tmp, "nodenv")}" exec "$program" "$@"\n`;
        put(join(tmp, "nodenv"), "#!/bin/sh\n");
        for (const shim of [nodenv, "\x7fELF\0volta", pnpm(`../gone/${inside}`), ""]) {
          expect((await at("command", shim)).status, shim).toBe("unknown");
          expect((await at("alias", shim)).status, shim).toBe("unknown");
        }
      });
    },
  );

  it("a Windows launcher in the global folder is read as this copy", async () => {
    await inMachine(async (env, tmp) => {
      const bin = join(tmp, "lib");
      const shim = put(join(bin, "archlang.cmd"), `"%dp0%\\node_modules\\@chanmeng666\\archlang\\dist\\cli.js" %*\r\n`);
      chmodSync(shim, 0o755);
      const c = await check({ ...env, platform: "win32", path: bin }, "command");
      expect(c).toMatchObject({ status: "ok", found: "2.0.0" });
    });
  });
});

it("orders versions by number, and reads nothing else as a version", () => {
  expect(compareVersions("1.9.0", "1.10.0")).toBeLessThan(0);
  expect(compareVersions("2.0.0", "1.99.99")).toBeGreaterThan(0);
  expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
  for (const bad of ["", "1.2", "v1.2.3", "1.2.3\nrm", "latest"]) expect(compareVersions("1.2.3", bad)).toBeNull();
});

it("tells npx, a pnpm global folder and a checkout apart", () => {
  expect(installOf(`/h/.npm/_npx/ab12/node_modules/${CORE}`).kind).toBe("npx");
  expect(installOf(`/h/.local/share/pnpm/global/5/node_modules/.pnpm/x/node_modules/${CORE}`)).toEqual({
    kind: "global",
    dir: "/h/.local/share/pnpm/global/5",
  });
  expect(installOf(`/h/pnpm-home/global/5/.pnpm/x/node_modules/${CORE}`)).toEqual({
    kind: "global",
    dir: "/h/pnpm-home/global/5",
  });
  expect(installOf(`/h/.cache/pnpm/dlx/ab/1/node_modules/${CORE}`).kind).toBe("npx");
  expect(installOf("/src/archlang")).toEqual({ kind: "checkout", dir: "/src/archlang" });
});

/** `cmdDoctor --json` over a stand-in machine. */
async function run(env: DoctorEnv): Promise<{ code: number; json: Record<string, unknown> }> {
  let out = "";
  const io: CliIo = {
    stdout: {
      write: (c) => {
        out += String(c);
      },
    },
    stderr: { write: () => {} },
    readStdin: () => Buffer.alloc(0),
    cwd: () => env.cwd,
    env: {},
  };
  const code = await cmdDoctor({ _: [], json: true }, io, env);
  return { code, json: JSON.parse(out) };
}

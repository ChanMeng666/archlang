/**
 * The extension preview when the disk refuses a step, a save hides behind a coarse clock, a run is
 * killed, or several processes run at once: whatever goes wrong, a previous drawing is never left
 * unannounced, and one run never deletes another run's card. The plain paths are
 * `test/tools-extension-preview.test.ts`.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

/** What the disk refuses, per call: a hook that throws, or runs before the real call. */
const disk = vi.hoisted(() => ({
  mkdir: undefined as undefined | ((dir: string) => void),
  copy: undefined as undefined | (() => void),
  rename: undefined as undefined | ((from: string, to: string) => void),
  unlink: undefined as undefined | ((file: string) => void),
  rmdir: undefined as undefined | ((dir: string) => void),
  stat: undefined as undefined | ((s: any) => any),
  read: undefined as undefined | ((file: unknown) => void),
}));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    mkdirSync: (dir: string, options?: any) => {
      disk.mkdir?.(dir);
      return fs.mkdirSync(dir, options);
    },
    readFileSync: (file: any, options?: any) => {
      disk.read?.(file);
      return fs.readFileSync(file, options);
    },
    copyFileSync: (from: string, to: string, flags?: number) => {
      disk.copy?.();
      fs.copyFileSync(from, to, flags);
    },
    renameSync: (from: string, to: string) => {
      disk.rename?.(from, to);
      fs.renameSync(from, to);
    },
    unlinkSync: (file: string) => {
      disk.unlink?.(file);
      fs.unlinkSync(file);
    },
    rmdirSync: (dir: string) => {
      disk.rmdir?.(dir);
      fs.rmdirSync(dir);
    },
    statSync: (file: string, options?: any) => {
      const s = fs.statSync(file, options);
      return disk.stat ? disk.stat(s) : s;
    },
  };
});
// @ts-expect-error copyable JavaScript example outside the TypeScript program
const { preview } = await import("../tools/extend-without-fork/preview.mjs");

beforeEach(() => {
  disk.mkdir = undefined;
  disk.copy = disk.rename = disk.unlink = disk.rmdir = disk.stat = disk.read = undefined;
});

const refuse = (code: string) => () => {
  throw Object.assign(new Error(`${code}: refused by the test`), { code });
};
const OLD = "<svg>an earlier drawing</svg>\n";

function project(dir: string) {
  const file = join(dir, "plot.arch");
  const output = file + ".preview.svg";
  const errors: string[] = [];
  const io = { log: () => {}, error: (s: string) => errors.push(s) };
  const host = () => ({ resolved: "test", version: "test" });
  const drawing = (source: string) => ({ svg: `<svg>${source}</svg>`, diagnostics: [] });
  const run = (compile: (source: string) => unknown = drawing): Promise<number> => preview(file, { host, compile, io });
  writeFileSync(file, "plan A");
  writeFileSync(output, OLD);
  const svg = () => readFileSync(output, "utf8");
  /** What the run left beside the plan and its drawing. */
  const rest = () => readdirSync(dir).filter((f) => f !== "plot.arch" && f !== "plot.arch.preview.svg");
  return { file, output, lock: output + ".lock", errors, run, drawing, svg, rest };
}

it("deletes the previous drawing under the lock when the card cannot replace it", async () => {
  await withTmpDir(async (dir) => {
    const { output, lock, errors, run, rest } = project(dir);
    let held: boolean | undefined;
    disk.rename = refuse("EPERM");
    disk.unlink = (f) => {
      if (f === output) held = existsSync(lock);
    };
    expect(await run()).toBe(1);
    expect(held).toBe(true);
    expect(existsSync(output)).toBe(false);
    expect(errors.at(-1)).toContain("EPERM");
    expect(errors.at(-1)).not.toContain("STILL");
    expect(rest()).toEqual([]);
  });
});

it("says that the previous drawing is still there when it can neither be replaced nor deleted", async () => {
  await withTmpDir(async (dir) => {
    const { output, errors, run, svg, rest } = project(dir);
    disk.rename = refuse("EBUSY");
    disk.unlink = (f) => {
      if (f === output) refuse("EBUSY")();
    };
    expect(await run()).toBe(1);
    expect(svg()).toBe(OLD);
    expect(errors.at(-1)).toContain(`The previous drawing is STILL in ${output}`);
    expect(rest()).toEqual([]);
  });
});

it("says so too when the previous drawing cannot even be read, under the lock or without it", async () => {
  await withTmpDir(async (dir) => {
    const { output, lock, errors, run, svg } = project(dir);
    const sealed = (f: unknown) => {
      if (f === output) refuse("EACCES")();
    };
    disk.rename = refuse("EBUSY");
    disk.unlink = sealed;
    for (const held of [false, true]) {
      if (held) mkdirSync(lock);
      disk.read = sealed;
      expect(await run()).toBe(1);
      disk.read = undefined;
      expect(svg()).toBe(OLD);
      expect(errors.at(-1), `lock held: ${held}`).toContain(`The previous drawing is STILL in ${output}`);
    }
  });
}, 15000);

it("never deletes a card another run put there while this one waited for the lock", async () => {
  await withTmpDir(async (dir) => {
    const { output, lock, errors, run, svg, rest } = project(dir);
    mkdirSync(lock); // another run holds it past the wait
    const waiting = run();
    const card = "<svg>the card of the run that holds the lock</svg>";
    setTimeout(() => writeFileSync(output, card), 200);
    expect(await waiting).toBe(1);
    expect(errors.at(-1)).toContain(lock + " is still there");
    expect(svg()).toBe(card);
    expect(rest()).toEqual(["plot.arch.preview.svg.lock"]);
  });
}, 15000);

it("gives back a card that arrives between looking at the old drawing and taking it away", async () => {
  await withTmpDir(async (dir) => {
    const { output, lock, run, svg, rest } = project(dir);
    mkdirSync(lock);
    const card = "<svg>a card that arrived at the last moment</svg>";
    disk.rename = (from) => {
      if (from === output) writeFileSync(output, card);
    };
    expect(await run()).toBe(1);
    expect(svg()).toBe(card);
    expect(rest()).toEqual(["plot.arch.preview.svg.lock"]);
  });
}, 15000);

it("restores a racing card even if copying it back fails", async () => {
  await withTmpDir(async (dir) => {
    const { output, lock, run, svg, rest } = project(dir);
    mkdirSync(lock);
    const card = "<svg>other claim</svg>";
    disk.rename = (from) => {
      if (from === output) writeFileSync(output, card);
    };
    disk.copy = refuse("EPERM");
    expect(await run()).toBe(1);
    expect(svg()).toBe(card);
    expect(rest()).toEqual(["plot.arch.preview.svg.lock"]);
  });
}, 15000);

it("reports a stuck lock after publication without retracting success", async () => {
  await withTmpDir(async (dir) => {
    const { lock, errors, run, drawing, svg } = project(dir);
    const status = await run((source) => {
      disk.rmdir = refuse("EPERM");
      return drawing(source);
    });
    expect(status).toBe(0);
    expect(svg()).toContain("<svg>plan A</svg>");
    expect(errors.at(-1)).toContain(`${lock} could not be removed (EPERM)`);
    expect(errors.at(-1)).not.toContain("Disregard");
  });
}, 15000);

it("keeps the Windows retry allowance after waiting for another writer", async () => {
  await withTmpDir(async (dir) => {
    const { lock, run, svg, rest } = project(dir);
    let attempts = 0;
    disk.mkdir = (path) => {
      if (path !== lock) return;
      if (++attempts <= 20) refuse("EEXIST")();
      if (attempts <= 40) refuse("EPERM")();
    };
    expect(await run()).toBe(0);
    expect(attempts).toBe(42);
    expect(svg()).toContain("<svg>plan A</svg>");
    expect(rest()).toEqual([]);
  });
}, 15000);

it("stops on a persistent Windows refusal even after the last allowed wait", async () => {
  await withTmpDir(async (dir) => {
    const { lock, run, errors } = project(dir);
    let attempts = 0;
    disk.mkdir = (path) => {
      if (path !== lock) return;
      if (++attempts <= 200) refuse("EEXIST")();
      refuse("EPERM")();
    };
    expect(await run()).toBe(1);
    expect(attempts).toBe(221);
    expect(errors.at(-1)).toContain("EPERM");
  });
}, 15000);

it("retries a transient Windows refusal on claim and publish, and checks the ticket again", async () => {
  await withTmpDir(async (dir) => {
    const { output, errors, run, drawing, svg, rest } = project(dir);
    let attempts = 0;
    disk.rename = () => {
      if (++attempts % 2) refuse("EPERM")();
    };
    expect(await run()).toBe(0);
    expect(attempts).toBe(4);
    expect(svg()).toContain("<svg>plan A</svg>");
    const card = "<svg>newer ticket</svg>";
    const status = await run((source) => {
      disk.rename = () => {
        writeFileSync(output, card);
        refuse("EPERM")();
      };
      return drawing(source);
    });
    expect(status).toBe(1);
    expect(errors.at(-1)).toContain("Superseded");
    expect(svg()).toBe(card);
    expect(rest()).toEqual([]);
  });
}, 15000);

it("keeps a real publication failure after a bounded retry", async () => {
  await withTmpDir(async (dir) => {
    const { errors, run, drawing, svg, rest } = project(dir);
    let attempts = 0;
    const status = await run((source) => {
      disk.rename = () => {
        attempts++;
        refuse("EPERM")();
      };
      return drawing(source);
    });
    expect(status).toBe(1);
    expect(attempts).toBeGreaterThan(1);
    expect(attempts).toBeLessThanOrEqual(21);
    expect(errors.at(-1)).toContain("EPERM");
    expect(svg()).toContain("No current preview");
    expect(rest()).toEqual([]);
  });
}, 15000);

it("a lock met at the publishing step leaves the card, never a drawing", async () => {
  await withTmpDir(async (dir) => {
    const { lock, errors, run, drawing, svg, rest } = project(dir);
    const status = await run((source) => {
      mkdirSync(lock);
      return drawing(source);
    });
    expect(status).toBe(1);
    expect(errors.at(-1)).toContain(lock + " is still there");
    expect(svg()).toContain("No current preview");
    expect(rest()).toEqual(["plot.arch.preview.svg.lock"]);
  });
}, 15000);

it("tries again on a lock the system holds for a moment, and names one it cannot remove", async () => {
  await withTmpDir(async (dir) => {
    const { lock, errors, run, svg } = project(dir);
    let times = 0;
    disk.rmdir = () => {
      if (times++ < 3) refuse("EBUSY")();
    };
    expect(await run()).toBe(0);
    expect(svg()).toContain("<svg>plan A</svg>");
    disk.rmdir = refuse("EPERM");
    expect(await run()).toBe(1);
    expect(errors.at(-1)).toContain(`${lock} could not be removed (EPERM)`);
    expect(svg()).toContain("No current preview");
    expect(existsSync(lock)).toBe(true);
  });
}, 15000);

it("sees a save of the same length that a coarse clock hides", async () => {
  await withTmpDir(async (dir) => {
    const { file, errors, run, drawing, svg } = project(dir);
    // A FAT drive: times in steps of 2 seconds, so two quick saves look the same.
    disk.stat = (s) => Object.assign(Object.create(Object.getPrototypeOf(s)), s, { mtimeNs: 0n, ctimeNs: 0n });
    const status = await run((source) => {
      writeFileSync(file, "plan B");
      return drawing(source);
    });
    expect(status).toBe(1);
    expect(errors.at(-1)).toContain("Superseded or input changed");
    expect(svg()).toContain("No current preview");
    expect(await run()).toBe(0);
    expect(svg()).toContain("<svg>plan B</svg>");
  });
});

it("removes the temporary file of a killed run, and no other file", async () => {
  await withTmpDir(async (dir) => {
    const { output, run, rest } = project(dir);
    writeFileSync(`${output}.${randomUUID()}.tmp`, "half a drawing");
    const mine = ["plot.arch.preview.svg.notes.tmp", "other.preview.svg.tmp", `other.arch.${randomUUID()}.tmp`].sort();
    for (const f of mine) writeFileSync(join(dir, f), "keep");
    expect(await run()).toBe(0);
    expect(rest().sort()).toEqual(mine);
  });
});

it("across processes the last run to claim the path is the one whose drawing stands", async () => {
  await withTmpDir(async (dir) => {
    const { file, svg, rest } = project(dir);
    const pkg = join(dir, "node_modules/@chanmeng666/archlang");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ version: "1.0.0", exports: "./index.mjs" }));
    writeFileSync(join(pkg, "index.mjs"), "export const formatDiagnostic = String;");
    writeFileSync(
      join(dir, "survey_marker.mjs"),
      "export const compileWithMarkers = (s) => ({ svg: '<svg>' + s + '</svg>', diagnostics: [] });",
    );
    copyFileSync("tools/extend-without-fork/preview.mjs", join(dir, "preview.mjs"));
    const once = () =>
      new Promise<{ code: number | null; out: string; err: string }>((done) => {
        const p = spawn(process.execPath, ["preview.mjs", file], { cwd: dir, timeout: 20_000 });
        let out = "";
        let err = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (err += d));
        p.on("close", (code) => done({ code, out, err }));
      });
    const runs = await Promise.all([once(), once(), once(), once()]);
    const id = /<!-- run (\S+) sha256/.exec(svg())?.[1];
    expect(id, runs.map((r) => r.err).join("\n")).toBeDefined();
    const winner = runs.find((r) => r.out.includes(`${id} wrote `));
    expect(winner?.code).toBe(0);
    for (const r of runs.filter((x) => x.code !== 0)) expect(r.err).toContain("Superseded");
    expect(rest().filter((f) => /\.(tmp|lock|aside)$/.test(f))).toEqual([]);
  });
}, 30000);

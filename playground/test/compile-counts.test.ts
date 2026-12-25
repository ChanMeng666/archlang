/**
 * How much one render compiles and describes (compile-worker.ts): one `compile()` and one `describe()` a
 * request, whether the facts come with the drawing or follow it, and one compile more under Paths,
 * whose drawing is another. The facts that follow a drawing never draw it again.
 */
import { afterEach, expect, it, vi } from "vitest";
import type { CompileRequest } from "../src/compile-worker.js";

const count = vi.hoisted(() => ({ compile: 0, describe: 0, walks: 0 }));
vi.mock("../src/compiler.js", async (original) => {
  const real = await original<typeof import("../src/compiler.js")>();
  const compile: typeof real.compile = (...args) => {
    count.compile++;
    return real.compile(...args);
  };
  return { ...real, compile };
});

afterEach(() => Object.assign(count, { compile: 0, describe: 0, walks: 0 }));

const SRC = `plan "P" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=main at (0,0) size 6000x4000 label "Main"\n  door at (3000,4000) width 900 wall exterior hinge left swing in\n}`;
const req = (over: Partial<CompileRequest> = {}): CompileRequest => ({
  seq: 1,
  source: SRC,
  theme: "",
  accessible: false,
  paths: false,
  lintProfile: null,
  ...over,
});

it("one compile and one describe a request, before the facts are in and after", async () => {
  const { loadDescribe, runCompileJob, runFactsJob } = await import("../src/compile-worker.js");
  // Before: the drawing alone, and the facts owed for it alone.
  expect(runCompileJob(req({ paths: true })).whole).toBeNull();
  expect(count).toEqual({ compile: 1, describe: 0, walks: 0 });

  // What the door publishes, counted, where the job reads it.
  const { DESCRIBE_KEY, DESCRIBE_URL } = await import("../src/describe-core.js");
  const published = globalThis as Record<string, unknown>;
  const real = published[DESCRIBE_KEY] as Record<"describe" | "compileWithWalks", (...a: unknown[]) => unknown>;
  const counted =
    (name: "describe" | "walks", fn: (...a: unknown[]) => unknown) =>
    (...a: unknown[]) => {
      count[name]++;
      return fn(...a);
    };
  Object.defineProperty(globalThis, DESCRIBE_KEY, {
    configurable: true,
    set() {},
    get: () => ({
      describe: counted("describe", real.describe),
      compileWithWalks: counted("walks", real.compileWithWalks),
    }),
  });
  await loadDescribe(DESCRIBE_URL);
  Object.assign(count, { compile: 0, describe: 0, walks: 0 });

  const later = runFactsJob(req({ paths: true }), true);
  expect(later.paths?.svg).toContain("<svg");
  expect(count).toEqual({ compile: 0, describe: 1, walks: 1 });
  runFactsJob(req({ paths: true }), false); // a plan that does not compile has no walks to draw
  expect(count).toEqual({ compile: 0, describe: 2, walks: 1 });

  Object.assign(count, { compile: 0, describe: 0, walks: 0 });
  expect(runCompileJob(req()).whole).toEqual(later.whole);
  expect(count).toEqual({ compile: 1, describe: 1, walks: 0 });
  runCompileJob(req({ paths: true }));
  expect(count).toEqual({ compile: 2, describe: 2, walks: 1 });
});

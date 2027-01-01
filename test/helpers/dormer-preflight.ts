/** Observe actual clause entry, including parser recovery that returns
 * no roof. Check the generated plans as well as each suite's literal ones. */
import { afterAll, beforeAll, expect, vi } from "vitest";
import * as dormers from "../../src/elements/roof-dormers.js";
import * as parser from "../../src/parser.js";
import { needsOpenings } from "../../playground/src/opening-preflight.js";

/** A test or a suite, as far as {@link checkSeen} reads it. */
interface Ran {
  mode?: string;
  tasks?: readonly Ran[];
}
const whole = (task: Ran): boolean => task.mode !== "skip" && (task.tasks ?? []).every(whole);

/** Every source whose dormer was read is one the preflight loads the reader for. A whole run must have read one.
 * A run of picked tests (`-t`, `.only`), which leaves the others out as skipped, may hold no dormer. */
export function checkSeen(sources: ReadonlySet<string>, suite: Ran): void {
  if (whole(suite)) expect(sources.size).toBeGreaterThan(0);
  for (const source of sources) {
    expect(needsOpenings(source), source).toBe(true);
    expect(needsOpenings("import", { lib: source }), source).toBe(true);
  }
}

/** Returns the sources whose dormer was read so far. */
export function checkDormerPreflight(): ReadonlySet<string> {
  const sources = new Set<string>();
  beforeAll(() => {
    const reader = vi.spyOn(dormers, "readDormers");
    const observe =
      (parse: typeof parser.parse): typeof parser.parse =>
      (source, registry) => {
        const before = reader.mock.calls.length;
        const result = parse(source, registry);
        if (reader.mock.calls.length > before) sources.add(source);
        return result;
      };
    const { parse, parseUnmemoised } = parser;
    const cached = vi.spyOn(parser, "parse").mockImplementation(observe(parse));
    const fresh = vi.spyOn(parser, "parseUnmemoised").mockImplementation(observe(parseUnmemoised));
    return () => {
      cached.mockRestore();
      fresh.mockRestore();
      reader.mockRestore();
    };
  });
  afterAll((suite) => checkSeen(sources, suite));
  return sources;
}

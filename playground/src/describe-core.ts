/**
 * `describe()` and `describeLevel`, behind a door of their own (card RM9.285): the page (main.ts), the
 * header actions, the compile job (compile-worker.ts) and the 3D preview read them, and the
 * embed page, which draws and never describes, loads none of their code. Named re-exports, as
 * `compiler.ts`'s are and for its reason. Add a name here and to `src/describe-path.ts` together
 * (playground/test/core-files.test.ts).
 *
 * No first drawing waits for this chunk. The page imports it dynamically once a plan is drawn, and the
 * compile job imports it by its own URL, `DESCRIBE_URL`, as it does lint-core.ts and for the reasons
 * given there: it reads the functions from `globalThis[DESCRIBE_KEY]`, which this module sets when it runs, since the
 * bundler renames a shared chunk's exports. compile-worker.ts spells the same key.
 *
 * `compileWithWalks` is `compiler.ts`'s `compile` with the `circulation` overlay, for the Paths layer: its
 * drawer reads the walks `describe()` measures, so it is in this chunk and not on the embed page's path.
 *
 * `captions` give the accessible preview its spoken `<desc>` and the units of its automatic dimensions.
 *
 * Its `describe` is the core's `describeWithoutClearHeights`: `describe()` without the readers of the
 * opt-in `symmetry`, `depends`, `clearances`, `stairs`, `headroom`, `woflv`, `walls`, `provenance` and `egress` facts and net floor rings, which no page asks for (its option
 * type refuses them). Read from the build entry itself (`archlang/describe-path`, vite.config.js),
 * since `dist/index.js` does not export it.
 */
import type { SceneSummary } from "archlang";
import { compileWithWalks, describeWithoutClearHeights, playgroundCaptions } from "archlang/describe-path";
import { buildLlmPrompt } from "./llm-prompt-text.js";

export {
  closedGroundNote,
  compileWithWalks,
  describeLevel,
  describeWithoutClearHeights as describe,
} from "archlang/describe-path";

/** What writes an accessible drawing's caption, for `compiler.ts`'s `compile`. */
export const captions = playgroundCaptions();

/** The paste-ready prompt, which prints `describe()`'s facts (llm-prompt-text.ts), for the header actions. */
export const llmPromptText = buildLlmPrompt;

/** The storey on screen, once both the facts and the Paths overlay arrive. Even a lone room
 * can have an entrance walk without any room-to-room routes. A stair can be the way in upstairs. */
export function emptyPathsReason(summary: SceneSummary | null): string | undefined {
  if (!summary || summary.circulation?.rooms.length) return;
  const { rooms, circulation, access } = summary;
  if (!rooms.length) return "This storey has no rooms to reach.";
  if (access.open_runs_omitted) return "Too many demolished walls to check the connections.";
  if (!circulation && !access.hasEntrance)
    return "Paths found no entrance or reachable stair, lift or escalator on this storey.";
  if (circulation?.blocked?.length) return "No clear way in. Check for furniture or columns blocking the path.";
  // Several rooms may fail for different reasons. Give one concrete cause without listing rooms.
  switch (circulation?.unmeasured?.[0]?.reason) {
    case "below_grid_resolution":
      return "Paths could not measure a walk. A room is too small for the walking grid.";
    case "no_threshold":
      return "No clear way in. Check for obstructions at doorways and stair landings.";
    case "no_door_route":
      return "No walk found. A room has no door connection to a way in.";
    case "by_shaft_only":
      return "Paths starts at the outside doors here. A room is reachable only by stair, lift or escalator.";
    default:
      return "No continuous walk from a way in to a room. Check connections and clearances.";
  }
}

/** Where this module publishes what the compile job runs, for a module that loads it by URL. */
export const DESCRIBE_KEY = "__archlangDescribe";
(globalThis as Record<string, unknown>)[DESCRIBE_KEY] = {
  captions,
  compileWithWalks,
  describe: describeWithoutClearHeights,
};

/** This module's own URL: the compile job imports `describe` from it. */
export const DESCRIBE_URL = import.meta.url;

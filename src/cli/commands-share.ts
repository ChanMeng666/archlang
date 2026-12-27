/**
 * `link` — print a URL that opens the plan in the hosted playground, so an agent can hand a
 * person a rendered plan with nothing to install. The plan travels in the URL fragment; the
 * minting and the `--json` shape are `linkResult` (`link.ts`), shared with the MCP `link` tool.
 */

import { compile, diagnosticToJson, inputTooLarge, makeVirtualWorld, type World } from "../index.js";
import { type Args, baseDirOf, type CliIo, EXIT, emitJson, makeNodeWorld, withSource } from "./io.js";
import { linkResult, PLAYGROUND_LIB_DIR, playgroundLibs } from "./link.js";
import { SHARE_INFLATE_CAP_BYTES } from "./share-codec.web.mjs";

/** `\r\n` and `\r` as `\n`: a module checked out with other line ends is the same module. */
const lf = (s: string): string => s.replace(/\r\n?/g, "\n");

/**
 * A plan that does not compile still gets its link (the playground shows the diagnostics, which
 * is useful to whoever opens it), but the caller hears about it: `ok:false` with an `errors`
 * count in `--json`, one warning line on stderr, and exit 0 because the link was minted. Compiled
 * as the playground compiles it: with a World over the library modules it bundles and nothing
 * else (`playgroundLibs`, card SR8.2), so a plan that imports one of them (`kit-of-parts`) links
 * clean, and one that leans on any other `import` warns here exactly when it would fail there.
 * A link carries the plan's own text alone, so an imported module the playground serves from its
 * bundle but that differs from the file beside the plan is named on stderr too: the link draws
 * the bundled one.
 */
export function cmdLink(args: Args, io: CliIo): number {
  return withSource(io, args, (source, input) => {
    const over = inputTooLarge(source, SHARE_INFLATE_CAP_BYTES, "share link source");
    if (over) {
      const error = `${over.message} bytes. Shorten the source before sharing it.`;
      if (args.json) emitJson(io, { ok: false, error, diagnostics: [diagnosticToJson(source, over)] }, "arguments");
      else io.stderr.write(`error: ${error}\n`);
      return EXIT.USER;
    }
    const libs = playgroundLibs();
    // An install without the library (a trimmed package) cannot say what the playground resolves.
    if (libs === null && !args.quiet)
      io.stderr.write(
        `warning: this install has no ${PLAYGROUND_LIB_DIR}/, so the link's imports are checked against nothing\n`,
      );
    const bundled = makeVirtualWorld(libs ?? {});
    const served = new Set<string>();
    const world: World = {
      read: (path) => {
        const text = bundled.read(path);
        if (text !== null) served.add(path);
        return text;
      },
    };
    const { diagnostics } = compile(source, { noCache: true, world });
    const result = linkResult(source, diagnostics);
    const name = input === "-" ? "stdin" : input;
    if (!result.ok && !args.quiet) {
      const first = diagnosticToJson(source, diagnostics.find((d) => d.severity === "error")!);
      const where = first.line === undefined ? "" : ` at ${first.line}:${first.col}`;
      const count = `${result.errors} error${result.errors === 1 ? "" : "s"}`;
      io.stderr.write(
        `warning: ${name} does not compile (${count}, first ${first.code ?? "uncoded"}${where}); the link opens it with the diagnostics\n`,
      );
    }
    if (served.size > 0 && !args.quiet) {
      const local = makeNodeWorld(baseDirOf(io, input));
      for (const path of [...served].sort()) {
        const own = local.read(path);
        if (own !== null && lf(own) !== lf(bundled.read(path)!))
          io.stderr.write(
            `warning: ${name} imports "${path}", which the link opens with the playground's own copy, not this one\n`,
          );
      }
    }
    if (args.json) emitJson(io, result, "verdict");
    else io.stdout.write(`${result.playground}\n`);
    return EXIT.OK;
  });
}

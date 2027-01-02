import { createHash } from "node:crypto";
import type { Plugin } from "vitepress";
import type { compile, describe } from "@chanmeng666/archlang";
import { factsText } from "./theme/facts-text.js";
import { livePage } from "./theme/live-level.js";

/** The built core, passed in so a test can use the source. */
export interface Core {
  compile: typeof compile;
  describe: typeof describe;
}

/** Hashed by content and served under /assets/, like the bundle's own files. */
const PREFIX = "assets/fence.";

/**
 * Draws each live fence when the site is built (RM9.1048). The page then shows every drawing before
 * any script runs, and the widget compiles a plan only as the reader comes near it.
 */
export function fenceDrawings(core: Core) {
  const files = new Map<string, string>();

  /** The attributes `<ArchLive>` shows its drawing from; none when there is nothing to show. */
  function attributes(b64: string, level: string | undefined): string {
    // The widget compiles the same trimmed text.
    const source = Buffer.from(b64, "base64").toString("utf8").trim();
    const result = core.compile(source, { noCache: true });
    const page = livePage(result, result.pages, level);
    // A plan that does not compile keeps the widget that says why.
    if (result.errors.length || !page) return "";
    const summary = core.describe(source);
    const totals = livePage(summary, summary.levels, level)?.totals;
    const box = /\bviewBox="\S+ \S+ (\S+) (\S+)"/.exec(page.svg);
    if (!totals || !box) return "";
    const name = `${PREFIX}${createHash("sha256").update(page.svg).digest("hex").slice(0, 16)}.svg`;
    files.set(name, page.svg);
    // The exact ratio holds the drawing's place until the lazy image loads.
    return ` drawing="/${name}" ratio="auto ${box[1]} / ${box[2]}" facts="${factsText(totals)}"`;
  }

  /** Adds its drawing to every live fence of a rendered page. */
  function withDrawings(html: string): string {
    return html.replace(
      /^<ArchLive b64="([^"]+)"(?: level="([^"]*)")?(?=>)/gm,
      (tag, b64: string, level?: string) => tag + attributes(b64, level),
    );
  }

  const plugin: Plugin = {
    name: "archlang-fence-drawings",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const svg = files.get((req.url ?? "").slice(1).split("?")[0]!);
        if (svg === undefined) return next();
        res.setHeader("Content-Type", "image/svg+xml");
        res.end(svg);
      });
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: "asset", fileName, source });
    },
  };

  return { withDrawings, plugin, files: files as ReadonlyMap<string, string> };
}

/**
 * Nothing on the stage is blurred (card SR6.17). The drawing is laid out at up to 8,192 px a side
 * (`STAGE_MAX_SIDE`, stage-size.js) inside `.pz-stage`, a `will-change: transform` layer that
 * pan/zoom scales down to fit, so a browser paints whatever the CSS puts there at that laid-out
 * size. WebKit painted the sheet's old `box-shadow: 0 3px 12px` there in frames of 2.1 to 6.2 s on CI
 * (three paints when a shared plan opens and the editor enters; without the shadow none over 1.3 s),
 * which ran `editing.spec.ts`'s worker-lint e2e past its 30 s timeout. A `box-shadow`, `filter` or
 * `backdrop-filter` on the stage, its svg, or anything in it, puts that cost back.
 *
 * Every rule of every playground stylesheet whose selector names `.pz-stage` is read; the rule for
 * the stage's svg must be among them, so a renamed selector cannot leave this test checking nothing.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STYLES = new URL("../src/styles/", import.meta.url);
const BLURS = /^(box-shadow|filter|backdrop-filter|-webkit-backdrop-filter)$/;

/** A stylesheet without its comments (sliced with `indexOf`, no regex over the file). */
function uncomment(css: string): string {
  let out = "";
  let at = 0;
  for (let open = css.indexOf("/*"); open !== -1; open = css.indexOf("/*", at)) {
    out += css.slice(at, open);
    const close = css.indexOf("*/", open + 2);
    at = close === -1 ? css.length : close + 2;
  }
  return out + css.slice(at);
}

/**
 * Every innermost `selector { declarations }` rule of a stylesheet: each text up to a `}` holds one
 * rule's declarations after its last `{`, and the rule's selector between that `{` and the `{` or
 * `}` before it (an `@media` block's own `{`, for a rule inside one).
 */
function rules(css: string): { selector: string; decls: [string, string][] }[] {
  const out: { selector: string; decls: [string, string][] }[] = [];
  for (const chunk of uncomment(css).split("}")) {
    const open = chunk.lastIndexOf("{");
    if (open === -1) continue;
    const selector = chunk.slice(chunk.lastIndexOf("{", open - 1) + 1, open);
    const decls = chunk
      .slice(open + 1)
      .split(";")
      .map((d) => d.split(":"))
      .filter((p) => p.length > 1)
      .map(([k, ...v]) => [k!.trim(), v.join(":").trim()] as [string, string]);
    out.push({ selector: selector.trim().split(/\s+/).join(" "), decls });
  }
  return out;
}

const stageRules = readdirSync(STYLES)
  .filter((f) => f.endsWith(".css"))
  .flatMap((f) =>
    rules(readFileSync(new URL(f, STYLES), "utf8"))
      .filter((r) => r.selector.includes(".pz-stage"))
      .map((r) => ({ ...r, file: f })),
  );

describe("the stage paints nothing blurred (SR6.17)", () => {
  it("reads the rule that styles the stage's svg", () => {
    expect(stageRules.map((r) => r.selector)).toContain(".pz-stage svg");
  });

  it("puts no box-shadow, filter or backdrop-filter on the stage or anything in it", () => {
    const blurred = stageRules.flatMap((r) =>
      r.decls
        .filter(([k, v]) => BLURS.test(k) && v !== "none")
        .map(([k, v]) => `${r.file}: ${r.selector} { ${k}: ${v} }`),
    );
    expect(blurred).toEqual([]);
  });
});

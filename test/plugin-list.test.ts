/**
 * RM9.1004 — what stands in the `plugins` option and is no element definition is said, by its place in the
 * array and by what it lacks. It is never thrown on, nothing of it is called, and a getter is read once.
 */
import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import {
  BUILTIN_REGISTRY,
  compile,
  type Diagnostic,
  describe,
  diffPlans,
  type ElementDef,
  finish,
  formatDiagnostic,
  impact,
  lint,
  planToJson,
  registerElement,
  reroll,
  type ResolveCtx,
  resolvePlan,
} from "../src/index.js";
import { importSource } from "./helpers/tmp.js";

const PLAN = `plan "P" {
  room id=a at (0,0) size 4000x3000
  column id=c at (1000,1000) size 300x300
}
`;
const column = BUILTIN_REGISTRY.byKind.get("column")!;
type Loose = Record<string, any>;
const loose = (v: unknown) => v as ElementDef[];
const SHAPE = "`kind`, `keyword`, `parse`, `idPrefix`, `resolve`, `bounds`, `render`";
const at = (i: number, what: string) => `\`plugins[${i}]\` is not an element definition: ${what}`;
const boom = (): never => {
  throw new Error("no such part");
};
const revoked = (() => {
  const r = Proxy.revocable({}, {});
  r.revoke();
  return r.proxy;
})();

const WRONG: [string, unknown, string[]][] = [
  [
    "a package object",
    [{ name: "x", elements: [column] }],
    [at(0, `it has no ${SHAPE}. It holds \`name\`, \`elements\`.`)],
  ],
  ["a string", ["column"], [at(0, "it is a string.")]],
  ["null and undefined", [null, undefined], [at(0, "it is `null`."), at(1, "it is `undefined`.")]],
  ["a number", [0], [at(0, "it is a number.")]],
  ["an array in the array", [[column]], [at(0, "it is an array.")]],
  ["a hole", Object.assign(new Array(2), { 1: column }), [at(0, "it is `undefined`.")]],
  ["no parse", [{ ...column, parse: undefined }], [at(0, "it has no `parse`.")]],
  ["bounds of the wrong type", [{ ...column, bounds: [] }], [at(0, "its `bounds` is an array, not a function.")]],
  [
    "an optional part of the wrong type",
    [{ ...column, reads: 3 }],
    [at(0, "its `reads` is a number, not a function.")],
  ],
  ["an empty keyword", [{ ...column, keyword: "" }], [at(0, "its `keyword` is empty.")]],
  ["a kind that is no string", [{ ...column, kind: 7 }], [at(0, "its `kind` is a number, not a string.")]],
  ["the second of three", [column, {}, column], [at(1, `it has no ${SHAPE}.`)]],
  [
    "a getter that throws",
    [
      {
        ...column,
        get kind() {
          return boom();
        },
      },
    ],
    [at(0, "reading its `kind` threw: no such part.")],
  ],
  ["a revoked proxy", [revoked], [at(0, "it cannot be read.")]],
  ["no array", { name: "x" }, ["The option `plugins` must be an array of element definitions, not an object."]],
  [
    "a definition and no array",
    column,
    ["The option `plugins` must be an array of element definitions, not an object."],
  ],
  ["text and no array", "abc", ["The option `plugins` must be an array of element definitions, not a string."]],
  ["zero", 0, ["The option `plugins` must be an array of element definitions, not a number."]],
];

group("a wrong `plugins`", () => {
  const said = (ds: readonly Diagnostic[]) => ds.filter((d) => d.code === "E_PLUGIN_SHAPE").map((d) => d.message);

  it.each(WRONG)("%s: every entry point says the same, and nothing is drawn", (_, value, messages) => {
    const plugins = loose(value);
    for (const noCache of [true, false]) {
      const out = compile(PLAN, { plugins, noCache });
      expect(said(out.diagnostics)).toEqual(messages);
      expect(out.diagnostics[0]).toMatchObject({ severity: "error", span: { start: 0, end: 0 } });
      expect(out.errors[0]).toMatchObject({ message: messages[0], line: 1, col: 1 });
      expect([out.svg, out.scene]).toEqual(["", undefined]);
    }
    const r = resolvePlan(PLAN, { plugins });
    expect([said(r.diagnostics), r.ir]).toEqual([messages, null]);
    const d = describe(PLAN, { plugins });
    expect([said(d.diagnostics), d.ok]).toEqual([messages, false]);
    expect(said(lint(PLAN, { plugins }))).toEqual(messages);
    expect(said(planToJson(PLAN, { plugins }).diagnostics)).toEqual(messages);
    // The source's own view of it prints, and the card does.
    expect(formatDiagnostic(PLAN, out(plugins))).toContain("E_PLUGIN_SHAPE");
    expect(compile(PLAN, { plugins, onError: "svg" }).svg).toContain("E_PLUGIN_SHAPE");
  });
  const out = (plugins: ElementDef[]) => compile(PLAN, { plugins }).diagnostics[0]!;

  it.each(WRONG)("%s: what reads two plans, or proves an edit, does not throw", (_, value) => {
    const plugins = loose(value);
    expect(impact(PLAN, PLAN, { plugins }).ok).toBe(false);
    expect(diffPlans(PLAN, PLAN, { plugins })).toBeDefined();
    expect(reroll(PLAN, { plugins })).toEqual([]);
    expect(finish(PLAN, { plugins }).source).toBe(PLAN);
  });

  it("is told apart from another wrong value under the memo, and a plan without plugins is not touched", () => {
    const plain = compile(PLAN);
    const messages = [["x"], [null], [undefined], [1]].map(
      (p) => compile(PLAN, { plugins: loose(p) }).diagnostics[0]!.message,
    );
    expect(new Set(messages).size).toBe(4);
    for (const none of [undefined, null, []]) {
      const now = compile(PLAN, { plugins: none as never, noCache: true });
      expect([now.svg, now.diagnostics]).toEqual([plain.svg, plain.diagnostics]);
    }
    expect(said(resolvePlan(PLAN).diagnostics)).toEqual([]);
  });

  it("stops at ten, and says the rest was not checked", () => {
    const many = Array.from({ length: 5000 }, () => ({}));
    const ds = compile(PLAN, { plugins: loose(many), noCache: true }).diagnostics;
    expect(ds).toHaveLength(10);
    expect(ds.filter((d) => d.message.endsWith("Later entries were not checked."))).toEqual([ds[9]]);
    expect(said(compile(PLAN, { plugins: loose(many.slice(0, 10)) }).diagnostics)[9]).not.toContain("Later");
  });

  it("prints long and hostile names cut, on one line", () => {
    const kit = { ["x".repeat(100_000)]: 1, "a\nb": 2, c: 3, d: 4, e: 5 };
    const [d] = compile(PLAN, { plugins: loose([kit]), noCache: true }).diagnostics;
    expect(d!.message.length).toBeLessThan(1000);
    expect(d!.message).not.toContain("\n");
    expect(d!.message).not.toContain("`e`");
  });

  it("its hint works: the spread it asks for compiles", () => {
    const nested = [[column]];
    expect(compile(PLAN, { plugins: loose(nested) }).diagnostics[0]!.hints).toEqual([
      "Spread the inner array: `plugins: [...defs]`.",
    ]);
    expect(compile(PLAN, { plugins: [...nested[0]!] }).svg).toBe(compile(PLAN).svg);
  });

  it("asks what `registerElement` asks", () => {
    for (const k of Object.keys(column) as (keyof ElementDef)[])
      for (const v of [undefined, 5]) {
        const def = { ...column, [k]: v } as ElementDef;
        let throws = false;
        try {
          registerElement(def);
        } catch {
          throws = true;
        }
        const refused = said(
          compile(PLAN.replace(/ {2}column.*\n/, ""), { plugins: [def], noCache: true }).diagnostics,
        );
        // `registerElement` takes any kind or keyword that is not empty; the type says string.
        expect(refused.length > 0, `${k} = ${v}`).toBe(throws || ((k === "kind" || k === "keyword") && v === 5));
      }
  });
});

group("what the check does to a definition", () => {
  it("calls nothing in a refused one", () => {
    const called: string[] = [];
    const spy = (k: string) => () => void called.push(k);
    const def = Object.fromEntries(
      ["parse", "idPrefix", "resolve", "bounds", "toString", "toJSON"].map((k) => [k, spy(k)]),
    );
    compile(PLAN, { plugins: loose([{ ...def, kind: "column", keyword: "column" }]), noCache: true });
    expect(called).toEqual([]);
  });

  it("reads each getter of a good one once, and uses what it read", () => {
    const reads: Record<string, number> = {};
    const def = {} as Loose;
    for (const k of ["kind", "keyword", "parse", "idPrefix", "resolve", "bounds", "render", "transform", "reads"])
      Object.defineProperty(def, k, {
        enumerable: true,
        get() {
          reads[k] = (reads[k] ?? 0) + 1;
          return reads[k] > 1 ? undefined : (column as unknown as Loose)[k];
        },
      });
    const out = compile(PLAN, { plugins: loose([def]), noCache: true });
    expect(out.diagnostics).toEqual(compile(PLAN).diagnostics);
    expect(out.svg).toBe(compile(PLAN).svg);
    expect(Object.values(reads)).toEqual(Array(9).fill(1));
  });

  it("takes a class instance, a proxy and a definition with private state, as before", () => {
    class Post {
      #size = 300;
      kind = "column";
      keyword = "column";
      get parse() {
        return column.parse;
      }
      idPrefix = column.idPrefix;
      resolve(n: any, ctx: ResolveCtx) {
        const r = column.resolve(n, ctx) as unknown as Loose;
        return { ...r, size: { w: this.#size, h: this.#size } } as never;
      }
      bounds = column.bounds;
      render = column.render;
    }
    const opaque = new Proxy({}, { get: (_, k) => (column as unknown as Loose)[k as string] });
    for (const def of [new Post(), opaque, new Proxy({ ...column }, {})]) {
      const out = compile(PLAN, { plugins: loose([def]), noCache: true });
      expect(out.diagnostics).toEqual(compile(PLAN).diagnostics);
      expect(out.svg).toBe(compile(PLAN).svg);
    }
  });
});

/** The second half of the card: a context a plugin built from what `ResolveCtx` declares measures a jamb. */
group("`from … to jamb` in a plugin's own context", () => {
  const DECLARED = [
    "grid",
    "snap",
    "snapPt",
    "evaluate",
    "evalStr",
    "evalPt",
    "id",
    "storeyHeight",
    "walls",
    "rooms",
  ].concat(["hostSegment", "isOnWall", "sameFile", "diag", "rootDiag", "datums", "north", "diagWithOpenings"]);
  const wrap = (kind: string, change: (own: Loose) => Loose = (own) => own, seen: string[] = []): ElementDef => {
    const def = BUILTIN_REGISTRY.byKind.get(kind)!;
    return {
      ...def,
      resolve(node, ctx) {
        seen.push(ctx.id);
        const from = ctx as unknown as Loose;
        return def.resolve(
          node,
          change(Object.fromEntries(DECLARED.map((k) => [k, from[k]]))) as unknown as ResolveCtx,
        );
      },
    };
  };
  const WALL = "wall id=w exterior thickness 200 { (0,0) (6000,0) }";
  const ONE = (kind: string, pos = "300 from start to jamb") => `${kind} id=x on w at ${pos} width 900`;
  const plan = (...lines: string[]) => `plan "P" {\n  ${lines.join("\n  ")}\n}\n`;
  const CASES: [string, (kind: string) => string][] = [
    ["from an end", (k) => plan(WALL, ONE(k))],
    [
      "from another opening",
      (k) => plan(WALL, `${k} id=y on w at 300 from start to jamb width 900`, ONE(k, "400 from y.end to jamb")),
    ],
    [
      "on two storeys",
      (k) => plan(`level 1 { ${WALL}\n ${ONE(k)} }`, `level 2 { ${WALL}\n ${ONE(k, "500 from end to jamb")} }`),
    ],
    [
      "in a turned component",
      (k) => plan(`component c() { ${WALL}\n ${ONE(k)} }`, "place c() as u at (0,0) rotate 90 mirror x"),
    ],
  ];

  it.each(["door", "window", "opening"].flatMap((k) => CASES.map(([how, src]) => [k, how, src(k)] as const)))(
    "a %s %s stands where compile() puts it",
    (kind, _, source) => {
      const plain = compile(source, { noCache: true });
      expect(plain.errors).toEqual([]);
      const seen: string[] = [];
      const replaced = (own: Loose) => ({
        ...own,
        diag: (d: Diagnostic) => own.diag(d),
        evaluate: (e: unknown) => own.evaluate(e),
      });
      for (const def of [wrap(kind, undefined, seen), wrap(kind, replaced)]) {
        const wrapped = compile(source, { plugins: [def], noCache: true });
        expect(wrapped.diagnostics).toEqual(plain.diagnostics);
        expect(wrapped.svg).toBe(plain.svg);
      }
      expect(seen.length).toBeGreaterThan(0);
    },
  );

  it("a context with none of the compiler's functions still says what it cannot do", () => {
    const none = (own: Loose) =>
      Object.fromEntries(
        Object.entries(own).map(([k, v]) => [k, typeof v === "function" ? (...a: unknown[]) => v(...a) : v]),
      );
    const out = compile(plan(WALL, ONE("door")), { plugins: [wrap("door", none)], noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_OPENING_DATUM"]);
  });
});

it("the reference's example prints what it says", async () => {
  const page = readFileSync("docs/language-reference.md", "utf8").replaceAll("\r\n", "\n");
  const part = page.slice(page.indexOf("<!-- plugin-entry:start -->"), page.indexOf("<!-- plugin-entry:end -->"));
  const block = (open: string) => {
    const from = part.indexOf(open) + open.length;
    return part.slice(from, part.indexOf("\n```", from));
  };
  const code = block("```js\n");
  const IMPORT = 'import { BUILTIN_REGISTRY, compile } from "@chanmeng666/archlang";\n';
  expect(code.startsWith(IMPORT)).toBe(true);
  const printed: string[] = [];
  const { default: run } = await importSource<{ default: (...given: unknown[]) => void }>(
    `export default (BUILTIN_REGISTRY, compile, console) => {\n${code.slice(IMPORT.length)}\n};`,
  );
  run(BUILTIN_REGISTRY, compile, { log: (s: string) => printed.push(s) });
  expect(printed.join("\n")).toBe(block("```text\n"));
});

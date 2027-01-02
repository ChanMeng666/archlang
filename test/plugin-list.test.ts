/**
 * RM9.1004 — what stands in the `plugins` option and is no element definition is said, by its place in the
 * array and by what it lacks, once the plan needs it. A plan that never did is drawn as it always was, byte
 * for byte. Nothing is thrown, and a getter is read once.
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
  reroll,
  type ResolveCtx,
  resolvePlan,
  toDxf,
} from "../src/index.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { importSource } from "./helpers/tmp.js";

const PLAN = `plan "P" {
  room id=a at (0,0) size 4000x3000
  column id=c at (1000,1000) size 300x300
}
`;
const column = BUILTIN_REGISTRY.byKind.get("column")!;
type Loose = Record<string, any>;
const loose = (v: unknown) => v as ElementDef[];
/** {@link PLAN}, and a word that no built-in defines. */
const USED = PLAN.replace("\n}", "\n  post (2000,1000)\n}");
/** A plugin of its own word whose element resolves to a built-in column. */
const post = {
  ...column,
  kind: "post",
  keyword: "post",
  parse(ctx: any) {
    ctx.eatKeyword("post");
    const size = { w: { t: "num", value: 300 }, h: { t: "num", value: 300 } };
    return { kind: "post", id: "", line: 0, node: { kind: "column", id: "", line: 0, at: ctx.parsePoint(), size } };
  },
  idPrefix: () => "post",
  resolve: (n: any, ctx: ResolveCtx) => column.resolve(n.node, ctx),
} as unknown as ElementDef;
/** The same, its element of its own kind: the core draws it with the definition's own parts. */
const own = {
  ...post,
  resolve: (n: any, ctx: ResolveCtx) => ({ ...post.resolve(n, ctx), kind: "post" }),
} as unknown as ElementDef;
const without = (def: ElementDef, ...keys: string[]) =>
  ({ ...def, ...Object.fromEntries(keys.map((k) => [k, undefined])) }) as ElementDef;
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
  ["an empty keyword", [{ ...column, keyword: "" }], [at(0, "its `keyword` is empty.")]],
  ["a kind that is no string", [{ ...post, kind: 7 }], [at(0, "its `kind` is a number, not a string.")]],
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
  [
    "a revoked proxy",
    [revoked],
    [at(0, "it cannot be read: Cannot perform 'IsArray' on a proxy that has been revoked.")],
  ],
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
      const out = compile(USED, { plugins, noCache });
      expect(said(out.diagnostics)).toEqual(messages);
      expect(out.diagnostics[0]).toMatchObject({ severity: "error", span: { start: 0, end: 0 } });
      expect(out.errors[0]).toMatchObject({ message: messages[0], line: 1, col: 1 });
      expect([out.svg, out.scene]).toEqual(["", undefined]);
    }
    const r = resolvePlan(USED, { plugins });
    expect([said(r.diagnostics), r.ir]).toEqual([messages, null]);
    const d = describe(USED, { plugins });
    expect([said(d.diagnostics), d.ok]).toEqual([messages, false]);
    expect(said(lint(USED, { plugins }))).toEqual(messages);
    expect(said(planToJson(USED, { plugins }).diagnostics)).toEqual(messages);
    // The source's own view of it prints, and the card does.
    expect(formatDiagnostic(USED, out(plugins))).toContain("E_PLUGIN_SHAPE");
    expect(compile(USED, { plugins, onError: "svg" }).svg).toContain("E_PLUGIN_SHAPE");
  });
  const out = (plugins: ElementDef[]) => compile(USED, { plugins }).diagnostics[0]!;

  it.each(WRONG)("%s: what reads two plans, or proves an edit, does not throw", (_, value, messages) => {
    const plugins = loose(value);
    expect(impact(USED, USED, { plugins }).ok).toBe(false);
    const diff = diffPlans(USED, USED, { plugins });
    expect([diff.ok, diff.rooms, diff.openings, diff.walls]).toEqual([false, [], [], []]);
    expect(said(diff.diagnostics)).toEqual([...messages, ...messages]);
    expect(reroll(USED, { plugins })).toEqual([]);
    expect(finish(USED, { plugins }).source).toBe(USED);
  });

  it("is told apart from another wrong value under the memo, and a plan without plugins is not touched", () => {
    const plain = compile(PLAN);
    const messages = [["x"], [null], [undefined], [1]].map(
      (p) => compile(USED, { plugins: loose(p) }).diagnostics[0]!.message,
    );
    expect(new Set(messages).size).toBe(4);
    for (const none of [undefined, null, []]) {
      const now = compile(PLAN, { plugins: none as never, noCache: true });
      expect([now.svg, now.diagnostics]).toEqual([plain.svg, plain.diagnostics]);
    }
    expect(said(resolvePlan(PLAN).diagnostics)).toEqual([]);
  });

  it.each([Number.NaN, 0n, 1n, 0, false, "", Symbol("s"), Number.POSITIVE_INFINITY, {}, () => 0])(
    "%s and no list: an error that never reaches the next plan without plugins",
    (value) => {
      const source = `# ${typeof value} ${String(value)}\n${PLAN}`;
      const wrong = compile(source, { plugins: loose(value) });
      expect([said(wrong.diagnostics).length, wrong.svg]).toEqual([1, ""]);
      expect(compile(source)).toMatchObject({ svg: compile(source, { noCache: true }).svg, diagnostics: [] });
      // `describe()` has always passed over what has no length.
      if (typeof value !== "function" || value.length === 0)
        expect(describe(source, { plugins: loose(value) })).toEqual(describe(source));
    },
  );

  const gone = Proxy.revocable([], {});
  gone.revoke();
  const thrower = (key: string) =>
    new Proxy([column], { get: (t, k) => (k === key ? boom() : Reflect.get(t, k)) }) as unknown;
  it.each([
    ["a revoked list", gone.proxy, 1],
    ["a `length` that throws", thrower("length"), 1],
    ["an index that throws", thrower("0"), 1],
    ["a very long list of nothing", new Array(4e8), 10],
    ["a list that claims to be very long", new Proxy([], { get: (_, k) => (k === "length" ? 4e8 : undefined) }), 10],
  ])("%s is an error everywhere, and is not read to the end", (_, value, count) => {
    const plugins = loose(value);
    for (const ds of [
      compile(PLAN, { plugins }).diagnostics,
      resolvePlan(PLAN, { plugins }).diagnostics,
      describe(PLAN, { plugins }).diagnostics,
      lint(PLAN, { plugins }),
      planToJson(PLAN, { plugins }).diagnostics,
    ])
      expect(said(ds)).toHaveLength(count);
  });

  it("reads no more than a bounded number of entries that are there", () => {
    const endless = new Proxy([], { get: (_, k) => (k === "length" ? 4e8 : column) });
    expect(said(describe(PLAN, { plugins: endless }).diagnostics)).toEqual([
      "The option `plugins` has more than 100000 entries.",
    ]);
  });

  it("a prototype that is its own prototype is no plain object, and the check ends", () => {
    const p: object = new Proxy({}, { get: () => "x", getPrototypeOf: () => p });
    const both: object = new Proxy({}, { get: (_, k) => Reflect.get(post, k), getPrototypeOf: () => both });
    expect(compile(PLAN, { plugins: loose([p]) }).svg).toBe(compile(PLAN).svg);
    expect(compile(USED, { plugins: loose([both]) }).svg).toBe(compile(USED, { plugins: [post] }).svg);
  });

  it("stops at ten, and says there may be more", () => {
    const many = Array.from({ length: 5000 }, () => ({}));
    const ds = said(compile(USED, { plugins: loose(many), noCache: true }).diagnostics);
    expect(ds).toHaveLength(10);
    expect(ds.filter((m) => m.endsWith("Others after it may be wrong too."))).toEqual([ds[9]]);
    expect(said(compile(USED, { plugins: loose(many.slice(0, 10)) }).diagnostics)[9]).not.toContain("Others");
  });

  it("prints long and hostile names cut, on one line", () => {
    const kit = { ["x".repeat(100_000)]: 1, "a\nb": 2, c: 3, d: 4, e: 5 };
    const [d] = compile(USED, { plugins: loose([kit]), noCache: true }).diagnostics;
    expect(d!.message.length).toBeLessThan(1000);
    expect(d!.message).not.toContain("\n");
    expect(d!.message).not.toContain("`e`");
  });

  it("its hint works: the spread it asks for compiles", () => {
    const nested = [[post]];
    expect(compile(USED, { plugins: loose(nested) }).diagnostics[0]!.hints).toEqual([
      "Spread the inner array: `plugins: [...defs]`.",
    ]);
    expect(compile(USED, { plugins: [...nested[0]!] }).errors).toEqual([]);
  });

  it("a definition put right in place compiles, with the memo on", () => {
    const fixed = without(own, "bounds") as Loose;
    const plugins = loose([fixed]);
    expect(said(compile(USED, { plugins }).diagnostics)).toEqual([at(0, "it has no `bounds`.")]);
    fixed.bounds = own.bounds;
    const now = compile(USED, { plugins });
    expect([now.diagnostics, now.svg]).toEqual([[], compile(USED, { plugins: [own] }).svg]);
  });
});

/** What drew before the check existed draws the same bytes. Each digest was taken with this function on the
 *  commit before RM9.1004. */
group("a wrong entry the plan does not need", () => {
  const digest = (source: string, plugins: unknown): string => {
    const given = { plugins: loose(plugins) };
    expect(compile(source, { ...given, noCache: true }).errors).toEqual([]);
    const api: CompilerApi = {
      compile: (src, opts) => compile(src, { ...opts, ...given }),
      describe: (src, opts) => describe(src, { ...opts, ...given }),
      lint: (src, opts) => lint(src, { ...opts, ...given }),
    };
    return allStoreysDigestWithDiagnostics(api, source);
  };
  const PLAIN = "fbb6a02f5d496cc64e4794bfad96441d32e1055976340d638b4b8cb5ce691ec7";
  const POSTED = "d6edfcc88e372292f34a7febc953a11dd59e8e9c05c56afe23a3afa16eeab546";

  it.each<[string, unknown[]]>([
    ["nothing wrong", []],
    ["a package object", [{ name: "x", elements: [column] }]],
    ["a string", ["column"]],
    ["a number", [0]],
    ["a list in the list", [[column]]],
    ["an empty object", [{}]],
    ...["kind", "keyword", "parse", "idPrefix", "resolve", "bounds", "render"].map((k): [string, unknown[]] => [
      `a definition without \`${k}\` whose word is not written`,
      [without(post, k)],
    ]),
    ["a keyword and nothing else", [{ keyword: "post" }]],
    ["a second kind for a built-in word", [{ ...column, kind: 7 }]],
  ])("%s", (_, plugins) => {
    expect(digest(PLAN, plugins)).toBe(PLAIN);
  });

  it.each(["bounds", "render", "bounds and render"])(
    "a definition without %s whose element is a built-in's",
    (keys) => {
      expect(digest(USED, [without(post, ...keys.split(" and "))])).toBe(POSTED);
    },
  );

  it("the complete definitions draw as before", () => {
    expect([digest(USED, [post]), digest(USED, [own])]).toEqual([POSTED, POSTED]);
  });

  it("an element of the plugin's own kind asks for the part, and everything that reads it says so", () => {
    for (const k of ["bounds", "render"]) {
      const plugins = [without(own, k)];
      const message = at(0, `it has no \`${k}\`.`);
      const seen = [
        compile(USED, { plugins }).diagnostics,
        lint(USED, { plugins }),
        impact(USED, USED, { plugins }).diagnostics.broke,
        ...(k === "bounds" ? [describe(USED, { plugins }).diagnostics, planToJson(USED, { plugins }).diagnostics] : []),
      ].map((ds) => (ds as readonly Diagnostic[]).filter((d) => d.code === "E_PLUGIN_SHAPE").map((d) => d.message));
      expect(seen[0]).toEqual([message]);
      expect(finish(USED, { plugins }).source).toBe(USED);
      expect(reroll(USED, { plugins })).toEqual([]);
      if (k === "bounds") expect([seen[3], seen[4]]).toEqual([[message], [message]]);
    }
  });

  it("whatever part is wrong, each reader draws as with the whole definition or reports it", () => {
    for (const source of [PLAN, USED])
      for (const def of [post, own, column])
        for (const k of Object.keys(post))
          for (const v of [undefined, 5]) {
            const opts = { plugins: [{ ...def, [k]: v } as ElementDef], noCache: true };
            const good = { plugins: [def], noCache: true };
            const c = compile(source, opts);
            if (c.errors.length === 0) expect(c.svg, `${k}=${v}`).toBe(compile(source, good).svg);
            else if (!compile(source, good).errors.length)
              expect(said(c.diagnostics), `${def.keyword} ${k}=${v}`).toHaveLength(1);
            const d = describe(source, opts);
            if (!d.ok && describe(source, good).ok) expect(said(d.diagnostics), `${k}=${v}`).toHaveLength(1);
            lint(source, opts);
          }
  });
  const said = (ds: readonly Diagnostic[]) => ds.filter((d) => d.code === "E_PLUGIN_SHAPE");
});

group("what the check does to a definition", () => {
  const PLACED = `plan "P" {
  component c() { post (500,500) }
  room id=a at (0,0) size 4000x3000
  place c() as u at (1000,1000)
}
`;
  const DERIVED = `plan "P" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) clear 4000x3000
  outdoor patio id=o at (4200,0) size 2000x2000
}
`;
  const builtin = (kind: string) => BUILTIN_REGISTRY.byKind.get(kind)!;
  const REPORTED = ["compile", "describe", "lint", "planToJson"] as const;
  /** Each optional function, a plan that calls it, whose definition it is of, and who calls it. */
  const OPTIONAL: [string, string, ElementDef, readonly (typeof REPORTED)[number][]][] = [
    ...["contextual", "settle", "yieldsWalls", "yieldsElements", "authoredChildIds", "expansionCharge", "nameOf"]
      .concat("measures")
      .map((k): (typeof OPTIONAL)[number] => [k, USED, own, REPORTED]),
    ["transform", PLACED, own, REPORTED],
    ["rewall", DERIVED, builtin("outdoor"), REPORTED],
    ["auditGroup", DERIVED, builtin("walls"), REPORTED],
    ["wallsToCome", DERIVED, builtin("walls"), REPORTED],
    // Only a drawing asks these two.
    ["drawCost", USED, own, ["compile", "lint"]],
    ["annotationFootprint", USED, own, ["compile", "lint"]],
  ];
  const CHECKED = ["kind", "keyword", "parse", "idPrefix", "resolve", "bounds", "render", "reads", "cadPart"].concat(
    OPTIONAL.map(([k]) => k),
  );
  const wrongPart = (k: string) =>
    `\`plugins[0]\` is not an element definition: its \`${k}\` is a number, not a function.`;
  const errorsBy = (source: string, plugins: ElementDef[]) => {
    const all = {
      compile: compile(source, { plugins, noCache: true }).diagnostics,
      describe: describe(source, { plugins }).diagnostics,
      lint: lint(source, { plugins }),
      planToJson: planToJson(source, { plugins }).diagnostics,
    };
    return (k: (typeof REPORTED)[number]) => all[k].filter((d) => d.severity === "error").map((d) => d.message);
  };

  it.each(OPTIONAL)("a `%s` that is no function is reported by all that call it", (k, source, def, callers) => {
    expect(compile(source, { plugins: [def], noCache: true }).errors).toEqual([]);
    const errors = errorsBy(source, [{ ...def, [k]: 5 } as ElementDef]);
    for (const by of REPORTED) expect(errors(by)[0], by).toBe(callers.includes(by) ? wrongPart(k) : undefined);
    const unused = compile(PLAN, { plugins: [{ ...own, [k]: 5 } as ElementDef], noCache: true });
    expect([unused.diagnostics, unused.svg]).toEqual([[], compile(PLAN).svg]);
  });

  it.each([...OPTIONAL, ["cadPart", USED, own, REPORTED], ["reads", USED, own, REPORTED]] as typeof OPTIONAL)(
    "a `%s` that is empty counts as none",
    (k, source, def) => {
      const run = (value: unknown) => {
        const opts = { plugins: [{ ...def, [k]: value } as ElementDef], noCache: true };
        const c = compile(source, opts);
        const facts = { ...opts, facts: ["depends" as const] };
        return [c.svg, c.diagnostics, describe(source, facts), lint(source, opts), c.scene && toDxf(c.scene)];
      };
      const none = run(undefined);
      for (const empty of [false, 0, "", Number.NaN, null]) expect(run(empty), String(empty)).toEqual(none);
    },
  );

  it("a wrong `cadPart` is thrown by the DXF writer, which gives no diagnostics, and a wrong `reads` is listed as invalid", () => {
    const cad = compile(USED, { plugins: [{ ...own, cadPart: 5 } as unknown as ElementDef], noCache: true });
    expect([cad.errors, cad.svg]).toEqual([[], compile(USED, { plugins: [own] }).svg]);
    expect(() => toDxf(cad.scene!)).toThrow(wrongPart("cadPart"));
    const facts = ["depends" as const];
    // With its statement's span, or the fact cannot tell which statement to ask (`no-statement`).
    const spanned = { ...own, resolve: (n: any, ctx: ResolveCtx) => ({ ...own.resolve(n, ctx), span: n.span }) };
    for (const [reads, reason] of [
      [5, "reads-invalid"],
      [undefined, "reads-undeclared"],
    ]) {
      const plugins = [{ ...spanned, reads } as unknown as ElementDef];
      expect(errorsBy(USED, plugins)("compile")).toEqual([]);
      const said = describe(USED, { plugins, facts });
      expect([said.ok, said.depends?.unknown?.map((u) => u.reason)]).toEqual([true, [reason]]);
    }
  });

  it("keeps an option that is inherited", () => {
    const world = { read: () => 'plan "m" { component c() { column at (500,500) size 300x300 } }' } as never;
    const source = `plan "P" {\n  import "./m.arch": c\n  room id=a at (0,0) size 4000x3000\n  c()\n  post (2000,1000)\n}\n`;
    const theme = { bg: "#123456" };
    const flat = { theme, world, plugins: [post], facts: ["depends"], skip: ["W_NO_ENTRANCE"] } as never;
    const { plugins, ...rest } = flat as Loose;
    const inherited = Object.assign(Object.create(rest), { plugins }) as never;
    for (const given of [flat, inherited]) expect(compile(source, given).errors).toEqual([]);
    expect(compile(source, inherited).svg).toBe(compile(source, flat).svg);
    expect(compile(source, inherited).svg).not.toBe(compile(source, { world, plugins: [post] }).svg);
    expect(describe(source, inherited)).toEqual(describe(source, flat));
    expect(lint(source, inherited)).toEqual(lint(source, flat));
    expect(resolvePlan(source, inherited).diagnostics).toEqual([]);
  });

  it("uses what it read of a proxy that refuses to describe its members", () => {
    for (const trap of ["getOwnPropertyDescriptor", "getPrototypeOf"]) {
      const shy = new Proxy(trap === "getPrototypeOf" ? Object.create(post) : { ...post }, {
        [trap]: () => {
          throw 0;
        },
      });
      const out = compile(USED, { plugins: [shy], noCache: true });
      expect([out.diagnostics, out.svg]).toEqual([[], compile(USED, { plugins: [post] }).svg]);
    }
  });

  it.each(["depends", "provenance"] as const)("`describe()` with the fact `%s` takes what is no list", (fact) => {
    const facts = [fact];
    const plain = describe(PLAN, { facts });
    for (const value of [{}, 0, Number.NaN, "abc", false])
      expect(describe(PLAN, { plugins: loose(value), facts })).toEqual(plain);
    for (const value of [["x"], [{}], [without(own, "bounds")]])
      expect(describe(PLAN, { plugins: loose(value), facts })).toEqual(plain);
    expect(describe(USED, { plugins: loose({}), facts }).ok).toBe(false);
    expect(describe(PLAN, { plugins: loose([null]), facts }).ok).toBe(false);
  });

  it("calls nothing in one that has no word of its own", () => {
    const called: string[] = [];
    const spy = (k: string) => () => void called.push(k);
    const def = Object.fromEntries(
      ["parse", "idPrefix", "resolve", "bounds", "render", "toString", "toJSON"].map((k) => [k, spy(k)]),
    );
    compile(USED, { plugins: loose([def]), noCache: true });
    expect(called).toEqual([]);
  });

  it.each<[string, (o: { plugins: ElementDef[] }) => unknown]>([
    ["compile", (o) => compile(PLAN, { ...o, noCache: true }).svg],
    ["compile, memoised", (o) => compile(PLAN, o).svg],
    ["resolvePlan", (o) => resolvePlan(PLAN, o).diagnostics],
    ["describe", (o) => describe(PLAN, o)],
    ["lint", (o) => lint(PLAN, o)],
    ["planToJson", (o) => planToJson(PLAN, o)],
    ["diffPlans", (o) => diffPlans(PLAN, PLAN, o)],
    ["impact", (o) => impact(PLAN, PLAN, o)],
    ["finish", (o) => finish(PLAN, o)],
    ["reroll", (o) => reroll(PLAN, o)],
  ])("%s reads each getter of a good one once, and uses what it read", (_, run) => {
    const reads: Record<string, number> = {};
    const def = {} as Loose;
    for (const k of CHECKED)
      Object.defineProperty(def, k, {
        enumerable: true,
        get() {
          reads[k] = (reads[k] ?? 0) + 1;
          return reads[k] > 1 ? undefined : (column as unknown as Loose)[k];
        },
      });
    expect(run({ plugins: loose([def]) })).toEqual(run({ plugins: [column] }));
    expect(Object.values(reads)).toEqual(CHECKED.map(() => 1));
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

  const FUNCTIONS = DECLARED.filter(
    (k) => !["grid", "id", "storeyHeight", "walls", "rooms", "datums", "north"].includes(k),
  );
  const handsOn =
    (...kept: string[]) =>
    (given: Loose): Loose =>
      Object.fromEntries(
        Object.entries(given).map(([k, v]) => [
          k,
          typeof v === "function" && !kept.includes(k) ? (...a: unknown[]) => v(...a) : v,
        ]),
      );
  it.each(FUNCTIONS)("a context that hands on `%s` alone of the compiler's functions measures", (name) => {
    const source = plan(WALL, ONE("door"));
    const out = compile(source, { plugins: [wrap("door", handsOn(name))], noCache: true });
    expect([out.diagnostics, out.svg]).toEqual([[], compile(source).svg]);
  });

  class Sealed {
    #diag: unknown;
    constructor({ diag, ...rest }: Loose) {
      this.#diag = diag;
      Object.assign(this, rest);
    }
    get diag() {
      return this.#diag;
    }
  }
  class Hidden {
    #given: Loose;
    constructor(given: Loose) {
      this.#given = given;
    }
    static {
      for (const k of DECLARED)
        Object.defineProperty(Hidden.prototype, k, {
          get(this: Hidden) {
            return this.#given[k];
          },
        });
    }
  }
  it.each<[string, (given: Loose) => Loose]>([
    ["frozen", (given) => Object.freeze(given)],
    ["with `diag` as a getter alone", (given) => new Sealed(given)],
    ["whose every member is a getter", (given) => new Hidden(given)],
  ])("a context %s measures, and without the compiler's functions is a diagnostic", (_, seal) => {
    const source = plan(WALL, ONE("door"));
    const good = compile(source, { plugins: [wrap("door", seal)], noCache: true });
    expect([good.diagnostics, good.svg]).toEqual([[], compile(source).svg]);
    const bad = compile(source, { plugins: [wrap("door", (g) => seal(handsOn()(g)))], noCache: true });
    expect(bad.diagnostics.map((d) => d.code)).toEqual(["E_OPENING_DATUM"]);
  });

  it("a context with none of the compiler's functions still says what it cannot do", () => {
    const out = compile(plan(WALL, ONE("door")), { plugins: [wrap("door", handsOn())], noCache: true });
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

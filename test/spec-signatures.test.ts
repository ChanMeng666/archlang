/**
 * The typed signatures `archlang context --for` prints for openings, furniture, stairs and storeys
 * (card AF18; `scripts/spec-signatures.ts`, `src/spec-signatures.ts`).
 *
 * - Drift: the committed table is what `gen:spec` renders, and every form is on the spec's own line.
 * - Truth: statements built from a signature compile. Each placement works; leaving out a clause it
 *   calls required is an error, and adding one it calls optional, with each value it lists, is not; a
 *   clause or value limited to some kinds is refused on every other kind and on none of its own.
 * - The example raises its code and the corrected one does not; every code is catalogued.
 * - A covered topic carries its signature through `lookupReference` and both CLI outputs, below the
 *   spec's own text, which is unchanged; any other topic carries none.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderSpecSignaturesModule } from "../scripts/gen-llm-spec.js";
import { readForm, SIGNATURE_TOPICS, splitTop } from "../scripts/spec-signatures.js";
import { compile } from "../src/index.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { REFERENCE_TOPICS, renderSignature, signatureOf, lookupReference } from "../src/spec-reference.js";
import { SPEC_SIGNATURES } from "../src/spec-signatures.js";
import type { SignatureForm, SignatureParam } from "../src/spec-slice.js";
import { runArch } from "./helpers/cli.js";

const lf = (path: string): string => readFileSync(resolve(path), "utf8").replace(/\r\n/g, "\n");
const SPEC = lf("spec.llm.md");

/** Two rooms on one partition, a piece to face, and a turning stair with a landing against wall `n`. */
const host = (statement: string, topic: string): string => {
  const storey = `  room id=a at (0,0) size 4000x3000 uses living
  room id=b at (4000,0) size 4000x3000 uses bedroom
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,3000) }
  furniture table id=t at (500,500) size 800x800
  stair id=st1 dir up width 1000 { flight at (20000,1100) size 1000x1300 landing at (20000,100) size 2000x1000 flight at (21000,1100) size 1000x1300 }
  wall id=n garden thickness 200 { (20000,0) (24000,0) }`;
  return topic === "level"
    ? `plan "Host" {\n  units mm\n  ${statement}\n}\n`
    : `plan "Host" {\n  units mm\n${storey}\n  ${statement}\n}\n`;
};
const errors = (statement: string, topic: string): string[] =>
  compile(host(statement, topic), { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);

/** What to write for a branch that is not plain words, by topic and clause, then by the branch as printed. */
const SAMPLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "*": {
    "id=…": "id=x1",
    "at (x,y)": "at (1500,0)",
    "on <wall|room.edge> at <pos>": "on w at 1500",
    "between <A> and <B> at <pos>": "between a and b at 1500 from start",
    "<id|category>": "w",
    "into <roomId>": "into a",
    "<0..1>": "0.5",
    "<mm>": "900",
    "<W>x<H>": "900x2600",
    "(x,y)": "(1000,200)",
    '"…"': '"L"',
    "<roomId>": "a",
  },
  "window sill": { "<mm>": "600" },
  "window head": { "<mm>": "2100" },
  "door head": { "<mm>": "2100" },
  "opening head": { "<mm>": "2100" },
  "door on": { "<stair>.landing [<n>]": "st1.landing" },
  "furniture category": { "<category>": "bed" },
  "furniture placement": {
    "at (x,y)": "at (1500,200)",
    "against wall <id|category> [segment <n>] [offset <mm>] [side left|right]":
      "against wall p segment 0 offset 1500 side right",
    "against <room>.<edge> [offset <mm>]": "against a.left offset 1500",
    "in <roomId> (centered | anchor <a> [flush] [inset <mm>])": "in a anchor top-right flush inset 0",
  },
  "furniture rotate|facing": { "facing <id>": "facing t" },
  "furniture clear": { "sides <mm>": "sides 100", front: "front 100" },
  "furniture size": { "<W>x<H>": "1500x2000" },
  "stair rail": { "…": "left" },
  "stair body": {
    "{ flight at (x,y) size <W>x<H> [risers <n>] landing at … size … flight … }":
      "{ flight at (100,1100) size 900x1300 risers 6 landing at (100,200) size 1900x900 flight at (1100,1100) size 900x1300 }",
  },
  "void placement": {
    "at (x,y) size <W>x<H>": "at (1500,200) size 900x900",
    "polygon (x,y)…": "polygon (1500,200) (2400,200) (2400,900) (1500,900)",
  },
  "void rail": { "…": "all" },
  "level int": { "<int>": "1" },
  "level name": { '"Name"': '"Ground"' },
  "level height": { "<mm>": "3000" },
  "level slab": { "<mm>": "200" },
  "level clear": { "<mm>": "2800" },
  "level body": { "{ … }": "{ room id=r at (0,0) size 4000x3000 }" },
};

/** Every value a clause's syntax lists, written out: its plain words as they are, the rest from {@link SAMPLES}. */
function values(topic: string, p: SignatureParam): string[] {
  const key = `${topic} ${p.name}`;
  const spaced = splitTop(p.syntax, " | ");
  const branches = spaced.length > 1 || p.name === "placement" ? spaced : splitTop(p.syntax, "|");
  if (branches.length === 0) return [""];
  return branches.flatMap((b) => {
    const sample = SAMPLES[key]?.[b] ?? SAMPLES["*"]![b];
    if (sample !== undefined) return [sample];
    // `rotate 0|90|180|270`: a branch with its own list of plain words.
    const [lead, ...rest] = b.split(" ");
    const words = rest.length > 0 ? rest.join(" ").split("|") : [b];
    if (!words.every((w) => /^[a-z0-9_-]+( [a-z]+)?$/.test(w)))
      throw new Error(`no sample for "${b}" of \`${key}\`: add one, the grammar line gained it`);
    return rest.length > 0 && words.length > 1 ? words.map((w) => `${lead} ${w}`) : words.length > 1 ? words : [b];
  });
}

/** A clause as written with `value`. */
const written = (p: SignatureParam, value: string): string =>
  ["id", "kind", "placement", "body", "category", "int", "name"].includes(p.name) || p.name.includes("|")
    ? value
    : `${p.name} ${value}`.trim();

/** The form's statement, each clause in its place with the value `pick` gives; undefined leaves it out. */
const statement = (topic: string, form: SignatureForm, pick: (p: SignatureParam) => string | undefined): string =>
  [topic, ...form.params.flatMap((p) => (pick(p) === undefined ? [] : [written(p, pick(p)!)]))].join(" ");

const FORMS = SIGNATURE_TOPICS.flatMap((topic) =>
  SPEC_SIGNATURES[topic]!.forms.map((form, i) => [`${topic} ${i + 1}`, topic, form] as const),
);

describe("the generated signatures", () => {
  it("the committed table is what gen:spec renders, and covers exactly the topics it names", () => {
    expect(lf("src/spec-signatures.ts")).toBe(renderSpecSignaturesModule());
    expect(Object.keys(SPEC_SIGNATURES)).toEqual([...SIGNATURE_TOPICS]);
    for (const t of SIGNATURE_TOPICS) expect(REFERENCE_TOPICS).toContain(t);
  });

  it("every form is on the spec's line, a shared placement written out", () => {
    for (const [, topic, form] of FORMS) {
      const line = SPEC.split("\n").find((l) => l.startsWith(`${topic} [`) || l.startsWith(`${topic} <`))!;
      const placement = form.params.find((p) => p.name === "placement")?.syntax ?? "";
      const shared = /<placement as door(?:, no between)?>/.exec(line)?.[0];
      expect(line, form.usage).toContain(shared ? form.usage.replace(`(${placement})`, shared) : form.usage);
    }
    expect(SPEC_SIGNATURES.window!.forms[0]!.usage).not.toContain("between");
    expect(SPEC_SIGNATURES.opening!.forms[0]!.usage).toContain("between <A> and <B>");
  });

  it("a form it cannot read is refused, not guessed", () => {
    expect(() => readForm("door [id=… width <mm>")).toThrow("unclosed");
    expect(() => readForm("door [WIDTH <mm>]")).toThrow("no rule names");
  });

  it("every code is catalogued, listed once, and the example is one of them", () => {
    for (const t of SIGNATURE_TOPICS) {
      const { codes, pair } = SPEC_SIGNATURES[t]!;
      for (const c of codes) expect(ERROR_CATALOG, c).toHaveProperty(c);
      expect([...new Set(codes)].sort()).toEqual([...codes]);
      expect(codes).toContain(pair);
    }
  });

  it.each([...SIGNATURE_TOPICS])("%s: the example raises its code, the corrected one compiles", (topic) => {
    const { code, wrong, right } = signatureOf(topic)!.example;
    const raised = (body: string) =>
      compile(/^\s*plan\b/.test(body) ? body : `plan "E" {\n  units mm\n${body}\n}\n`, { noCache: true }).diagnostics;
    expect(raised(wrong).map((d) => d.code)).toContain(code);
    expect(raised(right).filter((d) => d.severity === "error" || d.code === code)).toEqual([]);
  });
});

describe("a statement built from its signature", () => {
  const first = (topic: string) => (p: SignatureParam) => (p.required ? values(topic, p)[0] : undefined);

  it.each(FORMS)("%s: the required clauses alone compile, with each value they list", (_, topic, form) => {
    for (const p of form.params.filter((q) => q.required))
      for (const v of values(topic, p)) {
        const s = statement(topic, form, (q) => (q === p ? v : first(topic)(q)));
        expect(errors(s, topic), s).toEqual([]);
      }
  });

  it.each(FORMS)("%s: leaving out any required clause is an error", (_, topic, form) => {
    const required = form.params.filter((p) => p.required);
    expect(required.length).toBeGreaterThan(0);
    for (const p of required) {
      const s = statement(topic, form, (q) => (q === p ? undefined : first(topic)(q)));
      expect(errors(s, topic), s).not.toEqual([]);
    }
  });

  it.each(FORMS)("%s: each optional clause is accepted, with each value it lists", (_, topic, form) => {
    for (const p of form.params.filter((q) => !q.required))
      for (const v of values(topic, p)) {
        const s = statement(topic, form, (q) => {
          if (q === p) return v;
          if (q.name === "kind" && p.kinds) return (p.value_kinds?.[v] ?? p.kinds)[0];
          // A landing door stands on the wall beside the landing; a bed facing the table needs its long side turned.
          if (q.name === "placement" && p.name === "on") return "on n at 1000";
          if (q.name === "size" && v.startsWith("facing")) return "2000x1500";
          return first(topic)(q);
        });
        expect(errors(s, topic), s).toEqual([]);
      }
  });

  it.each(["door", "window"])("%s: a clause is refused on exactly the kinds its row leaves out", (topic) => {
    const form = SPEC_SIGNATURES[topic]!.forms[0]!;
    const kinds = values(topic, form.params.find((p) => p.name === "kind")!);
    const limited = form.params.filter((p) => p.kinds);
    expect(limited.map((p) => p.name)).toEqual(topic === "door" ? ["hinge", "swing", "slide", "open"] : ["hinge"]);
    for (const p of limited)
      for (const kind of kinds)
        for (const v of values(topic, p)) {
          const s = statement(topic, form, (q) => (q.name === "kind" ? kind : q === p ? v : first(topic)(q)));
          const refused = errors(s, topic).some((e) => e.startsWith(`E_${topic.toUpperCase()}_KIND_CLAUSE`));
          expect(refused, s).toBe(!(p.value_kinds?.[v] ?? p.kinds!).includes(kind));
        }
  });
});

describe("served", () => {
  it("lookupReference adds the signature to a covered topic only, its text the spec's own", () => {
    const door = lookupReference(SPEC, ["door", "wall", "rules"], "w");
    if (!door.ok) throw new Error(door.hint);
    expect(door.topics.map((t) => t.signature !== undefined)).toEqual([true, false, false]);
    expect(door.topics[0]!.signature).toEqual(signatureOf("door"));
    expect(door.topics[0]!.text).toBe(`\`\`\`text\n${SPEC.split("\n").find((l) => l.startsWith("door "))}\n\`\`\`\n`);
    expect(signatureOf("constructor")).toBeUndefined();
  });

  it("the printed sheet has a line for every clause, each code, and both snippets", () => {
    for (const t of SIGNATURE_TOPICS) {
      const s = signatureOf(t)!;
      const lines = renderSignature(t, s).split("\n");
      expect(lines.filter((l) => /^ {2}(required|optional) /.test(l)).length).toBe(
        s.forms.reduce((n, f) => n + f.params.length, 0),
      );
      expect(lines).toContain(`codes: ${s.codes.join(" ")}`);
      for (const snippet of [s.example.wrong, s.example.right]) expect(lines.join("\n")).toContain(snippet);
    }
  });

  it("context --for prints it below the topic; --json carries it as data", async () => {
    const text = await runArch(["context", "--for", "stair,wall"]);
    expect(text.status).toBe(0);
    const at = text.stdout.indexOf("stair, form 1 of 2:\n");
    expect(at).toBeGreaterThan(text.stdout.indexOf("\nstair [id=…]"));
    expect(text.stdout.indexOf("\nwall [id=…]")).toBeGreaterThan(at);
    const json = await runArch(["context", "--for", "stair,wall", "--json"]);
    const { topics } = JSON.parse(json.stdout);
    expect(topics[0].signature).toEqual(signatureOf("stair"));
    expect(topics[1]).not.toHaveProperty("signature");
  });
});

/**
 * The typed signatures `archlang context --for` prints for openings, furniture, stairs and storeys
 * (card AF18; `scripts/spec-signatures.ts`, `src/spec-signatures.ts`).
 *
 * - Drift: the committed table is what `gen:spec` renders, and every form is on the spec's own line.
 * - Truth: statements built from a signature compile. Each placement works; leaving out a clause it
 *   calls required is an error; each value of a clause it calls optional is accepted with every
 *   placement but those the row leaves out, and refused with those; a clause or value limited to some
 *   kinds is refused on every other kind and on none of its own; a fixed clause order is fixed.
 * - The example raises its code and the corrected one does not; an error code listed is one the
 *   statement was made to raise.
 * - A covered topic carries its signature through `lookupReference` and both CLI outputs, below the
 *   spec's own text, which is unchanged; any other topic carries none.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderSpecSignaturesModule } from "../scripts/gen-llm-spec.js";
import { codesByStatement } from "../scripts/spec-signature-codes.js";
import { placementHead, readForm, SIGNATURE_TOPICS, splitTop } from "../scripts/spec-signatures.js";
import { SEATING_SIDES, SECTION_KINDS } from "../src/ast.js";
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
  wall id=n garden thickness 200 { (20000,0) (24000,0) }
  door id=d1 on w at 6000 width 900
  window id=w1 on w at 7500 width 600
  opening id=o1 on p at 2400 width 900`;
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
  "window reveal": { "(outside|inside|<room>) <mm>": "a 50" },
  "window frame": { "<mm>": "60" },
  "door head": { "<mm>": "2100" },
  // `standard` and `high` read the door's own head, so their samples write one.
  "door lift": { standard: "standard head 2100", "high <mm>": "high 900 head 2100" },
  "door leaf": { "<mm>": "826" },
  "door clear": { "opening <mm>": "opening 765" },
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
  "furniture clear": {
    "right <mm> [allow <kind> [within <mm>]]…": "right 100 allow nightstand within 600 allow chair",
    front: "front 100 allow bench",
    sides: "sides 100",
    left: "left 100",
    // It needs the two it stands between.
    "corners [allow <kind>]…": "corners allow bench clear front 500 clear sides 500",
  },
  "furniture seating": {
    [`(${SEATING_SIDES.join("|")}|edge from (x,y) to (x,y)) stools <n> overhang <mm> [clear behind <mm>]`]:
      "bottom stools 2 overhang 300 clear behind 500",
  },
  "furniture drain": {
    "channel top": "channel top",
    right: "channel right",
    bottom: "channel bottom",
    "left [offset <mm>] [length <mm>]": "channel left offset 100 length 800",
  },
  "furniture sections": {
    [`height <mm> { ${SECTION_KINDS.join("|")} height <mm> … }`]:
      "height 2400 { drawer height 300 oven height 600 microwave height 450 cabinet height 1050 }",
  },
  "furniture size": { "<W>x<H>": "1500x2000" },
  "stair body": {
    "{ flight at (x,y) size <W>x<H> [risers <n>] landing at … size … [winders <2–8> [turn left|right]] flight … }":
      "{ flight at (100,1100) size 900x1300 risers 6 landing at (100,200) size 1900x900 flight at (1100,1100) size 900x1300 }",
  },
  "void placement": {
    "at (x,y) size <W>x<H>": "at (1500,200) size 900x900",
    "polygon (x,y)…": "polygon (1500,200) (2400,200) (2400,900) (1500,900)",
  },
  "void rail": { "<n>": "0 1" },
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
  const syntax = p.name === "rail" ? p.syntax.replace(/ …$/, "") : p.syntax;
  const spaced = splitTop(syntax, " | ");
  const branches = spaced.length > 1 || p.name === "placement" ? spaced : splitTop(syntax, "|");
  if (branches.length === 0) return [""];
  return branches.flatMap((b) => {
    const sample = SAMPLES[key]?.[b] ?? SAMPLES["*"]![b];
    if (sample !== undefined) return [sample];
    if (key === "furniture rotate|facing" && b === "rotate <deg>")
      return [0, 90, 180, 270, -90, 450].map((n) => `rotate ${n}`);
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
  }, 30_000);

  it("every form is on the spec's line, a shared placement written out", () => {
    for (const [, topic, form] of FORMS) {
      const line = SPEC.split("\n").find((l) => l.startsWith(`${topic} [`) || l.startsWith(`${topic} <`))!;
      const placement = form.params.find((p) => p.name === "placement")?.syntax ?? "";
      if (form !== SPEC_SIGNATURES[topic]!.forms[0]) {
        // The turning stair: the id and the landing's clauses are added from the rest of the line.
        for (const added of ["[id=…] ", "[winders <2–8> [turn left|right]] "]) expect(form.usage).toContain(added);
        expect(line).toContain(form.usage.replace("[id=…] ", "").replace("[winders <2–8> [turn left|right]] ", ""));
        for (const said of ["`winders <2–8>`", "`turn left|right`"]) expect(line).toContain(said);
        continue;
      }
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

  it("every code is catalogued and listed once, and an error code is one the statement raises", () => {
    const raised = codesByStatement(SIGNATURE_TOPICS);
    for (const t of SIGNATURE_TOPICS) {
      const { codes, pair } = SPEC_SIGNATURES[t]!;
      for (const c of codes) expect(ERROR_CATALOG, c).toHaveProperty(c);
      expect([...new Set(codes)].sort()).toEqual([...codes]);
      expect(codes).toContain(pair);
      // E_LEVEL_MIX is about a `level`, and points at the statement beside it.
      const unraised = codes.filter((c) => c.startsWith("E_") && !raised[t]!.has(c));
      expect(unraised, t).toEqual(t === "level" ? ["E_LEVEL_MIX"] : []);
    }
    // What matching the word after `E_` got wrong, both ways.
    const has = (t: string) => SPEC_SIGNATURES[t]!.codes;
    for (const t of ["door", "window"]) {
      expect(has(t)).not.toContain("E_OPENING_WIDTH");
      expect(has(t)).not.toContain("W_OPENING_OFF_WALL");
    }
    for (const t of ["door", "window", "opening"])
      expect(has(t)).toEqual(expect.arrayContaining(["E_ATTACH_WALL_REF", "E_ATTACH_POS_RANGE"]));
    expect(has("furniture").filter((c) => c.startsWith("E_FACING_")).length).toBeGreaterThanOrEqual(5);
    expect(has("stair")).toEqual(expect.arrayContaining(["E_VERT_SIZE", "E_RUN_TOO_LONG", "E_STAIR_PIECES"]));
  }, 30_000);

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

  it.each(FORMS)("%s: each optional clause, each value it lists, with every placement", (_, topic, form) => {
    const placement = form.params.find((p) => p.name === "placement");
    const branches = placement ? splitTop(placement.syntax, " | ") : [undefined];
    const places = placement ? values(topic, placement) : [undefined];
    expect(places.length).toBe(branches.length);
    for (const p of form.params.filter((q) => !q.required))
      for (const v of values(topic, p))
        for (const [i, place] of places.entries()) {
          const landing = p.name === "on";
          const s = statement(topic, form, (q) => {
            if (q === p) return v;
            if (q.name === "kind" && p.kinds) return (p.value_kinds?.[v] ?? p.kinds)[0];
            // A door on a landing stands in the wall beside it.
            if (q === placement) return landing ? (["at (21000,0)", "on n at 1000"][i] ?? place) : place;
            if (p.name === "seating" && q.name === "category") return "island";
            if (p.name === "drain" && q.name === "category") return "shower";
            if (p.name === "sections" && q.name === "category") return "tall_cabinet";
            if (p.name === "seating" && q.name === "size") return "2000x1400";
            // The bed faces the table with its long side; a straight stair is railed along its run.
            if (q.name === "size" && v.startsWith("facing")) return "2000x1500";
            if (q.name === "size" && /^(top|bottom)$/.test(v)) return "2600x900";
            return first(topic)(q);
          });
          const got = errors(s, topic);
          const head = branches[i] === undefined ? undefined : placementHead(branches[i]!);
          // Two rows can share a word (a void's `rail`): refused only where no row takes this value.
          const taken = form.params.some(
            (q) =>
              q.name === p.name &&
              values(topic, q).includes(v) &&
              (q.value_placements?.[v] ?? q.placements ?? [head]).includes(head!),
          );
          if (!taken) expect(got, s).not.toEqual([]);
          // Two rooms' shared wall is nowhere near the landing here: read, and refused for where it is.
          else if (landing && head!.startsWith("between"))
            expect(got.map((e) => e.split(":")[0])).toEqual(["E_DOOR_LANDING"]);
          else expect(got, s).toEqual([]);
        }
  });

  it("the clauses only some placements take are these", () => {
    const limited = FORMS.flatMap(([, topic, form]) =>
      form.params.filter((p) => p.placements).map((p) => `${topic} ${p.name}: ${p.placements!.join(", ")}`),
    );
    expect(limited).toEqual([
      "door wall: at (x,y)",
      "window wall: at (x,y)",
      "opening wall: at (x,y)",
      "furniture rotate|facing: at (x,y), in <roomId>",
      "furniture seating: at (x,y)",
      "furniture in: at (x,y), against wall <id|category>, against <room>.<edge>",
      "void rail: at (x,y) size <W>x<H>",
      "void rail: polygon (x,y)…",
    ]);
  });

  it("a statement whose clauses come in the order listed is refused in another; the rest are not", () => {
    for (const [name, topic, form] of FORMS) {
      const clauses = form.params.filter((p) => !["id", "kind", "category", "placement", "int"].includes(p.name));
      const swapped = [
        topic,
        ...form.params.filter((p) => !clauses.includes(p) && p.required).map((p) => written(p, first(topic)(p)!)),
        ...(topic === "void"
          ? ["rail all", "id=x1"]
          : clauses
              .filter(
                (p) => p.required || p.name === "head" || p.name === "label" || p.name === "slab" || p.name === "size",
              )
              .reverse()
              .map((p) => written(p, values(topic, p)[0]!))),
      ].join(" ");
      if (SPEC_SIGNATURES[topic]!.any_order) expect(errors(swapped, topic), name).toEqual([]);
      else expect(errors(swapped, topic), name).not.toEqual([]);
    }
  });

  it("the turning stair takes an id, and its landing winders and a turn", () => {
    const quarter = (rest: string) =>
      `stair id=q dir up width 900 { flight at (100,1100) size 900x1300 landing at (100,200) size 900x900 ${rest} }`;
    for (const rest of ["winders 3 flight at (1000,200) size 1300x900", "winders 3 turn left", "winders 2 turn right"])
      expect(errors(quarter(rest), "stair"), rest).toEqual([]);
  });

  it("furniture can face each statement it says it can name by id", () => {
    const { refers_to } = SPEC_SIGNATURES.furniture!;
    expect(refers_to).toEqual(["wall", "room", "door", "window", "opening"]);
    // An id of the wrong kind is E_FACING_TARGET; one of these is looked for, found or missed.
    const facing = (id: string) =>
      errors(`furniture bed at (5000,1000) size 2000x1500 facing ${id}`, "furniture").join();
    for (const id of ["a", "d1", "w1", "o1"]) expect(facing(id), id).not.toContain("E_FACING_TARGET");
    expect(facing("st1")).toContain("E_FACING_TARGET");
  });

  it("furniture of a kind with no catalogued footprint needs its size, by the code its row names", () => {
    const size = SPEC_SIGNATURES.furniture!.forms[0]!.params.find((p) => p.name === "size")!;
    expect(errors("furniture sofa_bed_custom at (1500,200)", "furniture").join()).toContain(`${size.needed_code}:`);
  });

  it("<pos> is said where the placement is another line's", () => {
    for (const t of ["window", "opening"]) {
      expect(SPEC).toContain(SPEC_SIGNATURES[t]!.position!);
      expect(SPEC_SIGNATURES[t]!.position).toContain("at 600 from [face] end to jamb");
      expect(SPEC_SIGNATURES[t]!.position).toContain("at 400 from sky.start to jamb");
    }
    expect(errors("window on a.top at 1500 width 900", "window").join()).toContain("E_OPENING_DATUM");
  });

  it.each(["door", "window"])("%s: a clause is refused on exactly the kinds its row leaves out", (topic) => {
    const form = SPEC_SIGNATURES[topic]!.forms[0]!;
    const kinds = values(topic, form.params.find((p) => p.name === "kind")!);
    const limited = form.params.filter((p) => p.kinds);
    // No kind word is the stated default, or no kind at all.
    const plain = form.params.find((p) => p.name === "kind")!.default;
    expect(plain).toBe(topic === "door" ? "hinged" : undefined);
    expect(limited.map((p) => p.name)).toEqual(
      topic === "door" ? ["hinge", "swing", "slide", "open", "lift", "leaf", "clear"] : ["hinge"],
    );
    for (const p of limited)
      for (const kind of [undefined, ...kinds])
        for (const v of values(topic, p)) {
          const s = statement(topic, form, (q) => (q.name === "kind" ? kind : q === p ? v : first(topic)(q)));
          const refused = errors(s, topic).some((e) => e.startsWith(`E_${topic.toUpperCase()}_KIND_CLAUSE`));
          expect(refused, s).toBe(!(p.value_kinds?.[v] ?? p.kinds!).includes(kind ?? plain ?? ""));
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
      expect(lines).toContain(`codes (not every one): ${s.codes.join(" ")}`);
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

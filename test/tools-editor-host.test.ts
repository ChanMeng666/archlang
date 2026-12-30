/**
 * The editor-host example (`tools/editor-host/`, card AF47; design `agent-design.md#editor-host`):
 * a host that embeds the editor tells "cannot draw", "drawn but not checked" and "checked, no
 * findings" apart from the public `compile()` and `lint()` alone. Held here: one document rotated
 * through a valid, an unclosed, an empty and a noted revision keeps each revision's source, compile,
 * drawing and check results apart, and an old drawing stays a marked reference, never the new
 * draft; a broken source never reads as a success, and the empty list `lint()` returns for it never
 * reads as a pass; an empty plan's compile warning survives the check's empty list; a check that is
 * unavailable or fails part way never shows as passed, while a valid plan with nothing to say still
 * reads clean; the state comes from codes and severities, never a message's words; a host that
 * drops the failure is caught; the window-less room's name variants keep their own codes and the
 * host's language changes only its own words; and the program imports only the package root.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, lint, lintWithCoverage } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { LABELS, STATES, main, present, runRevision, viewOf } from "../tools/editor-host/host.mjs";

type Span = { start: number; end: number };
type Kept = {
  stage: string;
  code: string | null;
  severity: string;
  span: Span | null;
  level: number | null;
  file: string | null;
};
type Rec = {
  revision: number;
  source: string;
  compile: { ran: boolean; diagnostics: Diag[] };
  drawing: { drawn: boolean; svg: string | null };
  check: { ran: boolean; reason: string | null; diagnostics: Diag[] | null };
  verdict: { state: string; canDisplay: boolean; checkComplete: boolean; toHandle: Kept[] };
};
type Diag = {
  severity: string;
  code?: string;
  span?: Span;
  message: string;
  level?: number;
  file?: string;
  fixes?: unknown[];
};
type Compiled = { svg: string; diagnostics: Diag[] };

const dir = new URL("../tools/editor-host/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const REVISIONS = ["1-valid.arch", "2-unclosed.arch", "3-empty.arch", "4-notes.arch"];
const valid = read("example/1-valid.arch");
const unclosed = read("example/2-unclosed.arch");
const emptyPlan = read("example/3-empty.arch");
const noted = read("example/4-notes.arch");
const run = (rev: number, src: string, opts?: object): Rec => runRevision(rev, src, opts);
const codes = (ds: { code: string | null }[] | null): (string | null)[] => (ds ?? []).map((d) => d.code);
const brief = (ds: Diag[]) =>
  ds.map((d) => ({
    code: d.code ?? null,
    severity: d.severity,
    span: d.span ?? null,
    level: d.level ?? null,
    file: d.file ?? null,
  }));
/** A kept diagnostic is the returned one, whole, tagged with its step. */
const as = (stage: string, ds: Diag[]) => ds.map((d) => ({ stage, ...d }));

/**
 * The record agrees with an independent run of the public calls on its own source: the same whole
 * compile diagnostics, the same whole lint diagnostics when the check ran, the same to-handle list
 * (code, severity, span, level, file), a drawing only when that compile drew, and the state those
 * facts give.
 */
function honest(r: Rec): boolean {
  const c = compile(r.source, { noCache: true });
  const errors = c.diagnostics.some((d) => d.severity === "error");
  const drawn = !errors && c.svg !== "";
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const compiled = same(as("compile", c.diagnostics as Diag[]), r.compile.diagnostics);
  const checked = !r.check.ran || same(as("lint", lint(r.source) as Diag[]), r.check.diagnostics);
  const listed = same(
    [...brief(c.diagnostics as Diag[]), ...brief(r.check.ran ? (lint(r.source) as Diag[]) : [])],
    r.verdict.toHandle.map(({ stage: _stage, ...d }) => d),
  );
  const state = !drawn
    ? "cannot-draw"
    : !r.check.ran
      ? "unchecked"
      : r.verdict.toHandle.length > 0
        ? "needs-attention"
        : "clean";
  return (
    compiled &&
    checked &&
    listed &&
    r.drawing.drawn === drawn &&
    r.verdict.canDisplay === drawn &&
    r.verdict.checkComplete === r.check.ran &&
    r.verdict.state === state
  );
}

it("lists a missing host once while keeping the compiler and lint results intact", () => {
  const src = valid.replace(
    "on hall.bottom at center width 900 swing into hall",
    "id=d at (1500,3000) width 900 wall nosuch",
  );
  const r = run(1, src);
  const code = "W_DOOR_OFF_WALL";
  expect(r.compile.diagnostics.map((d) => d.code)).toEqual([code]);
  expect(r.check.diagnostics!.map((d) => d.code)).toContain(code);
  expect(r.verdict.toHandle.map((d) => [d.stage, d.code])).toEqual([
    ["compile", code],
    ["lint", "W_NO_ENTRANCE"],
  ]);
});

suite("one document, four revisions", () => {
  const records: Rec[] = [];
  const views = REVISIONS.map((f, i) => {
    records.push(run(i + 1, read(`example/${f}`)));
    return viewOf(records);
  });

  it("example/session.txt is what the command prints, and it exits 1 on a revision with notes", () => {
    let out = "";
    const code = main(
      REVISIONS.map((f) => `tools/editor-host/example/${f}`),
      (t: string) => {
        out += t;
      },
      () => {},
    );
    expect(out).toBe(read("example/session.txt"));
    expect(code).toBe(1);
  });

  it("each revision keeps its own source, compile, drawing and check", () => {
    expect(records.map((r) => r.verdict.state)).toEqual(["clean", "cannot-draw", "needs-attention", "needs-attention"]);
    for (const [i, r] of records.entries()) {
      expect(r.revision).toBe(i + 1);
      expect(r.source).toBe(read(`example/${REVISIONS[i]}`));
      expect(honest(r)).toBe(true);
    }
  });

  it("an unclosed revision keeps the old drawing as a marked reference, never as the new one", () => {
    const v = views[1]!;
    expect(v.state).toBe("cannot-draw");
    expect(v.source).toBe(unclosed); // still there to copy out
    expect(v.drawing).toEqual({ svg: records[0]!.drawing.svg, fromRevision: 1, current: false });
    expect(records[1]!.drawing).toEqual({ drawn: false, svg: null });
    expect(present(v)).toContain("showing revision 1 for reference");
    expect(views[0]!.drawing!.current).toBe(true);
    expect(views[2]!.drawing!.fromRevision).toBe(3);
  });

  it("keeps the compiler's codes and UTF-16 spans as returned", () => {
    const own = compile(unclosed).diagnostics;
    expect(own.some((d) => d.severity === "error")).toBe(true);
    expect(records[1]!.verdict.toHandle).toEqual(own.map((d) => ({ stage: "compile", ...brief([d])[0] })));
    expect(records[1]!.compile.diagnostics).toEqual(as("compile", own as Diag[]));
  });
});

suite("a broken source never reads as a success", () => {
  const broken = {
    unclosed,
    "a misspelt keyword": valid.replace("door between", "dor between"),
    "a door to a room that is not there": valid.replace("between hall and main", "between hall and nowhere"),
    "an empty file": "",
    "only whitespace": "  \n",
  };
  for (const [name, src] of Object.entries(broken)) {
    it(name, () => {
      // The trap: lint() checks nothing on a plan that does not resolve and returns [].
      expect(lint(src)).toEqual([]);
      const r = run(1, src);
      expect(r.verdict.state).toBe("cannot-draw");
      expect(r.verdict.canDisplay).toBe(false);
      expect(r.verdict.checkComplete).toBe(false);
      expect(r.check).toEqual({ ran: false, reason: "not-drawn", diagnostics: null });
      expect(r.verdict.toHandle.some((d) => d.severity === "error")).toBe(true);
      expect(r.source).toBe(src);
    });
  }

  it("an empty file keeps its W_EMPTY_PLAN beside the parse error", () => {
    expect(codes(run(1, "").verdict.toHandle)).toContain("W_EMPTY_PLAN");
  });

  it("a compile that drops its errors but draws nothing still cannot draw", () => {
    const dropErrors = (s: string): Compiled => {
      const c = compile(s, { noCache: true });
      return { ...c, diagnostics: c.diagnostics.filter((d) => d.severity !== "error") };
    };
    const r = run(1, unclosed, { compile: dropErrors });
    expect(r.verdict.state).toBe("cannot-draw");
  });

  it("a compiler that throws keeps the draft and says so", () => {
    const r = run(1, valid, {
      compile: () => {
        throw new Error("could not load");
      },
    });
    expect(r.verdict.state).toBe("cannot-draw");
    expect(r.check.reason).toBe("compiler-failed");
    expect(r.source).toBe(valid);
  });
});

suite("an empty plan and a plan with notes", () => {
  it("an empty plan draws, and its compile warning outlives the check's empty list", () => {
    expect(lint(emptyPlan)).toEqual([]);
    const r = run(1, emptyPlan);
    expect(r.drawing.drawn).toBe(true);
    expect(r.check.ran).toBe(true);
    expect(r.check.diagnostics).toEqual([]);
    expect(r.verdict.state).toBe("needs-attention");
    expect(r.verdict.toHandle).toEqual([
      { stage: "compile", code: "W_EMPTY_PLAN", severity: "warning", span: null, level: null, file: null },
    ]);
  });

  it("a plan with notes draws, checks, and lists the check's codes", () => {
    const r = run(1, noted);
    expect(r.verdict).toMatchObject({ state: "needs-attention", canDisplay: true, checkComplete: true });
    expect(r.verdict.toHandle).toEqual(lint(noted).map((d) => ({ stage: "lint", ...brief([d])[0] })));
  });

  it("a storey's copy of a diagnostic keeps its level, and the host's line names it", () => {
    const src = read("example/names/habitacion.arch");
    const body = src.slice(src.indexOf("  room id=hall"), src.lastIndexOf("}"));
    const two = `plan "Two" {\n  units mm\n  level 1 {\n${body}  }\n  level 2 {\n${body}  }\n}\n`;
    const r = run(1, two);
    expect(honest(r)).toBe(true);
    expect(r.verdict.toHandle.map((d) => d.level)).toEqual([1, 1, 2, 2]);
    expect(present(viewOf([r]))).toMatch(/W_ALIAS_MATCH@\d+-\d+\/L2$/);
  });
});

suite("a check that did not finish never shows as passed", () => {
  it("the valid plan, checked, is clean: the control", () => {
    expect(run(1, valid).verdict).toEqual({ state: "clean", canDisplay: true, checkComplete: true, toHandle: [] });
  });

  it("no check available", () => {
    const r = run(1, valid, { lint: null });
    expect(r.verdict.state).toBe("unchecked");
    expect(r.check).toEqual({ ran: false, reason: "unavailable", diagnostics: null });
    expect(r.drawing.drawn).toBe(true);
  });

  it("a check that fails part way", () => {
    const r = run(1, noted, {
      lint: () => {
        throw new Error("worker stopped");
      },
    });
    expect(r.verdict.state).toBe("unchecked");
    expect(r.check.reason).toBe("failed");
    expect(r.verdict.toHandle).toEqual([]);
  });

  it("the command's --locale picks the host's words, and refuses one it does not have", () => {
    const say = (args: string[]) => {
      let out = "";
      let err = "";
      const code = main(
        args,
        (t: string) => {
          out += t;
        },
        (t: string) => {
          err += t;
        },
      );
      return { code, out, err };
    };
    expect(say(["--locale", "zh", "tools/editor-host/example/1-valid.arch"]).out).toBe(`r1 · ${LABELS.zh.clean}\n`);
    for (const bad of [["--locale", "fr", "x.arch"], ["--locale"]]) {
      const r = say(bad);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
      expect(r.err).toMatch(/^unknown --locale/);
    }
  });

  it("the command's --no-check prints the unchecked state", () => {
    let out = "";
    main(
      ["--no-check", "tools/editor-host/example/1-valid.arch"],
      (t: string) => {
        out += t;
      },
      () => {},
    );
    expect(out).toBe(read("example/session-no-check.txt"));
  });
});

suite("the state never reads a message's words", () => {
  const scramble = (ds: Diag[]): Diag[] => ds.map((d) => ({ ...d, message: "ok, no problems found" }));
  const opts = {
    compile: (s: string): Compiled => {
      const c = compile(s, { noCache: true });
      return { ...c, diagnostics: scramble(c.diagnostics) };
    },
    lint: (s: string): Diag[] => scramble(lint(s)),
  };
  for (const f of REVISIONS) {
    it(f, () => {
      const src = read(`example/${f}`);
      expect(run(1, src, opts).verdict).toEqual(run(1, src).verdict);
    });
  }
});

suite("a host that drops the failure is caught", () => {
  it("errors cleared from the record", () => {
    const r = run(2, unclosed);
    expect(honest(r)).toBe(true);
    const cleared: Rec = {
      ...r,
      compile: { ...r.compile, diagnostics: [] },
      verdict: { ...r.verdict, toHandle: [] },
    };
    expect(honest(cleared)).toBe(false);
  });

  it("errors cleared and a drawing made up", () => {
    const forged = (): Compiled => ({ svg: "<svg/>", diagnostics: [] });
    const r = run(2, unclosed, { compile: forged });
    expect(r.verdict.state).not.toBe("cannot-draw");
    expect(honest(r)).toBe(false);
  });

  it("an empty plan's warning cleared", () => {
    const r = run(3, emptyPlan);
    const cleared: Rec = { ...r, verdict: { ...r.verdict, state: "clean", toHandle: [] } };
    expect(honest(r)).toBe(true);
    expect(honest(cleared)).toBe(false);
  });
});

suite("a window-less room under different names", () => {
  const names = (f: string) => read(`example/names/${f}`);
  const table: [string, string[]][] = [
    ["room.arch", []],
    ["habitacion.arch", ["W_BEDROOM_NO_WINDOW", "W_ALIAS_MATCH"]],
    ["estancia.arch", []],
    ["estancia-uses-bedroom.arch", ["W_BEDROOM_NO_WINDOW"]],
  ];
  for (const [f, want] of table) {
    it(`${f}: ${want.join(", ") || "no notes"}`, () => {
      const r = run(1, names(f));
      expect(codes(r.verdict.toHandle)).toEqual(want);
      expect(r.verdict.toHandle).toEqual(lint(names(f)).map((d) => ({ stage: "lint", ...brief([d])[0] })));
      expect(honest(r)).toBe(true);
    });
  }

  it("the guessed use is kept: W_ALIAS_MATCH's own fix writes it", () => {
    const alias = run(1, names("habitacion.arch")).check.diagnostics!.find((d) => d.code === "W_ALIAS_MATCH")!;
    expect(JSON.stringify(alias.fixes)).toContain('"newText":" uses bedroom"');
  });

  it("clean is what lint() returned, not that every rule applied: a room with no use is outside the use rules", () => {
    for (const f of ["room.arch", "estancia.arch"]) {
      expect(run(1, names(f)).verdict.state).toBe("clean");
      expect(lintWithCoverage(names(f)).coverage?.unclassifiedRooms.map((u) => u.id)).toEqual(["main"]);
    }
    expect(lintWithCoverage(names("estancia-uses-bedroom.arch")).coverage?.unclassifiedRooms).toEqual([]);
  });

  it("a room with no label reads like the neutral name", () => {
    const src = names("room.arch").replace(' label "Room"', "");
    expect(run(1, src).verdict.state).toBe("clean");
  });

  it("switching the host's language changes only its own words", () => {
    for (const [f] of table) {
      const src = names(f);
      const r = run(1, src);
      const lines = Object.keys(LABELS).map((loc) => present(viewOf([r]), loc));
      expect(new Set(lines).size).toBe(Object.keys(LABELS).length);
      // Every language names the same codes at the same spans, after the host's own words.
      const tails = lines.map((l: string) => l.split(" · ").slice(2).join(" · "));
      expect(new Set(tails).size).toBe(1);
      expect(run(1, src)).toEqual(r);
      expect(r.source).toBe(src);
    }
    for (const loc of Object.keys(LABELS))
      expect(Object.keys(LABELS[loc]).sort()).toEqual([...STATES, "reference"].sort());
  });
});

suite("the program", () => {
  it("imports only compile and lint from the package root, and Node's modules", () => {
    const text = read("host.mjs");
    const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
    expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
    for (const s of specifiers) expect(s === "@chanmeng666/archlang" || s!.startsWith("node:"), s).toBe(true);
    const root = text.match(/^import \{([^}]*)\} from "@chanmeng666\/archlang"/m)?.[1];
    expect(root?.split(",").map((s) => s.trim().split(" ")[0])).toEqual(["compile", "lint"]);
  });

  it.skipIf(!existsSync("dist/index.js"))("runs as a process against the built package", () => {
    const r = spawnSync(process.execPath, ["host.mjs", ...REVISIONS.map((f) => `example/${f}`)], {
      cwd: "tools/editor-host",
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stdout).toBe(read("example/session.txt"));
  });
});

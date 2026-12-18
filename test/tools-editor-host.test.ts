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
import { compile, lint } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { LABELS, STATES, main, present, runRevision, viewOf } from "../tools/editor-host/host.mjs";

type Kept = { stage: string; code: string | null; severity: string; span: { start: number; end: number } | null };
type Rec = {
  revision: number;
  source: string;
  compile: { ran: boolean; diagnostics: (Kept & { message: string })[] };
  drawing: { drawn: boolean; svg: string | null };
  check: { ran: boolean; reason: string | null; diagnostics: Kept[] | null };
  verdict: { state: string; canDisplay: boolean; checkComplete: boolean; toHandle: Kept[] };
};
type Diag = { severity: string; code?: string; span?: { start: number; end: number }; message: string };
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
const brief = (ds: Diag[]) => ds.map((d) => ({ code: d.code ?? null, severity: d.severity, span: d.span ?? null }));

/**
 * The record agrees with an independent run of the public calls on its own source: the same
 * compile diagnostics (code, severity, span), a drawing only when that compile drew, and a
 * `clean` state only when the compile and a completed check both said nothing.
 */
function honest(r: Rec): boolean {
  const c = compile(r.source, { noCache: true });
  const errors = c.diagnostics.some((d) => d.severity === "error");
  const same = JSON.stringify(brief(c.diagnostics)) === JSON.stringify(brief(r.compile.diagnostics as Diag[]));
  const drawn = !errors && c.svg !== "";
  const kept = r.verdict.toHandle.filter((d) => d.stage === "compile").length === c.diagnostics.length;
  const cleanOk =
    r.verdict.state !== "clean" || (drawn && r.check.ran && c.diagnostics.length === 0 && lint(r.source).length === 0);
  return same && kept && cleanOk && r.drawing.drawn === drawn && r.verdict.canDisplay === drawn;
}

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

  it("keeps the compiler's codes and byte spans as returned", () => {
    const own = compile(unclosed).diagnostics;
    expect(own.some((d) => d.severity === "error")).toBe(true);
    expect(records[1]!.verdict.toHandle).toEqual(own.map((d) => ({ stage: "compile", ...brief([d])[0] })));
  });
});

suite("a broken source never reads as a success", () => {
  const broken = {
    unclosed,
    "a misspelt keyword": valid.replace("door between", "dor between"),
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
    expect(r.verdict.toHandle).toEqual([{ stage: "compile", code: "W_EMPTY_PLAN", severity: "warning", span: null }]);
  });

  it("a plan with notes draws, checks, and lists the check's codes", () => {
    const r = run(1, noted);
    expect(r.verdict).toMatchObject({ state: "needs-attention", canDisplay: true, checkComplete: true });
    expect(r.verdict.toHandle).toEqual(lint(noted).map((d) => ({ stage: "lint", ...brief([d])[0] })));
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

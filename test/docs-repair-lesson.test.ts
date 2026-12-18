/**
 * `docs/repair-a-room.md` (card RM9.211) teaches one plan through three saves, and this keeps the lesson true.
 *
 * The page must equal what `scripts/repair-lesson.ts` renders from its inputs
 * (`docs/lessons/repair-a-room/step-{1,2,3}.arch`), so a changed input, message or drawing turns this
 * red until `npx tsx scripts/repair-lesson.ts --write` is run and the diff read. The expectations below
 * are written out, never read from the inputs, so an edit to any input that breaks the lesson fails
 * here: each step's default-lint code set (none, only `W_ROOM_DISCONNECTED`, none); step 2 still
 * compiles and draws every room; step 3 reaches the bedroom again through `d_bed` from the hall,
 * with every room of step 1 kept (the warning is not cleared by deleting the room); each input is the
 * studio's plan with exactly the one edit the lesson names; and the studio's header comment states
 * what default lint reports on it.
 */
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { BEDROOM, body, PAGE, read, renderLesson, STUDIO, STEPS } from "../scripts/repair-lesson.js";

const codes = (src: string): string[] => [...new Set(lint(src).map((d) => String(d.code)))].sort();
const roomIds = (src: string): string[] => describePlan(src).rooms.map((r) => String(r.id));
const [step1, step2, step3] = STEPS.map((s) => read(s.file)) as [string, string, string];
const studio = read(STUDIO);
const DOOR_LINE = "  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out";

describe("docs/repair-a-room.md", () => {
  it("equals what the CLI says about the lesson's three inputs", async () => {
    const page = read(PAGE);
    expect(await renderLesson(page)).toBe(page);
  }, 120_000);

  it("reports no warning, then only W_ROOM_DISCONNECTED, then no warning", () => {
    expect(codes(step1)).toEqual([]);
    expect(codes(step2)).toEqual(["W_ROOM_DISCONNECTED"]);
    expect(codes(step3)).toEqual([]);
  });

  it("points step 2's warning at the bedroom's room statement", () => {
    const [d] = lint(step2);
    expect(d?.span).toBeDefined();
    expect(step2.slice(d!.span!.start, d!.span!.end)).toMatch(new RegExp(`^room id=${BEDROOM}\\b`));
  });

  it("still draws step 2, every room included", () => {
    const out = compile(step2);
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(out.svg).toContain("<svg");
    expect(out.svg).toContain("Bedroom");
    expect(roomIds(step2)).toEqual(roomIds(step1));
    const bed = describePlan(step2).access.rooms.find((r) => r.id === BEDROOM);
    expect(bed?.reachable).toBe(false);
  });

  it("reconnects the bedroom to the hall in step 3, keeping every room", () => {
    expect(roomIds(step3)).toEqual(roomIds(step1));
    const access = describePlan(step3).access;
    expect(access.rooms.find((r) => r.id === BEDROOM)?.reachable).toBe(true);
    const ways = access.edges.filter((e) => e.between.includes(BEDROOM));
    expect(ways.map((e) => [e.doorId, e.kind, [...e.between].sort()])).toEqual([
      ["d_bed", "door", [BEDROOM, "r_hall"]],
    ]);
  });

  it("derives each input from the studio by the one edit the lesson names", () => {
    const plan = body(studio);
    expect(plan.startsWith('plan "Studio 1BR" {')).toBe(true);
    expect(body(step1)).toBe(plan.replace("\n  scale 1:50\n", "\n  scale 1:50\n  paper A3\n"));
    expect(body(step1)).not.toBe(plan);
    expect(body(step1).split("\n")).toContain(DOOR_LINE);
    expect(body(step2)).toBe(body(step1).replace(`${DOOR_LINE}\n`, ""));
    expect(body(step3)).toBe(body(step1));
  });

  it("keeps the studio's header comment true about default lint", () => {
    expect(codes(studio)).toEqual(["W_SCALE_WITHOUT_PAPER"]);
    const header = studio.slice(0, studio.indexOf('plan "Studio 1BR"'));
    expect(header).toContain("Default lint reports one W_SCALE_WITHOUT_PAPER");
    expect(header).not.toMatch(/no warning/);
  });
});

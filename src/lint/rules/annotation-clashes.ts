/**
 * The part of `W_ANNOTATION_OVERLAP` that reads what the drawing did not clear (card RM9.713):
 * a `dims auto` chain number printed over another number, a wall-thickness figure over a number or a wall,
 * and an opening tag over a number, a name or another tag.
 *
 * It asks the drawing's own test ({@link Sheet.under}, `src/annotation-settle.ts`) of the Scene as
 * drawn, so it reports exactly what `settleAnnotations` left, and nothing it cleared. Numbers of one
 * crowd make one report, and so do the tags of one. The drawing's search is bounded, so a message says
 * that the search ended, never that no clear place exists.
 */

import { midpointOf } from "../../algebra/coordinates.js";
import { CLASHES, type Clash, movers, Sheet } from "../../annotation-settle.js";
import type { OverprintItemJson } from "../../diagnostic-json.js";
import type { Diagnostic } from "../../diagnostics.js";
import { echoName } from "../../element-name.js";
import { distPointToWallSegment, segmentsOfWall } from "../../geometry.js";
import type { RDim, ResolvedElement, ResolvedPlan, ROutdoor } from "../../ir.js";
import type { RenderSizes, SceneNode } from "../../scene.js";
import type { SharedScene } from "../../scene-memo.js";
import { type SheetText, sheetText } from "../../sheet-text.js";
import type { LintContext } from "../context.js";
import { openingName } from "../element-phrases.js";
import { citeOverprint } from "../overprint-ref.js";

/** How many numbers of one crowd a message lists before it counts the rest. */
const LISTED = 6;

type Item = Clash["text"];

const UNDER = new Set(Object.values(CLASHES).flat());

const list = (words: readonly string[]): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/** `words` as a list, the first {@link LISTED} by name. */
const capped = (words: readonly string[]): string =>
  list(words.length > LISTED ? [...words.filter((_, i) => i < LISTED), `${words.length - LISTED} more`] : words);

/**
 * Every chain number, thickness figure and tag still printed over something it should not be, in the
 * order they would move, or `null` past the count.
 */
function annotationClashes(
  ir: ResolvedPlan,
  nodes: readonly SceneNode[],
  dims: readonly RDim[],
  sizes: RenderSizes,
): Clash[] | null {
  // Twice the drawing's count, so a storey it could still read through is one the lint can too.
  const sheet = new Sheet(ir, nodes, dims, sizes, 2);
  // Only what a text may be printed over: the lines and symbols are for finding a place.
  if (!sheet.index(sheet.items.filter((i) => UNDER.has(i.kind)))) return null;
  const out: Clash[] = [];
  for (const text of movers(sheet)) {
    const over = sheet.under(text);
    if (sheet.spent) return null;
    if (over.length > 0) out.push({ text, over });
  }
  return out;
}

/** The wall nearest the middle of what `dm` measures: where its report points. */
function wallOf(ctx: LintContext, dm: RDim): ResolvedElement | undefined {
  const mid = midpointOf(dm.from, dm.to);
  let best = Infinity;
  let found: ResolvedElement | undefined;
  for (const w of ctx.ir.walls)
    for (const s of segmentsOfWall(w)) {
      const d = distPointToWallSegment(mid, s);
      if (d < best) [best, found] = [d, w];
    }
  return found ?? ctx.rooms[0];
}

/** The chain numbers (or the tags) still printed over one another, in crowds: two that touch are in one. */
function crowds(clashes: readonly Clash[], kind: "chain" | "tag"): Item[][] {
  const of = new Map<Item, Item[]>();
  for (const { text, over } of clashes)
    for (const o of over) {
      if (text.kind !== kind || (kind === "tag" && o.kind !== kind)) continue;
      const a = of.get(text) ?? [text];
      const b = of.get(o) ?? [o];
      if (a === b) continue;
      const [into, from] = a.length < b.length ? [b, a] : [a, b];
      for (const i of from) into.push(i);
      for (const i of into.length === 2 ? into : from) of.set(i, into);
      of.set(text, into);
      of.set(o, into);
    }
  return [...new Set(of.values())];
}

/** What the drawing printed over something for want of a clear place; `null` past the count. */
export function clashReports(ctx: LintContext, scene: SharedScene, dims: readonly RDim[]): Diagnostic[] | null {
  const { ir } = ctx;
  const clashes = annotationClashes(ir, scene.nodes, dims, scene.sizes);
  if (!clashes) return null;
  const wording = sheetText(ir.sheetText?.entries);
  const out: Diagnostic[] = [];
  const larger = ir.sheet ? "; a larger scale (a smaller number after `1:`) gives the texts more room" : "";
  const said = new Set<string>();
  const report = (
    at: ResolvedElement | undefined,
    message: string,
    hint: string,
    subject: Item,
    over: Item[],
  ): void => {
    // The chains on two sides of a building often carry the same numbers: one report says it.
    if (said.has(message)) return;
    said.add(message);
    out.push(
      citeOverprint(
        {
          severity: "warning",
          code: "W_ANNOTATION_OVERLAP",
          ...(at ? ctx.at(at) : {}),
          message: `${message}: the drawing's search ended without a clear place for ${over[0]!.kind === subject.kind && subject.kind !== "thickness" ? "them all" : subject.kind === "tag" ? "it near its opening" : "it"}.`,
          hints: [hint],
        },
        {
          subject: { ...itemJson(subject, scene), text: subject.value ?? "" },
          over: over.map((o) => itemJson(o, scene)),
        },
      ),
    );
  };

  const tagHint = `Leave \`schedule openings\` out of this drawing${larger}${ir.openingScheduleSizes ? "; without `sizes` the tags are shorter" : ""}.`;
  for (const crowd of crowds(clashes, "chain")) {
    const values = crowd.map((i) => wording.plain(i.value ?? ""));
    const first = crowd.find((i) => i.kind === "chain")!;
    report(
      wallOf(ctx, first.dm!),
      `The dimension figures ${capped(values)} (mm) are printed over one another`,
      crowd.some((i) => i.kind !== "chain") || ir.autoDims === "overall"
        ? `Leave \`dims auto\` out, or move the \`dim\` written there${larger}.`
        : `Write \`dims auto overall\`, which draws one figure on a side${larger}.`,
      first,
      crowd.filter((i) => i !== first),
    );
  }
  for (const crowd of crowds(clashes, "tag")) {
    const first = crowd[0]!;
    report(
      first.opening,
      `The tags ${capped(crowd.map((i) => i.value ?? ""))} are printed over one another`,
      tagHint,
      first,
      crowd.slice(1),
    );
  }
  const told = new Set<Item>();
  for (const { text, over } of clashes) {
    if (text.kind === "chain") continue;
    told.add(text);
    const left = over.filter((o) => !told.has(o) && (text.kind !== "tag" || o.kind !== "tag"));
    if (left.length === 0) continue;
    const things = capped([...new Set(left.map((o) => words(ctx, o, scene, wording)))]);
    if (text.kind === "thickness")
      report(
        wallOf(ctx, text.dm!),
        `The wall-thickness figure ${wording.plain(text.value ?? "")} mm is printed over ${things}`,
        `Write \`dims auto rooms\`, which letters no wall thickness${larger}.`,
        text,
        left,
      );
    else
      report(
        text.opening,
        `The tag ${text.value} of ${openingName(ctx, text.opening!)} is printed over ${things}`,
        tagHint,
        text,
        left,
      );
  }
  return out;
}

/** What stands under a text, as a message names it. */
function words(ctx: LintContext, o: Item, scene: SharedScene, wording: SheetText): string {
  if (o.kind === "wall") return "a wall";
  if (o.kind === "tag") return `the tag ${o.value}`;
  if (o.kind === "thickness") return `the wall-thickness figure ${wording.plain(o.value ?? "")} mm`;
  if (o.kind !== "label" || o.value === undefined)
    return `the dimension figure ${echoName(wording.plain(o.value ?? ""))}`;
  const node = scene.nodes[o.at];
  const room = ctx.rooms.find((r) => r.id === node?.elementId);
  if (room)
    return o.value === room.label ? `the name "${echoName(o.value)}"` : `the area figure of ${ctx.nameOf(room)}`;
  const ground = ctx.ir.elements.find((e): e is ROutdoor => e.kind === "outdoor" && e.id === node?.elementId);
  return ground ? `the label of the ${ground.surface}` : `the label "${echoName(o.value ?? "")}"`;
}

function itemJson(i: Item, scene: SharedScene): OverprintItemJson {
  const text = i.value === undefined ? {} : { text: i.value };
  if (i.kind === "wall") return { kind: "wall" };
  if (i.kind === "tag") return { kind: "opening-tag", id: i.opening!.id, ...text };
  if (i.kind === "chain") return { kind: "dim-chain", ...text };
  if (i.kind === "thickness") return { kind: "dim-thickness", ...text };
  if (i.kind === "label") {
    const { elementId: id, elementKind } = scene.nodes[i.at]!;
    return elementKind === "outdoor"
      ? { kind: "outdoor-label", id, ...text }
      : { kind: "room-label", ...(id === undefined ? {} : { room: id }), ...text };
  }
  return {
    kind: i.value?.startsWith("R") ? "dim-radius" : i.value?.startsWith("φ") ? "dim-diameter" : "dim-text",
    ...text,
  };
}

/** Source spans, primary shapes and their accessible names for annotated drawings.
 * The embed requests neither the metadata nor its SVG attributes. */
import type { Captions } from "./describe/caption.js";
import { labelField } from "./elements/drawing-facets.js";
import type { ResolvedElement, ResolvedPlan, RFurniture, ROutdoor, RRoom } from "./ir.js";
import type { Scene, SceneNode } from "./scene.js";
import { xmlText as xml } from "./text-safe.js";
import type { CompileOptions } from "./types.js";

/** Room id → its authored label, for the rooms that have one. Annotate mode only. */
function roomLabelIndex(ir: ResolvedPlan): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const el of ir.elements) {
    if (el.kind !== "room") continue;
    const label = (el as RRoom).label;
    if (label !== undefined && label !== "") m.set(el.id, label);
  }
  return m;
}

/**
 * The element's human NAME for {@link SceneNode.elementLabel} — what a consumer should
 * call this thing when it cannot show the drawing.
 *
 * The authored `label` always wins, because it is the exact string the drawing itself
 * prints. Furniture and ground surfaces fall back to their `category` / `surface`: an
 * uncatalogued `furniture hammock …` draws no text at all (iron law — a catalogued
 * fixture symbol ignores its `label`), so the catalogue word is the only name the
 * compiler knows, and it is a truer answer than none. `data-arch-label` carries it
 * **verbatim**, the snake_case of the catalogue included, because that attribute answers
 * "what does the plan call this" and the catalogue spelling IS the answer.
 *
 * `derived` records which of the two it was, and exists for exactly one reader: the
 * composed `aria-label`, which is a SENTENCE read aloud and so capitalises a catalogue
 * word ("Furniture Bed") while leaving an authored one exactly as the author cased it. A
 * consumer that wants the raw word still has `data-arch-label`.
 *
 * A door, window or cased opening is named NOTHING. The language gives them no label,
 * so this returns `undefined` and the attribute is simply absent rather than invented.
 */
function elementLabelOf(el: ResolvedPlan["elements"][number]): { label: string; derived: boolean } | undefined {
  const authored = (el as { label?: unknown }).label;
  if (typeof authored === "string" && authored !== "") return { label: authored, derived: false };
  // Which field names an unlabelled element is a per-kind row of `KIND_FACETS.label`.
  const field = labelField(el.kind);
  switch (field) {
    case "category":
      return { label: (el as RFurniture).category, derived: true };
    case "surface":
      return { label: (el as ROutdoor).surface, derived: true };
    case null:
      return undefined;
    default: {
      const unhandled: never = field;
      return unhandled;
    }
  }
}

/** One set of labels and primary shapes per storey. */
export function annotateScene(ir: ResolvedPlan, captions?: Captions) {
  // Annotate-only lookups, built once. `roomLabels` answers "which room is this piece of
  // furniture in, and what is that room called" without a second scan per element;
  // `primaried` enforces the ONE-primary-per-id law across the whole scene rather than
  // per render group, so two groups that somehow share an id still yield one primary.
  const roomLabels = roomLabelIndex(ir);
  const primaried = new Set<string>();
  /** How many unnamed rooms have been seen, so the next one can be told from them. */
  let unnamedRooms = 0;
  return (el: ResolvedElement, rendered: SceneNode[]): SceneNode[] => {
    const span = (el as { span?: SceneNode["span"] }).span;
    const named = elementLabelOf(el);
    const label = named?.label;
    // A room the plan never named gets a POSITION instead, so several of them are still
    // told apart by ear ("Room 1", "Room 2"). Dense and in element order, which is the
    // order the floor polygons reach the document. It is deliberately NOT written to
    // `data-arch-label`: that attribute is what the PLAN calls the element, and the plan
    // calls this one nothing — the ordinal is a naming device for the accessibility
    // tree, and `aria-label` is where naming devices belong.
    const ordinal = el.kind === "room" && label === undefined ? ++unnamedRooms : undefined;
    // The owning room's NAME, not its id — and only for furniture, which is the one
    // element a reader cannot place from its own name ("Bed" — which bed?).
    const roomLabel = el.kind === "furniture" ? roomLabels.get((el as RFurniture).room ?? "") : undefined;
    // The ONE interactive shape: the first primitive that is not TEXT. A room's floor
    // polygon comes first in its own render, a fixture's symbol outline likewise — and
    // a drawn name must never be the focusable node, because a label DESCRIBES a
    // control rather than being one.
    const primary = primaried.has(el.id) ? -1 : rendered.findIndex((n) => n.prim.t !== "text");
    if (primary >= 0) primaried.add(el.id);
    return rendered.map((n, i) => ({
      ...n,
      elementId: el.id,
      elementKind: el.kind,
      span: n.span !== undefined ? n.span : span,
      ...(label !== undefined ? { elementLabel: label } : {}),
      ...(named?.derived ? { elementLabelDerived: true as const } : {}),
      ...(ordinal !== undefined ? { elementOrdinal: ordinal } : {}),
      ...(roomLabel !== undefined ? { elementRoomLabel: roomLabel } : {}),
      ...(i === primary ? { elementPrimary: true as const, ...captions?.clear?.(el) } : {}),
    }));
  };
}

/**
 * The accessible NAME of one plan element: the KIND first, then what the plan calls it,
 * then — for a fixture — the room it stands in. "Room Kitchen" · "Furniture bed, Kitchen"
 * · "Door".
 *
 * The kind leads because this string is read by someone who cannot see the drawing, where
 * a bare "Bed" among thirty controls says nothing about what sort of thing it is; and the
 * room trails a fixture because a family plan has four beds and the room is the half that
 * tells them apart. An element the language names nothing (every door, window and cased
 * opening) is announced by its kind alone — two doors on one plan legitimately share the
 * name "Door", which is what the drawing itself says about them.
 */
function a11yName(node: SceneNode): string {
  const word = cap(node.elementKind ?? "");
  // An AUTHORED label is repeated exactly as the author cased it — it is their words, and
  // "iMac corner" is not ours to retitle. A CATALOGUE word is the compiler's own, and this
  // string is a sentence someone hears, so it opens like one: "Furniture Bed, Bedroom".
  // `data-arch-label` still carries the raw `bed`, for a consumer that wants the token.
  const label =
    node.elementLabelDerived && node.elementLabel !== undefined ? cap(node.elementLabel) : node.elementLabel;
  // A room the plan never named answers to its position instead of to nothing, so a plan
  // with three unnamed rooms does not present three controls all called "Room".
  const named = label ?? (node.elementOrdinal !== undefined ? String(node.elementOrdinal) : undefined);
  const head = named === undefined ? word : word === "" ? named : `${word} ${named}`;
  const detail = node.elementRoomLabel ?? node.clearSizeSpoken;
  return detail !== undefined ? `${head}, ${detail}` : head;
}

/** First letter upper-cased, the rest left exactly as it came. */
const cap = (s: string): string => (s === "" ? "" : s.charAt(0).toUpperCase() + s.slice(1));

/** Add the source and accessibility attributes in serialization order. */
export function annotateSvg(el: string, node: SceneNode, opts: CompileOptions): string {
  const attrs: string[] = [];
  if (node.span) attrs.push(`data-span="${node.span.start}:${node.span.end}"`);
  if (node.elementId !== undefined) {
    attrs.push(`data-arch-id="${xml(node.elementId)}" data-arch-kind="${xml(node.elementKind ?? "")}"`);
    // The element's human name, and the ONE shape that stands for it. Both are
    // plain data an embedder can key off without a second model of the drawing
    // (which is how a consumer's "the polygon, else the first non-text node"
    // guess drifts from what the compiler actually drew).
    if (node.elementLabel !== undefined) attrs.push(`data-arch-label="${xml(node.elementLabel)}"`);
    if (node.elementPrimary) attrs.push(`data-arch-primary=""`);
    // …and, with `accessible` as well, the attributes that make that shape a
    // CONTROL. `tabindex="-1"` is deliberate: the drawing is a roving tabstop
    // group, so the embedder promotes exactly one node to `0` — emitting `0` on
    // every element here would put a hundred tab stops in one page.
    if (opts.accessible) {
      if (node.elementPrimary) {
        attrs.push(`role="button" tabindex="-1" aria-label="${xml(a11yName(node))}"`);
      } else if (node.prim.t === "text") {
        // A drawn label repeats a name its primary node already carries; hidden,
        // it is announced once instead of twice. Never the primary node itself.
        attrs.push(`aria-hidden="true"`);
      }
    }
  }
  // The figure of a `dims auto` dimension belongs to no element, so nothing above named it:
  // a reader met a bare `3400`. It is read as a length with its unit instead
  // (`SceneNode.spoken`, `Dimension 3400 millimetres`; not which span it measures), as one
  // image whose text alternative that is, so the digits are not read a second time.
  if (opts.accessible && node.spoken) attrs.push(`role="img" aria-label="${xml(node.spoken)}"`);
  // A FUNCTION replacement, never a replacement STRING. `String.replace` reads `$&`,
  // `$'`, `` $` `` and `$1` inside a replacement string as substitution patterns, and
  // these attribute values carry author text: a room labelled `$&` spliced the literal
  // `<polygon` back into its own `data-arch-label`, and `$'` would have spliced in the
  // rest of the element — raw quotes and all — which is an attribute breakout. The
  // hazard was unreachable while the only stamped values were digits and identifiers;
  // `data-arch-label` is the first one that can be any string the author wrote.
  // `test/escape-fuzz.test.ts` found it and now pins it.
  if (attrs.length > 0) el = el.replace(/^<[a-z]+/, (tag) => `${tag} ${attrs.join(" ")}`);
  return el;
}

/**
 * The most characters of a caller's `idPrefix` an id carries. The prefix is written into the
 * `<title>` and `<desc>` ids and twice per knock-out mask (its `id` and the `mask="url(#…)"` that
 * reads it), so an unbounded one multiplies the output by its own length. 64 is far past any
 * page's need. Layer groups and hatch patterns take no prefix: their ids are the same in every
 * drawing.
 */
const ACC_ID_PREFIX_MAX = 64;

/**
 * The `<title>`/`<desc>` id prefix for this compile: the caller's `idPrefix` reduced to
 * id-safe characters and to its first {@link ACC_ID_PREFIX_MAX} of them, else `"arch"`.
 * Whitespace is the reason this sanitises rather than
 * rejects — a prefix containing a space would split the `aria-labelledby` token list and
 * silently name the drawing nothing, and a rendering option must never fail a compile.
 */
function accIdPrefix(accessible: CompileOptions["accessible"]): string {
  if (typeof accessible !== "object" || accessible === null) return "arch";
  const cleaned = (accessible.idPrefix ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, ACC_ID_PREFIX_MAX);
  return cleaned === "" ? "arch" : cleaned;
}

export function accessibleSvg(scene: Scene, accessible: CompileOptions["accessible"]) {
  // Opt-in accessibility metadata (ADR 0007 pattern): a self-describing drawing for
  // assistive tech AND machine consumers. `role="img"` + `aria-labelledby` wire the
  // <title>/<desc> emitted just below to fixed, deterministic ids. Off by default →
  // no attributes, output byte-identical. (Inlining several accessible SVGs in one
  // HTML page would duplicate these ids; an embedder that does so should rewrite them.)
  //
  // The ids default to the historical `arch-title`/`arch-desc`; `accessible: { idPrefix }`
  // makes them per-drawing so a page showing several plans does not point every
  // `aria-labelledby` at the first one's title.
  const prefix = accIdPrefix(accessible);
  const titleId = `${prefix}-title`;
  const descId = `${prefix}-desc`;
  return {
    prefix,
    attrs: ` role="img" aria-labelledby="${titleId} ${descId}"`,
    text: `<title id="${titleId}">${xml(scene.name)}</title>\n<desc id="${descId}">${xml(scene.caption ?? "")}</desc>`,
  };
}

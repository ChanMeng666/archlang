/**
 * DXF export backend — a pure serializer of the {@link Scene}. Emits a complete ASCII
 * AutoCAD 2000 (`AC1015`) file: LINE/ARC/CIRCLE/TEXT entities plus the `HATCH` entity
 * (introduced after R12, hence the version) so wall poché survives to CAD as a real hatch, not
 * just boundary lines. Pure, synchronous, zero-dep: DXF is plain text, so this needs no
 * external library and ships in the core. Build a Scene with
 * `toScene(resolve(ast).ir)` (or `compile().scene`). `compile().scene` is the guarded route:
 * `compile()` refuses a drawing past the drawing budget (`E_DRAWING_LIMIT`) before building the
 * Scene, and `toScene()` on a resolved IR does not.
 *
 * The optional A-AREA layer charges the step meter for rooms and their edges before writing
 * any loops. It reads the original room shapes kept beside the Scene.
 *
 * The geometry is NOT re-derived here: door arcs, window panes, and
 * dimension ticks are the very `ScenePrim`s the elements produced. Each primitive
 * maps generically to a DXF entity; the only element-aware step is mapping a draw
 * layer to a DXF layer name. DXF's Y axis points up while ArchLang's points down,
 * so every Y is negated to keep plans right-side-up in CAD.
 *
 * Of the page chrome, the north arrow and the title block are written, each on a layer of its own
 * (`./dxf-sheet-marks.ts`), and the scale bar is not.
 *
 * The HEADER declares the drawing unit (`$INSUNITS` 4 = millimetres, `$MEASUREMENT` 1 =
 * metric), so a CAD program inserts the plan at its true size instead of guessing.
 *
 * ## The AutoCAD 2000 structure
 *
 * AutoCAD and the Open Design Alliance's readers refuse a file headed `AC1015` that is written the
 * R12 way, so the file is a whole R2000 one: HEADER (with `$HANDSEED`), CLASSES, TABLES (VPORT,
 * LTYPE, LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD, each row the format requires
 * among them: layer `0`, the `ByBlock`/`ByLayer` linetypes, the `Standard` styles, the reserved
 * `*Model_Space`/`*Paper_Space` blocks), BLOCKS, ENTITIES and OBJECTS (the root dictionary, the
 * group dictionary, the two layouts, the `Standard` multiline style and the `Normal` plot style
 * every layer names). Every object carries a handle (group 5, 105 on a DIMSTYLE row), its owner's
 * handle (330) and its subclass markers (100); an entity is owned by the block record of model space
 * or of the block it stands in. Handles are hex, numbered in one fixed order per call
 * ({@link Handles}), so the file is a pure function of the Scene.
 *
 * ## Pattern hatches
 *
 * A pattern HATCH names its standard pattern (`ANSI31` …, `src/hatches.ts` `dxfPatternName`) AND
 * carries that pattern's definition lines (78 and the 53/43/44/45/46/79/49 of each line), turned
 * and scaled as AutoCAD writes them, so a reader with no pattern library draws it too. Its scale
 * (41) makes the definition repeat where the SVG pattern's tile does: the SVG's own repeat, from
 * the same `hatchGap`, over the definition's own spacing (`dxfPatternScale`; the definitions and
 * that arithmetic are `./dxf-patterns.ts`). Its angle (52) is the SVG's turn read in the file's
 * y-up axes, where a clockwise screen turn is negative. It carries its own lineweight (370): the
 * width the SVG strokes the pattern with, on paper. A hatch that would draw more short lines than a web
 * viewer takes (`MAX_HATCH_SEGMENTS`) repeats every `k`th SVG repeat instead, `k` the smallest whole
 * number that brings it within (`hatchDensityStep`): in a very large room the CAD pattern is `k` times
 * sparser than the SVG's. A hatch whose lines would hold a length outside
 * the modelling range is written by name and scale alone (78 = 0). A solid fill (`none`, a new
 * wall's fill) is unchanged: no pattern data, the layer's lineweight.
 *
 * Walls are the one place the export knows more than a node says. The drawn walls are ONE
 * joined outline and one fill per material, which no longer say which wall drew which
 * face; a CAD user still wants exterior and interior walls on separate layers. So the wall
 * nodes are re-filed (never redrawn) through {@link classifyWallSet} — see
 * {@link wallRefiling}.
 *
 * Doors, windows, cased openings, catalogued fixtures and dimensions go through {@link Scene.parts}: the nodes an
 * element drew become a `BLOCK` with one `INSERT`, or a `DIMENSION` with its own anonymous block.
 * The entities are the ones a flat file holds, written in the block's frame; nothing is redrawn. A
 * block holds no block and no `INSERT` is an array, so the file stays linear in what the drawing
 * budget bounds, and exploding it gives the flat drawing back. A Scene with no `parts` (hand-built,
 * copied, or an axonometric view) writes that flat file: no block but the two reserved ones.
 */

import type { Point } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { diag } from "../diag.js";
import type { LineType, LineWeight, PathLoop, CadTurn, Scene, SceneNode, ScenePart, SceneWall } from "../scene.js";
import { AREA_BASIS_NOTE, DIM_TICK, doorLeafPen, layerOf, weightWidth } from "../scene.js";
import { sizesAtScale } from "../sheet.js";
import { VIEW_LAYER_NAMES } from "../view/paint.js";
import { VOID_RAIL_LAYER } from "../elements/void.js";
import { ROUTE_STYLES } from "../elements/route.js";
import { isCoreBand } from "./core-band.js";
import { HEADROOM_LAYER } from "../overlays/headroom.js";
import { WOFLV_TABLE_LAYER } from "../overlays/woflv-table.js";
import { ROUTE_KINDS, type RouteKind } from "../ast.js";
import { minorArcDegrees } from "../geometry/dim-side.js";
import { NORTH_ARROW_LAYER, sheetMarks, TITLE_BLOCK_LAYER } from "./dxf-sheet-marks.js";
import { type BoardsField, boardsSeamPoint, DEFAULT_MATERIAL, type HatchSpec, NEW_WORK_FILL } from "../hatches.js";
import { dxfPatternName, hatchHairlineMm, isSolidFill } from "./hatch-facts.js";
import {
  BOARDS_DXF_PATTERN,
  boardsDxfLines,
  boardsDxfScale,
  dxfHatchPenMm,
  dxfPatternLines,
  dxfPatternPhase,
  dxfPatternScale,
  hatchDensityStep,
  printedHatchSegments,
} from "./dxf-patterns.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { areaRooms } from "../scene-drawn.js";
import { roomCurveCount, roomEdges } from "../geometry/room-ring.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import type { RRoom } from "../ir.js";
import { MODEL_RANGE_MM, makeNumFmt, fmt4 as num } from "../num-format.js";
import { fmtLiteral } from "../num-format-literal.js";
import { plainText } from "../text-safe.js";
import { clusterEnd, inkWidth } from "../text-metrics.js";
import { type Box, emptyBox, grow, inkExtent, textBox } from "../text-layout.js";
import { placedLines } from "./text-lines.js";
import type { ClassedWallSet } from "../wall-lowering.js";
import { classifyWallSet } from "../wall-classify.js";
import { keptFor } from "../geometry/joinery-keep.js";

/** Cap height of the drawing sans (Arial 0.716 em, Roboto 0.711 em), as a fraction of its font size. */
const CAP_HEIGHT = 0.716;

/**
 * An entity's handle (group 5) and its owner's (group 330) while its text is being built:
 * {@link placeEntities} replaces each with the real handle once it knows where the entity lands.
 * Both are control characters, which no value can hold (`plainText` blanks every one, and layer,
 * linetype and block names are plain ASCII), so neither can be mistaken for a written value.
 */
const HANDLE = "\u0000H";
const OWNER = "\u0000O";

/**
 * A text value as pure ASCII: every non-ASCII character becomes the `\U+XXXX` escape that
 * AutoCAD and every DXF reader decode for an R2000 file. The file declares no
 * `$DWGCODEPAGE`, so raw UTF-8 bytes were read in the reader's ANSI code page — `Baño`
 * opened as `BaÃ±o`. A character past the BMP (no 4-digit escape) becomes `?`.
 */
export function dxfUnicode(s: string): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out += ch;
    else if (cp > 0xffff) out += "?";
    else out += `\\U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  return out;
}

/** What a CAD program would read as a command: see {@link cadText}. */
const CAD_CODES = /%{2,}|\^|\\(?=U\+[0-9A-Fa-f]{4})|(<>|\[\]|[\\{}])/g;

/**
 * A text value as its group 1 holds it, so that a reader shows the characters the plan wrote (card
 * RM9.527). Read back through ezdxf 1.4.5, strictly and with `recover`:
 *
 * - `%%d` is a degree sign, `%%u` underlines, `%%nnn` is a character: each `%` of a run becomes
 *   `%%%`, the code for one percent sign. A lone `%` is no code.
 * - `^J` is a line break: a caret becomes `^ `, the code for one, wherever it stands, as
 *   Autodesk's DXF reference has it.
 * - A backslash that would start a `\U+XXXX` escape becomes that escape's own `\U+005C`; a reader
 *   decodes those once, on load, before any other code, so nothing else here can be written with one.
 *
 * A DIMENSION's text is an MTEXT (`mtext`), which reads more: a backslash, `{` and `}` are escaped with
 * a backslash, and `<>` (the measured length) and `[]` (the same in alternate units) are parted by an
 * empty group, which draws nothing.
 *
 * Not escaped, for want of a form every reader takes back: `\M+nXXXX`, an old code for one
 * double-byte character. And ezdxf's `plain_text` drops a caret that ends a TEXT, in either form.
 */
function cadText(value: string, mtext = false): string {
  return dxfUnicode(
    plainText(value).replace(CAD_CODES, (code, mtextOnly?: string) => {
      if (code[0] === "%") return "%%%".repeat(code.length);
      if (code === "^") return "^ ";
      if (mtextOnly === undefined) return mtext ? "\\U+005C\\U+005C" : "\\U+005C";
      if (!mtext) return code;
      return code.length === 2 ? `${code[0]}{}${code[1]}` : `\\${code}`;
    }),
  );
}

/** Map a Scene line type to a DXF LTYPE name; undefined (or continuous) → BYLAYER. */
function dxfLineType(t: LineType | undefined): string | undefined {
  switch (t) {
    case "dashed":
      return "DASHED";
    case "center":
      return "CENTER";
    case "hidden":
      return "HIDDEN";
    default:
      return undefined;
  }
}

/** A block's own frame: where it stands in the plan, and the turn that stands it there. */
interface BlockFrame {
  at: Point;
  turn: CadTurn;
}

// At the model limit half a step is under 0.0003 mm. Discarding smaller
// rotation noise keeps repeated copies of one symbol in the same CAD block.
const arcDegrees = makeNumFmt(1e9);

/** An angle in the file's degrees, into a frame turned by `turn`. */
const intoFrame = (deg: number, turn: CadTurn): number => (((deg - turn) % 360) + 360) % 360;

/**
 * What a HATCH fills with: a hatch spec, and for a legend swatch the re-framed tile (`origin`,
 * `zoom`; `src/scene.ts`), which the DXF honours as the SVG does.
 */
type DxfFill = Pick<HatchSpec, "material" | "scale" | "angle"> & {
  origin?: Point;
  zoom?: number;
  boards?: BoardsField;
};

class DxfBuilder {
  private out: string[] = [];

  /**
   * @param used Every layer an entity has referenced, so the LAYER table can declare the
   *   conditional ones. A block's entities add to the file's one set.
   * @param frame The block these entities are written into, when they are not plan coordinates.
   * @param hatchGap The drawing's hatch module (`sizes.hatchGap`), which a pattern HATCH is scaled by.
   */
  constructor(
    readonly used: Set<string>,
    private readonly frame: BlockFrame | undefined,
    readonly hatchGap: number,
  ) {}

  /** A plan point as the file has it: y up and, in a block, in the block's frame. The turn is exact. */
  private xy(p: Point): Point {
    const f = this.frame;
    if (!f) return { x: p.x, y: -p.y };
    const dx = p.x - f.at.x;
    const dy = f.at.y - p.y;
    switch (f.turn) {
      case 0:
        return { x: dx, y: dy };
      case 90:
        return { x: dy, y: -dx };
      case 180:
        return { x: -dx, y: -dy };
      case 270:
        return { x: -dy, y: dx };
    }
  }

  /** An angle in the file's degrees, read from the frame the entities are written in. */
  private deg(a: number): number {
    return this.frame ? intoFrame(a, this.frame.turn) : a;
  }

  /** group-code / value pair. */
  pair(code: number, value: string | number): void {
    this.out.push(String(code), String(value));
  }

  /**
   * Common entity prelude: type, its handle (5) and owner (330), the `AcDbEntity` marker, layer (8),
   * optional linetype (6) and optional lineweight (370; absent is the layer's). The handle and the
   * owner stay {@link HANDLE} and {@link OWNER} until {@link placeEntities} writes the file, so a
   * block's body reads the same wherever it is used.
   */
  private begin(type: string, layer: string, ltype?: string, lineweight?: number): void {
    this.used.add(layer);
    this.pair(0, type);
    this.pair(5, HANDLE);
    this.pair(330, OWNER);
    this.pair(100, "AcDbEntity");
    this.pair(8, layer);
    if (ltype) this.pair(6, ltype);
    if (lineweight !== undefined) this.pair(370, lineweight);
  }

  /** Centreline loop in model space. A bulge belongs to the outgoing edge.
   * Reflecting y reverses the sweep. A whole circle needs two semicircles. */
  roomArea(room: RRoom, lost: { ids: number; labels: number }): void {
    this.begin("LWPOLYLINE", "A-AREA");
    this.pair(100, "AcDbPolyline");
    this.pair(90, room.circle ? 2 : roomCurveCount(room));
    this.pair(70, 1);
    const vertex = (p: Point, bulge = 0) => {
      this.pair(10, fmtLiteral(p.x));
      this.pair(20, fmtLiteral(-p.y));
      if (bulge) this.pair(42, fmtLiteral(bulge));
    };
    if (room.circle) {
      const { c, r } = room.circle;
      vertex({ x: c.x + r, y: c.y }, -1);
      vertex({ x: c.x - r, y: c.y }, -1);
    } else {
      for (const e of roomEdges(room))
        if (e.t === "line") vertex(e.a);
        else vertex(e.arc.a, -Math.tan(e.arc.sweep / 4));
    }
    // One 16 KiB allowance for the whole entity. Reserve 16 bytes for the
    // ARCHLANG application record and 8 per string for type, length, code
    // page and terminator. 64 records of up to 250 ASCII bytes suffice.
    const chunk = 250;
    let left = 16_384 - 16 - 64 * 8 - '["",""]'.length;
    // Keep the id first. Keep only complete clusters and their JSON escapes.
    // Escape a literal backslash too so CAD cannot interpret a literal \U+XXXX.
    const take = (value: string, field: "ids" | "labels"): string => {
      let encoded = "";
      let offset = 0;
      let end = 0;
      let complete = 0;
      for (const c of value) {
        chargeSteps(1);
        if (offset === end) {
          end = clusterEnd(value, offset);
          complete = encoded.length;
        }
        offset += c.length;
        const part = JSON.stringify(c)
          .slice(1, -1)
          .replace(/\\\\|[^ -~]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
        if (part.length > left) {
          lost[field]++;
          left += encoded.length - complete;
          return encoded.slice(0, complete);
        }
        left -= part.length;
        encoded += part;
      }
      return encoded;
    };
    const data = `["${take(room.id, "ids")}","${take(room.label ?? "", "labels")}"]`;
    this.pair(1001, "ARCHLANG");
    for (let i = 0; i < data.length; i += chunk) {
      chargeSteps(1);
      this.pair(1000, data.slice(i, i + chunk));
    }
  }

  /** A point as a pair of group codes, `code` and `code + 10`. */
  private point(code: number, p: Point): void {
    const q = this.xy(p);
    this.pair(code, num(q.x));
    this.pair(code + 10, num(q.y));
  }

  line(layer: string, a: Point, b: Point, ltype?: string): void {
    this.begin("LINE", layer, ltype);
    this.pair(100, "AcDbLine");
    this.point(10, a);
    this.point(11, b);
  }

  arc(layer: string, center: Point, radius: number, startDeg: number, endDeg: number, ltype?: string): void {
    this.begin("ARC", layer, ltype);
    this.pair(100, "AcDbCircle");
    this.point(10, center);
    this.pair(40, num(radius));
    this.pair(100, "AcDbArc");
    // A half step at four decimal degrees moves a 30 km arc end by 26 mm.
    const start = this.deg(startDeg);
    const end = this.deg(endDeg);
    const a = Number(arcDegrees(start));
    const b = Number(arcDegrees(end));
    // Do not round a positive sweep to zero, even across 360 degrees.
    const collapsed = intoFrame(a, 0) === intoFrame(b, 0);
    this.pair(50, fmtLiteral(collapsed ? start : a));
    this.pair(51, fmtLiteral(collapsed ? end : b));
  }

  /** A native CIRCLE entity (an axis bubble), so CAD sees a circle, not two arcs. */
  circle(layer: string, center: Point, radius: number, ltype?: string): void {
    this.begin("CIRCLE", layer, ltype);
    this.pair(100, "AcDbCircle");
    this.point(10, center);
    this.pair(40, num(radius));
  }

  /** One reference to a block, standing at `at`, turned by `turn`. */
  insert(layer: string, name: string, at: Point, turn: CadTurn): void {
    this.begin("INSERT", layer);
    this.pair(100, "AcDbBlockReference");
    this.pair(2, name);
    this.point(10, at);
    if (turn !== 0) this.pair(50, turn);
  }

  /**
   * A rotated linear DIMENSION (type 0). 160 is the type plus bit 32, the block is this dimension's
   * own, and bit 128, the number stands where the drawing put it, so a reader that shows the block
   * and a reader that lays the dimension out again agree on where the number is. `block` holds what
   * the drawing drew. With no `text`, group 1 stays absent and a reader shows its own measure; an
   * empty text is a single space, the format's way to say no number, since "" means the measure. A text drawn in `lines` has a
   * break (`\\P`) between each two, so a reader that lays it out again keeps them apart.
   */
  dimension(
    layer: string,
    block: string,
    part: Dimension,
    textAt: Point,
    style: string,
    lines?: readonly string[],
  ): void {
    this.begin("DIMENSION", layer);
    this.pair(100, "AcDbDimension");
    this.pair(2, block);
    this.point(10, part.line);
    this.point(11, textAt);
    this.pair(70, 160);
    if (part.text !== undefined) this.pair(1, (lines ?? [part.text]).map((l) => cadText(l, true)).join("\\P") || " ");
    this.pair(3, style);
    this.pair(100, "AcDbAlignedDimension");
    this.point(13, part.a);
    this.point(14, part.b);
    this.pair(50, num(part.angle));
    this.pair(100, "AcDbRotatedDimension");
  }

  /**
   * A TEXT entity placed the way the Scene placed it. Every Scene text is vertically centred
   * on `at` (`baseline: "central"`) and anchored at its start, middle or end, so the entity
   * carries that justification (72 horizontal, 73 = 2 middle) and `at` as its alignment
   * point (11/21). Without them a CAD program draws every label left-aligned on its
   * baseline from `at`: a centred room name lands half its width to the right, and a
   * right-aligned schedule column runs into the next one. `rotate` is the Scene's
   * clockwise-on-screen angle; DXF angles turn the other way (Y is flipped), hence the sign.
   */
  text(
    layer: string,
    at: Point,
    height: number,
    value: string,
    align: { anchor: "start" | "middle" | "end"; rotate?: number },
    ltype?: string,
  ): void {
    this.begin("TEXT", layer, ltype);
    this.pair(100, "AcDbText");
    this.point(10, at);
    // A DXF text height is the height of a CAPITAL letter, an SVG/PDF font size the em; a
    // TEXT given the font size draws about 1.4x larger than the PDF and overruns the room
    // or column the layout fitted it to.
    this.pair(40, num(height * CAP_HEIGHT));
    // DXF is a line-oriented group-code stream, so ANY control character in the
    // value would desynchronize a reader (LF and CR both end a record) or drive a
    // terminal (ESC). `plainText` blanks every one of them — for a newline that is
    // exactly the space this line has always substituted, so output is unchanged.
    this.pair(1, cadText(value));
    const angle = this.deg(align.rotate ? ((-align.rotate % 360) + 360) % 360 : 0);
    if (angle) this.pair(50, num(angle));
    this.pair(72, align.anchor === "start" ? 0 : align.anchor === "middle" ? 1 : 2);
    this.point(11, at);
    // The vertical alignment belongs to the second `AcDbText` subclass, so it follows that marker.
    this.pair(100, "AcDbText");
    this.pair(73, 2);
  }

  /** Closed loop of points as a chain of LINEs (no LWPOLYLINE). */
  loop(layer: string, pts: Point[], ltype?: string): void {
    for (let i = 0; i < pts.length; i++) {
      this.line(layer, pts[i]!, pts[(i + 1) % pts.length]!, ltype);
    }
  }

  /**
   * A real HATCH entity (AutoCAD 2000+). Each region loop becomes a closed
   * polyline boundary path; the fill's material names a predefined pattern (group 2).
   * A solid material is a solid fill (70=1) and nothing more. A pattern carries its angle and
   * scale (52/41), its definition lines (78, then 53/43/44/45/46/79/49 per line; see the module
   * comment, "Pattern hatches") and its own lineweight (370).
   * Hatch style 75=0 (odd-parity) so multi-loop regions render holes correctly.
   */
  hatch(layer: string, loops: Point[][], fill: DxfFill): void {
    if (fill.boards) {
      // A legend swatch re-frames the field as the SVG does: page = origin + zoom * field, so the
      // seams fall where the swatch's tile draws them, not where the room's do.
      const z = fill.zoom ?? 1;
      const o = fill.origin ?? { x: 0, y: 0 };
      const b = fill.boards;
      const field =
        fill.origin === undefined && z === 1
          ? b
          : {
              width: z * b.width,
              joint: z * b.joint,
              angle: b.angle,
              origin: { x: o.x + z * b.origin.x, y: o.y + z * b.origin.y },
            };
      this.boardsHatch(layer, loops, field);
      return;
    }
    const solid = isSolidFill(fill.material);
    this.begin(
      "HATCH",
      layer,
      undefined,
      solid ? undefined : dxfLineweight(dxfHatchPenMm(fill.material, PAPER_PENS.thin)),
    );
    this.pair(100, "AcDbHatch");
    this.pair(10, 0);
    this.pair(20, 0);
    this.pair(30, 0); // elevation point
    this.pair(210, 0);
    this.pair(220, 0);
    this.pair(230, 1); // extrusion
    this.pair(2, dxfPatternName(fill.material));
    this.pair(70, solid ? 1 : 0);
    this.pair(71, 0); // non-associative
    this.pair(91, loops.length); // boundary path count
    for (const loop of loops) {
      this.pair(92, 2); // polyline boundary
      this.pair(72, 0); // no bulge
      this.pair(73, 1); // closed
      this.pair(93, loop.length); // vertex count
      for (const p of loop) this.point(10, p);
      this.pair(97, 0); // source boundary objects
    }
    this.pair(75, 0); // hatch style: normal (odd parity)
    this.pair(76, 1); // pattern type: predefined
    if (!solid) {
      // The SVG turns its pattern clockwise on screen (y down); the file's y is up, so the same
      // turn is counter-clockwise by minus the angle. Into a block's frame like every angle.
      const turn = this.deg(((-fill.angle % 360) + 360) % 360);
      // The SVG's repeat, made sparser by a whole number when the hatch would draw more short lines
      // than a web viewer takes ({@link hatchDensityStep}: every kth line still lies on the SVG's).
      const fileLoops = loops.map((loop) =>
        loop.map((p) => {
          const q = this.xy(p);
          return { x: Number(num(q.x)), y: Number(num(q.y)) };
        }),
      );
      const base = dxfPatternScale(fill, this.hatchGap, fill.zoom);
      const scale = base * hatchDensityStep(fill.material, base, turn, fileLoops);
      // The pattern origin: the plan's, or a legend swatch's re-framed tile origin, moved to where the
      // SVG tile draws its first line (`dxfPatternPhase`; zero for most patterns).
      const at = fill.origin ?? { x: 0, y: 0 };
      const phase = dxfPatternPhase(fill, this.hatchGap, fill.zoom);
      const o = this.xy({ x: at.x + phase.x, y: at.y + phase.y });
      const lines = dxfPatternLines(fill.material, scale, turn).map((l) => ({
        ...l,
        base: [o.x + l.base[0], o.y + l.base[1]] as const,
      }));
      // Every length the file holds stays within the modelling range. A pattern repeat is a tile,
      // which the resolver holds to the range, but a definition's long gaps and lattice offsets are
      // many repeats (`GRAVEL`'s longest gap is about 31 of its tiles), so on a drawing kilometres
      // across a line can leave it. Such a hatch is written by its name and scale alone, never with
      // a length out of range: AutoCAD still draws it from its pattern file, but ezdxf and the ODA
      // converter, which hold none, draw nothing (ODA's audit deletes it). The scale itself stays in
      // range: the SVG's repeat is a tile the resolver holds to the range, and a definition's spacing is
      // at least 1.5875 mm (`DOTS`), so the scale at k = 1 is below it; `k` > 1 only for a hatch
      // denser than the bound, where the smallest such k leaves fewer than one line per 50,000th of
      // the region across, far inside the range.
      const inRange = (v: number): boolean => Math.abs(v) <= MODEL_RANGE_MM;
      // A definition whose lines print no distance apart (a pattern scaled below what four decimals
      // hold) draws without number: it goes by name alone too.
      const fits =
        Number.isFinite(printedHatchSegments(fill.material, scale, turn, fileLoops)) &&
        inRange(scale) &&
        lines.every((l) => l.base.every(inRange) && l.offset.every(inRange) && l.dashes.every(inRange));
      const written = fits ? lines : [];
      this.pair(52, num(turn)); // pattern angle (deg)
      this.pair(41, num(scale)); // pattern scale
      this.pair(77, 0); // not doubled
      this.pair(78, written.length); // pattern definition lines
      for (const l of written) {
        this.pair(53, num(l.angle));
        this.pair(43, num(l.base[0]));
        this.pair(44, num(l.base[1]));
        this.pair(45, num(l.offset[0]));
        this.pair(46, num(l.offset[1]));
        this.pair(79, l.dashes.length);
        for (const d of l.dashes) this.pair(49, num(d));
      }
    }
    this.pair(98, 0); // seed points
  }

  /**
   * A `floor boards` field as a native HATCH: the `LINE` pattern, one definition line
   * whose family repeats at the board pitch, turned to the seams' direction and laid from a seam, so
   * the file's seams fall where the SVG's do. The SVG's angle is clockwise on a y-down page; the
   * file's y is up, so the seams run at minus that angle, into a block's frame like every angle. A
   * seam lies half a pitch across the boards from the origin, which is on a board's centre line. The
   * resolver refuses a field too dense for `MAX_HATCH_SEGMENTS` (`E_FLOOR_BOARDS`), so the
   * pitch is never thinned here.
   */
  private boardsHatch(layer: string, loops: Point[][], b: BoardsField): void {
    const pitch = b.width + b.joint;
    this.begin("HATCH", layer, undefined, dxfLineweight(hatchHairlineMm(PAPER_PENS.thin)));
    this.pair(100, "AcDbHatch");
    this.pair(10, 0);
    this.pair(20, 0);
    this.pair(30, 0);
    this.pair(210, 0);
    this.pair(220, 0);
    this.pair(230, 1);
    this.pair(2, BOARDS_DXF_PATTERN);
    this.pair(70, 0);
    this.pair(71, 0);
    this.pair(91, loops.length);
    for (const loop of loops) {
      this.pair(92, 2);
      this.pair(72, 0);
      this.pair(73, 1);
      this.pair(93, loop.length);
      for (const p of loop) this.point(10, p);
      this.pair(97, 0);
    }
    this.pair(75, 0);
    this.pair(76, 1);
    const turn = this.deg(((-b.angle % 360) + 360) % 360);
    const scale = boardsDxfScale(pitch);
    const seam = this.xy(boardsSeamPoint(b, pitch));
    const lines = boardsDxfLines(scale, turn).map((l) => ({
      ...l,
      base: [seam.x + l.base[0], seam.y + l.base[1]] as const,
    }));
    this.pair(52, num(turn));
    this.pair(41, num(scale));
    this.pair(77, 0);
    this.pair(78, lines.length);
    for (const l of lines) {
      this.pair(53, num(l.angle));
      this.pair(43, num(l.base[0]));
      this.pair(44, num(l.base[1]));
      this.pair(45, num(l.offset[0]));
      this.pair(46, num(l.offset[1]));
      this.pair(79, l.dashes.length);
      for (const d of l.dashes) this.pair(49, num(d));
    }
    this.pair(98, 0);
  }

  toString(): string {
    return this.out.join("\n") + "\n";
  }

  /** True while nothing has been written. */
  get empty(): boolean {
    return this.out.length === 0;
  }
}

/** CAD layers and their DXF colour numbers (group code 62).
 *
 * Every layer any node can land on must be declared here: the pass defaults from
 * `aiaLayer()` **and** the per-node `layerName` overrides (`A-COLS`, the two
 * `A-FLOR-*` shaft sublayers, `A-ROOF`, and the ground layers). An entity
 * referencing an undeclared layer is only tolerated because most readers auto-create it.
 *
 * **`test/export-dxf.test.ts` pins the closure in both directions — but a closure test is
 * only as strong as the fixture it runs on.** A layer missing from this table stays
 * invisible to a closure test whose fixture never draws it, so the `allPasses` fixture
 * carries one of every element that sets a `layerName` — the only version of this gate
 * that can catch the next one.
 *
 * ## Discipline prefixes
 *
 * `A-` is architectural. The ground layers use
 * the other two standard NCS disciplines, and they earn them: `L-` is LANDSCAPE (planting
 * and hard landscape) and `C-` is CIVIL (the property line). A CAD user freezes by
 * discipline, so putting a lawn on an `A-` layer would hide it behind the wrong switch.
 *
 * ## Walls: exterior and interior
 *
 * Walls go on `A-WALL-EXTR` or `A-WALL-INTR` (see {@link wallLayerOf}), never on the pass
 * default `A-WALL`, so a CAD user can freeze the partitions and keep the envelope. Both
 * keep `A-WALL`'s colour 7: a plot style maps colour to pen weight, so the plotted drawing
 * is unchanged and the split is purely a switch. `A-WALL` itself is declared only on a
 * drawing that still uses it (a hand-built Scene that carries no `walls`).
 *
 * ## Lineweights
 *
 * Each layer names the pen its main linework is drawn with in the SVG and PDF ({@link LayerPen}),
 * and the LAYER record's group 370 is that pen's width on paper, snapped by {@link dxfLineweight}.
 * There is no second table of millimetres: change a pen in `weightWidth` or `SHEET_MM` and the
 * DXF follows. Where a layer draws two pens, an outline and its detail (a furniture symbol's
 * `thin` outline and `extraThin` cushions, a door's panel and its `extraThin` arc), the
 * layer takes the outline's. `A-ANNO` is the same case: its `thin` lines are the marks
 * themselves, its `extraThin` ones their detail. `test/export-dxf.test.ts` holds every layer to a pen the Scene
 * actually draws on it over `examples/`. */
interface DxfLayer {
  name: string;
  color: number;
  pen: LayerPen;
  /** The layer's own linetype (group 6); absent, `CONTINUOUS`. */
  ltype?: string;
}

/** A layer's pen: a step of the {@link LineWeight} ramp, or the door pen ({@link doorLeafPen}). */
export type LayerPen = LineWeight | "doorLeaf";

/**
 * The drafting pens in paper millimetres: the sheet sizes at 1:1 with the theme's pen
 * multiplier at 1, so `heavy` 0.5, `medium` 0.3, `thin` 0.18, `extraThin` 0.13 and the door
 * pen 0.234. A plotted lineweight is ink on paper, whatever scale the drawing is printed at.
 */
const PAPER_PENS = sizesAtScale(1, 1);

/** A {@link LayerPen}'s width on paper, in mm. */
export function layerPenMm(pen: LayerPen): number {
  return pen === "doorLeaf" ? doorLeafPen(PAPER_PENS) : weightWidth(pen, PAPER_PENS);
}

/**
 * The lineweights a DXF accepts in group 370, in hundredths of a millimetre (the AutoCAD
 * `LWEIGHT` enumeration). Any other value is invalid: a reader may reject the file or reset it.
 * The ISO 128 pens 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4 and 2 mm are all in it.
 */
export const DXF_LINEWEIGHTS: readonly number[] = [
  0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211,
];

/**
 * A width in mm as a group-370 lineweight: the nearest value of {@link DXF_LINEWEIGHTS}
 * (a tie goes to the heavier), so 0.234 mm, the door pen, is 25. Clamped to the range.
 */
export function dxfLineweight(mm: number): number {
  // Hundredths, rounded to 1e-9 so a float product (0.565 × 100 = 56.49999…) still meets its tie.
  const h = Math.round(mm * 1e11) / 1e9;
  let best = DXF_LINEWEIGHTS[0]!;
  for (const v of DXF_LINEWEIGHTS) if (Math.abs(v - h) <= Math.abs(best - h)) best = v;
  return best;
}

const AIA_LAYERS: DxfLayer[] = [
  { name: "A-WALL-EXTR", color: 7, pen: "heavy" },
  { name: "A-WALL-INTR", color: 7, pen: "heavy" },
  // The room boundary: the SVG fills the floor and strokes no outline, so it takes the thin pen.
  { name: "A-FLOR", color: 8, pen: "thin" },
  { name: "A-FLOR-STRS", color: 3, pen: "thin" },
  { name: "A-FLOR-EVTR", color: 3, pen: "thin" },
  // A floor VOID and a BALCONY slab — both floor-plate sublayers.
  { name: "A-FLOR-OVHD", color: 8, pen: "thin" },
  { name: "A-FLOR-BALC", color: 8, pen: "extraThin" },
  { name: "A-GRID", color: 4, pen: "thin" },
  { name: "A-FURN", color: 3, pen: "thin" },
  { name: "A-COLS", color: 1, pen: "thin" },
  { name: "A-DOOR", color: 4, pen: "doorLeaf" },
  { name: "A-GLAZ", color: 5, pen: "thin" },
  { name: "A-ROOF", color: 8, pen: "thin" },
  { name: "A-ANNO-TEXT", color: 6, pen: "thin" },
  { name: "A-ANNO-DIMS", color: 2, pen: "thin" },
  { name: "A-ANNO", color: 8, pen: "thin" },
  // Landscape: planting green, hard landscape grey.
  { name: "L-PLNT", color: 3, pen: "extraThin" },
  { name: "L-SITE", color: 8, pen: "extraThin" },
  // Civil: the property line, in the magenta a lot line conventionally takes.
  { name: "C-PROP", color: 6, pen: "thin" },
];

/**
 * The axonometric view's layers, declared **only on a drawing that uses them**.
 *
 * `V-` is deliberately outside the `A-`/`L-`/`C-` NCS discipline namespace above: a CAD
 * user freezes by discipline, and an illustrative 3D view is not a discipline's drawing —
 * putting an extruded wall on `A-WALL` would make it appear and disappear with the
 * architectural plan it is not part of.
 *
 * They are conditional rather than static because the guard that caught `A-ROOF`'s
 * two-release absence is "declares no dead layer", and three rows a plan drawing can
 * never reach would be exactly that. A plan-view DXF is therefore byte-identical: the
 * table only grows when a `V-` node is present. The names come from `src/view/paint.ts`
 * rather than being retyped here.
 */
const VIEW_LAYER_STYLES: Record<string, { color: number; pen: LayerPen }> = {
  "V-3D-WALL": { color: 7, pen: "medium" },
  "V-3D-FLOR": { color: 8, pen: "thin" },
  "V-3D-GLAZ": { color: 5, pen: "thin" },
};

/** Dash definitions (drawing units = mm): name, descriptive text, and pattern.
 *  Positive = dash, negative = gap. Solid CONTINUOUS has an empty pattern. */
const LTYPES: { name: string; desc: string; pattern: number[] }[] = [
  { name: "CONTINUOUS", desc: "Solid line", pattern: [] },
  { name: "DASHED", desc: "Dashed", pattern: [200, -100] },
  { name: "CENTER", desc: "Center", pattern: [400, -100, 100, -100] },
  { name: "HIDDEN", desc: "Hidden", pattern: [100, -100] },
];

/** The pass-default wall layer, declared only when an entity still lands on it. */
const PLAIN_WALL_LAYER: DxfLayer = { name: "A-WALL", color: 7, pen: "heavy" };

/** The two wall layers, in the order their entities are written — and in PRIORITY order:
 *  exterior first, so an equal-thickness junction of the same hatch (material, scale and
 *  angle) is the envelope's (see
 *  `classifyWallSet`), whatever the other wall's category is called. */
const WALL_CLASS_LAYERS = ["A-WALL-EXTR", "A-WALL-INTR"] as const;

/**
 * A wall's CAD layer: `A-WALL-EXTR` for a wall of category `exterior`, `A-WALL-INTR` for
 * every other wall.
 *
 * This is the rule the core already reads everywhere it asks "is this an outside wall": a
 * door on an `exterior` host opens to the outside (`src/analyze.ts`), a roof follows the
 * closed `exterior` ring (`src/elements/roof.ts`), `dims auto` chains the openings of
 * `exterior` walls (`src/facade.ts`), `suggest` proposes entrances on them
 * (`src/suggest.ts`). Re-deriving "exterior" from the geometry here would let the CAD
 * layers disagree with all four; a plan that names its envelope otherwise files every wall
 * on `A-WALL-INTR`, exactly as it gets no entrance and no roof ring.
 */
const wallLayerOf = (w: SceneWall): string => (w.category === "exterior" ? WALL_CLASS_LAYERS[0] : WALL_CLASS_LAYERS[1]);

/**
 * The remodel wall layers (preview-and-remodel B3b), the AIA status modifiers: `A-WALL-NEWW` for a
 * `status new` wall and `A-WALL-DEMO` for a `status demolish` one. Declared only when an entity
 * lands on one, so a plan that writes no status declares exactly the layers it always did.
 */
const NEW_WALL_LAYER: DxfLayer = { name: "A-WALL-NEWW", color: 7, pen: "heavy" };
const DEMO_WALL_LAYER: DxfLayer = { name: "A-WALL-DEMO", color: 8, pen: "heavy" };

/**
 * The layers of walls annotated `load_bearing` (RM9.63), used only under {@link toDxf}'s
 * `loadBearingLayer`: `A-WALL-LOAD` for an annotated wall with no status or `status existing`,
 * `A-WALL-LOAD-NEWW` for a `status new` one and `A-WALL-LOAD-DEMO` for a `status demolish` one, so
 * both things said of the wall stay readable. Each is declared only when an entity lands on it. The
 * layer records the author's annotation and is no structural statement about the wall.
 */
const LOAD_WALL_LAYER: DxfLayer = { name: "A-WALL-LOAD", color: 7, pen: "heavy" };
const LOAD_NEW_WALL_LAYER: DxfLayer = { name: "A-WALL-LOAD-NEWW", color: 7, pen: "heavy" };
const LOAD_DEMO_WALL_LAYER: DxfLayer = { name: "A-WALL-LOAD-DEMO", color: 8, pen: "heavy" };

// Joinery breaks ties by class order. Keep each marked exterior separate until
// its hatch and face have been split, then use the load layer for its status.
const LOAD_EXTERIOR = "load-exterior";
const LOAD_NEW_EXTERIOR = "load-new-exterior";
const LOAD_DEMO_EXTERIOR = "load-demo-exterior";
function classLayer(cls: string): string {
  if (cls === LOAD_EXTERIOR) return LOAD_WALL_LAYER.name;
  if (cls === LOAD_NEW_EXTERIOR) return LOAD_NEW_WALL_LAYER.name;
  if (cls === LOAD_DEMO_EXTERIOR) return LOAD_DEMO_WALL_LAYER.name;
  return cls;
}

/** A void's railing layer (`elements/void.ts`), declared only when a railing is drawn: the
 *  railing is stroked `extraThin`. */
const RAIL_LAYER: DxfLayer = { name: VOID_RAIL_LAYER, color: 8, pen: "extraThin" };

/** A standing wall's layer: a `status new` wall on `A-WALL-NEWW`, every other one by
 *  {@link wallLayerOf} (an `existing` wall, or one with no status, where it always was). */
const standingLayerOf = (w: SceneWall): string => (w.status === "new" ? NEW_WALL_LAYER.name : wallLayerOf(w));

/**
 * The route layers (RM9.79), one per kind under the site prefix, declared only on a drawing that
 * draws a route of that kind, so every other DXF is byte-identical. The pen is the kind's own; a
 * `service` route's layer takes the `DASHED` linetype its entities are drawn in. Colours: green for
 * people, grey for vehicles, red for fire access, blue for services.
 */
const ROUTE_LAYER_COLORS: Readonly<Record<RouteKind, number>> = { ped: 3, veh: 8, fire: 1, service: 5 };
const ROUTE_DXF_LAYERS: DxfLayer[] = ROUTE_KINDS.map((k) => ({
  name: ROUTE_STYLES[k].layer,
  color: ROUTE_LAYER_COLORS[k],
  pen: ROUTE_STYLES[k].weight,
  ...(ROUTE_STYLES[k].dashed ? { ltype: "DASHED" } : {}),
}));

/**
 * The headroom lines' layer (RM9.74, `overlays: ["headroom"]`), declared only on a drawing that draws
 * them, so every other DXF is byte-identical: the `extraThin` pen and the `HIDDEN` linetype of the
 * 2.00 m lines (a 1.00 m line names `CENTER` itself, a 0.00 m line `CONTINUOUS`); grey, as the eaves outline on `A-ROOF` and the
 * other annotation. Its row and its entities take their handles after every other (see {@link toDxf}).
 */
const HEADROOM_DXF_LAYER: DxfLayer = { name: HEADROOM_LAYER, color: 8, pen: "extraThin", ltype: "HIDDEN" };

/**
 * The WoFlV table's layer (RM9.75, `overlays: ["woflv"]`), declared only on a drawing that draws it: the
 * `thin` pen and grey of the other tables on `A-ANNO`. Its row and entities take their handles after every
 * other, the headroom lines' included (see {@link toDxf}).
 */
const WOFLV_DXF_LAYER: DxfLayer = { name: WOFLV_TABLE_LAYER, color: 8, pen: "thin" };

/**
 * The sheet marks' layers, one each so a CAD user freezes either alone: the north arrow and the title
 * block, `thin` and grey as the rest of `A-ANNO`. Each is declared only on a drawing that draws its
 * mark ({@link sheetMarks}).
 */
const NORTH_DXF_LAYER: DxfLayer = { name: NORTH_ARROW_LAYER, color: 8, pen: "thin" };
const TITLE_DXF_LAYER: DxfLayer = { name: TITLE_BLOCK_LAYER, color: 8, pen: "thin" };

/**
 * The opt-in layers written apart, after every other entity and table row, in this order: each one's
 * entities, then its row, so a layer earlier in the list numbers as it does without the later ones.
 */
const DRAWN_LAST: readonly DxfLayer[] = [HEADROOM_DXF_LAYER, WOFLV_DXF_LAYER];

/** The LAYER rows this drawing declares: the static AIA set, plus `A-WALL`, the remodel wall
 *  layers, the railing layer and any `V-` view layer only when an entity actually references it (see
 *  {@link VIEW_LAYER_STYLES}). */
function layerRows(used: ReadonlySet<string>): DxfLayer[] {
  const extra: DxfLayer[] = VIEW_LAYER_NAMES.filter((n) => used.has(n)).map((name) => {
    const style = VIEW_LAYER_STYLES[name];
    return { name, color: style?.color ?? 7, pen: style?.pen ?? "thin" };
  });
  const [extr, intr, ...rest] = AIA_LAYERS;
  const remodel = [NEW_WALL_LAYER, DEMO_WALL_LAYER, LOAD_WALL_LAYER, LOAD_NEW_WALL_LAYER, LOAD_DEMO_WALL_LAYER].filter(
    (l) => used.has(l.name),
  );
  const rail = used.has(RAIL_LAYER.name) ? [RAIL_LAYER] : [];
  const routes = ROUTE_DXF_LAYERS.filter((l) => used.has(l.name));
  return [
    ...(used.has(PLAIN_WALL_LAYER.name) ? [PLAIN_WALL_LAYER] : []),
    extr!,
    intr!,
    ...remodel,
    ...rest,
    ...rail,
    ...routes,
    ...extra,
    ...[NORTH_DXF_LAYER, TITLE_DXF_LAYER].filter((l) => used.has(l.name)),
  ];
}

/** The dimension style every `DIMENSION` names, written only on a file that holds one. */
const DIM_STYLE = "ARCHLANG";

/** The sizes of the {@link DIM_STYLE} row, on a file that holds a `DIMENSION`. */
interface DimStyleSizes {
  text: number;
  tick: number;
}

/**
 * The file's handles, one sequence per {@link toDxf} call, taken in a fixed order: a pure
 * function of the Scene. Hex, upper case, from 1 (0 is the format's "no owner").
 */
class Handles {
  private n = 0;

  next(): string {
    this.n += 1;
    return this.n.toString(16).toUpperCase();
  }

  /** `$HANDSEED`: the next handle free, above every handle written. */
  get seed(): string {
    return (this.n + 1).toString(16).toUpperCase();
  }
}

/** The objects every file holds, whatever it draws. Their handles are taken first, in this order. */
const FIXED_OBJECTS = [
  "vportTable",
  "ltypeTable",
  "layerTable",
  "styleTable",
  "viewTable",
  "ucsTable",
  "appidTable",
  "dimstyleTable",
  "blockRecordTable",
  "vportActive",
  "ltypeByBlock",
  "ltypeByLayer",
  "layerZero",
  "styleStandard",
  "appidAcad",
  "dimStandard",
  "modelRecord",
  "paperRecord",
  "rootDict",
  "groupDict",
  "layoutDict",
  "mlineDict",
  "plotStyleDict",
  "plotStyleNormal",
  "modelLayout",
  "paperLayout",
  "mlineStandard",
] as const;

type FixedHandles = Record<(typeof FIXED_OBJECTS)[number], string>;

function fixedHandles(h: Handles): FixedHandles {
  const out = {} as FixedHandles;
  for (const k of FIXED_OBJECTS) out[k] = h.next();
  return out;
}

/** A pair writer into `out`. */
type Pairs = (code: number, value: string | number) => void;
const pairsInto =
  (out: string[]): Pairs =>
  (c, v) =>
    out.push(String(c), String(v));

/** A symbol table's head: name, handle, no owner, the `AcDbSymbolTable` marker and its row count. */
function tableHead(p: Pairs, name: string, handle: string, count: number): void {
  p(0, "TABLE");
  p(2, name);
  p(5, handle);
  p(330, 0);
  p(100, "AcDbSymbolTable");
  p(70, count);
}

/** A symbol table row's head: its handle (group 5, or 105 for a `DIMSTYLE`), owner and markers. */
function rowHead(p: Pairs, type: string, handle: string, table: string, subclass: string): void {
  p(0, type);
  p(type === "DIMSTYLE" ? 105 : 5, handle);
  p(330, table);
  p(100, "AcDbSymbolTableRecord");
  p(100, subclass);
}

/**
 * The CLASSES section: the three classes the OBJECTS section instantiates (a dictionary with a
 * default, its placeholder and the layouts), as AutoCAD 2000 declares them.
 */
function classesSection(): string {
  const out: string[] = [];
  const p = pairsInto(out);
  p(0, "SECTION");
  p(2, "CLASSES");
  for (const [dxf, cpp] of [
    ["ACDBDICTIONARYWDFLT", "AcDbDictionaryWithDefault"],
    ["ACDBPLACEHOLDER", "AcDbPlaceHolder"],
    ["LAYOUT", "AcDbLayout"],
  ] as const) {
    p(0, "CLASS");
    p(1, dxf);
    p(2, cpp);
    p(3, "ObjectDBX Classes");
    p(90, 0);
    p(280, 0);
    p(281, 0);
  }
  p(0, "ENDSEC");
  return out.join("\n") + "\n";
}

/**
 * A `LAYOUT` object: the plot settings and layout of model space or of the one paper layout, the
 * fields AutoCAD 2000 writes (an A3 sheet in millimetres; `extents`, or empty ones), pointing back at the
 * block record whose entities it shows.
 */
function layout(
  p: Pairs,
  handle: string,
  owner: string,
  name: string,
  tab: number,
  record: string,
  extents?: Box,
): void {
  p(0, "LAYOUT");
  p(5, handle);
  p(330, owner);
  p(100, "AcDbPlotSettings");
  p(1, "");
  p(4, "A3");
  p(6, "");
  for (const [c, v] of [
    [40, "7.5"],
    [41, "20"],
    [42, "7.5"],
    [43, "20"],
    [44, "420"],
    [45, "297"],
    [46, "0"],
    [47, "0"],
    [48, "0"],
    [49, "0"],
    [140, "0"],
    [141, "0"],
    [142, "1"],
    [143, "1"],
  ] as const)
    p(c, v);
  p(70, tab === 0 ? 1024 : 0);
  p(72, 1);
  p(73, 0);
  p(74, 5);
  p(7, "");
  p(75, 16);
  p(76, 0);
  p(77, 2);
  p(78, 300);
  p(147, "1");
  p(148, "0");
  p(149, "0");
  p(100, "AcDbLayout");
  p(1, name);
  p(70, 1);
  p(71, tab);
  for (const [c, v] of [
    [10, "0"],
    [20, "0"],
    [11, "420"],
    [21, "297"],
    [12, "0"],
    [22, "0"],
    [32, "0"],
    [14, extents ? num(extents.minX) : "1e+20"],
    [24, extents ? num(-extents.maxY) : "1e+20"],
    [34, extents ? "0" : "1e+20"],
    [15, extents ? num(extents.maxX) : "-1e+20"],
    [25, extents ? num(-extents.minY) : "-1e+20"],
    [35, extents ? "0" : "-1e+20"],
    [146, "0"],
    [13, "0"],
    [23, "0"],
    [33, "0"],
    [16, "1"],
    [26, "0"],
    [36, "0"],
    [17, "0"],
    [27, "1"],
    [37, "0"],
  ] as const)
    p(c, v);
  p(76, 1);
  p(330, record);
}

/**
 * The OBJECTS section: the root dictionary and what AutoCAD 2000 requires under it — the (empty)
 * group dictionary, the layouts of model space and the one paper layout, the `Standard` multiline
 * style, and the plot style dictionary whose `Normal` placeholder every LAYER row names (390).
 */
function objectsSection(ids: FixedHandles, extents: Box | undefined): string {
  const out: string[] = [];
  const p = pairsInto(out);
  const dict = (
    handle: string,
    owner: string,
    entries: ReadonlyArray<readonly [string, string]>,
    type = "DICTIONARY",
  ) => {
    p(0, type);
    p(5, handle);
    p(330, owner);
    p(100, "AcDbDictionary");
    p(281, 1);
    for (const [name, ref] of entries) {
      p(3, name);
      p(350, ref);
    }
  };
  p(0, "SECTION");
  p(2, "OBJECTS");
  dict(ids.rootDict, "0", [
    ["ACAD_GROUP", ids.groupDict],
    ["ACAD_LAYOUT", ids.layoutDict],
    ["ACAD_MLINESTYLE", ids.mlineDict],
    ["ACAD_PLOTSTYLENAME", ids.plotStyleDict],
  ]);
  dict(ids.groupDict, ids.rootDict, []);
  dict(ids.layoutDict, ids.rootDict, [
    ["Model", ids.modelLayout],
    ["Layout1", ids.paperLayout],
  ]);
  dict(ids.mlineDict, ids.rootDict, [["Standard", ids.mlineStandard]]);
  dict(ids.plotStyleDict, ids.rootDict, [["Normal", ids.plotStyleNormal]], "ACDBDICTIONARYWDFLT");
  p(100, "AcDbDictionaryWithDefault");
  p(340, ids.plotStyleNormal);
  p(0, "ACDBPLACEHOLDER");
  p(5, ids.plotStyleNormal);
  p(330, ids.plotStyleDict);
  layout(p, ids.modelLayout, ids.layoutDict, "Model", 0, ids.modelRecord, extents);
  layout(p, ids.paperLayout, ids.layoutDict, "Layout1", 1, ids.paperRecord);
  // The `Standard` multiline style: two elements half a unit either side, by layer.
  p(0, "MLINESTYLE");
  p(5, ids.mlineStandard);
  p(102, "{ACAD_REACTORS");
  p(330, ids.mlineDict);
  p(102, "}");
  p(330, ids.mlineDict);
  p(100, "AcDbMlineStyle");
  p(2, "Standard");
  p(70, 0);
  p(3, "");
  p(62, 256);
  p(51, 90);
  p(52, 90);
  p(71, 2);
  for (const offset of ["0.5", "-0.5"]) {
    p(49, offset);
    p(62, 256);
    p(6, "BYLAYER");
  }
  p(0, "ENDSEC");
  return out.join("\n") + "\n";
}

function headerSection(seed: string, dimStyle: DimStyleSizes | undefined, extents?: Box): string {
  const h: string[] = [];
  const p = pairsInto(h);
  // The HEADER of an AutoCAD 2000 (AC1015) file — the HATCH entity needs > R12. `$HANDSEED` is
  // the next handle free: AutoCAD numbers what it adds from there, so it stands above every handle.
  p(0, "SECTION");
  p(2, "HEADER");
  p(9, "$ACADVER");
  p(1, "AC1015");
  p(9, "$HANDSEED");
  p(5, seed);
  if (extents) {
    // What the drawing spans, a text by its estimated width and no overlay counted (CAD y is up).
    for (const [name, x, y] of [
      ["$EXTMIN", extents.minX, -extents.maxY],
      ["$EXTMAX", extents.maxX, -extents.minY],
    ] as const) {
      p(9, name);
      p(10, num(x));
      p(20, num(y));
      p(30, 0);
    }
  }
  // Drawing units. Every coordinate is millimetres (`num-format`'s model unit), and a file
  // that does not say so is opened "unitless": inserted into a metre or inch drawing it
  // lands 1000x or 25.4x off. `$INSUNITS` 4 = millimetres; `$MEASUREMENT` 1 = metric (the
  // hatch and linetype defaults a CAD program picks). Both are R2000 (AC1015) header
  // variables, the version declared above, so no version bump.
  p(9, "$INSUNITS");
  p(70, 4);
  p(9, "$MEASUREMENT");
  p(70, 1);
  // Show the layers' lineweights on screen. AutoCAD and BricsCAD draw every line one pixel wide
  // until `LWDISPLAY` is on, so a drawing opened for review would hide the wall/door/furniture
  // hierarchy its LAYER table carries. A plot honours the lineweights either way.
  p(9, "$LWDISPLAY");
  p(290, 1);
  // The same sizes as the style's row. A reader that lays a dimension out again may take them
  // from here and not from the table: LibreCAD does, and drew each number 2.5 mm high without them.
  if (dimStyle) {
    p(9, "$DIMSTYLE");
    p(2, DIM_STYLE);
    p(9, "$DIMTXT");
    p(40, num(dimStyle.text));
    p(9, "$DIMTSZ");
    p(40, num(dimStyle.tick));
    p(9, "$DIMEXO");
    p(40, 0);
    p(9, "$DIMDEC");
    p(70, 0);
  }
  p(0, "ENDSEC");
  return h.join("\n") + "\n";
}

/** What the TABLES section declares beyond the rows every file holds, each with its handle. */
interface TableRows {
  areaApp?: string;
  layers: ReadonlyArray<{ layer: DxfLayer; handle: string }>;
  ltypes: readonly string[];
  /** Every block record, the two the format reserves first. */
  records: ReadonlyArray<{ name: string; handle: string }>;
  dimStyle?: { sizes: DimStyleSizes; handle: string };
}

/** The `*Active` viewport's width over its height, AutoCAD 2000's own for a new drawing. */
const VIEW_ASPECT = 1.34;
/** How much of the view the drawing fills, on its tighter side. */
const VIEW_FILL = 0.95;

/** The view the file opens on: the whole drawing, or a new drawing's own where nothing is drawn. */
function openingView(extents: Box | undefined): { x: number; y: number; height: number } {
  if (!extents) return { x: 0, y: 0, height: 1000 };
  const { minX, minY, maxX, maxY } = extents;
  const height = Math.max(maxY - minY, (maxX - minX) / VIEW_ASPECT) / VIEW_FILL;
  return { x: (minX + maxX) / 2, y: -(minY + maxY) / 2, height: height > 0 ? height : 1000 };
}

function tablesSection(ids: FixedHandles, rows: TableRows, extents: Box | undefined): string {
  const h: string[] = [];
  const p = pairsInto(h);
  p(0, "SECTION");
  p(2, "TABLES");
  // The one viewport, `*Active`, as AutoCAD 2000 writes a new drawing's, looking at the drawing.
  const view = openingView(extents);
  tableHead(p, "VPORT", ids.vportTable, 1);
  rowHead(p, "VPORT", ids.vportActive, ids.vportTable, "AcDbViewportTableRecord");
  p(2, "*Active");
  p(70, 0);
  for (const [c, v] of [
    [10, "0"],
    [20, "0"],
    [11, "1"],
    [21, "1"],
    [12, num(view.x)],
    [22, num(view.y)],
    [13, "0"],
    [23, "0"],
    [14, "0.5"],
    [24, "0.5"],
    [15, "0.5"],
    [25, "0.5"],
    [16, "0"],
    [26, "0"],
    [36, "1"],
    [17, "0"],
    [27, "0"],
    [37, "0"],
    [40, num(view.height)],
    [41, num(VIEW_ASPECT)],
    [42, "50"],
    [43, "0"],
    [44, "0"],
    [50, "0"],
    [51, "0"],
  ] as const)
    p(c, v);
  for (const [c, v] of [
    [71, 0],
    [72, 1000],
    [73, 1],
    [74, 3],
    [75, 0],
    [76, 0],
    [77, 0],
    [78, 0],
    [281, 0],
    [65, 0],
  ] as const)
    p(c, v);
  p(146, "0");
  p(0, "ENDTAB");
  // LTYPE before LAYER, so the LAYER table (and entities) can reference linetypes. `ByBlock` and
  // `ByLayer` are the two the format reserves; ours follow, `CONTINUOUS` the one solid row (names
  // compare without case, so there is no second `Continuous`).
  tableHead(p, "LTYPE", ids.ltypeTable, 2 + LTYPES.length);
  for (const [name, handle] of [
    ["ByBlock", ids.ltypeByBlock],
    ["ByLayer", ids.ltypeByLayer],
  ] as const) {
    rowHead(p, "LTYPE", handle, ids.ltypeTable, "AcDbLinetypeTableRecord");
    p(2, name);
    p(70, 0);
    p(3, "");
    p(72, 65);
    p(73, 0);
    p(40, 0);
  }
  LTYPES.forEach((lt, i) => {
    rowHead(p, "LTYPE", rows.ltypes[i]!, ids.ltypeTable, "AcDbLinetypeTableRecord");
    p(2, lt.name);
    p(70, 0);
    p(3, lt.desc);
    p(72, 65);
    p(73, lt.pattern.length);
    p(40, num(lt.pattern.reduce((s, d) => s + Math.abs(d), 0)));
    for (const d of lt.pattern) {
      p(49, num(d));
      p(74, 0); // a plain dash: no shape, no text
    }
  });
  p(0, "ENDTAB");
  // LAYER table (AIA names, colours and lineweights) so entities reference real layers. Layer `0`
  // is the format's own; every row names the `Normal` plot style (390).
  tableHead(p, "LAYER", ids.layerTable, 1 + rows.layers.length);
  const layerRow = (handle: string, name: string, color: number, lineweight: number, ltype = "CONTINUOUS"): void => {
    rowHead(p, "LAYER", handle, ids.layerTable, "AcDbLayerTableRecord");
    p(2, name);
    p(70, 0);
    p(62, color);
    p(6, ltype);
    if (name === "A-AREA") p(290, 0); // Measure in model space without plotting over the walls.
    p(370, lineweight);
    p(390, ids.plotStyleNormal);
  };
  layerRow(ids.layerZero, "0", 7, -3);
  for (const { layer, handle } of rows.layers) {
    layerRow(handle, layer.name, layer.color, dxfLineweight(layerPenMm(layer.pen)), layer.ltype);
  }
  p(0, "ENDTAB");
  // STYLE table: `Standard` (the style every TEXT uses by default) on Arial. With no STYLE
  // table a CAD program falls back to its `txt` shape font, roughly a third wider than the
  // sans the SVG and PDF draw with, so text the layout fitted to a column or a room — a
  // schedule heading, a room name — overruns it. Arial is on every CAD seat and is within a
  // few percent of Roboto's advance widths, which `textWidth` already over-estimates.
  tableHead(p, "STYLE", ids.styleTable, 1);
  rowHead(p, "STYLE", ids.styleStandard, ids.styleTable, "AcDbTextStyleTableRecord");
  p(2, "Standard");
  p(70, 0);
  p(40, 0);
  p(41, 1);
  p(50, 0);
  p(71, 0);
  p(42, 2.5);
  p(3, "arial.ttf");
  p(4, "");
  p(0, "ENDTAB");
  // No saved view, no saved UCS; the applications the file names are ACAD's own and, when the room
  // loops carry their room's id and label, ARCHLANG.
  tableHead(p, "VIEW", ids.viewTable, 0);
  p(0, "ENDTAB");
  tableHead(p, "UCS", ids.ucsTable, 0);
  p(0, "ENDTAB");
  tableHead(p, "APPID", ids.appidTable, rows.areaApp ? 2 : 1);
  rowHead(p, "APPID", ids.appidAcad, ids.appidTable, "AcDbRegAppTableRecord");
  p(2, "ACAD");
  p(70, 0);
  if (rows.areaApp) {
    rowHead(p, "APPID", rows.areaApp, ids.appidTable, "AcDbRegAppTableRecord");
    p(2, "ARCHLANG");
    p(70, 0);
  }
  p(0, "ENDTAB");
  // `Standard`, the format's default style, then ours when a `DIMENSION` names it.
  tableHead(p, "DIMSTYLE", ids.dimstyleTable, rows.dimStyle ? 2 : 1);
  p(100, "AcDbDimStyleTable");
  rowHead(p, "DIMSTYLE", ids.dimStandard, ids.dimstyleTable, "AcDbDimStyleTableRecord");
  p(2, "Standard");
  p(70, 0);
  if (rows.dimStyle) {
    // Sizes a reader lays a dimension out by, should it redraw one: the number and the tick the
    // drawing uses, a tick and not an arrow (a `DIMTSZ` above 0), no gap at the witness lines and
    // whole millimetres.
    rowHead(p, "DIMSTYLE", rows.dimStyle.handle, ids.dimstyleTable, "AcDbDimStyleTableRecord");
    p(2, DIM_STYLE);
    p(70, 0);
    p(140, num(rows.dimStyle.sizes.text));
    p(142, num(rows.dimStyle.sizes.tick));
    p(42, 0);
    p(271, 0);
  }
  p(0, "ENDTAB");
  // One record per block; model space and the paper layout name their layouts (340).
  tableHead(p, "BLOCK_RECORD", ids.blockRecordTable, rows.records.length);
  for (const { name, handle } of rows.records) {
    rowHead(p, "BLOCK_RECORD", handle, ids.blockRecordTable, "AcDbBlockTableRecord");
    p(2, name);
    if (handle === ids.modelRecord) p(340, ids.modelLayout);
    else if (handle === ids.paperRecord) p(340, ids.paperLayout);
  }
  p(0, "ENDTAB");
  p(0, "ENDSEC");
  return h.join("\n") + "\n";
}

/**
 * Entity text as the file holds it: each {@link HANDLE} becomes the next handle, each {@link OWNER}
 * the handle of the block record the entities belong to.
 */
function placeEntities(text: string, owner: string, h: Handles): string {
  if (!text.includes(HANDLE) && !text.includes(OWNER)) return text;
  return text
    .split("\n")
    .map((line) => (line === HANDLE ? h.next() : line === OWNER ? owner : line))
    .join("\n");
}

/** A {@link ScenePart} that is a dimension. */
type Dimension = Extract<ScenePart, { t: "dimension" }>;

/** A block name from an element's stem: plain characters, in the one case a CAD table compares in. */
const blockName = (stem: string): string =>
  stem
    .toUpperCase()
    .replaceAll(".", "P")
    .replace(/[^A-Z0-9_-]/g, "_");

/**
 * The file's blocks, in the order they are first used. A named block is defined once per drawn
 * shape: two elements whose entities read the same in their own frames share it. A second shape
 * under one stem takes `-2`, `-3`, by first use. A dimension's block is its own.
 */
class BlockTable {
  private readonly defs: { name: string; layer: string; flags: number; body: string }[] = [];
  private readonly nameOf = new Map<string, string>();
  private readonly shapes = new Map<string, number>();
  private dims = 0;

  /** The name of the block holding `body`, defining it if this is its first use. */
  named(stem: string, layer: string, body: string): string {
    const base = blockName(stem);
    const key = `${base}\n${layer}\n${body}`;
    const known = this.nameOf.get(key);
    if (known !== undefined) return known;
    const shape = (this.shapes.get(base) ?? 0) + 1;
    this.shapes.set(base, shape);
    const name = shape === 1 ? base : `${base}-${shape}`;
    this.nameOf.set(key, name);
    this.defs.push({ name, layer, flags: 0, body });
    return name;
  }

  /** A new anonymous block (flag 1) for one dimension, `*D1`, `*D2`, … */
  dimension(layer: string, body: string): string {
    const name = `*D${++this.dims}`;
    this.defs.push({ name, layer, flags: 1, body });
    return name;
  }

  /** The two blocks the format reserves, on the format's own layer `0` as AutoCAD writes them, then ours. */
  all(): { name: string; layer: string; flags: number; body: string }[] {
    const reserved = (name: string) => ({ name, layer: "0", flags: 0, body: "" });
    return [reserved("*Model_Space"), reserved("*Paper_Space"), ...this.defs];
  }

  get hasDimension(): boolean {
    return this.dims > 0;
  }

  /**
   * The `BLOCKS` section. Each block's base point is its origin; `records` holds each block's
   * record handle, in {@link all}'s order, which its `BLOCK`, its entities and its `ENDBLK` name
   * as their owner.
   */
  section(records: readonly string[], h: Handles): string {
    const out: string[] = [];
    const p = pairsInto(out);
    p(0, "SECTION");
    p(2, "BLOCKS");
    this.all().forEach((d, i) => {
      const record = records[i]!;
      p(0, "BLOCK");
      p(5, h.next());
      p(330, record);
      p(100, "AcDbEntity");
      p(8, d.layer);
      p(100, "AcDbBlockBegin");
      p(2, d.name);
      p(70, d.flags);
      p(10, 0);
      p(20, 0);
      p(30, 0);
      p(3, d.name);
      p(1, ""); // no external reference
      // The body's own lines, less its final newline (an empty body has none).
      const body = placeEntities(d.body, record, h).replace(/\n$/, "");
      if (body) out.push(body);
      p(0, "ENDBLK");
      p(5, h.next());
      p(330, record);
      p(100, "AcDbEntity");
      p(8, d.layer);
      p(100, "AcDbBlockEnd");
    });
    p(0, "ENDSEC");
    return out.join("\n") + "\n";
  }
}

/**
 * One element's nodes: entities in a block with one `INSERT` here, or a `DIMENSION`. Its layer is
 * the layer of the first thing it drew; the entities keep their own.
 */
function writePart(b: DxfBuilder, blocks: BlockTable, part: ScenePart, nodes: readonly SceneNode[]): void {
  const layer = layerOf(nodes[0]!);
  if (part.t === "block") {
    const body = new DxfBuilder(b.used, { at: part.at, turn: part.turn }, b.hatchGap);
    for (const node of nodes) emit(body, node);
    b.insert(layer, blocks.named(part.name, layer, body.toString()), part.at, part.turn);
    return;
  }
  const body = new DxfBuilder(b.used, undefined, b.hatchGap);
  for (const node of nodes) emit(body, node);
  const number = nodes.find((n) => n.prim.t === "text")?.prim;
  const textAt = number?.t === "text" ? number.at : part.line;
  // `$DIMDEC` 0 redraws whole millimetres, so a figure that is not whole is written out, or a reader
  // that lays the dimension out again would show 12346 where the drawing prints 12345.68.
  const fractional = part.text === undefined && number?.t === "text" && !/^\d+$/.test(number.value);
  const said = fractional ? { ...part, text: number.value } : part;
  const lines = number?.t === "text" ? number.block?.lines : undefined;
  b.dimension(layer, blocks.dimension(layer, body.toString()), said, textAt, DIM_STYLE, lines);
}

/** A `path` loop (or an open run) edge by edge, from its start: a LINE or a native ARC each. */
function pathLoop(b: DxfBuilder, layer: string, lp: PathLoop, lt: string | undefined): void {
  let from = lp.start;
  for (const e of lp.edges) {
    if (e.t === "line") b.line(layer, from, e.to, lt);
    else {
      const [a0, a1] = minorArcDegrees(e.center, from, e.to);
      b.arc(layer, e.center, e.r, a0, a1, lt);
    }
    from = e.to;
  }
}

/** Entities that stand in for one wall node, written where the node would have been. */
type Refiled = (b: DxfBuilder) => void;

/**
 * Which wall nodes are re-filed onto `A-WALL-EXTR`/`A-WALL-INTR`, and with what.
 *
 * The Scene's walls ({@link Scene.walls}) are split by {@link wallLayerOf} in ONE joinery
 * call ({@link classifyWallSet}), whose `outline` and per-material `region` are by
 * construction what `lowerWallSet` drew. A node is re-filed only when it EQUALS one of
 * those, primitive for primitive: then its entities are written from the split — the
 * hatch as one HATCH per class, the outline as each class's runs — which partitions the
 * node's own geometry and adds none. Any other node (a hand-built one, or a Scene with no
 * `walls`) is written as itself, on its own layer. Nothing is re-derived for the drawing.
 */
function wallRefiling(scene: Scene, loadBearingLayer: boolean): Map<SceneNode, Refiled> {
  const out = new Map<SceneNode, Refiled>();
  if (!scene.walls || scene.walls.length === 0) return out;
  if (!scene.nodes.some((n) => n.layerName === undefined && (n.layer === "wallFill" || n.layer === "wallFace"))) {
    return out;
  }
  // A remodel's walls were lowered in two calls (`toScene`, B3b): the standing walls, then the
  // `status demolish` ones as one dashed outline. Each call is re-joined on its own, from its own
  // sublist in its own order, so each split reproduces the nodes that call drew.
  const standing = scene.walls.filter((w) => w.status !== "demolish");
  const demolished = scene.walls.filter((w) => w.status === "demolish");
  // On equal thickness in the same fill group, a marked exterior outranks
  // partitions. New and demolished work each share one unmarked class, so
  // their marked exteriors must precede that entire class.
  const marked = loadBearingLayer && scene.walls.some((w) => w.loadBearing);
  const classes = [
    WALL_CLASS_LAYERS[0],
    ...(marked ? [LOAD_EXTERIOR] : []),
    WALL_CLASS_LAYERS[1],
    ...(standing.some((w) => w.status === "new") ? [...(marked ? [LOAD_NEW_EXTERIOR] : []), NEW_WALL_LAYER.name] : []),
    ...(marked ? [LOAD_WALL_LAYER.name, LOAD_NEW_WALL_LAYER.name] : []),
  ];
  const standingClass = (w: SceneWall): string => {
    if (!marked || !w.loadBearing) return standingLayerOf(w);
    if (w.status === "new") return w.category === "exterior" ? LOAD_NEW_EXTERIOR : LOAD_NEW_WALL_LAYER.name;
    return w.category === "exterior" ? LOAD_EXTERIOR : LOAD_WALL_LAYER.name;
  };
  const demolishedClass = (w: SceneWall): string => {
    if (!marked || !w.loadBearing) return DEMO_WALL_LAYER.name;
    return w.category === "exterior" ? LOAD_DEMO_EXTERIOR : LOAD_DEMO_WALL_LAYER.name;
  };
  // Each split claims only its own call's outline by line type as well as geometry: a standing
  // set and a demolished one can join to byte-equal outlines (two coincident walls), and only
  // the line type tells the solid node from the dashed one.
  // `compile()` kept its joins with the Scene (card RM9.589): a Scene that has none, or whose walls a
  // caller changed since, is joined again here.
  const kept = keptFor(scene);
  refileSplit(scene, out, classifyWallSet(standing, standingClass, classes, kept), undefined);
  if (demolished.length > 0) {
    refileSplit(
      scene,
      out,
      classifyWallSet(
        demolished,
        demolishedClass,
        marked ? [LOAD_DEMO_EXTERIOR, DEMO_WALL_LAYER.name, LOAD_DEMO_WALL_LAYER.name] : [DEMO_WALL_LAYER.name],
        kept,
      ),
      "dashed",
    );
  }
  return out;
}

/** Re-file the wall nodes one {@link classifyWallSet} split reproduces (see {@link wallRefiling}). */
function refileSplit(
  scene: Scene,
  out: Map<SceneNode, Refiled>,
  split: ClassedWallSet | null,
  outlineLineType: LineType | undefined,
): void {
  if (!split) return;
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const outline = split.outline === null ? null : JSON.stringify(split.outline);
  for (const node of scene.nodes) {
    if (node.layerName !== undefined || out.has(node)) continue;
    const prim = node.prim;
    const lt = dxfLineType(node.cadLineType ?? node.lineType);
    if (node.layer === "wallFill" && prim.t === "hatch") {
      const fill = split.fills.find(
        (f) =>
          f.hatch.material === prim.material &&
          f.hatch.scale === prim.scale &&
          f.hatch.angle === prim.angle &&
          same(f.region, prim.region),
      );
      if (!fill) continue;
      const materials = fill.materials;
      out.set(node, (b) => {
        // The `status new` walls' one solid region, written per wall material (card SR7.32, ruling
        // m3): the drawing paints them solid, a CAD file keeps each one's hatch on `A-WALL-NEWW`. A
        // wall of no written material (the default poché) or of `none` is a SOLID hatch.
        if (materials) {
          for (const m of materials) {
            const plain = m.hatch.material === DEFAULT_MATERIAL || isSolidFill(m.hatch.material);
            for (const c of m.byClass) {
              if (c.region.length === 0) continue;
              b.hatch(classLayer(c.cls), c.region, plain ? NEW_WORK_FILL : m.hatch);
            }
          }
          return;
        }
        for (const c of fill.byClass) {
          if (c.region.length > 0) b.hatch(classLayer(c.cls), c.region, prim);
        }
      });
    } else if (
      // A demolished set's dashed outline is drawn on the `wallFill` pass (`toScene`, B3b).
      (node.layer === "wallFace" || node.layer === "wallFill") &&
      prim.t !== "hatch" &&
      node.lineType === outlineLineType &&
      outline !== null &&
      JSON.stringify(prim) === outline
    ) {
      out.set(node, (b) => {
        for (const f of split.faces) for (const run of f.runs) pathLoop(b, classLayer(f.cls), run, lt);
      });
    }
  }
}

/**
 * A door's or an opening's cover over its gap, which every theme leaves unpainted: the gap is a real
 * hole and the walls end at it. A file has no unpainted line, so it is not written (card
 * RM9.536). Nor is a `load_bearing` wall's core band. Any other shape with no paint of its own is a CAD outline: a room's floor on `A-FLOR`.
 */
function isUnpaintedCover({ layer, layerName, prim, paint }: SceneNode): boolean {
  // A `load_bearing` wall's core band (RM9.63) is the drawing's way to show an annotation, in paper
  // and pen fills: a file shows it by layer, and only on request ({@link toDxf}'s `loadBearingLayer`).
  if (isCoreBand({ layerName })) return true;
  // The window's fill masks the wall by one pen in the drawing. Outlining it would
  // add a frame outside both wall faces and enlarge the CAD extents.
  if (layer === "windows" && (prim.t === "polygon" || prim.t === "path")) {
    return (paint.stroke ?? "none") === "none" && (paint.fill ?? "none") !== "none";
  }
  if (layer !== "doors" && layer !== "openings") return false;
  if (prim.t === "text" || prim.t === "hatch") return false;
  return (paint.fill ?? "none") === "none" && (paint.stroke ?? "none") === "none";
}

/** Grow `box` (plan coordinates) to hold one minor arc: its ends, and each axis point it passes. */
function growArc(box: Box, center: Point, r: number, from: Point, to: Point): void {
  grow(box, from);
  grow(box, to);
  const [a0, a1] = minorArcDegrees(center, from, to);
  const span = (((a1 - a0) % 360) + 360) % 360;
  for (const [deg, dx, dy] of [
    [0, r, 0],
    [90, 0, -r],
    [180, -r, 0],
    [270, 0, r],
  ] as const)
    if ((((deg - a0) % 360) + 360) % 360 <= span) grow(box, { x: center.x + dx, y: center.y + dy });
}

/** Grow `box` (plan coordinates) to hold what one node draws. */
function growNode(box: Box, { prim }: SceneNode): void {
  const all = (pts: readonly Point[]) => {
    for (const p of pts) grow(box, p);
  };
  switch (prim.t) {
    case "polygon":
      all(prim.pts);
      break;
    case "line":
      all([prim.a, prim.b]);
      break;
    case "region":
      prim.loops.forEach(all);
      break;
    case "hatch":
      prim.region.forEach(all);
      break;
    case "path":
      for (const lp of prim.loops) {
        let from = lp.start;
        grow(box, from);
        for (const e of lp.edges) {
          if (e.t === "line") grow(box, e.to);
          else growArc(box, e.center, e.r, from, e.to);
          from = e.to;
        }
      }
      break;
    case "arc":
      growArc(box, prim.center, prim.r, prim.start, prim.end);
      break;
    case "circle":
      grow(box, { x: prim.center.x - prim.r, y: prim.center.y - prim.r });
      grow(box, { x: prim.center.x + prim.r, y: prim.center.y + prim.r });
      break;
    case "text":
      growBox(box, textBox(prim, inkExtent(prim).w).box);
      break;
  }
}

const growBox = (box: Box, by: Box): void => {
  grow(box, { x: by.minX, y: by.minY });
  grow(box, { x: by.maxX, y: by.maxY });
};

/** Serialize one scene node to DXF entities on its CAD layer. */
function emit(b: DxfBuilder, node: SceneNode): void {
  if (isUnpaintedCover(node)) return;
  const layer = layerOf(node);
  // On the headroom layer, whose own linetype is dashed, a solid line names it.
  const style = node.cadLineType ?? node.lineType;
  const solid = layer === HEADROOM_LAYER && style === "continuous";
  const lt = solid ? "CONTINUOUS" : dxfLineType(style);
  const prim = node.prim;
  switch (prim.t) {
    case "polygon":
      b.loop(layer, prim.pts, lt);
      break;
    case "line":
      b.line(layer, prim.a, prim.b, lt);
      break;
    case "region":
      for (const lp of prim.loops) b.loop(layer, lp, lt);
      break;
    // A `path` loop becomes the same entities a CAD user would draw by hand: a LINE per
    // straight edge and a native ARC per curved one. Never a faceted POLYLINE — the whole
    // reason the primitive carries arcs is that a curved wall face must stay a real curve
    // in the file a draughtsman opens.
    case "path":
      for (const lp of prim.loops) pathLoop(b, layer, lp, lt);
      break;
    case "hatch":
      b.hatch(layer, prim.region, prim);
      break;
    case "arc": {
      const [a0, a1] = minorArcDegrees(prim.center, prim.start, prim.end);
      b.arc(layer, prim.center, prim.r, a0, a1, lt);
      break;
    }
    case "circle":
      b.circle(layer, prim.center, prim.r, lt);
      break;
    case "text":
      // A TEXT entity is one line, so a wrapped name is one entity per line, at the
      // positions every backend reads from `placedLines`.
      for (const line of placedLines(prim)) {
        b.text(layer, line.at, prim.size, line.value, prim, lt);
      }
      break;
  }
}

/** Does the line from `a` to `b` pass through `box`? Their extents overlap, and it has a corner on each side. */
function lineMeets(box: Box, a: Point, b: Point): boolean {
  if (Math.max(a.x, b.x) <= box.minX || Math.min(a.x, b.x) >= box.maxX) return false;
  if (Math.max(a.y, b.y) <= box.minY || Math.min(a.y, b.y) >= box.maxY) return false;
  const side = (x: number, y: number) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
  const { minX, minY, maxX, maxY } = box;
  const sides = [side(minX, minY), side(maxX, minY), side(maxX, maxY), side(minX, maxY)];
  return sides.some((d) => d < 0) && sides.some((d) => d > 0);
}

/** Does the circle of `center` and `r`, or its minor arc between two points of it, pass through `box`? */
function arcMeets(box: Box, center: Point, r: number, from?: Point, to?: Point): boolean {
  const inside = (p: Point) => p.x > box.minX && p.x < box.maxX && p.y > box.minY && p.y < box.maxY;
  const cross = (p: Point, q: Point) => (p.x - center.x) * (q.y - center.y) - (p.y - center.y) * (q.x - center.x);
  if (inside(from ?? { x: center.x + r, y: center.y })) return true;
  let on = (_: Point) => true;
  if (from && to) {
    // The arc runs as `minorArcDegrees` orders its ends, and a half circle from `from` to `to`.
    const [a, b] = cross(from, to) <= 0 ? [from, to] : [to, from];
    on = (p) => cross(a, p) <= 0 && cross(p, b) <= 0;
  }
  // Else it crosses one of the box's sides. The root is NaN for a side out of the circle's reach.
  for (const s of [-r, r]) {
    for (const x of [box.minX, box.maxX]) {
      const p = { x, y: center.y + s * Math.sqrt(1 - ((x - center.x) / r) ** 2) };
      if (p.y > box.minY && p.y < box.maxY && on(p)) return true;
    }
    for (const y of [box.minY, box.maxY]) {
      const p = { x: center.x + s * Math.sqrt(1 - ((y - center.y) / r) ** 2), y };
      if (p.x > box.minX && p.x < box.maxX && on(p)) return true;
    }
  }
  return false;
}

/** Does a line, an arc or a hatch of this node pass through `box`? A text is read by its own box. */
function lineworkMeets(box: Box, { prim }: SceneNode): boolean {
  const ring = (pts: readonly Point[]): boolean => pts.some((p, i) => lineMeets(box, p, pts[(i + 1) % pts.length]!));
  switch (prim.t) {
    case "line":
      return lineMeets(box, prim.a, prim.b);
    case "polygon":
      return ring(prim.pts);
    case "region":
      return prim.loops.some(ring);
    case "hatch":
      // The pattern fills the region, so a box wholly inside it is written over too (odd parity).
      return (
        prim.region.some(ring) || prim.region.filter((lp) => pointInPolygon(box.minX, box.minY, lp)).length % 2 === 1
      );
    case "path":
      return prim.loops.some((lp) => {
        let from = lp.start;
        return lp.edges.some((e) => {
          const a = from;
          from = e.to;
          return e.t === "line" ? lineMeets(box, a, e.to) : arcMeets(box, e.center, e.r, a, e.to);
        });
      });
    case "arc":
      return arcMeets(box, prim.center, prim.r, prim.start, prim.end);
    case "circle":
      return arcMeets(box, prim.center, prim.r);
    case "text":
      return false;
  }
}

/** The CAD file leaves the scale bar to the plotted sheet, so its band normally holds the note.
 * A pinned label, a rotated dimension or a sheet mark may reach into that band. In that case fit the
 * note into the free horizontal space between the actual text boxes, and the marks, in either sheet
 * margin. Where a line, an arc or a hatch passes through that place (a door that opens outward), the
 * search runs again with everything drawn in the way, for the note at its full size, and after that
 * the note goes below the sheet. Returns the box the file's extents have to hold for it. */
function writeAreaNote(out: DxfBuilder, scene: Scene, note: string, marks: readonly SceneNode[]): Box {
  const { bounds, sizes, chrome } = scene;
  const page = scene.sheet?.page ?? {
    x: bounds.minX - (chrome?.margin.left ?? sizes.margin),
    y: bounds.minY - (chrome?.margin.top ?? sizes.margin),
    w: scene.width,
    h: scene.height,
  };
  const right = page.x + page.w;
  const bottom = page.y + page.h;
  const inset = Math.max(page.x, Math.min(chrome?.scaleBar.x0 ?? bounds.minX, page.x + page.w / 2));
  const width = inkWidth(note, 1, 1);
  const fs = Math.min(sizes.areaFont, (right - inset) / width, page.h / 4);
  const band = chrome ? chrome.scaleBar.y0 + chrome.scaleBar.hgt : bottom - fs;
  const row = Math.max(page.y + fs, Math.min(bottom - fs, band));
  const boxes = scene.nodes.flatMap(({ prim }) => (prim.t === "text" ? [textBox(prim, inkExtent(prim).w).box] : []));
  for (const mark of marks) {
    const box = emptyBox();
    growNode(box, mark);
    boxes.push(box);
  }
  const search = () => {
    const spans = boxes.sort((a, b) => a.minX - b.minX);
    let best = { x: inset, y: row, size: 0 };
    // Each tested row is outside the plan, or in the band the chrome reserved below the dimensions.
    for (const y of [row, bottom - fs, page.y + fs]) {
      let left = y === row ? inset : page.x;
      const fitGap = (end: number) => {
        const size = Math.min(fs, (Math.min(right, end) - left) / width);
        if (size > best.size) best = { x: left, y, size };
      };
      for (const box of spans) {
        if (box.maxY < y - fs || box.minY > y + fs) continue;
        fitGap(box.minX - fs / 4);
        left = Math.max(left, box.maxX + fs / 4);
      }
      fitGap(right);
      if (best.size >= fs) break;
    }
    return best;
  };
  const inkOf = ({ x, y, size }: { x: number; y: number; size: number }): Box => ({
    minX: x,
    minY: y - size / 2,
    maxX: x + width * size,
    maxY: y + size / 2,
  });
  let best = search();
  const at = inkOf(best);
  const drawn = scene.nodes.filter((n) => n.prim.t !== "text" && !isUnpaintedCover(n));
  if (best.size > 0 && drawn.some((n) => lineworkMeets(at, n))) {
    for (const node of drawn) {
      const box = emptyBox();
      growNode(box, node);
      boxes.push(box);
    }
    best = search();
    if (best.size < fs) best.size = 0;
  }
  let sheet: Box | undefined;
  if (best.size === 0) {
    // A plan may pin arbitrary labels across every margin. Reserve a CAD-only footer below
    // their ink, as the sheet layout grows for a table, and declare the resulting extents.
    sheet = { minX: page.x, minY: page.y, maxX: right, maxY: bottom };
    for (const box of boxes) {
      sheet.minX = Math.min(sheet.minX, box.minX);
      sheet.minY = Math.min(sheet.minY, box.minY);
      sheet.maxX = Math.max(sheet.maxX, box.maxX);
      sheet.maxY = Math.max(sheet.maxY, box.maxY);
    }
    best = { x: inset, y: sheet.maxY + fs, size: fs };
    sheet.maxY += 2 * fs;
  }
  out.text("A-ANNO-TEXT", best, best.size, note, { anchor: "start" });
  return sheet ?? inkOf(best);
}

/**
 * Render a {@link Scene} as an ASCII DXF document string.
 * Set `roomAreas` to add one closed centreline polyline per room on A-AREA.
 * ARCHLANG XDATA holds the JSON pair [id, label]. Pass onDiagnostic to
 * hear which fields were shortened to fit 16 KiB. Export the original Scene
 * from compile or toScene, or recompile the source to recover the room shapes.
 * They are keyed by Scene identity. A spread, structured clone or JSON copy
 * loses them and the non-enumerable parts that make dimensions editable.
 * A sheet note can survive copying even when neither survives.
 *
 * The file omits A-AREA entirely when the option is off, the Scene has no
 * original rooms, or the rooms and their edges exceed the export step budget.
 * On budget exhaustion even the loops already computed are discarded.
 *
 * Set `loadBearingLayer` to file each wall annotated `load_bearing` (RM9.63) on a layer of its own:
 * `A-WALL-LOAD`, or `A-WALL-LOAD-NEWW` / `A-WALL-LOAD-DEMO` beside a `status`. Off (the default),
 * such a wall stays on the layer it always had and the file is the unannotated plan's but for a
 * legend row. The layer carries the author's annotation, not a structural check of the wall.
 */
export function toDxf(
  scene: Scene,
  options: {
    roomAreas?: boolean;
    loadBearingLayer?: boolean;
    onDiagnostic?: (d: Diagnostic) => void;
  } = {},
): string {
  const b = new DxfBuilder(new Set<string>(), undefined, scene.sizes.hatchGap);
  const refiled = wallRefiling(scene, options.loadBearingLayer === true);
  const blocks = new BlockTable();
  const partAt = new Map((scene.parts ?? []).map((p) => [p.from, p]));
  // Buffer overlays so the headroom lines and then the WoFlV table receive
  // handles after all ordinary entities, including room areas (RM-D241).
  const last = DRAWN_LAST.map(() => new DxfBuilder(new Set<string>(), undefined, scene.sizes.hatchGap));
  // A ridge (`SceneNode.overlay`, on the static `A-ROOF`) is numbered with the headroom lines it is drawn with.
  const lastOf = ({ layerName, overlay }: SceneNode): DxfBuilder | undefined => {
    const k = overlay ? 0 : DRAWN_LAST.findIndex((l) => l.name === layerName);
    return k < 0 ? undefined : last[k];
  };
  b.pair(0, "SECTION");
  b.pair(2, "ENTITIES");
  // The drawing's own span, for the header, the opening view and the model layout. An overlay is left
  // out, so its own entities move none of them (RM-D241). The WoFlV table can still move them by the
  // area note: the table makes the page taller, and the note stands at its foot (RM-D251).
  const extents = emptyBox();
  for (const node of scene.nodes) if (!lastOf(node) && !isUnpaintedCover(node)) growNode(extents, node);
  for (let i = 0; i < scene.nodes.length; i++) {
    const part = partAt.get(i);
    if (part) {
      writePart(b, blocks, part, scene.nodes.slice(part.from, part.to));
      i = part.to - 1;
      continue;
    }
    const node = scene.nodes[i]!;
    const write = refiled.get(node);
    if (write) write(b);
    else emit(lastOf(node) ?? b, node);
  }
  // The north arrow and the title block, after everything the plan draws so that they renumber none of
  // it. They stand round a drawing: a plan that draws nothing has neither.
  const marks = extents.minX <= extents.maxX ? sheetMarks(scene) : [];
  for (const mark of marks) {
    growNode(extents, mark);
    emit(b, mark);
  }
  // The tables are built after the entities so the LAYER table can declare exactly the
  // conditional layers they referenced, and the tables exactly the blocks they made. Handles
  // follow one fixed order: the objects every file holds and the linetypes, the block records,
  // the blocks and the entities in the order the file writes them, and last the rows whose
  // number follows from what was drawn (the dimension style, the layers), so a layer more or
  // less never renumbers an entity; then the area note, room areas, the headroom lines and their
  // layer, then the WoFlV table and its layer. `$HANDSEED` is known only after the last.
  const h = new Handles();
  const ids = fixedHandles(h);
  const ltypes = LTYPES.map(() => h.next());
  const records = blocks
    .all()
    .map(({ name }, i) => ({ name, handle: i === 0 ? ids.modelRecord : i === 1 ? ids.paperRecord : h.next() }));
  const blockSection = blocks.section(
    records.map((r) => r.handle),
    h,
  );
  const entities = placeEntities(b.toString(), ids.modelRecord, h);
  const dimSizes: DimStyleSizes | undefined = blocks.hasDimension
    ? { text: scene.sizes.dimFont * CAP_HEIGHT, tick: scene.sizes.refDim * DIM_TICK }
    : undefined;
  const dimStyle = dimSizes ? { sizes: dimSizes, handle: h.next() } : undefined;
  const layers = layerRows(b.used).map((layer) => ({ layer, handle: h.next() }));
  // Allocate the optional note last, so existing entity and table handles keep their identities.
  const footer = new DxfBuilder(b.used, undefined, scene.sizes.hatchGap);
  const note = scene[AREA_BASIS_NOTE] ?? ((scene.walls ?? scene.hatches) as { areaBasisNote?: string })?.areaBasisNote;
  if (note) growBox(extents, writeAreaNote(footer, scene, note, marks));
  const drawn = extents.minX <= extents.maxX ? extents : undefined;
  footer.pair(0, "ENDSEC");
  const endEntities = placeEntities(footer.toString(), ids.modelRecord, h);
  // Reserve the measurement handles before any optional overlay (RM-D241).
  let drawnLast = "";
  const areas = options.roomAreas && areaRooms(scene);
  let areaApp: string | undefined;
  if (areas) {
    const lost = { ids: 0, labels: 0 };
    const measured = withStepMeter(0, () => {
      chargeSteps(areas.length);
      const loops = new DxfBuilder(new Set(), undefined, scene.sizes.hatchGap);
      for (const room of areas) {
        chargeSteps(roomCurveCount(room) + 1);
        loops.roomArea(room, lost);
      }
      return loops.toString();
    });
    if ("value" in measured) {
      drawnLast += placeEntities(measured.value, ids.modelRecord, h);
      layers.push({ layer: { name: "A-AREA", color: 8, pen: "thin" }, handle: h.next() });
      areaApp = h.next();
      if (lost.ids || lost.labels)
        options.onDiagnostic?.(
          diag(
            "W_DXF_XDATA_TRUNCATED",
            `DXF A-AREA shortened room metadata to fit 16 KiB per entity. Truncated ids: ${lost.ids}, labels: ${lost.labels}.`,
            undefined,
            { hints: ["Shorten the room ids or labels, or read their full text with describe."] },
          ),
        );
    } else {
      options.onDiagnostic?.(
        diag(
          "W_DXF_XDATA_TRUNCATED",
          "DXF omitted the entire A-AREA layer and its room metadata because it exceeded the export work limit.",
        ),
      );
    }
  }
  // Each opt-in layer's entities and then its layer row, after all of that.
  DRAWN_LAST.forEach((layer, k) => {
    const o = last[k]!;
    if (!o.empty) drawnLast += placeEntities(o.toString(), ids.modelRecord, h);
    if (o.used.has(layer.name)) layers.push({ layer, handle: h.next() });
  });
  const tables = tablesSection(ids, { areaApp, layers, ltypes, records, ...(dimStyle ? { dimStyle } : {}) }, drawn);
  const objects = objectsSection(ids, drawn);
  return (
    headerSection(h.seed, dimSizes, drawn) +
    classesSection() +
    tables +
    blockSection +
    entities +
    drawnLast +
    endEntities +
    objects +
    "0\nEOF\n"
  );
}

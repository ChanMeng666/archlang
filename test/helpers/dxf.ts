/**
 * Reading `toDxf()` output the way a CAD program does: a stream of group-code / value line pairs,
 * cut into records at every group 0. Shared by the tests that read a DXF, so none of them depends
 * on where a pair sits inside a record: an AutoCAD 2000 record carries its handle (5, or 105 on a
 * `DIMSTYLE` row), its owner (330) and subclass markers (100) before the data a reader looks for.
 */

/** One group code and its value. */
export type DxfPair = [code: number, value: string];

/** Every pair of a DXF, in file order. */
export function dxfPairs(dxf: string): DxfPair[] {
  const lines = dxf.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const out: DxfPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) out.push([Number(lines[i]), lines[i + 1]!]);
  return out;
}

/** One record: the value of its group 0, and every pair after it up to the next group 0. */
export interface DxfRecord {
  type: string;
  pairs: DxfPair[];
}

/** The first value of `code` in a record, if it has one. */
export const groupOf = (r: Pick<DxfRecord, "pairs">, code: number): string | undefined =>
  r.pairs.find(([c]) => c === code)?.[1];

/** A run of pairs cut into records at every group 0 (pairs before the first group 0 are dropped). */
export function dxfRecords(pairs: readonly DxfPair[]): DxfRecord[] {
  const out: DxfRecord[] = [];
  for (const [c, v] of pairs) {
    if (c === 0) out.push({ type: v, pairs: [] });
    else out.at(-1)?.pairs.push([c, v]);
  }
  return out;
}

/**
 * The pairs inside section `name`: after its `0 SECTION` / `2 <name>`, up to its `0 ENDSEC`.
 * Empty when the file has no such section.
 */
export function dxfSection(dxf: string | readonly DxfPair[], name: string): DxfPair[] {
  const p = typeof dxf === "string" ? dxfPairs(dxf) : dxf;
  const at = p.findIndex(([c, v], i) => c === 2 && v === name && p[i - 1]?.[0] === 0 && p[i - 1]?.[1] === "SECTION");
  if (at < 0) return [];
  const end = p.findIndex(([c, v], i) => i > at && c === 0 && v === "ENDSEC");
  return p.slice(at + 1, end);
}

/** The rows of the TABLES section's table `name` (its head and ENDTAB left out), in file order. */
export function dxfTableRows(dxf: string | readonly DxfPair[], name: string): DxfRecord[] {
  const recs = dxfRecords(dxfSection(dxf, "TABLES"));
  const head = recs.findIndex((r) => r.type === "TABLE" && groupOf(r, 2) === name);
  if (head < 0) return [];
  const out: DxfRecord[] = [];
  for (const r of recs.slice(head + 1)) {
    if (r.type === "ENDTAB") break;
    out.push(r);
  }
  return out;
}

/** The sections of an AutoCAD 2000 file, in the order it writes them. */
export const DXF_SECTIONS = ["HEADER", "CLASSES", "TABLES", "BLOCKS", "ENTITIES", "OBJECTS"] as const;

/** Its symbol tables, in order, each with the rows every file holds (names compare without case). */
export const DXF_REQUIRED_TABLES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["VPORT", ["*Active"]],
  ["LTYPE", ["ByBlock", "ByLayer", "Continuous"]],
  ["LAYER", ["0"]],
  ["STYLE", ["Standard"]],
  ["VIEW", []],
  ["UCS", []],
  ["APPID", ["ACAD"]],
  ["DIMSTYLE", ["Standard"]],
  ["BLOCK_RECORD", ["*Model_Space", "*Paper_Space"]],
];

/** The subclass markers each entity type carries after `AcDbEntity`, in order. */
const ENTITY_MARKERS: Record<string, readonly string[]> = {
  LINE: ["AcDbLine"],
  LWPOLYLINE: ["AcDbPolyline"],
  ARC: ["AcDbCircle", "AcDbArc"],
  CIRCLE: ["AcDbCircle"],
  TEXT: ["AcDbText", "AcDbText"],
  INSERT: ["AcDbBlockReference"],
  HATCH: ["AcDbHatch"],
  DIMENSION: ["AcDbDimension", "AcDbAlignedDimension", "AcDbRotatedDimension"],
  BLOCK: ["AcDbBlockBegin"],
  ENDBLK: ["AcDbBlockEnd"],
};

/** Group codes that hold the handle of another object. */
const POINTER_CODES = new Set([330, 340, 350, 360, 390]);

/**
 * The types a pointer may name, by the record that holds it and its code; undefined where the
 * format leaves it open (a dictionary entry, 350, names any object). A table row is owned by its
 * table, an entity (BLOCK and ENDBLK included) by a block record; a block record's layout is a
 * LAYOUT; a layer's plot style is the placeholder of the `Normal` style; a dictionary is owned by a
 * dictionary; a layout's first 330 is its owner, its dictionary, and its second (after `AcDbLayout`)
 * names its block record. `nth` counts the record's pointers of that code from 0.
 */
function pointerTargets(type: string, code: number, nth: number): readonly string[] | undefined {
  if (code === 330 && DXF_REQUIRED_TABLES.some(([t]) => t === type)) return ["TABLE"];
  if (code === 330 && type in ENTITY_MARKERS) return ["BLOCK_RECORD"];
  if (type === "BLOCK_RECORD" && code === 340) return ["LAYOUT"];
  if (type === "LAYER" && code === 390) return ["ACDBPLACEHOLDER"];
  if (type === "DICTIONARY" && code === 330) return ["DICTIONARY"];
  if (type === "LAYOUT" && code === 330) return nth === 0 ? ["DICTIONARY"] : ["BLOCK_RECORD"];
  return undefined;
}

/**
 * What keeps a DXF from being a well-formed AutoCAD 2000 (AC1015) file, one line per fault; empty
 * when it is one. Read from the file alone: every handle (5, or 105 on a `DIMSTYLE` row) unique,
 * upper-case hex and below `$HANDSEED`; every pointer (330, 340, 350, 360, 390) to a handle the file
 * holds, of a type the format allows there ({@link pointerTargets}); the six sections and the nine tables in order, each table's count (70) its rows, the rows
 * the format requires present; every entity, BLOCK and ENDBLK opening with its handle, its owner and
 * `AcDbEntity`, then its own subclass markers; an entity of ENTITIES owned by `*Model_Space`, one in
 * a block by that block's record; every layer, linetype and block an entity names declared.
 */
export function dxfStructureProblems(dxf: string): string[] {
  const out: string[] = [];
  const pairs = dxfPairs(dxf);
  const handles = new Map<string, string>();
  const pointers: Array<[string, string, number, number]> = [];
  /** Each BLOCK_RECORD's layout (340), and each LAYOUT's block record (its second 330): they must agree. */
  const layoutOf = new Map<string, string>();
  const recordOfLayout = new Map<string, string>();
  const recs = dxfRecords(pairs);
  for (const r of recs) {
    // A record's own handle is its first pair; a table head's follows the table's name.
    const at = r.type === "TABLE" ? 1 : 0;
    const seen = new Map<number, number>();
    const self = r.pairs[at]?.[1] ?? "";
    r.pairs.forEach(([c, v], i) => {
      const own = (c === 5 && r.type !== "SECTION") || (c === 105 && r.type === "DIMSTYLE");
      if (own && i === at) {
        if (!/^[1-9A-F][0-9A-F]*$/.test(v)) out.push(`${r.type}: handle ${JSON.stringify(v)} is not upper-case hex`);
        if (handles.has(v)) out.push(`${r.type}: handle ${v} is also ${handles.get(v)}'s`);
        handles.set(v, r.type);
      } else if (POINTER_CODES.has(c) && v !== "0") {
        const nth = seen.get(c) ?? 0;
        seen.set(c, nth + 1);
        pointers.push([v, r.type, c, nth]);
        if (r.type === "BLOCK_RECORD" && c === 340) layoutOf.set(self, v);
        if (r.type === "LAYOUT" && c === 330 && nth === 1) recordOfLayout.set(self, v);
      }
    });
    if (r.type !== "SECTION" && r.type !== "ENDSEC" && r.type !== "ENDTAB" && r.type !== "EOF" && r.type !== "CLASS") {
      const first = r.pairs[at];
      if (
        !first ||
        !((first[0] === 5 || (first[0] === 105 && r.type === "DIMSTYLE")) && handles.get(first[1]) === r.type)
      ) {
        out.push(`${r.type}: no handle first`);
      }
    }
  }
  for (const [record, layout] of layoutOf) {
    if (recordOfLayout.get(layout) !== record) {
      out.push(`BLOCK_RECORD ${record} 340: its layout ${layout} names block record ${recordOfLayout.get(layout)}`);
    }
  }
  for (const [v, type, code, nth] of pointers) {
    const target = handles.get(v);
    const allowed = pointerTargets(type, code, nth);
    if (target === undefined) out.push(`${type} ${code}: points at ${v}, which no object has`);
    else if (allowed && !allowed.includes(target)) {
      out.push(`${type} ${code}: points at ${v}, a ${target}, not a ${allowed.join(" or ")}`);
    }
  }
  const header = dxfSection(pairs, "HEADER");
  const seedAt = header.findIndex(([c, v]) => c === 9 && v === "$HANDSEED");
  const acadver = header.findIndex(([c, v]) => c === 9 && v === "$ACADVER");
  if (acadver < 0 || header[acadver + 1]?.[1] !== "AC1015") out.push("$ACADVER is not AC1015");
  if (seedAt < 0) out.push("no $HANDSEED");
  else {
    const seed = Number.parseInt(header[seedAt + 1]![1], 16);
    for (const h of handles.keys()) if (Number.parseInt(h, 16) >= seed) out.push(`handle ${h} is not below $HANDSEED`);
  }
  const sections = recs.filter((r) => r.type === "SECTION").map((r) => groupOf(r, 2));
  if (JSON.stringify(sections) !== JSON.stringify(DXF_SECTIONS)) out.push(`sections ${sections.join(",")}`);
  if (recs.at(-1)?.type !== "EOF") out.push("no EOF");
  // The tables: order, counts, required rows, each row owned by its table.
  const tableRecs = dxfRecords(dxfSection(pairs, "TABLES"));
  const tables = tableRecs.filter((r) => r.type === "TABLE").map((r) => groupOf(r, 2)!);
  if (JSON.stringify(tables) !== JSON.stringify(DXF_REQUIRED_TABLES.map(([t]) => t))) {
    out.push(`tables ${tables.join(",")}`);
  }
  const fold = (s: string): string => s.toUpperCase();
  const names = new Map<string, Set<string>>();
  for (const [table, required] of DXF_REQUIRED_TABLES) {
    const head = tableRecs.find((r) => r.type === "TABLE" && groupOf(r, 2) === table);
    const rows = dxfTableRows(pairs, table);
    const set = new Set(rows.map((r) => fold(groupOf(r, 2) ?? "")));
    names.set(table, set);
    if (head && groupOf(head, 70) !== String(rows.length)) {
      out.push(`${table}: count ${groupOf(head, 70)}, rows ${rows.length}`);
    }
    if (set.size !== rows.length) out.push(`${table}: a name twice`);
    for (const name of required) if (!set.has(fold(name))) out.push(`${table}: no ${name}`);
    const tableHandle = head ? groupOf(head, 5) : undefined;
    for (const r of rows) {
      if (r.type !== table) out.push(`${table}: holds a ${r.type}`);
      if (groupOf(r, 330) !== tableHandle) out.push(`${table} ${groupOf(r, 2)}: not owned by its table`);
      const markers = r.pairs.filter(([c]) => c === 100).map(([, v]) => v);
      if (markers[0] !== "AcDbSymbolTableRecord") out.push(`${table} ${groupOf(r, 2)}: no AcDbSymbolTableRecord`);
    }
  }
  for (const r of dxfTableRows(pairs, "LAYER")) {
    const lt = groupOf(r, 6);
    if (lt === undefined || !names.get("LTYPE")?.has(fold(lt))) out.push(`LAYER ${groupOf(r, 2)}: linetype ${lt}`);
  }
  const recordOf = new Map(dxfTableRows(pairs, "BLOCK_RECORD").map((r) => [groupOf(r, 2)!, groupOf(r, 5)!]));
  // Entities, in a block or not.
  const entity = (r: DxfRecord, owner: string | undefined, where: string): void => {
    const [, o, e] = r.pairs;
    if (o?.[0] !== 330 || o[1] !== owner) out.push(`${where} ${r.type}: owner ${o?.[1]}, not ${owner}`);
    if (e?.[0] !== 100 || e[1] !== "AcDbEntity")
      out.push(`${where} ${r.type}: no AcDbEntity after its handle and owner`);
    const want = ENTITY_MARKERS[r.type];
    const markers = r.pairs.filter(([c]) => c === 100).map(([, v]) => v);
    if (!want) out.push(`${where}: an entity of type ${r.type}`);
    else if (JSON.stringify(markers.slice(1)) !== JSON.stringify(want)) {
      out.push(`${where} ${r.type}: markers ${markers.join(",")}`);
    }
    if (r.type === "TEXT") {
      // The vertical alignment (73) belongs to the second AcDbText subclass.
      let second = -1;
      r.pairs.forEach(([c, v], i) => {
        if (c === 100 && v === "AcDbText") second = i;
      });
      const valign = r.pairs.findIndex(([c]) => c === 73);
      if (valign >= 0 && valign < second) out.push(`${where} TEXT: 73 before its second AcDbText`);
    }
    const layer = groupOf(r, 8);
    if (layer === undefined || !names.get("LAYER")?.has(fold(layer))) out.push(`${where} ${r.type}: layer ${layer}`);
    const lt = r.type === "BLOCK" ? undefined : groupOf(r, 6);
    if (lt !== undefined && !names.get("LTYPE")?.has(fold(lt))) out.push(`${where} ${r.type}: linetype ${lt}`);
    if (r.type === "INSERT" || r.type === "DIMENSION") {
      const block = groupOf(r, 2)!;
      if (!recordOf.has(block)) out.push(`${where} ${r.type}: block ${block} has no record`);
    }
    const style = r.type === "DIMENSION" ? groupOf(r, 3) : undefined;
    if (style !== undefined && !names.get("DIMSTYLE")?.has(fold(style))) out.push(`${where} DIMENSION: style ${style}`);
  };
  let owner: string | undefined;
  const defined: string[] = [];
  for (const r of dxfRecords(dxfSection(pairs, "BLOCKS"))) {
    if (r.type === "BLOCK") {
      const name = groupOf(r, 2)!;
      defined.push(name);
      owner = recordOf.get(name);
      if (!owner) out.push(`BLOCK ${name}: no record`);
    }
    entity(r, owner, "BLOCKS");
    if (r.type === "ENDBLK") owner = undefined;
  }
  if (JSON.stringify(defined) !== JSON.stringify([...recordOf.keys()])) out.push("BLOCKS and BLOCK_RECORD disagree");
  for (const r of dxfRecords(dxfSection(pairs, "ENTITIES"))) entity(r, recordOf.get("*Model_Space"), "ENTITIES");
  // The OBJECTS section opens with the root dictionary, owned by nobody, naming the group dictionary.
  const objects = dxfRecords(dxfSection(pairs, "OBJECTS"));
  const root = objects[0];
  if (root?.type !== "DICTIONARY" || groupOf(root, 330) !== "0") out.push("OBJECTS: no root dictionary first");
  else if (!root.pairs.some(([c, v]) => c === 3 && v === "ACAD_GROUP")) out.push("OBJECTS: no ACAD_GROUP");
  return out;
}

/** The format's own layer, which every AutoCAD 2000 file declares and ArchLang draws nothing on. */
export const DXF_LAYER_ZERO = "0";

/** The layer names the LAYER table declares, in table order, less the format's own layer `0`. */
export function dxfDeclaredLayers(dxf: string | readonly DxfPair[]): string[] {
  return dxfTableRows(dxf, "LAYER")
    .map((r) => groupOf(r, 2)!)
    .filter((n) => n !== DXF_LAYER_ZERO);
}

/**
 * An entity as it draws: its type, its layer (its first group 8) and the rest of its pairs, less
 * the handle (5) and owner (330) it opens with, which say where it sits in the file, not what it
 * draws. Its subclass markers (100) stay in `body`.
 */
export interface DxfEntity {
  type: string;
  layer: string;
  body: DxfPair[];
}

/** The entities of a section (`ENTITIES` by default; `BLOCKS` holds BLOCK and ENDBLK records too). */
export function dxfEntities(dxf: string | readonly DxfPair[], section = "ENTITIES"): DxfEntity[] {
  return dxfRecords(dxfSection(dxf, section)).map((r) => {
    const e: DxfEntity = { type: r.type, layer: "", body: [] };
    r.pairs.forEach(([c, v], i) => {
      if ((i === 0 && c === 5) || (i === 1 && c === 330)) return;
      if (c === 8 && e.layer === "") e.layer = v;
      else e.body.push([c, v]);
    });
    return e;
  });
}

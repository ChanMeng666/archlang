// Read the ASCII DXF that this one plan exports. Only model-space records count.
// In particular a DIMENSION block can contain both a TEXT and several LINEs.
import { check } from "./review.mjs";

function entities(text) {
  check(text.length <= 32768, "DXF too large");
  const lines = text.trimEnd().split(/\r?\n/, 4097);
  check(lines.length <= 4096 && lines.length % 2 === 0 && lines.at(-1) === "EOF", "expected at most 2048 DXF pairs");
  const rows = [];
  let section;
  let record;
  let mm = false;
  for (let i = 0; i < lines.length; i += 2) {
    const code = lines[i];
    const value = lines[i + 1];
    if (code === "0") {
      record = undefined;
      if (value === "SECTION" || value === "ENDSEC") {
        section = value === "SECTION" ? lines[i + 3] : undefined;
      } else if (section === "ENTITIES") {
        check(rows.length < 64, "too many DXF entities");
        record = Object.create(null);
        record.type = value;
        rows.push(record);
      }
    } else if (section === "HEADER" && code === "9" && value === "$INSUNITS") {
      check(!mm && lines[i + 2] === "70" && lines[i + 3] === "4", "expected DXF units in mm");
      mm = true;
    } else if (record && /^\d+$/.test(code)) {
      record[code] = value;
    }
  }
  check(mm, "missing DXF units");
  check(
    rows.every((e) => !e[67] || e[67] === "0"),
    "unexpected paper-space entity",
  );
  return rows;
}

// Compare ends in drawing coordinates (DXF y points north). Direction along a line is immaterial.
function segment(row, a, b, c, d) {
  const start = [Number(row[10]), -Number(row[20])];
  const end = [Number(row[11]), -Number(row[21])];
  const match = ([x, y], [u, v]) => x === a && y === b && u === c && v === d;
  return match(start, end) || match(end, start);
}

export function readDrawing(text, requireEditable = true) {
  const rows = entities(text);
  const interior = rows.filter((e) => e[8] === "A-WALL-INTR" && e.type === "LINE");
  // Two faces of the partition, each interrupted at both jambs. The shell ends the runs 120 mm in.
  const cuts = [
    [4940, 120, 4940, 3550],
    [5060, 120, 5060, 3550],
    [4940, 4450, 4940, 7880],
    [5060, 4450, 5060, 7880],
    [4940, 3550, 5060, 3550],
    [4940, 4450, 5060, 4450],
  ];
  check(
    interior.length === cuts.length && cuts.every((s) => interior.some((e) => segment(e, ...s))),
    "expected divider faces x=4940/5060 and jambs y=3550/4450",
  );
  const jambs = interior.filter((e) => Number(e[20]) === Number(e[21]));
  const facesX = [Number(jambs[0][10]), Number(jambs[0][11])].sort((a, b) => a - b);
  const jambsY = jambs.map((e) => -Number(e[20])).sort((a, b) => a - b);
  const outer = rows.filter((e) => e[8] === "A-WALL-EXTR" && e.type === "LINE");
  for (const y of [2400, 3600]) {
    check(
      outer.some((e) => segment(e, 11880, y, 12120, y)),
      "expected east window through 240 mm wall",
    );
  }
  for (const x of [1500, 2500]) {
    check(
      outer.some((e) => segment(e, x, -120, x, 120)),
      "expected north entry through 240 mm wall",
    );
  }
  const annotations = rows.filter((e) => e[8] === "A-ANNO-DIMS");
  const dims = annotations.filter((e) => e.type === "DIMENSION");
  const lines = annotations.filter((e) => e.type === "LINE").length;
  const labels = annotations.filter((e) => e.type === "TEXT" || e.type === "MTEXT").length;
  check(dims.length <= 1, "ambiguous DXF dimension");
  const [dim] = dims;
  if (dim) {
    check(
      dim[100] === "AcDbRotatedDimension" &&
        Number(dim[70]) % 16 === 0 &&
        Number(dim[50]) === 0 &&
        !dim[1] &&
        Number(dim[13]) === 0 &&
        Number(dim[23]) === 0 &&
        Number(dim[14]) === 5000 &&
        Number(dim[24]) === 0,
      "expected horizontal 5000 mm dimension without text override",
    );
  } else {
    check(!requireEditable, `missing editable dimension (lines=${lines}, labels=${labels})`);
  }
  return {
    units: "mm",
    facesX,
    jambsY,
    thickness: facesX[1] - facesX[0],
    doorWidth: jambsY[1] - jambsY[0],
    dimension: dim ? Number(dim[14]) - Number(dim[13]) : null,
    lines,
    labels,
    losses: dim ? [] : ["no editable dimension"],
  };
}

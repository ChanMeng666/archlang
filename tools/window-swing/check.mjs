// RM9.412a. One hypothetical turn on one resolved storey. No SVG path recognition.
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile, resolvePlan } from "@chanmeng666/archlang";

const PLAN_BYTES = 1024 * 1024;
const HOST_BYTES = 4096;
const SVG_BYTES = 4 * PLAN_BYTES;
const MAX_LEVELS = 64;
const MAX_ELEMENTS = 5000;
const dimensions = ["face", "angleDeg", "sashMm", "centrelineInsetMm"];

function text(value) {
  return typeof value === "string" && value.length <= 128 && value.trim() !== "";
}

function onlyKeys(row, allowed) {
  return row && typeof row === "object" && !Array.isArray(row) && Object.keys(row).every((k) => allowed.includes(k));
}

function sourced(row) {
  return onlyKeys(row, ["value", "source"]) && Object.hasOwn(row, "value") && text(row.source);
}

// The resolved wall points from a to b, even after a placement. In page coordinates
// (-dy, dx) is to its right. The closed radius reverses for a right hinge, the face does not.
function turn(w, host) {
  const { a, b } = w.host;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const x = dx / length;
  const y = dy / length;
  const along = (w.at.x - a.x) * x + (w.at.y - a.y) * y;
  const across = (w.at.y - a.y) * x - (w.at.x - a.x) * y;
  if (Math.abs(across) > 1e-6 || Math.min(along, length - along) < w.width / 2 - 1e-6) return null;

  const hand = w.hinge === "left" ? 1 : -1;
  const side = host.face.value === "right" ? 1 : -1;
  const offset = hand * (host.centrelineInsetMm.value - w.width / 2);
  const pivot = { x: w.at.x + offset * x, y: w.at.y + offset * y };
  const radius = host.sashMm.value;
  const radians = (host.angleDeg.value * Math.PI) / 180;
  const tip = (u, v) => ({ x: pivot.x + u * x - v * y, y: pivot.y + u * y + v * x });
  return {
    pivot,
    radius,
    closed: tip(hand * radius, 0),
    open: tip(hand * radius * Math.cos(radians), side * radius * Math.sin(radians)),
    sweep: hand === side ? 1 : 0,
  };
}

// Only a freshly compiled, unscaled plan. Leave room for the whole circle even
// when the turn points out of the original page. No host strings enter the XML.
function overlay(svg, { pivot, radius, closed, open, sweep }) {
  const box = /viewBox="([^"]+)"/.exec(svg.slice(0, 512));
  if (!box || !svg.endsWith("</svg>")) return null;
  const [x, y, width, height] = box[1].split(" ").map(Number);
  const pen = Math.min(12, radius / 30);
  const pad = radius + 4 * pen;
  const left = Math.min(x, pivot.x - pad);
  const top = Math.min(y, pivot.y - pad);
  const right = Math.max(x + width, pivot.x + pad);
  const bottom = Math.max(y + height, pivot.y + pad);
  const view = [left, top, right - left, bottom - top];
  if (!view.every(Number.isFinite)) return null;
  // Grow the compiler’s background with the viewBox, keeping its original fill.
  const background = ([x, y, w, h]) => `</defs>\n<rect x="${x}" y="${y}" width="${w}" height="${h}"`;
  const original = background(box[1].split(" "));
  if (!svg.includes(original)) return null;
  const base = svg
    .slice(0, -6)
    .replace(box[0], `viewBox="${view.join(" ")}"`)
    .replace(original, background(view));
  return `${base}<g id="window-swing" inkscape:groupmode="layer" inkscape:label="Window swing" fill="none" stroke="#ba3915" stroke-width="${pen}">
<title>Host-supplied window turn</title>
<path d="M ${closed.x},${closed.y} A ${radius} ${radius} 0 0 ${sweep} ${open.x},${open.y}" stroke-dasharray="${4 * pen} ${2 * pen}"/>
<line x1="${pivot.x}" y1="${pivot.y}" x2="${open.x}" y2="${open.y}"/>
<circle cx="${pivot.x}" cy="${pivot.y}" r="${2 * pen}" fill="#ba3915"/>
</g>
</svg>`;
}

export function replay(source, host, enabled = false) {
  let svg = "";
  const skip = (reason, status = "unverified") => ({ report: { status, reason }, svg });
  if (typeof enabled !== "boolean" || !onlyKeys(host, ["level", "id", "mode", ...dimensions]))
    return skip("unsupported input");
  const { level, id, mode, face, angleDeg, sashMm, centrelineInsetMm } = host;
  if (!Number.isSafeInteger(level) || !text(id)) return skip("supply level and full window id");
  if (typeof source !== "string" || source.length > PLAN_BYTES || Buffer.byteLength(source) > PLAN_BYTES) {
    return skip("plan size");
  }
  const resolved = resolvePlan(source);
  if (!resolved.ir) return skip("invalid plan or ambiguous identity");
  if (resolved.levels.length > MAX_LEVELS) return skip("level count");
  const ir = resolved.levels.length ? resolved.levels.find((s) => s.level === level)?.ir : level === 1 && resolved.ir;
  if (!ir || ir.elements.length > MAX_ELEMENTS) return skip("unavailable level or element count");
  const drawing = compile(source);
  const page = drawing.pages ? drawing.pages.find((p) => p.level === level) : drawing;
  if (!page?.scene || drawing.errors.length || page.svg.length > SVG_BYTES || Buffer.byteLength(page.svg) > SVG_BYTES) {
    return skip("drawing unavailable");
  }
  svg = page.svg;
  let w;
  for (const element of ir.elements) {
    if (element.kind !== "window" || element.id !== id) continue;
    if (w) return skip("ambiguous window");
    w = element;
  }
  // Repository-only IR markers: never follow a generated name or model a mitred leg.
  if (!w?._idAuthored) return skip("expected one authored window id");
  if (["fixed", "tilt", "sliding"].includes(w.windowKind)) return skip("no side-hung mode", "not-applicable");
  if (w.windowKind !== "casement" && w.windowKind !== "tilt_turn") return skip("unsupported window kind");
  if (!w.host || w.host.arc || w._corner || page.scene.sheet) return skip("expected a straight run on a plain plan");
  if (!sourced(mode)) return skip("supply mode and source");
  if (w.windowKind === "tilt_turn" && mode.value === "tilt") return skip("tilt only", "not-applicable");
  if (w.hinge !== "left" && w.hinge !== "right") return skip("unknown hinge");
  if (mode.value !== "turn") return skip("unsupported mode");
  for (const key of dimensions) {
    if (!sourced(host[key])) return skip(`supply ${key} and source`);
  }
  if (!["right", "left"].includes(face.value)) return skip("unsupported face");
  if (![45, 90].includes(angleDeg.value)) return skip("unsupported angle");
  const inset = centrelineInsetMm.value;
  const radius = sashMm.value;
  if (!Number.isFinite(inset) || inset < 0 || inset >= w.width / 2) return skip("unsupported pivot");
  if (!Number.isFinite(radius) || radius < 1 || radius > w.width - inset) return skip("unsupported sash width");

  const geometryMm = turn(w, host);
  if (!geometryMm) return skip("opening outside run");
  const preview = enabled ? overlay(svg, geometryMm) : svg;
  if (!preview) return skip("unsupported page");
  const plan = {
    kind: w.windowKind,
    hinge: w.hinge,
    centreMm: w.at,
    openingMm: w.width,
    fromMm: w.host.a,
    toMm: w.host.b,
  };
  return { report: { status: "modelled", overlay: enabled, host, plan, geometryMm }, svg: preview };
}

function read(file, limit) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > limit) throw new RangeError("Expected a regular input file within the stated size");
  return readFileSync(file, "utf8");
}

export function main(args) {
  const [plan, host, flag, output] = args;
  if (args.length !== 2 && !(args.length === 4 && flag === "--overlay" && output)) {
    throw new RangeError("Usage: node check.mjs plan.arch host.json [--overlay new.svg]");
  }
  const { report, svg } = replay(read(plan, PLAN_BYTES), JSON.parse(read(host, HOST_BYTES)), Boolean(output));
  if (output && report.overlay) writeFileSync(output, svg, { flag: "wx" });
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const report = main(process.argv.slice(2));
    console.log(JSON.stringify(report));
    if (report.status === "unverified") process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof RangeError ? error.message : "Check input files, JSON and the new SVG destination");
    process.exitCode = 2;
  }
}

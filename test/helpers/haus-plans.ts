/** Fixed inputs for the Haus survey (#2060, #2608, #2613), shared by the core and downstream mesh tests. */
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(new URL(`../plans/haus/${name}.arch`, import.meta.url), "utf8");

// rooms-and-walls-by-face.md, "The complete ground floor". The bath was measured but unnamed.
export const groundFace = read("ground-face");
export const groundAxis = read("ground-axis");
export const withBath = (src: string) => src.replace("# room id=bad", "room id=bad");

export const floors = [
  { named: false, end: 6790 },
  { named: true, end: 6790 },
  { named: true, end: 6860 },
].map(({ named, end }) => {
  const variant = (src: string) => (named ? withBath(src) : src).replace("6790", String(end));
  return { named, end, face: variant(groundFace), axis: variant(groundAxis) };
});

// The two #2608 outlines differ only along the bottom of the kitchen. The kitchen door id
// (for locks) and schedule are test additions. No window or bath door was reported.
export const filed = read("filed");
export const corrected = read("corrected");

// The earlier room tests keep the same seven axes, doors and named bath.
// Only substitute the shape before each label, including the two-line kitchen polygon.
export const axisTwin = withBath(groundAxis);
function shape(src: string, id: string) {
  const start = src.indexOf(`room id=${id} `);
  const end = src.indexOf(" label ", start);
  if (start < 0 || end < 0) throw new Error(`Missing labelled Haus room ${id}`);
  return src.slice(start, end);
}

function onAxes(src: string, ids: string[]) {
  let plan = axisTwin;
  for (const id of ids) plan = plan.replace(shape(axisTwin, id), shape(src, id));
  return plan;
}

export const axisSurvey = onAxes(withBath(groundFace), ["flur", "kueche", "bad"]);
export const axisOriginal = onAxes(filed, ["flur", "kueche"]);

// opening-by-near-edge.md, "The extra half wall". Keep the original explicit rooms in D.
// Both readings use the same entrance. Only the kitchen offset changes in the centre control.
export const kitchens = [
  { gap: 2440, centre: 3580, left: 3160, right: 4000, control: filed.replace("at 3220", "at 2860") },
  { gap: 2800, centre: 3940, left: 3520, right: 4360, control: filed },
];

export function measuredDoors(walls: "axis" | "face", gap: number) {
  return read(`jambs-${walls}`).replace("2440 from face", `${gap} from face`);
}

// "A wall written by its face" supplies separate window controls on the clockwise shell.
// Its two ends have different half widths. All offsets below are from the resolved wall.
export const windows = [
  { end: "start", centre: 1920, left: 1320, right: 2520, offset: "1560 from start", room: "flur" },
  { end: "end", centre: 5660, left: 5060, right: 6260, offset: "1530 from end", room: "bad" },
];

export function shellWindow(end: string, offset: string) {
  const axis = read("shell-axis");
  const gap = `600 from face ${end} to jamb`;
  return {
    control: axis.replace("1530 from end", offset),
    axis: axis.replace("1530 from end", gap),
    face: read("shell-face").replace("600 from face end to jamb", gap),
  };
}

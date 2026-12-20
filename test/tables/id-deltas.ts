/** Source pairs for automatic id handoff and ambiguity checks. */
import { registerElement } from "../../src/index.js";

export const plan = (body: string) => `plan "Ids" {
  units mm
  ${body}
}`;

const at = (x: number) => `at (${x},0)`;
const host = "wall id=s partition thickness 100 { (0,0) (9000,0) }";
const door = (x: number) => `door ${at(x)} width 800 wall partition hinge left swing in`;
const partition = (x: number) => `wall partition thickness 100 { (0,${x}) (9000,${x}) }`;
const chair = (x: number) => `furniture chair ${at(x)} size 500x500`;
const column = (x: number) => `column ${at(x)} size 200x200`;
const room = (x: number, label: string) => `room ${at(x)} size 1500x2000 label "${label}"`;
export const row = (item: (x: number) => string, xs: number[]) => plan(xs.map(item).join("\n"));
export const doors = (xs: number[]) => plan([host, ...xs.map(door)].join("\n"));
export const widened = doors([3000, 5000]).replace("width 800", "width 950");
export const reused = plan([host, door(1000).replace("door ", "door id=door_1 "), door(5000)].join("\n"));
const cuts = (kind: string) => (xs: number[]) =>
  plan([host, ...xs.map((x) => `${kind} ${at(x)} width 800 wall partition`)].join("\n"));
export const edits = [
  { kind: "opening", prefix: "opening", draft: cuts("opening") },
  { kind: "window", prefix: "window", draft: cuts("window") },
  { kind: "door", prefix: "door", draft: doors },
  { kind: "wall", prefix: "partition", draft: (xs: number[]) => row(partition, xs) },
  { kind: "furniture", prefix: "chair", draft: (xs: number[]) => row(chair, xs) },
  { kind: "column", prefix: "column", draft: (xs: number[]) => row(column, xs) },
];
export const named = plan([host, door(3000).replace("door ", "door id=entry "), door(5000)].join("\n"));
export const namedFirst = plan(
  [host, door(1000), door(3000).replace("door ", "door id=entry "), door(5000)].join("\n"),
);
export const namedChair = plan("furniture id=seat chair at (3000,0) size 500x500");
export const chairs = (xs: number[]) => row(chair, xs);
export const rooms = (a: number, b: number) => plan(`${room(a, "Desk")}\n${room(b, "Hall")}`);
export const rename = plan(`${room(3000, "Hall")}\n${room(0, "Study")}`);
export const floors = (upper: boolean) =>
  plan(`
level 0 { ${upper ? column(0) : room(0, "Desk")} }
level 1 { ${upper ? room(0, "Desk") : column(0)} }`);
export const upstairs = (xs: number[]) =>
  plan(`
level -1 { ${chair(1000)} }
level 2 {
${xs.map(chair).join("\n")}
}`);
export const placed = (xs: number[], frame: string) =>
  plan(`
component seats() {
  for x in [${xs.join(", ")}] { furniture chair at (x,0) size 500x500 }
}
place seats() as west at (0,0) ${frame}
place seats() as east at (9000,0)`);
export const bare = (xs: number[]) =>
  plan(`
component post(x) { column at (x,0) size 300x300 }
${xs.map((x) => `post(${x})`).join("\n")}`);
export const derived = (xs: number[]) =>
  plan(`
room id=a at (0,0) size 3000x3000 label "A"
room id=b right-of a align top gap 0 size 3000x3000 label "B"
walls from rooms exterior 200 partition 100 { open between a and b }
${xs.map(chair).join("\n")}`);
export const invalid = plan("room at (missing,0) size 2000x2000");
export const copies = (n: number) => plan(`for i in 0..${n} { ${column(0)} }`);

export const markers = (xs: number[]) => row((x) => `marker (${x},0)`, xs);
export const marker = registerElement({
  kind: "marker",
  keyword: "marker",
  parse(ctx) {
    const kw = ctx.eatKeyword("marker");
    return { kind: "marker", id: "", at: ctx.parsePoint(), line: kw.line } as any;
  },
  idPrefix: () => "marker",
  resolve(node: any, ctx) {
    return { kind: "marker", id: ctx.id, _point: ctx.evalPt(node.at), span: node.span } as any;
  },
  bounds: (e: any) => [e._point],
  render: () => [],
});

export const pitched = (start: number) =>
  plan(`let X = ${start}
for i in 0..3 { furniture chair at (X+i*1000,0) size 500x500 }`);

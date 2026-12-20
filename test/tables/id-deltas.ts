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
// Repeated long source spans spend the comparison budget even with shared lists.
export const copies = (n: number) => plan(`for i in 0..${n} { ${column(0).replace("at", "at" + " ".repeat(5100))} }`);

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
  transform: (e: any, ctx) => ({ ...e, id: ctx.id, _point: ctx.point(e._point) }),
  bounds: (e: any) => [e._point],
  render: () => [],
});

export const pitched = (start: number) =>
  plan(`let X = ${start}
for i in 0..3 { furniture chair at (X+i*1000,0) size 500x500 }`);

export const windows = (n: number) =>
  plan(`${host}
for i in 0..${n} { window at (1000,0) width 800 wall partition }`);
export const split = [
  plan('room at (0,0) size 6000x4000 label "Living"'),
  plan('room at (0,0) size 3000x4000 label "Bath"\nroom at (3000,0) size 3000x4000 label "Living"'),
] as const;
export const lostName = [plan(`${host}\n${door(1000).replace("door ", "door id=door_1 ")}`), doors([6000])] as const;
export const list = (xs: number[]) =>
  plan(`let XS = [${xs}]
for x in XS { furniture chair at (x,0) size 500x500 }`);

const support = "wall id=s partition thickness 100 { (0,0) (24000,0) }";
const roof = "roof polygon (0,0) (24000,0) (24000,4000) (0,4000) rise up pitch 20";
// @ is the only substitution for a horizontal coordinate. The token array, kept
// outside the sources, records identities even when an offset lands on the next piece.
export const kinds: [string, string, string, string?][] = [
  ["wall", "partition", "wall partition thickness 100 { (@,0) (@,3000) }"],
  ["door", "door", "door at (@,0) width 800 wall partition hinge left swing in", support],
  ["window", "window", "window at (@,0) width 800 wall partition", support],
  ["opening", "opening", "opening at (@,0) width 800 wall partition", support],
  ["room", "room", "room at (@,0) size 1500x2000"],
  ["furniture", "chair", "furniture chair at (@,0) size 500x500"],
  ["column", "column", "column at (@,0) size 300x300"],
  ["dim", "dim", "dim (@,0)->(@,2000) offset 500"],
  ["stair", "stair", "stair at (@,0) size 900x3250 dir up"],
  ["elevator", "elevator", "elevator at (@,0) size 900x1000"],
  ["escalator", "escalator", "escalator at (@,0) size 1200x4000 dir down"],
  ["roof", "roof", "roof polygon (@,0) (@+1500,0) (@+1500,3000) (@,3000)"],
  ["void", "void", "void at (@,0) size 900x1000"],
  ["outdoor", "patio", "outdoor patio at (@,0) size 900x1000"],
  ["fence", "fence", "fence picket { (@,0) (@,3000) }"],
  ["section", "section", "section CUT (@,0)->(@,3000) look east"],
  ["route", "route", "route ped (@,0) (@,3000)"],
  ["roof_window", "roof_window", "roof_window at (@,1500) width 780 length 1180", roof],
  ["marker", "marker", "marker (@,0)"],
];
export function* sweep([kind, prefix, template, base = ""]: (typeof kinds)[number]) {
  let seed = 0x14af;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  const forms = ["plain", "loop", "list", "component", "place"];
  for (const form of forms)
    for (let n = 2; n <= 5; n++) {
      const tokens = Array.from({ length: n }, (_, i) => i + 1);
      const render = (order: number[], shift = 0, nudge = 0) => {
        const xs = order.map((t, i) => 1000 + t * 3000 + (i === 0 ? nudge : 0));
        const item = (x: string, t = 0) => template.replaceAll("@", `X+${x}`).replace("CUT", `A${t}`);
        const plain = order.map((t, i) => item(String(xs[i]), t)).join("\n");
        const body =
          form === "component"
            ? `component piece(u) { ${item("u")} }\n${xs.map((x) => `piece(${x})`).join("\n")}`
            : form === "loop"
              ? `let XS = [${xs}]\nfor i in 0..${xs.length} { ${item("XS[i]")} }`
              : form === "list"
                ? `let XS = [${xs}]\n${kind === "section" ? order.map((t, i) => item(`XS[${i}]`, t)).join("\n") : `for u in XS { ${item("u")} }`}`
                : plain;
        const content = `${base}\n${body}`;
        return plan(
          `let X = ${shift}\n${form === "place" ? `component block() {\n${content}\n}\nplace block() as west at (0,0)` : content}`,
        );
      };
      const i = pick(n),
        j = (i + 1 + pick(n - 1)) % n;
      const swap = [...tokens];
      [swap[i], swap[j]] = [tokens[j]!, tokens[i]!];
      const deleted = tokens.filter((t) => t !== tokens[i]);
      const added = [...tokens];
      added.splice(i, 0, 0);
      const edits: [string, number[], number?, number?][] = [
        ["insert", added],
        ["delete", deleted],
        ["reorder", [...tokens.slice(1), tokens[0]!]],
        ["pitch", tokens, 3000],
        ["shift-delete", deleted, 3000],
        ["swap", swap],
        ["coordinate", tokens, 0, 200],
      ];
      const id = (k: number) => `${form === "place" ? "west." : ""}${prefix}_${k + 1}`;
      for (const [edit, order, shift, nudge] of edits) {
        const truth = tokens.map((t, k) => [id(k), order.includes(t) ? id(order.indexOf(t)) : null] as const);
        const error =
          kind === "section" && !["plain", "list"].includes(form)
            ? "E_SECTION_SCOPE"
            : ["roof", "roof_window"].includes(kind) && ["component", "place"].includes(form)
              ? "E_ROOF_PLACEMENT"
              : undefined;
        yield {
          error,
          name: `${kind} ${form} ${n} ${edit}`,
          form,
          edit,
          truth,
          a: render(tokens),
          b: render(order, shift, nudge),
        };
      }
    }
}

const pair = [3000, 5000];
const trio = [1000, ...pair];
const calls = (xs: number[]) =>
  plan(`component seat(x) { furniture chair at (x,0) size 500x500 }
${xs.map((v) => `seat(${v})`).join("\n")}`);
const checkRoom = (src: string) =>
  src.replace(
    "units mm",
    `units mm
room id=hall at (0,2000) size 3000x3000
keep min clear hall 2200
marker (1000,3000)`,
  );
export const legacyEdits: Record<string, [string, string]> = {
  insert: [chairs(pair), chairs(trio)],
  delete: [chairs(trio), chairs(pair)],
  swap: [chairs(pair), chairs([5000, 3000])],
  "loop-pitch": [pitched(0), pitched(1000)],
  "loop-insert": [list(pair), list(trio)],
  "loop-delete-move": [list(trio), list([3200, 5000])],
  "component-delete": [calls(pair), calls([5200])],
  "component-swap": [calls(pair), calls([5000, 3000])],
  placed: [placed(pair, "mirror x"), placed(trio, "mirror x")],
  resize: [chairs(pair), chairs([3100, 5000]).replace("500x500", "600x600")],
};
export function legacyPair(name: string) {
  const [a, b] = legacyEdits[name]!;
  return [checkRoom(a), checkRoom(b)] as const;
}
export const unmatched = [upstairs([3000]), upstairs([3000]).replace("level 2", "level 3")] as const;
export const relabelPlace = [
  placed(pair, "rotate 90"),
  placed(pair, "rotate 90").replace("as west", "as south"),
] as const;

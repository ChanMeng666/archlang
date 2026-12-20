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

const w = (b: string) => `plan "P" {\n units mm\n ${b}\n}`;
const W = "wall id=s partition thickness 100 { (0,0) (20000,0) }";
const c = "size 300x300";
export const disputes: [string, string[], string, string][] = [
  [
    "a calls trade",
    ["column_1", "column_2"],
    ...([1, 2].map((v) =>
      w(
        `let V = ${v}\n component post(x) { column at (x,0) ${c} }\n if V == 1 { post(1000) }\n post(5000)\n if V == 2 { post(9000) }`,
      ),
    ) as [string, string]),
  ],
  [
    "b skipped bay",
    ["column_1", "column_2", "column_3"],
    ...([0, 3].map((v) => w(`let SKIP = ${v}\n for i in 0..4 { if i != SKIP { column at (i*3000,0) ${c} } }`)) as [
      string,
      string,
    ]),
  ],
  [
    "b2 literal",
    ["column_1", "column_2", "column_3"],
    ...([0, 3].map((v) => w(`for i in 0..4 { if i != ${v} { column at (i*3000,0) ${c} } }`)) as [string, string]),
  ],
  [
    "c permutation",
    ["column_1", "column_2", "column_3"],
    ...([0, 1].map((v) =>
      w(`let XS = [1000,5000,9000]\n let K = ${v}\n for i in 0..3 { column at (XS[(i+K)%3],0) ${c} }`),
    ) as [string, string]),
  ],
  [
    "d range start",
    ["window_1", "window_2", "window_3"],
    ...([0, 1].map((v) =>
      w(`let N = ${v}\n ${W}\n for i in N..N+3 { window at (1000+i*2000,0) width 800 wall partition }`),
    ) as [string, string]),
  ],
  [
    "e modulo",
    ["column_1", "column_2", "column_3"],
    ...([0, 1].map((v) => w(`let K = ${v}\n for i in 0..6 { if i % 2 == K { column at (i*1000,0) ${c} } }`)) as [
      string,
      string,
    ]),
  ],
  [
    "f loops trade via component",
    ["column_1", "column_2", "column_3"],
    ...([1, 2].map((v) =>
      w(
        `let N = ${v}\n component post(x,y) { column at (x,y) ${c} }\n for i in 0..N { post(i*1000,0) }\n for i in 0..3-N { post(i*1000,9000) }`,
      ),
    ) as [string, string]),
  ],
  [
    "h mirror place",
    ["west.column_1", "west.column_2"],
    ...(["(0,0)", "(4300,0) mirror x"].map((v) =>
      w(`component block() { for x in [1000,3000] { column at (x,0) ${c} } }\n place block() as west at ${v}`),
    ) as [string, string]),
  ],
  [
    "i derived let",
    ["column_1", "column_2", "column_3"],
    ...([0, 3].map((v) =>
      w(`let A = ${v}\n let SKIP = A + 0\n for i in 0..4 { if i != SKIP { column at (i*3000,0) ${c} } }`),
    ) as [string, string]),
  ],
];

// Each token is the source iteration, table entry or call, independent of
// coordinates and of the two reports. Number only after choosing the tokens.
export function* controlSweep([kind, prefix, template, base = ""]: (typeof kinds)[number]) {
  const piece = (x: string) => template.replaceAll("@", x);
  const draw = piece("1000+i*2000");
  const post = `component post(u) { ${piece("u")} }`;
  const context = `strip right at (0,9000) gap 0 height 3000 { room size 6000 }
room id=a at (0,12000) size 3000x3000
room id=b at (3000,12000) size 3000x3000
walls from rooms exterior 200 partition 100 { open id=pass between a and b width 1000 }`;
  const example = (edit: string, render: (v: number) => [string, number[]], ordinary = false, placed = false) => {
    const [x, old] = render(0),
      [y, next] = render(1);
    const id = (k: number) => `${placed ? "west." : ""}${prefix}_${k + 1}`;
    const truth = old.map((token, k) => [id(k), next.includes(token) ? id(next.indexOf(token)) : null] as const);
    const src = (body: string) => plan(`${placed ? "" : base}\n${body}`);
    return { name: kind + " " + edit, edit, truth, a: src(x), b: src(y), ordinary };
  };
  const values = (n: number, start = 0) => Array.from({ length: n }, (_, i) => i + start);
  const fixed = [0, 1, 2];
  yield example(
    "offset",
    (v) => [
      `let X = ${1000 + v * 2000}\n${piece("X").replace("CUT", "A")}\n${piece("X+2000").replace("CUT", "B")}`,
      [0, 1],
    ],
    true,
  );
  yield example("own", (v) => [piece(String(1000 + v * 200)), [0]], true);
  if (kind === "section") return;
  yield example(
    "pitch-loop",
    (v) => [`let P = ${1200 + 1200 * v}\nfor i in 0..3 { ${piece("1000+i*P")} }`, fixed],
    true,
  );
  yield example("start", (v) => [`for i in ${v}..4 { ${draw} }`, values(4 - v, v)]);
  yield example("end", (v) => [`for i in 0..${4 - v} { ${draw} }`, values(4 - v)]);
  yield example("step", (v) => [
    `let i = 0\nwhile i < 6 { ${draw}\ni = i + ${1 + v} }`,
    values(6).filter((i) => i % (1 + v) === 0),
  ]);
  yield example("filter", (v) => [
    `for i in 0..5 { if i != ${1 + v} { ${draw} } }`,
    values(5).filter((i) => i !== 1 + v),
  ]);
  yield example("modulo", (v) => [
    `for i in 0..6 { if i % 2 == ${v} { ${draw} } }`,
    values(6).filter((i) => i % 2 === v),
  ]);
  yield example("index", (v) => [
    `let XS = [1000,3000,5000]\nfor i in 0..3 { ${piece("XS[(i+" + v + ")%3]")} }`,
    fixed.map((i) => (i + v) % 3),
  ]);
  if (kind === "roof" || kind === "roof_window") return;
  yield example("argument", (v) => [`${post}\npost(${1000 + v * 500})\npost(5000)`, [0, 1]], true);
  yield example("branch", (v) => [
    `${post}\nlet V = ${v}\nif V == 0 { post(1000) }\npost(3000)\nif V == 1 { post(5000) }`,
    [v, v + 1],
  ]);
  yield example("counts", (v) => [
    `${post}\nlet N = ${1 + v}\nfor i in 0..N { post(1000+i*2000) }\nfor i in 0..3-N { post(7000+i*2000) }`,
    [...values(1 + v), ...values(2 - v, 3)],
  ]);
  yield example("pick", (v) => [
    `component pick(k) { for i in 0..4 { if i != k { ${draw} } } }\npick(${v})`,
    values(4).filter((i) => i !== v),
  ]);
  yield example(
    "place-argument",
    (v) => [
      `component block(dx) {\n${base}\nfor i in 0..3 { ${piece("1000+i*2000+dx")} }\n}\nplace block(${2000 * v}) as west at (0,0)`,
      fixed,
    ],
    false,
    true,
  );
  for (const [edit, frame] of [
    ["move", "(2000,0)"],
    ["turn", "(6000,300) rotate 180"],
    ["mirror", "(6000,0) mirror x"],
  ] as const)
    yield example(
      edit,
      (v) => [
        `component block() {\n${base}\nfor i in 0..3 { ${draw} }\n}\nplace block() as west at ${v ? frame : "(0,0)"}`,
        fixed,
      ],
      false,
      true,
    );
  if (kind === "column") {
    yield example("iterable", (v) => [`for i in [${v},2] { ${draw} }`, [v, 2]]);
    yield example("list-item", (v) => [`let bays = [${v},2]\nfor i in bays { ${draw} }`, [v, 2]]);
    yield example("same-position", (v) => [`${post}\nlet V = ${v}\nif V == 0 { post(1000) } else { post(1000) }`, [v]]);
    yield example("list-filter", (v) => [
      `let skips = [${v},2]\nfor i in 0..4 { if i != skips[0] { ${draw} } }`,
      values(4).filter((i) => i !== v),
    ]);
    yield example("conditional", (v) => [
      `let select(k,u) = if k == 0 { u } else { 6000-u }\nfor i in 0..3 { ${piece("select(" + v + ",1000+i*2000)")} }`,
      fixed.map((i) => (v ? 2 - i : i)),
    ]);
    yield example(
      "strip-open",
      (v) => [`${context}\nlet X = ${1000 + 2000 * v}\nfor i in 0..3 { ${piece("X+i*2000")} }`, fixed],
      true,
    );
    yield example("captured", (v) => [
      `let A = ${v}\nlet skip(k) = k == A\nfor i in 0..4 { if !skip(i) { ${draw} } }`,
      values(4).filter((i) => i !== v),
    ]);
    yield example("function", (v) => [
      `let pick(k) = if k == 0 { 0 } else { 1 }\nfor i in 0..4 { if i != pick(${v}) { ${draw} } }`,
      values(4).filter((i) => i !== v),
    ]);
    yield example("assignment", (v) => [
      `let k = 0\nfor j in 0..1 { k = ${v} }\nfor i in 0..4 { if i != k { ${draw} } }`,
      values(4).filter((i) => i !== v),
    ]);
  }
}

/** Edits that change only what a call reaches: the files, the disputed ids (none for a plain move) and both drafts. */
const postDef = `component post(x) { column at (x,0) ${c} }`;
const twoPosts = (name: string, x: number, y: number) => `component ${name}() {\n post(${x})\n post(${y})\n }`;
const kit = { "kit.arch": w(`${postDef}\n ${twoPosts("left", 1000, 5000)}\n ${twoPosts("right", 5000, 9000)}`) };
const bay = (name: string) => w(`import "kit.arch": *\n import "kit.arch": ${name} as bay\n bay()`);
const twoScopes = {
  "m.arch": w(
    `let N = 0\n component bay(k) { for i in k..k+3 { column at (i*2000,0) ${c} } }\n component row() { bay(N) }\n bay(0)\n row()`,
  ),
};
const shadowed = (n: number) =>
  w(
    `import "m.arch": row\n import "m.arch" as h\n let N = ${n}\n component bay(u) { column at (u,5000) ${c} }\n place h() as a at (0,0)`,
  );
const moved = (x: number) =>
  w(`import "kit.arch": *\n import "kit.arch": post as dot\n let X = ${x}\n post(X)\n dot(9000)`);
const both = (name: string) => w(`import "kit.arch": *\n import "kit.arch": ${name} as bay\n column at (0,9000) ${c}`);
const twoFiles = { ...kit, "m1.arch": both("left"), "m2.arch": both("right") };
const beside = (name: string) =>
  w(
    `import "m1.arch" as h1\n import "m2.arch" as h2\n import "kit.arch": *\n import "kit.arch": ${name} as bay\n bay()`,
  );
const sameName = {
  "m.arch": w(`component bay() { column at (5000,0) ${c} }\n column at (1000,0) ${c}\n column at (5000,0) ${c}`),
};
const own = (line: string) => w(`${line}component post(x) { column at (x,0) ${c} }\n post(1000)\n post(5000)`);
export const imported: [string, Record<string, string>, string[], string, string][] = [
  ["an alias pointed at another component", kit, ["column_1", "column_2"], bay("left"), bay("right")],
  [
    "a component reached from two scopes",
    twoScopes,
    [1, 2, 3, 4, 5, 6].map((n) => `a.column_${n}`),
    shadowed(0),
    shadowed(1),
  ],
  [
    "an alias whose name means both components elsewhere",
    twoFiles,
    ["column_1", "column_2"],
    beside("left"),
    beside("right"),
  ],
  [
    "a component swapped for the whole file under its name",
    sameName,
    ["column_1"],
    w('import "m.arch": bay\n bay()'),
    w('import "m.arch" as bay\n bay()'),
  ],
  ["a plain move through an alias", kit, [], moved(1000), moved(1500)],
  ["an unused import beside a component of the same name", twoFiles, [], own(""), own('import "m1.arch" as h\n ')],
];

/** Seeded OpenPlan3D web projects (centimetres) for the law that an import which succeeds compiles. */

interface Rng {
  next(): number;
  int(a: number, b: number): number;
  pick<T>(list: readonly T[]): T;
  chance(p: number): boolean;
}

function rng(seed: number): Rng {
  let s = seed;
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (a: number, b: number): number => a + Math.floor(next() * (b - a + 1));
  return { next, int, pick: (list) => list[int(0, list.length - 1)]!, chance: (p) => next() < p };
}

interface P {
  x: number;
  y: number;
}
export interface ProjectWall {
  id: string;
  start: P;
  end: P;
  thickness: number;
  height: number;
  startHeight?: number;
  endHeight?: number;
  curvePoint?: P;
}
type Row = Record<string, unknown> & { id: string };
export interface ProjectFloor {
  id: string;
  name: string;
  level: number;
  elevation: number;
  walls: ProjectWall[];
  doors: Row[];
  windows: Row[];
  furniture: Row[];
  rooms: Array<Row & { walls: string[] }>;
  stairs: Row[];
  columns: Row[];
}
export interface Project {
  id: string;
  name: string;
  floors: ProjectFloor[];
}

/**
 * One to three storeys of two or three rooms, with doors, windows, furniture, a stair and a column.
 * `ordinary` keeps every wall at the storey's height and every opening off the corners; otherwise a
 * wall can be 110 cm tall and an opening stands anywhere.
 */
export function openPlan3dProject(seed: number, ordinary: boolean): Project {
  const { next, int, pick, chance } = rng(seed * 7919 + 53);
  const floors = Array.from({ length: pick([1, 1, 2, 3]) }, (_, level): ProjectFloor => {
    const X = int(40, 90) * 10;
    const Y = int(30, 70) * 10;
    const m = int(15, 25) * 10;
    const o = int(-3, 3) * 50;
    const h = pick([240, 270, 300]);
    const t = pick([10, 15, 20, 30.5]);
    const wall = (id: string, ax: number, ay: number, bx: number, by: number): ProjectWall => ({
      id: `w-${id}`,
      start: { x: ax + o, y: ay + o },
      end: { x: bx + o, y: by + o },
      thickness: id === "p" ? 10 : t,
      height: ordinary ? h : pick([h, h, h, 110]),
    });
    const walls = [
      wall("n", 0, 0, X, 0),
      wall("e", X, 0, X, Y),
      wall("s", X, Y, 0, Y),
      wall("w", 0, Y, 0, 0),
      wall("p", m, 0, m, Y),
    ];
    if (chance(0.25)) walls[0]!.curvePoint = { x: X / 2 + o, y: o - int(5, 20) * 10 };
    if (chance(0.3)) walls.push({ ...wall("q", m, Y / 2, X, Y / 2), thickness: 12, height: h });
    const doors = Array.from({ length: int(1, 4) }, (_, i) => ({
      id: `d${i}`,
      wallId: pick(walls).id,
      position: ordinary ? pick([0.3, 0.5, 0.7]) : next(),
      width: pick([70, 80, 90]),
      ...(chance(0.7) ? { height: 210 } : {}),
      type: pick(["single", "double", "sliding", "french", "pocket", "bifold", "opening", "garage"]),
      swingDirection: pick(["left", "right"]),
      flipSide: chance(0.5),
    }));
    const windows = Array.from({ length: int(0, 3) }, (_, i) => ({
      id: `v${i}`,
      wallId: pick(walls).id,
      position: ordinary ? pick([0.15, 0.85]) : next(),
      width: pick([60, 120]),
      height: 120,
      sillHeight: pick([0, 90]),
      type: pick(["standard", "fixed", "casement", "sliding", "bay"]),
    }));
    const furniture = Array.from({ length: int(0, 5) }, (_, i) => ({
      id: `f${i}`,
      catalogId: pick(["sofa", "bed_queen", "toilet", "stove", "desk", "rug", "dining_table"]),
      position: { x: int(0, X) + o, y: int(0, Y) + o },
      rotation: pick([0, 90, 180, 270, -90, 45]),
      scale: { x: pick([1, -1, 1.5]), y: pick([1, 1, -1]), z: 1 },
    }));
    const rooms = [
      {
        id: "r1",
        name: pick(["Living", 'A "b" {c}', "", "客厅"]),
        walls: ["w-n", "w-w", "w-s", "w-p"],
        roomType: "indoor",
        ...(chance(0.5) ? { details: { roomType: "livingRoom" } } : {}),
        ...(chance(0.1) ? { floorOpening: true } : {}),
      },
    ];
    const centre = { x: m / 2 + o, y: Y / 2 + o };
    const stairs = chance(0.3)
      ? [
          {
            id: "st",
            position: centre,
            rotation: pick([0, 90, 180, 270]),
            width: 90,
            depth: 260,
            riserCount: 14,
            direction: pick(["up", "down"]),
          },
        ]
      : [];
    const columns = chance(0.3)
      ? [
          {
            id: "c",
            position: { x: m + o, y: Y / 2 + o },
            rotation: 0,
            shape: pick(["round", "square"]),
            diameter: 30,
            height: 270,
          },
        ]
      : [];
    return {
      id: `fl${level}`,
      name: `F${level}`,
      level,
      elevation: level * 300,
      walls,
      doors,
      windows,
      furniture,
      rooms,
      stairs,
      columns,
    };
  });
  return { id: "x", name: "P", floors };
}

/** Whole-number right triangles, whose slant a square root and `Math.hypot` can measure one bit apart. */
const TRIPLES = [
  [3, 4],
  [5, 12],
  [8, 15],
  [7, 24],
  [20, 21],
  [12, 35],
  [9, 40],
  [28, 45],
] as const;
/** The eight ways to lay `(x, y)` on the page: four turns, and each one mirrored. */
export const EIGHT: ReadonlyArray<(x: number, y: number) => P> = [
  (x, y) => ({ x, y }),
  (x, y) => ({ x: -y, y: x }),
  (x, y) => ({ x: -x, y: -y }),
  (x, y) => ({ x: y, y: -x }),
  (x, y) => ({ x: -x, y }),
  (x, y) => ({ x, y: -y }),
  (x, y) => ({ x: y, y: x }),
  (x, y) => ({ x: -y, y: -x }),
];

/** Slanted walls of whole centimetres, each with a door on its very end. */
export function slantedProject(seed: number): Project {
  const { int, pick, chance } = rng(seed * 104_729 + 11);
  const project = openPlan3dProject(seed, true);
  const [floor] = project.floors;
  floor!.walls = Array.from({ length: 8 }, (_, i) => {
    const [a, b] = pick(TRIPLES);
    const k = int(1, 60) * pick([1, 0.5, 0.1]);
    const o = { x: i * 3000, y: int(-5, 5) * 10 };
    const turned = EIGHT[i]!(a * k, b * k);
    const far = { x: o.x + turned.x, y: o.y + turned.y };
    const back = chance(0.5);
    return { id: `s${i}`, start: back ? far : o, end: back ? o : far, thickness: 10, height: 270 };
  });
  floor!.doors = floor!.walls.map((w, i) => ({
    id: `d${i}`,
    wallId: w.id,
    position: pick([1, 1, 0, 0.9999999]),
    width: 5,
    type: "opening",
  }));
  return { ...project, floors: [{ ...floor!, windows: [], furniture: [], rooms: [], stairs: [], columns: [] }] };
}

const SIZES = [0.00001, 0.00004, 0.00005, 0.0001, 0.0005, 0.01, 1, 5, 60, 210, 300, 999, 10000, 10001, 20000];
const IDS = [
  "exterior",
  "partition",
  "wall",
  "start",
  "center",
  "on",
  "at",
  "stair_flip_1",
  "s",
  "1",
  "é",
  "w_exterior",
  "all",
  "level",
  "constructor",
  "__proto__",
  "room_1",
  "w_n",
];

/** {@link openPlan3dProject} with sizes, heights, ids, positions and names at the edges of what the format allows. */
export function edgeProject(seed: number): Project {
  const project = openPlan3dProject(seed, seed % 2 === 0);
  const { pick, chance } = rng(seed * 31 + 7);
  const rename = (list: Array<{ id: string }>, done?: (from: string, to: string) => void): void => {
    for (const e of list) {
      const to = pick(IDS);
      if (!chance(0.15) || list.some((x) => x.id === to)) continue;
      done?.(e.id, to);
      e.id = to;
    }
  };
  for (const f of project.floors) {
    if (chance(0.3)) f.elevation = pick([0, 0.00001, 0.1, 50, 150, 300]) + f.level * pick([0, 0.1, 100, 300]);
    for (const w of f.walls) {
      if (chance(0.15)) w.thickness = pick(SIZES);
      if (chance(0.15)) w.height = pick([0, ...SIZES]);
      if (chance(0.1)) w.startHeight = pick([0, ...SIZES]);
      if (chance(0.05)) w.endHeight = pick([0, ...SIZES]);
      if (chance(0.03)) w.end = { x: w.start.x + pick([0, ...SIZES.slice(0, 7)]), y: w.start.y + pick([0, 0.00005]) };
      if (chance(0.05)) w.curvePoint = { x: w.start.x + pick([0, 0.0001, 100]), y: w.start.y + pick([0, 0.0001, 100]) };
    }
    rename(f.walls, (from, to) => {
      for (const o of [...f.doors, ...f.windows]) if (o.wallId === from) o.wallId = to;
      for (const r of f.rooms) r.walls = r.walls.map((w) => (w === from ? to : w));
    });
    for (const list of [f.doors, f.windows, f.furniture, f.rooms, f.stairs, f.columns] as Row[][]) {
      rename(list);
      for (const e of list) {
        for (const k of ["width", "height", "depth", "diameter", "sillHeight"])
          if (k in e && chance(0.12)) e[k] = pick(SIZES);
        if (typeof e.position === "number" && chance(0.1)) e.position = pick([0, 1, 0.000000001, 0.999999]);
        if (e.scale && chance(0.1)) (e.scale as P).x = pick([0, 0.000000001, 0.00001, -0.00001, 50]);
      }
    }
  }
  return project;
}

/** The walls, doors and windows of `project` as a prepared interchange file (metres). */
export function interchangeOf(project: Project): Record<string, unknown> {
  const transform = (x: number, y: number, a: number, b: number): number[] => [
    a,
    0,
    b,
    0,
    0,
    1,
    0,
    0,
    -b,
    0,
    a,
    0,
    x / 100,
    1,
    y / 100,
    1,
  ];
  const walls: unknown[] = [];
  const lists = { doors: [] as unknown[], windows: [] as unknown[] };
  for (const f of project.floors) {
    for (const w of f.walls) {
      const dx = w.end.x - w.start.x;
      const dy = w.end.y - w.start.y;
      const length = Math.sqrt(dx * dx + dy * dy) || 1;
      const at = (t: number): number[] => transform(w.start.x + t * dx, w.start.y + t * dy, dx / length, dy / length);
      walls.push({
        identifier: `${f.id}-${w.id}`,
        story: f.level,
        dimensions: [Math.sqrt(dx * dx + dy * dy) / 100, w.height / 100, w.thickness / 100],
        transform: at(0.5),
      });
      for (const kind of ["doors", "windows"] as const)
        for (const o of f[kind])
          if (o.wallId === w.id)
            lists[kind].push({
              identifier: `${f.id}-${kind}-${o.id}`,
              story: f.level,
              parentIdentifier: `${f.id}-${w.id}`,
              dimensions: [(o.width as number) / 100, ((o.height as number | undefined) ?? 210) / 100],
              transform: at(o.position as number),
              ...(kind === "windows" ? { sillHeight: (o.sillHeight as number) / 100 } : {}),
            });
    }
  }
  return {
    openplanPrepared: true,
    openplanHandoffVersion: 1,
    walls,
    ...lists,
    openings: [],
    objects: [],
    sections: [],
  };
}

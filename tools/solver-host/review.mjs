// Receiver's hand measurements. Neither the solver nor the converter supplies these.
// Coordinates are on the axes, in mm from the NW corner, x east and y south.
import { isDeepStrictEqual } from "node:util";

const expected = {
  shell: {
    kind: "exterior",
    axis: [
      [0, 0],
      [12000, 0],
      [12000, 8000],
      [0, 8000],
    ],
    closed: true,
    thickness: 240,
  },
  divider: {
    kind: "partition",
    axis: [
      [5000, 0],
      [5000, 8000],
    ],
    closed: false,
    thickness: 120,
  },
  west: {
    kind: "room",
    ring: [
      [0, 0],
      [5000, 0],
      [5000, 8000],
      [0, 8000],
    ],
  },
  east: {
    kind: "room",
    ring: [
      [5000, 0],
      [12000, 0],
      [12000, 8000],
      [5000, 8000],
    ],
  },
  link: { kind: "door", wall: "divider", centre: [5000, 4000], width: 900 },
  light: { kind: "window", wall: "shell", centre: [12000, 3000], width: 1200 },
  entry: { kind: "door", wall: "shell", centre: [2000, 0], width: 1000 },
  span: { kind: "dimension", from: [0, 0], to: [5000, 0], offset: -600 },
};

export const count = Object.keys(expected).length;

export function check(condition, message) {
  if (!condition) throw new Error(message);
}

// A deliberately small inventory. Never let an extra or duplicate id disappear in a map.
export function review({ revision, level, units, objects }) {
  check(revision === "Bay R7", "stale revision (expected Bay R7)");
  check(level === 1, "expected level 1");
  check(units === "mm", "expected mm");
  check(objects.length <= count, "unsupported extra object");
  const seen = new Set();
  const issues = [];
  for (const { id, ...row } of objects) {
    check(typeof id === "string" && Object.hasOwn(expected, id), "unsupported identity");
    check(!seen.has(id), `duplicate ${id}`);
    seen.add(id);
    for (const [field, want] of Object.entries(expected[id])) {
      const got = row[field];
      if (!isDeepStrictEqual(got, want)) {
        issues.push(
          `${id}.${field}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)?.slice(0, 100) ?? "missing"}`,
        );
      }
    }
  }
  for (const id of Object.keys(expected)) if (!seen.has(id)) issues.push(`missing ${id}`);
  check(!issues.length, issues.join("; "));
  return objects;
}

const point = ({ x, y }) => [x, y];

// The document has one wall of each category. An ambiguous match is not evidence of a host id.
export function readPage(text) {
  check(text.length <= 8192, "Plan JSON too large");
  const { level, json } = JSON.parse(text);
  const { version, plan, units, walls, rooms, openings, dims = [], furniture } = json;
  const supported = [
    "version",
    "plan",
    "units",
    "room_count",
    "total_area",
    "room_types",
    "rooms",
    "walls",
    "openings",
    "dims",
    "furniture",
    "edges",
    "input_graph",
  ];
  check(
    Object.keys(json).every((key) => supported.includes(key)),
    "unsupported Plan JSON field",
  );
  check(version === 1 && furniture.length === 0, "unsupported Plan JSON");
  check(walls.length <= 2 && rooms.length <= 2 && openings.length <= 3 && dims.length <= 1, "unsupported extra object");
  const objects = [];
  for (const w of walls) {
    check(w.points.length <= 4 && !w.points.some((p) => p.arc), "unsupported wall path");
    objects.push({ id: w.id, kind: w.category, axis: w.points.map(point), closed: w.closed, thickness: w.thickness });
  }
  for (const room of rooms) {
    check(!room.arcs && !room.polygon && room.floor_polygon.length === 4, "expected rectangular room");
    const ring = room.floor_polygon.map(point);
    const { x, y, width, height } = room;
    check(
      isDeepStrictEqual(ring, [
        [x, y],
        [x + width, y],
        [x + width, y + height],
        [x, y + height],
      ]),
      "room dimensions disagree with floor polygon",
    );
    objects.push({ id: room.id, kind: "room", ring });
  }
  for (const o of openings) {
    const hosts = walls.filter((w) => w.category === o.wall);
    check(hosts.length === 1, "ambiguous or missing wall");
    objects.push({ id: o.id, kind: o.kind, wall: hosts[0].id, centre: [o.x, o.y], width: o.width });
  }
  for (const d of dims) {
    check(d.text === undefined, "dimension has a text override");
    objects.push({ id: "span", kind: "dimension", from: point(d.from), to: point(d.to), offset: d.offset });
  }
  return review({ revision: plan, level, units, objects });
}

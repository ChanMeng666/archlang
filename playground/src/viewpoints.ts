/** Saved cameras use the same representation for local bookmarks and visitor links.
 * Treat both as untrusted. Only known fields and bounded coordinates reach the camera. */
import type { Daylight, ViewState } from "@chanmeng666/archlang-3d/browser";
import type { Vec3, WalkPose } from "@chanmeng666/archlang-3d";
import { clusterCut } from "archlang/text-cuts";

export interface Shot {
  view: ViewState;
  level: number | null;
  light: Daylight;
  eye: number;
}
export interface Bookmark extends Shot {
  name: string;
}
export const MAX_VIEWS = 48;
export const modes = ["Clay", "Architectural", "Presentation"] as const;
const range = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && v >= lo && v <= hi;
const integer = (v: unknown): v is number => Number.isSafeInteger(v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const vector = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => range(n, -1e10, 1e10));

function readPose(s: unknown): WalkPose | undefined {
  if (!object(s)) return;
  const { position, yaw, pitch, level, stair, fov } = s;
  if (!vector(position) || !range(yaw, -1e8, 1e8) || !range(pitch, -1.5, 1.5) || !integer(level)) return;
  const pose: WalkPose = { position, yaw, pitch, level };
  if (fov !== undefined) {
    if (!range(fov, 45, 95)) return;
    pose.fov = fov;
  }
  if (stair !== undefined) {
    if (
      !object(stair) ||
      !integer(stair.from) ||
      !integer(stair.to) ||
      typeof stair.id !== "string" ||
      stair.id.length > 512
    )
      return;
    pose.stair = { from: stair.from, to: stair.to, id: stair.id };
  }
  return pose;
}

function readCamera(s: unknown): ViewState | undefined {
  if (!object(s)) return;
  const { camera, storeys } = s;
  if (s.roof !== undefined && typeof s.roof !== "boolean") return;
  const roof = s.roof === undefined ? {} : { roof: s.roof };
  if (storeys !== "all" && !(integer(storeys) && storeys > 0)) return;
  switch (camera) {
    case "replay":
    case "iso":
    case "top":
    case "north":
    case "east":
    case "south":
    case "west":
      return { camera, storeys, ...roof };
    case "walk": {
      const pose = readPose(s.pose);
      if (pose) return { camera, storeys, pose, ...roof };
      break;
    }
    case "free": {
      const { target, position, fov } = s;
      if (!vector(target) || !vector(position) || !range(fov, 1, 120)) return;
      if (Math.hypot(...target.map((x, i) => x - position[i])) < 1) return;
      return { camera, storeys, position, target, fov, ...roof };
    }
  }
}

export function readShot(s: unknown): Shot | undefined {
  if (!object(s)) return;
  const { eye, light, level } = s;
  const view = readCamera(s.view);
  if (!view || !object(light) || !range(eye, 900, 2000) || !(level === null || integer(level))) return;
  const { bearing, hour } = light;
  const mode = modes.find((m) => m === light.mode);
  if (!mode || !range(bearing, 0, 360) || !range(hour, 6, 18)) return;
  return { level, eye, light: { mode, bearing, hour }, view };
}
export function readBookmarks(data: string): Bookmark[] {
  if (data.length > 160000) return [];
  try {
    const rows: unknown = JSON.parse(data);
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, MAX_VIEWS).flatMap((row) => {
      const shot = readShot(row);
      return shot && object(row) && typeof row.name === "string" && row.name.trim()
        ? [{ ...shot, name: row.name.slice(0, clusterCut(row.name, 80)) }]
        : [];
    });
  } catch {
    return [];
  }
}

type Orbit = Extract<ViewState, { camera: "free" }>;
function angles({ target, position }: Orbit) {
  const [x, y, z] = position.map((p, i) => p - target[i]);
  return { range: Math.hypot(x, y, z), elevation: Math.atan2(y, Math.hypot(x, z)), yaw: Math.atan2(x, z) };
}
/** Interpolate around the pivot. A straight chord could pass through the centre of the building. */
export function glide(from: Orbit, to: Orbit, k: number): Orbit {
  const t = k * k * (3 - 2 * k);
  const mix = (a: number, b: number) => a + (b - a) * t;
  const a = angles(from),
    b = angles(to);
  const yaw = a.yaw + t * Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  const el = mix(a.elevation, b.elevation),
    r = mix(a.range, b.range);
  const target = from.target.map((x, i) => mix(x, to.target[i])) as Vec3;
  const position: Vec3 = [
    target[0] + r * Math.sin(yaw) * Math.cos(el),
    target[1] + r * Math.sin(el),
    target[2] + r * Math.cos(yaw) * Math.cos(el),
  ];
  return { ...to, position, target, fov: mix(from.fov, to.fov) };
}

/** Follow a verified route by distance, independent of the frame rate. */
import type { WalkPose, WalkFloor, Vec3 } from "@chanmeng666/archlang-3d";

const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export function followRoute(path: WalkPose[], faceRoom: boolean) {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].position,
      b = path[i].position;
    lengths.push(lengths[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  const total = lengths[lengths.length - 1];
  const end = path[path.length - 1];
  let at = 0,
    index = 0,
    speed = 0;
  function point(s: number) {
    let i = index;
    while (i + 1 < path.length && lengths[i + 1] <= s) i++;
    if (i === path.length - 1) return end.position;
    const t = (s - lengths[i]) / (lengths[i + 1] - lengths[i]);
    return path[i].position.map((n, j) => n + (path[i + 1].position[j] - n) * t) as Vec3;
  }
  return {
    path,
    get index() {
      return index;
    },
    get remaining() {
      return total - at;
    },
    step(floor: WalkFloor, pose: WalkPose, dt: number, reduced: boolean) {
      const [x, y, z] = point(at + 650);
      const [px, py, pz] = pose.position;
      const gap = total - at;
      const yaw = gap > 1 ? Math.atan2(x - px, pz - z) : faceRoom ? end.yaw : pose.yaw;
      const angle = delta(pose.yaw, yaw);
      const pitch = gap > 1 ? Math.min(0.11, Math.max(-0.68, Math.atan2(y - py, 740) - 0.18)) : end.pitch;
      const aim = {
        yaw: pose.yaw + clamp(angle * (1 - Math.exp(-dt * 9)), dt * 3.6),
        pitch: pose.pitch + clamp((pitch - pose.pitch) * (1 - Math.exp(-dt * 5)), dt * 1.3),
      };
      // With reduced motion, leave the visitor in control of the camera orientation.
      if (reduced) {
        aim.yaw = pose.yaw;
        aim.pitch = pose.pitch;
      }
      const pace = 1900 * floor.pace(pose);
      const turn = reduced ? 1 : Math.max(0, Math.cos(angle));
      speed += (Math.min(pace * turn, Math.sqrt(gap * 6000)) - speed) * (1 - Math.exp(-dt * 10));
      at = gap < 1 ? total : Math.min(total, at + speed * dt);
      while (index + 1 < lengths.length && lengths[index + 1] <= at) index++;
      if (at >= total) {
        const done = reduced || !faceRoom || (gap <= 1 && Math.abs(angle) < 0.025);
        return { pose: { ...end, ...aim }, done };
      }
      const position = point(at);
      const next = floor.resume({ ...path[index], position });
      if (!next) return; // A boundary that fails even at sub-frame precision must stop the walk.
      return { pose: { ...next, ...aim }, done: false };
    },
  };
}

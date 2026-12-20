/** Frame-rate independent, horizontal walk controls. All distances are millimetres. */
import type { WalkFloor, WalkPose } from "@chanmeng666/archlang-3d";

export interface Controls {
  forward: number;
  right: number;
  yaw: number;
  pitch: number;
  fast: boolean;
  precise: boolean;
}

export function rotate(pose: WalkPose, yaw: number, pitch: number): WalkPose {
  const tilt = Math.max(-1.5, Math.min(1.5, pose.pitch + pitch));
  if (!yaw && tilt === pose.pitch) return pose;
  return { ...pose, yaw: pose.yaw + yaw, pitch: tilt };
}

/** Keep a thumb aimed at the forward/back arrow on axis. Fade into intentional
 * strafing before the diagonal, preserving analog speed and free camera input. */
export function stickVector(dx: number, dy: number, radius: number, look: boolean) {
  const distance = Math.hypot(dx, dy);
  const strength = Math.min(1, (distance / radius - 0.13) / 0.87);
  if (strength <= 0) return { x: 0, y: 0 };
  if (!look) {
    const sideways = Math.abs(dx) / distance;
    dx *= Math.min(1, Math.max(0, (sideways - 0.22) / 0.28));
  }
  const scale = strength / Math.hypot(dx, dy);
  return { x: dx * scale, y: dy * scale };
}

function ease(current: number, target: number, dt: number, reduced: boolean) {
  if (reduced || Math.abs(current - target) < 1) return target;
  // Braking is faster than starting. Keep taps predictable next to a wall.
  const tau = Math.abs(target) < Math.abs(current) ? 0.042 : 0.085;
  return target + (current - target) * Math.exp(-dt / tau);
}

export function walkMotion() {
  let forward = 0;
  let right = 0;
  let ascending: boolean | undefined;
  let manual = false;
  return {
    reset() {
      forward = right = 0;
      ascending = undefined;
      manual = false;
    },
    look() {
      manual = true;
    },
    get moving() {
      return forward !== 0 || right !== 0;
    },
    step(floor: WalkFloor, pose: WalkPose, input: Controls, dt: number, assist: boolean, reduced: boolean): WalkPose {
      const { yaw, pitch } = input;
      if (!pose.stair || !input.forward) {
        manual = false;
        ascending = undefined;
      }
      if (yaw || pitch || Math.abs(input.right) > 0.12) manual = true;
      let current = pose;
      if (yaw || pitch) current = rotate(pose, yaw * dt * 1.8, pitch * dt * 1.55);
      let speed = 0;
      if (input.forward || input.right) {
        const pace = floor.pace(pose);
        const stride = input.precise ? 530 : input.fast && !pose.stair ? 3150 : 1800;
        speed = (stride * pace) / Math.max(1, Math.hypot(input.forward, input.right));
        if (assist && !manual && input.forward > 0 && pose.stair) {
          const guide = floor.guide(pose, ascending);
          if (guide) {
            ascending = guide.ascending;
            const delta = guide.yaw - pose.yaw;
            const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
            const limit = dt * 2.85;
            const turn = angle * (1 - Math.exp(-dt * 10));
            current = rotate(pose, Math.max(-limit, Math.min(limit, turn)), 0);
            speed *= Math.max(0.16, Math.cos(angle));
          }
        }
      }
      forward = ease(forward, input.forward * speed, dt, reduced);
      right = ease(right, input.right * speed, dt, reduced);
      if (!forward && !right) return current;
      return floor.move(current, forward * dt, right * dt);
    },
  };
}

/** Lower the moving buffer only after several slow frames. The host restores full detail on idle. */
export function resolutionGovernor() {
  let last = 0;
  let ticks = 0;
  let elapsed = 0;
  let scale = 1;
  function reset() {
    last = ticks = elapsed = 0;
    const changed = scale !== 1;
    scale = 1;
    return changed;
  }
  return {
    reset,
    sample(now: number, continuous = false) {
      const dt = now - last;
      if (last && dt < 5) return scale; // several control events in one frame
      if (last && (continuous || dt < 240)) {
        elapsed += dt;
        ticks++;
        if (ticks === 3 && elapsed > 3 * 80) scale = 0.5;
        if (ticks === 6) {
          const mean = elapsed / ticks;
          if (mean > 36) scale = Math.min(scale, 0.6);
          else if (mean > 23) scale = Math.min(scale, 0.8);
          else if (mean < 18) scale = Math.min(1, scale + 0.1);
          elapsed = ticks = 0;
        }
      } else reset();
      last = now;
      return scale;
    },
  };
}

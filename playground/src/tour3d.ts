/** One cancellable timeline for orbit moves, floor routes, scene changes and pauses. */
import { type Bookmark, glide, type Shot } from "./viewpoints.js";
import type { Presentation, ViewControl } from "@chanmeng666/archlang-3d/browser";
import type { mountWalk } from "./walk3d.js";
import { reducedMotion } from "./stage3d.js";

export function tourControls(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  walk: ReturnType<typeof mountWalk>,
  current: () => { view: ViewControl; api: Presentation } | undefined,
  show: (shot: Shot, fade: boolean) => boolean,
  completed: (finished: boolean) => void,
  pauseVideo: (paused: boolean) => void,
) {
  const bar = document.createElement("div");
  bar.className = "present-bar";
  bar.hidden = true;
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  const button = (text: string, name: string, click: () => void) => {
    const el = document.createElement("button");
    el.className = "p3d-btn";
    el.type = "button";
    el.textContent = text;
    el.title = name;
    el.setAttribute("aria-label", name);
    el.onclick = click;
    return el;
  };
  const speed = document.createElement("select");
  speed.className = "p3d-btn";
  speed.setAttribute("aria-label", "Tour speed");
  for (const n of [0.5, 1, 1.5, 2]) speed.append(new Option(n + "×", String(n), false, n === 1));
  const pause = button("Pause", "Pause tour", () => freeze(!paused));
  const prev = button("←", "Previous view", () => jump(index - 1));
  const next = button("→", "Next view", () => jump(index + 1));
  bar.append(
    label,
    prev,
    pause,
    next,
    speed,
    button("Stop", "Stop tour", () => stop()),
  );
  stage.append(bar);
  let views: Bookmark[] = [];
  let index = 0,
    frame = 0,
    elapsed = 0,
    last = 0;
  let paused = false;
  type Step = (dt: number) => "moving" | "skip" | "arrived" | "blocked";
  let move: Step | undefined;
  function stop(finished = false) {
    if (!views.length) return;
    cancelAnimationFrame(frame);
    frame = 0;
    move = undefined;
    // Hiding a focused button otherwise leaves keyboard navigation on the page.
    if (bar.contains(document.activeElement)) canvas.focus({ preventScroll: true });
    bar.hidden = true;
    stage.removeAttribute("data-tour");
    views = [];
    completed(finished);
  }
  function freeze(value: boolean) {
    if (!views.length) return;
    paused = value;
    pauseVideo(value);
    pause.textContent = value ? "Resume" : "Pause";
    pause.title = pause.textContent + " tour";
    pause.setAttribute("aria-label", pause.title);
    cancelAnimationFrame(frame);
    last = 0;
    if (!value) frame = requestAnimationFrame(tick);
  }
  function mark(i: number) {
    index = i;
    elapsed = 0;
    label.textContent = i + 1 + " / " + views.length + " · " + views[i].name;
    label.title = label.textContent;
    if ((i === 0 && document.activeElement === prev) || (i === views.length - 1 && document.activeElement === next))
      canvas.focus({ preventScroll: true });
    prev.disabled = i === 0;
    next.disabled = i === views.length - 1;
  }
  function jump(i: number, fade = true) {
    if (!views[i]) return;
    move = undefined;
    mark(i);
    if (!show(views[i], fade)) label.textContent = "View unavailable · " + views[i].name;
  }
  function advance() {
    if (index + 1 >= views.length) {
      stop(true);
      return;
    }
    const before = views[index],
      after = views[index + 1];
    const h = current();
    if (!h || reducedMotion() || before.level !== after.level) return jump(index + 1);
    const state = h.view.state();
    if (state.camera === "walk" && after.view.camera === "walk") {
      const guide = walk.guide(after.view.pose);
      if (!guide) return jump(index + 1);
      move = guide;
    } else {
      const from = h.api.orbit(state),
        to = h.api.orbit(after.view);
      if (!from || !to) return jump(index + 1);
      move = () => {
        if (elapsed >= 2.2) return "arrived";
        h.view.restore(glide(from, to, elapsed / 2.2));
        h.view.at(1);
        return "moving";
      };
    }
    mark(index + 1);
  }
  function tick(now: number) {
    const dt = last ? Math.min(0.25, (now - last) / 1000) * Number(speed.value) : 0;
    last = now;
    elapsed += dt;
    if (move) {
      const result = move(dt);
      if (result === "blocked") {
        label.textContent = "Closed door · Skip or take control";
        freeze(true);
      } else if (result !== "moving") {
        // Only disconnected stops use a dissolve. Never interpolate a camera through walls.
        if (result === "skip") jump(index);
        else {
          show(views[index], false);
          move = undefined;
          elapsed = 0;
        }
      }
    } else if (elapsed >= 2.6) advance();
    if (!bar.hidden && !paused) frame = requestAnimationFrame(tick);
  }
  // Direct input takes the camera immediately, including while paused.
  const take = (e: Event) => {
    if (bar.hidden || (e.target as Element).closest(".present-rec")) return;
    if (bar.contains(e.target as Node) && !(e instanceof KeyboardEvent && e.key === "Escape")) return;
    if (e instanceof KeyboardEvent) {
      if (e.key === "Tab" || e.key === "Shift") return;
      if (e.key === " " && e.target === canvas) {
        e.preventDefault();
        freeze(!paused);
        return;
      }
      if (e.key === "Escape") e.preventDefault();
    }
    stop();
  };
  for (const event of ["pointerdown", "wheel", "keydown", "input"]) stage.addEventListener(event, take, true);
  return {
    start(route: Bookmark[]) {
      if (!route.length) return;
      stop();
      walk.stop(true);
      views = route;
      stage.setAttribute("data-tour", "");
      bar.hidden = false;
      jump(0, false);
      freeze(false);
      canvas.focus({ preventScroll: true });
    },
    get active() {
      return views.length > 0;
    },
    pause: () => freeze(true),
    stop,
  };
}

/** Playground controls for the 3D preview's eye-level camera. Loaded with the 3D tab only. */
import {
  type Level,
  type Mesh3D,
  type Storey,
  type WalkFloor,
  type WalkPose,
  walkBuilding,
  walkRoute,
} from "@chanmeng666/archlang-3d";
import { followRoute, type RouteState, routeText } from "./walk-follow.js";
import { walkPicking } from "./walk-pick.js";
import type { Presentation, ViewControl, ViewState } from "@chanmeng666/archlang-3d/browser";
import { walkMap } from "./walk-map.js";
import { freeLookText, walkSettings, stick } from "./walk-controls.js";
import { rotate, walkMotion } from "./walk-motion.js";
import { closePanel, isPanelClosing, openPanel, panelSlowOutMs, shutPanel } from "./panel-motion.js";
import { reducedMotion } from "./stage3d.js";
import "./styles/walk3d.css";

interface Destination {
  floor: WalkFloor;
  room?: string | null;
  name: string;
  pose: WalkPose;
}

const closedDoor = "Closed door · Click the door or aim and press E.";
const keys = new Set(["w", "a", "s", "d", "arrowleft", "arrowright", "arrowup", "arrowdown"]);

export function mountWalk(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  top: HTMLElement,
  foot: HTMLElement,
  available: () => boolean,
  onMode: (walking: boolean) => void,
  swapMesh: (state: ViewState) => boolean,
  onStorey: (level: number) => void,
  fade: () => void,
  presentation: () => Presentation | undefined,
) {
  const toggle = document.createElement("button");
  toggle.className = "p3d-btn walk-toggle";
  toggle.type = "button";
  const rooms = document.createElement("select");
  rooms.className = "p3d-btn walk-rooms";
  rooms.setAttribute("aria-label", "Go to a room");
  const stairLabel = new Option();
  stairLabel.disabled = true;
  top.prepend(rooms, toggle);

  const hint = document.createElement("span");
  hint.className = "walk-hint";
  hint.id = "walk-hint";
  const hintText = document.createElement("span");
  hintText.textContent = "Click floor to walk · Esc exits";
  const hintHelp = document.createElement("button");
  hintHelp.type = "button";
  hintHelp.className = "walk-hint-help";
  hintHelp.textContent = "?";
  hintHelp.title = "Keyboard shortcuts";
  hintHelp.setAttribute("aria-label", "Show walk keyboard shortcuts");
  hintHelp.setAttribute("aria-expanded", "false");
  hintHelp.setAttribute("aria-controls", "walk-hint-keys");
  hint.append(hintText, hintHelp);
  const hintKeys = document.createElement("div");
  hintKeys.id = "walk-hint-keys";
  hintKeys.className = "walk-hint-keys";
  hintKeys.hidden = true;
  hintKeys.setAttribute("role", "note");
  const hintKeysTitle = document.createElement("strong");
  hintKeysTitle.textContent = "Walk shortcuts";
  hintKeys.append(
    hintKeysTitle,
    document.createTextNode(
      "WASD or arrows to move · Drag to look · L free look · M map · Shift hurry · Space precision · Esc exit",
    ),
  );
  const touchHint = document.createElement("span");
  touchHint.className = "walk-touch-hint";
  touchHint.textContent = "Left to move · Right to look";
  foot.prepend(hint, touchHint);
  stage.append(hintKeys);
  function showHintKeys(on: boolean) {
    hintHelp.setAttribute("aria-expanded", String(on));
    if (on) openPanel(hintKeys);
    else closePanel(hintKeys);
  }
  hintHelp.addEventListener("click", (e) => {
    e.stopPropagation();
    showHintKeys(hintKeys.hidden || isPanelClosing(hintKeys));
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (hintKeys.hidden || isPanelClosing(hintKeys)) return;
      if (hintKeys.contains(e.target as Node) || hintHelp.contains(e.target as Node)) return;
      showHintKeys(false);
    },
    true,
  );

  rooms.title = "Jump to a room. Open Map for walking directions.";
  const map = walkMap(stage, canvas, travel, overview);
  const settings = walkSettings(stage, canvas, top, refresh);
  const motor = walkMotion();
  const left = stick(stage, false, queue, (x, y) => nudge(-y, x));
  const right = stick(stage, true, queue, (x, y) => {
    turn(x * 0.07, -y * 0.07);
    queue();
  });

  let view: ViewControl | undefined;
  let floors: WalkFloor[] = [];
  let selected: number | null = null;
  let destinations: Destination[] = [];
  let choices: Destination[] = [];
  let prepare: (() => { floors: WalkFloor[]; destinations: Destination[]; installMap: () => void }) | undefined;
  let session: { floor: WalkFloor; pose: WalkPose; back: ViewState } | undefined;
  let unsubscribe: (() => void) | undefined;
  const held = new Set<string>();
  const pending = new Set<string>();
  let wheel = 0;
  let fast = false;
  let precise = false;
  let drag: { id: number; x: number; y: number } | undefined;
  let frame = 0;
  let last: number | undefined;
  let dirty = false;
  let marked: WalkPose | undefined;
  let route: ReturnType<typeof followRoute> | undefined;
  let search: ReturnType<typeof walkRoute> | undefined;
  let destination = "";
  let faceRoom = false;
  // How the last walk ended, and the same words while the visitor is away and cannot read them.
  let ended = "";
  let unheard = "";
  let blurred = false;
  /** The walk a first click began, in case a second click makes it a jump. */
  let click: { pose: WalkPose; undo: () => void } | undefined;
  const banner = document.createElement("div");
  banner.className = "walk-route";
  banner.hidden = true;
  const instruction = document.createElement("span");
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "p3d-btn";
  cancel.textContent = "Stop";
  cancel.setAttribute("aria-label", "Stop walking");
  cancel.addEventListener("click", () => {
    stop();
    canvas.focus({ preventScroll: true });
  });
  banner.append(instruction, cancel);
  const pin = document.createElement("div");
  pin.className = "walk-pin";
  pin.hidden = true;
  pin.title = "Last walk position";
  stage.append(banner, pin);
  let pinTimer = 0;
  function operate(x: number, y: number) {
    const result = presentation()?.toggle(x, y);
    if (result) settings.message(result);
    return !!result;
  }
  function blocked(at: WalkPose, next: WalkPose) {
    if (!presentation()?.blocked(at, next)) return false;
    settings.message(closedDoor);
    return true;
  }
  const pick = walkPicking(
    stage,
    canvas,
    () => view,
    ensureFloors,
    () => session?.pose,
    (pose, jump) => {
      if (!available()) return;
      if (!session) return enter(undefined, pose);
      if (!jump) {
        stop();
        click = { pose, undo: map.record() };
      }
      travel(pose, "Floor point", jump, false);
      if (jump) {
        if (click?.pose === pose) click.undo();
        click = undefined;
      }
    },
    () => settings.message("Choose clear floor space."),
    operate,
  );

  function ensureFloors() {
    if (!floors.length && prepare) {
      const prepared = prepare();
      ({ floors, destinations } = prepared);
      prepared.installMap();
      showRooms();
    }
    return floors;
  }
  /** Every way a walk ends passes here, so a key, a button and a closed door report alike. */
  function cancelRoute(state: RouteState = "stopped", note?: string) {
    if (!route && !search) return;
    map.route(state, destination, state === "arrived" ? route : undefined);
    route = search = undefined;
    stage.removeAttribute("data-routing");
    // Hiding the focused Stop button would leave the keyboard on the page.
    if (banner.contains(document.activeElement)) canvas.focus({ preventScroll: true });
    banner.hidden = true;
    ended = note ?? routeText(state, destination);
    settings.message(ended);
  }
  function travel(pose: WalkPose, label: string, jump: boolean, face: boolean) {
    if (!session || !available()) return;
    if (jump) {
      go(pose);
      settings.message("Jumped: " + label);
      return;
    }
    stop();
    destination = label;
    faceRoom = face;
    instruction.textContent = "Finding a route…";
    banner.hidden = false;
    stage.setAttribute("data-routing", "");
    search = walkRoute(floors, session.pose, pose, { allowRoomFallback: faceRoom });
    map.route("finding", label);
    settings.message(routeText("finding", label), true);
    queue();
  }
  function navigate(dt: number) {
    if (!session) return;
    if (search) {
      const start = performance.now();
      do {
        const result = search.next();
        if (result.done) {
          if (!result.value) {
            cancelRoute("none", routeText("none", destination) + ". Choose another point or use Jump.");
            return;
          }
          search = undefined;
          route = followRoute(result.value, faceRoom);
          map.route("walking", destination, route);
          settings.message(routeText("walking", destination), true);
          break;
        }
      } while (performance.now() - start < 7);
    }
    if (route) {
      // A long frame still follows the corners. Advance in short steps and draw only once.
      const slices = Math.max(1, Math.ceil(dt / 0.05));
      const reduced = reducedMotion();
      let update = route.step(session.floor, session.pose, dt / slices, reduced, blocked);
      for (let n = 1; n < slices && update && !update.done && !update.blocked; n++) {
        const level = update.pose.level;
        const floor = floors.find((f) => f.level.level === level)!;
        update = route.step(floor, update.pose, dt / slices, reduced, blocked);
      }
      if (!update) {
        cancelRoute("blocked", routeText("blocked", destination) + ". Choose another point.");
        return;
      }
      session.pose = update.pose;
      if (update.blocked) {
        cancelRoute("blocked", closedDoor);
        draw();
        return;
      }
      const label = destination + " · " + (route.remaining / 1000).toFixed(1) + " m";
      if (instruction.textContent !== label) instruction.textContent = label;
      if (update.done) cancelRoute("arrived");
      draw();
    }
    if (search || route) queue();
    else last = undefined;
  }

  function stop() {
    cancelRoute();
    pick.clear();
    held.clear();
    pending.clear();
    fast = precise = false;
    left.reset();
    right.reset();
    motor.reset();
    wheel = 0;
    drag = undefined;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = undefined;
    dirty = false;
  }
  /** `here`: the visitor still sees the stage. Otherwise `back` repeats how the walk ended. */
  function suspend(here = false) {
    stop();
    if (!here && settings.said === ended) unheard = ended;
    map.expand(false, false);
    settings.hide(here);
  }
  function back() {
    if (!unheard || blurred || !available()) return;
    settings.message(unheard);
    unheard = "";
  }
  window.addEventListener("blur", () => {
    blurred = true;
    suspend();
  });
  window.addEventListener("focus", () => {
    blurred = false;
    back();
  });
  document.addEventListener("pointerlockchange", () => {
    const walking = route || search;
    stop();
    // The way out of free look must stay readable beside the end of the walk.
    if (walking && settings.locked()) settings.message(ended + " · " + freeLookText);
  });
  canvas.addEventListener("blur", () => {
    if (!route && !search) stop();
  });
  stage.addEventListener(
    "pointerdown",
    (e) => {
      pin.hidden = true;
      if ((route || search) && !(e.target as Element).closest(".walk-atlas,.walk-route")) stop();
    },
    true,
  );
  stage.addEventListener(
    "wheel",
    () => {
      pin.hidden = true;
    },
    { passive: true },
  );
  stage.addEventListener(
    "keydown",
    () => {
      pin.hidden = true;
    },
    true,
  );

  function mode(active: boolean) {
    stage.toggleAttribute("data-walk", active);
    toggle.textContent = active ? "Exit walk" : "Walk";
    toggle.title = active ? "Return to the outside view (Esc)" : "Explore the building in first person";
    toggle.setAttribute("aria-label", active ? "Exit walk" : "Walk in first person");
    if (!active) {
      settings.hide();
      map.release();
      hintHelp.setAttribute("aria-expanded", "false");
      shutPanel(hintKeys);
    }
    onMode(active);
  }
  function leave() {
    stop();
    pick.reset();
    marked = undefined;
    unheard = "";
    session = undefined;
    // Rebuild lazily on re-entry, including after a camera change without a mesh swap.
    floors = [];
    choices = [];
    destinations = [];
    rooms.replaceChildren();
    mode(false);
  }
  function exit() {
    if (!session || !view) return;
    const { back } = session;
    if (!swapMesh(back)) {
      fade();
      view.restore(back); // The view's change listener also releases our controls.
      view.at(1);
    }
    toggle.focus({ preventScroll: true });
  }

  function overview() {
    if (!session || !view) return;
    const { pose } = session;
    exit();
    const camera = view;
    if (!camera) return;
    const [x, y, z] = pose.position;
    // Pull back from above the visitor. Keep ordinary Exit walk's exact orbit restore.
    if (!reducedMotion()) {
      camera.restore({
        camera: "free",
        storeys: "all",
        target: [x, y, z],
        position: [x + 1200, y + 4500, z + 1500],
        fov: 48,
      });
    }
    camera.preset("iso");
    clearTimeout(pinTimer);
    pin.classList.remove("is-closing");
    const start = performance.now();
    function mark() {
      if (camera !== view || session || camera.camera !== "iso") return;
      const p = camera.project(pose.position);
      if (p) {
        pin.hidden = false;
        pin.classList.remove("is-closing");
        pin.style.left = p[0] * 100 + "%";
        pin.style.top = p[1] * 100 + "%";
      }
      if (performance.now() - start < 460) requestAnimationFrame(mark);
      else
        pinTimer = window.setTimeout(() => {
          const fade = panelSlowOutMs();
          if (fade === 0) {
            pin.hidden = true;
            return;
          }
          pin.classList.add("is-closing");
          pinTimer = window.setTimeout(() => {
            pin.hidden = true;
            pin.classList.remove("is-closing");
          }, fade);
        }, 4200);
    }
    requestAnimationFrame(mark);
  }

  function showRooms() {
    marked = undefined;
    choices = destinations.filter((d) => selected === null || d.pose.level === selected);
    rooms.replaceChildren(...choices.map((d, i) => new Option(d.name, String(i))));
  }

  function markPosition(pose: WalkPose) {
    // The renderer already sized the output. Avoid forcing layout after the
    // room picker and route banner have been updated.
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const vertical = settings.fov ?? Math.min(85, Math.max(50, 90 - 14 * aspect));
    return map.mark(pose, (Math.atan(Math.tan((vertical * Math.PI) / 360) * aspect) * 360) / Math.PI);
  }
  function draw() {
    if (!session) return;
    const { pose } = session;
    if (session.floor.level.level !== pose.level) {
      session.floor = floors.find((f) => f.level.level === pose.level)!;
      if (selected !== null) {
        selected = pose.level;
        showRooms();
      }
      onStorey(pose.level);
    }
    view?.walk(settings.fov === undefined ? pose : { ...pose, fov: settings.fov });
    pick.clear();
    const room = markPosition(pose);
    dirty = false;
    // A look-only frame keeps the same room and the same list of stops.
    if (marked?.position === pose.position) return;
    marked = pose;
    if (pose.stair) {
      if (!stairLabel.parentElement) {
        stairLabel.text = `Stairs L${pose.stair.from}↔L${pose.stair.to}`;
        rooms.append(stairLabel);
        stairLabel.selected = true;
      }
    } else {
      stairLabel.remove();
      const { floor } = session;
      const entrance = choices.findIndex((d) => d.room === undefined && d.pose.position === pose.position);
      const current = entrance >= 0 ? entrance : choices.findIndex((d) => d.floor === floor && d.room === room);
      if (current !== rooms.selectedIndex) rooms.selectedIndex = current;
    }
  }

  function go(pose: WalkPose) {
    if (!view || !session) return;
    stop();
    fade();
    session.pose = pose;
    draw();
  }

  function enter(resume?: typeof session, requested?: WalkPose) {
    if (!view) return;
    ensureFloors();
    const saved =
      resume &&
      floors.find((f) => f.level.level === resume.pose.level && (selected === null || selected === resume.pose.level));
    const floor = saved ?? (requested ? floors.find((f) => f.level.level === requested.level) : choices[0]?.floor);
    const pose = requested ?? (saved && resume && saved.resume(resume.pose)) ?? floor?.start?.pose;
    if (!floor || !pose) {
      toggle.disabled = true;
      toggle.textContent = "No space to walk";
      toggle.title = "This view has no clear floor space for a first-person view.";
      toggle.setAttribute("aria-label", toggle.title);
      return;
    }
    const back = saved && resume ? resume.back : view.state();
    session = { floor, pose, back };
    if (!resume && swapMesh({ camera: "walk", pose, storeys: "all", roof: back.roof })) {
      canvas.focus({ preventScroll: true });
      return;
    }
    if (!resume) fade();
    mode(true);
    onStorey(pose.level);
    draw();
    if (!resume || document.activeElement?.closest("#storeys, .p3d-lost")) canvas.focus({ preventScroll: true });
  }

  toggle.addEventListener("click", () => {
    if (session) exit();
    else if (available()) enter();
  });
  rooms.addEventListener("change", () => {
    const at = choices[rooms.selectedIndex];
    if (at) travel(at.pose, at.name, true, false);
    canvas.focus({ preventScroll: true });
  });

  function refresh(heightChanged: boolean) {
    if (!session || !prepare) return false;
    if (heightChanged) {
      const next = prepare();
      const floor = next.floors.find((f) => f.level.level === session!.pose.level)!;
      const pose = floor.resume(session.pose);
      // Don't teleport out of a low doorway or stairwell when the taller eye won't fit.
      if (!pose) return false;
      ({ floors, destinations } = next);
      next.installMap();
      showRooms();
      session.floor = floor;
      session.pose = pose;
    }
    draw();
    return true;
  }

  function turn(dx: number, dy: number) {
    if (!session) return;
    cancelRoute();
    motor.look();
    const pose = rotate(session.pose, dx, dy);
    if (pose !== session.pose) dirty = true;
    session.pose = pose;
  }
  function move(forward: number, right: number) {
    if (!session) return;
    const next = session.floor.move(session.pose, forward, right);
    if (blocked(session.pose, next)) return;
    if (session.pose !== next) dirty = true;
    session.pose = next;
  }
  function nudge(forward: number, right: number) {
    const step = precise ? 18 : 55;
    move(forward * step, right * step);
    queue();
  }
  function queue() {
    if (!frame && session && available()) frame = requestAnimationFrame(step);
  }
  function step(now: number) {
    frame = 0;
    if (!session || !available()) return stop();
    const dt = last === undefined ? 1 / 60 : Math.min(route ? 0.35 : 0.1, (now - last) / 1000);
    last = now;
    if (route || search) return navigate(dt);
    const down = (key: string) => Number(held.has(key));
    const movement = left.sample();
    const look = right.sample();
    const input = {
      forward: down("w") - down("s") - movement.y,
      right: down("d") - down("a") + movement.x,
      yaw: down("arrowright") - down("arrowleft") + look.x,
      pitch: down("arrowup") - down("arrowdown") - look.y,
      fast,
      precise,
    };
    const reduced = reducedMotion();
    const before = session.pose;
    const pose = motor.step(session.floor, before, input, dt, settings.assist, reduced);
    if (pose.position !== before.position && blocked(before, pose)) {
      // Keep looking around at a closed door. Holding forward alone keeps
      // checking for an opening, without continuously repainting the same view.
      if (pose.yaw !== before.yaw || pose.pitch !== before.pitch)
        session.pose = { ...before, yaw: pose.yaw, pitch: pose.pitch };
    } else session.pose = pose;
    if (session.pose !== before) dirty = true;
    pending.clear();
    if (wheel) {
      const amount = reduced || Math.abs(wheel) < 1 ? wheel : wheel * (1 - Math.exp(-dt * 20));
      move(amount, 0);
      wheel -= amount;
    }
    if (dirty) draw();
    if (held.size || left.active || right.active || motor.moving || wheel) queue();
    else last = undefined;
  }
  stage.addEventListener("keydown", (e) => {
    if (!session || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !available()) return;
    if (e.key === "Escape") {
      if (map.open) map.expand(false);
      else if (settings.open) settings.close();
      else if (route || search) stop();
      else if (settings.locked()) settings.release();
      else if (stage.closest("[data-immersive]")) return;
      else exit();
      e.preventDefault();
      return;
    }
    if (e.target !== canvas) return;
    const key = e.key.toLowerCase();
    if (key === "e" && !e.repeat) {
      e.preventDefault();
      if (!operate(0.5, 0.5)) settings.message("Aim at a door or window.");
      return;
    }
    if (key === "m" && !e.repeat) {
      e.preventDefault();
      settings.release();
      map.expand(!map.open);
      return;
    }
    fast = e.shiftKey;
    if (key === "l" && !e.repeat) {
      e.preventDefault();
      void settings.freeLook();
      return;
    }
    if (key === " ") {
      e.preventDefault();
      precise = true;
      return;
    }
    if (!keys.has(key)) return;
    cancelRoute();
    e.preventDefault();
    if (!e.repeat) {
      held.add(key);
      pending.add(key);
      queue();
    }
  });
  canvas.addEventListener("keyup", (e) => {
    fast = e.shiftKey;
    if (e.key === " ") precise = false;
    const k = e.key.toLowerCase();
    held.delete(k);
    // Tap shorter than a frame: preserve fine positioning even on a busy phone.
    if (!pending.delete(k)) return;
    if (k.startsWith("arrow"))
      turn(
        k === "arrowright" ? 0.05 : k === "arrowleft" ? -0.05 : 0,
        k === "arrowup" ? 0.05 : k === "arrowdown" ? -0.05 : 0,
      );
    else nudge(k === "w" ? 1 : k === "s" ? -1 : 0, k === "d" ? 1 : k === "a" ? -1 : 0);
    queue();
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (!session || drag || settings.locked() || e.button !== 0 || !available()) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  document.addEventListener("mousemove", (e) => {
    if (!session || !settings.locked() || !available() || !(e.movementX || e.movementY)) return;
    turn(e.movementX * 0.0026, -e.movementY * 0.0026);
    queue();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const scale = Math.PI / Math.max(300, Math.min(canvas.clientWidth, canvas.clientHeight));
    turn((e.clientX - drag.x) * scale, (drag.y - e.clientY) * scale);
    drag.x = e.clientX;
    drag.y = e.clientY;
    queue();
  });
  canvas.addEventListener("lostpointercapture", (e) => {
    if (drag?.id === e.pointerId) drag = undefined;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!session || e.ctrlKey || !available()) return;
      cancelRoute();
      e.preventDefault();
      const amount = -e.deltaY * (e.deltaMode === 0 ? 2 : 50);
      const factor = session.floor.pace(session.pose) * (precise ? 0.3 : 1);
      if (wheel * amount < 0) wheel = 0;
      wheel = Math.max(-500, Math.min(500, wheel + Math.max(-350, Math.min(350, amount)) * factor));
      queue();
    },
    { passive: false },
  );

  return {
    stop: suspend,
    back,
    resize() {
      if (!session) return;
      settings.resize();
      markPosition(session.pose);
    },
    get height() {
      return settings.height;
    },
    rooms() {
      ensureFloors();
      return destinations.filter((d) => d.room).map(({ name, pose }) => ({ name, pose }));
    },
    // Resolve saved poses against this exact building, including intermediate stair landings.
    restore(saved: WalkPose, eye: number) {
      if (!view || !prepare) return false;
      const previous = settings.height;
      const lens = settings.fov;
      settings.lens(eye, saved.fov);
      if (eye !== previous || !floors.length) {
        const next = prepare();
        const floor = next.floors.find((f) => f.level.level === saved.level);
        if (!floor?.resume(saved)) {
          settings.lens(previous, lens);
          return false;
        }
        ({ floors, destinations } = next);
        next.installMap();
        showRooms();
      }
      const floor = floors.find((f) => f.level.level === saved.level);
      const pose = floor?.resume(saved);
      if (!pose || !floor) {
        settings.lens(previous, lens);
        return false;
      }
      stop();
      const back = session?.back ?? view.state();
      session = { floor, pose, back };
      mode(true);
      onStorey(pose.level);
      draw();
      return true;
    },
    guide(goal: WalkPose) {
      if (!session) return;
      const target = floors.find((f) => f.level.level === goal.level)?.resume(goal);
      if (!target) return;
      const search = walkRoute(floors, session.pose, target);
      let path: ReturnType<typeof followRoute> | undefined;
      return (dt: number) => {
        if (!session) return "skip";
        if (!path) {
          const start = performance.now();
          do {
            const next = search.next();
            if (next.done) {
              if (!next.value) return "skip";
              path = followRoute(next.value, true);
              break;
            }
          } while (performance.now() - start < 7);
          if (!path) return "moving";
        }
        // Sub-step even at double playback speed, including the threshold of a closed door.
        const slices = Math.max(1, Math.ceil(dt / 0.04));
        for (let i = 0; i < slices; i++) {
          const floor = floors.find((f) => f.level.level === session!.pose.level)!;
          const update = path.step(floor, session.pose, dt / slices, false, blocked);
          if (!update) return "skip";
          if (update.blocked) {
            draw();
            return "blocked";
          }
          session.pose = update.pose;
          if (update.done) {
            draw();
            return "arrived";
          }
        }
        draw();
        return "moving";
      };
    },
    get position() {
      return session?.pose;
    },
    enterAt(level: number | null, x: number, z: number, yaw?: number) {
      const floor = ensureFloors().find((f) => level === null || f.level.level === level);
      const pose = floor?.place(x, z, yaw ?? floor.start?.pose.yaw ?? 0, -0.16);
      if (!pose || !view) return false;
      if (session) go(pose);
      else enter(undefined, pose);
      canvas.focus({ preventScroll: true });
      return !!session;
    },
    get active() {
      return !!session;
    },
    bind(
      next?: ViewControl,
      levels: Level[] = [],
      storeys: Storey[] = [],
      resume = false,
      level: number | null = null,
      source = "",
      mesh?: Mesh3D,
    ) {
      const saved = resume ? session : undefined;
      const note = unheard || (route || search ? "Route stopped. The view changed." : "");
      unsubscribe?.();
      leave();
      view = next;
      selected = level;
      toggle.disabled = false;
      toggle.hidden = !view || !levels.some((l) => l.footprint.length || l.floors.length);
      unsubscribe = view?.onChange(() => {
        if (session && view?.camera !== "walk") leave();
      });
      // Keep only room labels from the resolved plan. Build the navigation data on first use.
      const names = new Map(
        storeys.map(({ level, ir }) => [
          level,
          new Map(ir.elements.flatMap((e) => (e.kind === "room" ? [[e.id, e.label || e.id] as const] : []))),
        ]),
      );
      prepare = () => {
        const floors = walkBuilding(levels, settings.height, mesh);
        const destinations = floors.flatMap((floor) => {
          const { level } = floor;
          const prefix = selected === null && levels.length > 1 ? `L${level.level} · ` : "";
          const stops: Destination[] = floor.stops
            .map((stop) => ({
              floor,
              ...stop,
              name:
                prefix + (stop.room ? (names.get(level.level)?.get(stop.room) ?? stop.room) : level.name || "Floor"),
            }))
            .sort((a, b) => Number(b.room === floor.start?.room) - Number(a.room === floor.start?.room));
          for (const { target, id, pose } of floor.entrances) {
            const direction = target > level.level ? "up" : "down";
            const suffix = floor.entrances.filter((e) => e.target === target).length > 1 ? ` · ${id}` : "";
            stops.push({ floor, pose, name: `${prefix}Stairs ${direction} to L${target}${suffix}` });
          }
          return stops;
        });
        return { floors, destinations, installMap: () => map.bind(source, floors, names) };
      };
      if (saved) enter(saved);
      // Leaving cleared the message. Say why a walk in progress ended, in the new drawing.
      if (session) unheard = note;
      back();
    },
  };
}

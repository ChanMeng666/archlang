/** View preferences, relative mouse input and two independent touch sticks. */
import { closePanel, isPanelClosing, openPanel, shutPanel } from "./panel-motion.js";
import { icon, iconButton, motionPreference, reducedMotion } from "./stage3d.js";
import { stickVector } from "./walk-motion.js";

export const freeLookText = "Free look · Esc to release the mouse";

export function walkSettings(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  top: HTMLElement,
  refresh: (height: boolean) => boolean,
) {
  const { button } = iconButton(
    "Walk settings",
    "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z",
  );
  button.classList.add("walk-settings");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "walk-options");
  const panel = document.createElement("div");
  panel.id = "walk-options";
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", "Walk settings");
  panel.hidden = true;
  const heading = document.createElement("strong");
  heading.textContent = "Walk settings";
  const { button: close } = iconButton("Close settings", "M6 6l12 12M18 6L6 18");
  panel.append(heading, close);
  function range(name: string, min: number, max: number, step: number) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.setAttribute("aria-label", name);
    const value = document.createElement("output");
    label.append(name, value, input);
    panel.append(label);
    return { input, value };
  }
  const height = range("Eye height", 90, 200, 5);
  const field = range("Field of view", 45, 95, 1);
  const line = document.createElement("label");
  const assist = document.createElement("input");
  assist.type = "checkbox";
  line.append(assist, "Assist stair turns");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reset settings";
  reset.className = "p3d-btn";
  reset.setAttribute("aria-label", "Reset walk settings");
  reset.title = "Reset eye height, field of view and assist";
  const lock = document.createElement("button");
  lock.className = "p3d-btn walk-lock";
  lock.type = "button";
  lock.textContent = "Free look · L";
  lock.title = "Look around without dragging. Press Esc to release the mouse.";
  lock.hidden = typeof canvas.requestPointerLock !== "function";
  const help = document.createElement("small");
  help.className = "walk-keys";
  help.textContent = "Shift to hurry · Space for precision · F for fullscreen";
  panel.append(line, help, lock, reset);
  const status = document.createElement("span");
  status.className = "walk-status";
  status.setAttribute("role", "status");
  top.append(button);
  stage.append(panel, status);

  let fov: number | undefined;
  let eye = 1600;
  function update() {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    field.input.value = String(fov ?? Math.round(Math.min(85, Math.max(50, 90 - 14 * aspect))));
    field.value.textContent = (fov ? "" : "Auto · ") + field.input.value + "°";
    field.input.setAttribute("aria-valuetext", field.value.textContent);
    height.value.textContent = (height.input.valueAsNumber / 100).toFixed(2) + " m";
    height.input.setAttribute("aria-valuetext", height.value.textContent);
  }
  function defaults() {
    eye = 1600;
    fov = undefined;
    height.input.value = "160";
    assist.checked = !reducedMotion();
    update();
  }
  defaults();
  motionPreference?.addEventListener("change", () => {
    assist.checked = !reducedMotion();
  });
  function applyHeight(previous: number) {
    if (refresh(previous !== eye)) return;
    eye = previous;
    height.input.value = String(eye / 10);
    update();
    refresh(false);
    message("Move to a clear spot to change eye height.");
  }
  reset.addEventListener("click", () => {
    const previous = eye;
    defaults();
    applyHeight(previous);
  });
  field.input.addEventListener("input", () => {
    fov = field.input.valueAsNumber;
    update();
    refresh(false);
  });
  height.input.addEventListener("input", () => {
    const previous = eye;
    eye = height.input.valueAsNumber * 10;
    update();
    applyHeight(previous);
  });
  function show(on: boolean, focus = true) {
    button.setAttribute("aria-expanded", String(on));
    if (on) {
      openPanel(panel);
      update();
    } else closePanel(panel);
    if (focus) (on ? height.input : canvas).focus({ preventScroll: true });
  }
  button.addEventListener("click", () => show(panel.hidden || isPanelClosing(panel)));
  close.addEventListener("click", () => show(false));
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !panel.hidden &&
        !isPanelClosing(panel) &&
        !panel.contains(e.target as Node) &&
        !button.contains(e.target as Node)
      )
        show(false, false);
    },
    true,
  );
  document.addEventListener("focusin", (e) => {
    if (!panel.hidden && !isPanelClosing(panel) && !panel.contains(e.target as Node) && e.target !== button)
      show(false, false);
  });
  let timer = 0;
  /** `quiet` text is announced but not drawn: the route's own banner already shows it. */
  function message(text: string, quiet = false) {
    status.toggleAttribute("data-quiet", quiet);
    if (status.textContent === text) return;
    clearTimeout(timer);
    status.textContent = text;
    timer = window.setTimeout(() => {
      status.textContent = "";
    }, 3600);
  }
  const locked = () => document.pointerLockElement === canvas;
  const release = () => {
    if (locked()) document.exitPointerLock();
  };
  const denied = () => message("Free look unavailable. Drag to look around.");
  async function freeLook() {
    if (locked()) return release();
    show(false);
    if (!canvas.requestPointerLock) return denied();
    try {
      await canvas.requestPointerLock();
    } catch {
      denied();
    }
  }
  lock.addEventListener("click", freeLook);
  document.addEventListener("pointerlockchange", () => {
    if (locked() && !stage.hasAttribute("data-walk")) return release();
    stage.toggleAttribute("data-locked", locked());
    if (locked()) message(freeLookText);
    else status.textContent = "";
  });
  document.addEventListener("pointerlockerror", denied);
  return {
    message,
    get said() {
      return status.textContent;
    },
    resize() {
      if (!panel.hidden && fov === undefined) update();
    },
    locked,
    release,
    freeLook,
    lens(h: number, angle: number | undefined) {
      eye = h;
      fov = angle;
      height.input.value = String(eye / 10);
      update();
    },
    get height() {
      return eye;
    },
    get fov() {
      return fov;
    },
    get assist() {
      return assist.checked;
    },
    get open() {
      return !panel.hidden && !isPanelClosing(panel);
    },
    close: () => show(false),
    hide(keepMessage = false) {
      release();
      button.setAttribute("aria-expanded", "false");
      shutPanel(panel);
      if (!keepMessage) status.textContent = "";
    },
  };
}

export function stick(stage: HTMLElement, look: boolean, changed: () => void, tap: (x: number, y: number) => void) {
  const base = document.createElement("div");
  base.className = "walk-stick " + (look ? "walk-look" : "walk-move");
  base.setAttribute("role", "group");
  base.setAttribute("aria-label", look ? "Look" : "Move");
  const knob = document.createElement("span");
  knob.className = "walk-thumb";
  const glyph = icon(
    look
      ? "M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0"
      : "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
  );
  knob.append(glyph.svg);
  const directions = look
    ? ["Look up", "Look right", "Look down", "Look left"]
    : ["Move forward", "Step right", "Move backward", "Step left"];
  const axis = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  let pointer: number | undefined;
  let cx = 0;
  let cy = 0;
  let radius = 1;
  let x = 0;
  let y = 0;
  let sampled = false;
  for (const [i, name] of directions.entries()) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", name);
    b.addEventListener("click", (e) => {
      if (e.detail === 0) tap(axis[i][0], axis[i][1]);
    });
    base.append(b);
  }
  base.append(knob);
  stage.append(base);
  function reset() {
    pointer = undefined;
    x = y = 0;
    knob.style.transform = "";
    base.removeAttribute("data-held");
  }
  function read(e: PointerEvent) {
    ({ x, y } = stickVector(e.clientX - cx, e.clientY - cy, radius, look));
    knob.style.transform = "translate(" + x * radius + "px," + y * radius + "px)";
    changed();
  }
  base.addEventListener("pointerdown", (e) => {
    if (pointer !== undefined || e.button !== 0) return;
    e.preventDefault();
    base.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    const box = base.getBoundingClientRect();
    cx = box.x + box.width / 2;
    cy = box.y + box.height / 2;
    radius = box.width * 0.32;
    sampled = false;
    base.setAttribute("data-held", "");
    read(e);
  });
  base.addEventListener("pointermove", (e) => {
    if (pointer === e.pointerId) read(e);
  });
  base.addEventListener("pointerup", (e) => {
    if (pointer !== e.pointerId) return;
    // A quick tap between frames still counts. Never add a second step after
    // the animation loop already consumed this press.
    if (!sampled && (x || y)) tap(x, y);
    reset();
  });
  for (const event of ["pointercancel", "lostpointercapture"] as const)
    base.addEventListener(event, (e) => {
      if (pointer === e.pointerId) reset();
    });
  return {
    reset,
    sample() {
      if (x || y) sampled = true;
      return { x, y };
    },
    get active() {
      return !!(x || y);
    },
  };
}

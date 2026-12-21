/** Presentation controls and frame scheduling, shared by orbit and walking. */
import { resolutionGovernor } from "./walk-motion.js";

export const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => motionPreference?.matches === true;

/** Read a CSS duration token in ms; 0 under reduced motion or when unavailable. */
function durationMs(token: string, fallback: number): number {
  if (reducedMotion() || typeof getComputedStyle !== "function") return reducedMotion() ? 0 : fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const n = Number.parseFloat(v);
  if (!(n > 0)) return 0;
  return v.endsWith("ms") ? n : n * 1000;
}

export function icon(path: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  const stroke = document.createElementNS(svg.namespaceURI, "path");
  stroke.setAttribute("d", path);
  svg.append(stroke);
  return { svg, stroke };
}

export function iconButton(label: string, path: string) {
  const button = document.createElement("button");
  button.className = "p3d-btn p3d-icon";
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  const { svg, stroke } = icon(path);
  button.append(svg);
  return { button, stroke };
}

export function stageTools(stage: HTMLElement, canvas: HTMLCanvasElement, top: HTMLElement, redraw: () => void) {
  const pane = stage.closest<HTMLElement>(".pane")!;
  const expand = "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5";
  const contract = "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5";
  const { button, stroke } = iconButton("Enter fullscreen", expand);
  button.classList.add("p3d-expand");
  top.append(button);

  let hideTimer = 0;
  function wake() {
    pane.removeAttribute("data-tools-hidden");
    clearTimeout(hideTimer);
    if (!pane.hasAttribute("data-immersive") && !stage.hasAttribute("data-walk")) return;
    hideTimer = window.setTimeout(() => {
      if (stage.hasAttribute("data-lost") || stage.querySelector('[aria-expanded="true"]')) return;
      if (pane.querySelector(".p3d-float :focus-visible, .stage-switch-row :focus-visible")) return;
      if (matchMedia("(hover: hover)").matches && pane.querySelector(".p3d-float:hover, .stage-switch-row :hover"))
        return;
      pane.setAttribute("data-tools-hidden", "");
    }, 3500);
  }
  for (const event of ["pointerdown", "focusin", "keydown", "wheel", "pointermove", "focusout"] as const)
    pane.addEventListener(
      event,
      () => {
        if (document.pointerLockElement !== canvas) wake();
      },
      { capture: true, passive: true },
    );
  pane.addEventListener("pointerleave", wake);
  document.addEventListener("pointerlockchange", wake);

  function immersive(on: boolean) {
    pane.toggleAttribute("data-immersive", on);
    const label = on ? "Exit fullscreen" : "Enter fullscreen";
    button.title = label;
    button.setAttribute("aria-label", label);
    stroke.setAttribute("d", on ? contract : expand);
    wake();
  }
  function closeFull() {
    if (document.fullscreenElement === pane) void document.exitFullscreen().catch(() => {});
    immersive(false);
  }
  function toggleFull() {
    if (pane.hasAttribute("data-immersive")) closeFull();
    else {
      // A viewport-filling pane also works on iOS and in embeds without a fullscreen grant.
      immersive(true);
      if (document.fullscreenEnabled && pane.requestFullscreen) void pane.requestFullscreen().catch(() => {});
    }
    canvas.focus({ preventScroll: true });
  }
  document.addEventListener("fullscreenchange", () => immersive(document.fullscreenElement === pane));
  button.addEventListener("click", toggleFull);
  pane.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || !stage.closest(".active")) return;
    if (e.key.toLowerCase() === "f" && e.target === canvas && !e.repeat) {
      e.preventDefault();
      toggleFull();
    }
    if (e.key === "Escape" && pane.hasAttribute("data-immersive") && !document.pointerLockElement) {
      e.preventDefault();
      closeFull();
    }
  });

  let timer = 0;
  let settle = 0;
  const governor = resolutionGovernor();
  function cancelRestore() {
    clearTimeout(timer);
    cancelAnimationFrame(settle);
  }
  function resetResolution() {
    cancelRestore();
    return governor.reset();
  }
  function sharpen() {
    if (resetResolution()) redraw();
  }
  function renderScale() {
    cancelRestore();
    // An expensive draw can outlast the whole idle delay. Give the next camera
    // update a frame to cancel restoration, even on a software renderer.
    timer = window.setTimeout(() => {
      settle = requestAnimationFrame(() => {
        settle = requestAnimationFrame(sharpen);
      });
    }, 200);
    return governor.sample(performance.now(), true);
  }

  let finish: (() => void) | undefined;
  function transition(paint: (t: number) => void) {
    finish?.();
    resetResolution();
    if (reducedMotion()) return paint(1);
    // Align with --dur-slow (camera A→B flights); drag/orbit/wheel stay 1:1 elsewhere.
    const span = durationMs("--dur-slow", 380) || 380;
    const start = performance.now();
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      const k = Math.max(0, (now - start) / span);
      if (k >= 1) return finish?.();
      paint(k * k * (3 - 2 * k));
      frame = requestAnimationFrame(tick);
    }
    finish = () => {
      cancelAnimationFrame(frame);
      finish = undefined;
      paint(1);
    };
  }

  // For disconnected rooms and mode changes a flight would pass through solid walls.
  // Fade a copy of the preceding frame over the destination. Nothing runs at rest.
  let previous: HTMLCanvasElement | undefined;
  function fade() {
    finish?.();
    resetResolution();
    previous?.remove();
    if (reducedMotion() || !canvas.width || !canvas.height || !canvas.animate) return;
    const before = document.createElement("canvas");
    before.className = "p3d-previous";
    before.setAttribute("aria-hidden", "true");
    before.width = canvas.width;
    before.height = canvas.height;
    before.getContext("2d")?.drawImage(canvas, 0, 0);
    previous = before;
    canvas.after(before);
    const animation = before.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: durationMs("--dur-base", 240) || 240,
      easing: "cubic-bezier(0.65, 0, 0.35, 1)",
      fill: "forwards",
    });
    animation.onfinish = animation.oncancel = () => {
      before.remove();
      if (previous === before) previous = undefined;
    };
  }
  function interrupt() {
    finish?.();
    previous?.remove();
    previous = undefined;
  }
  for (const event of ["pointerdown", "wheel", "keydown"] as const)
    stage.addEventListener(event, interrupt, { capture: true, passive: true });
  return {
    wake,
    transition,
    renderScale,
    sharpen,
    fade,
    interrupt,
    reset() {
      interrupt();
      resetResolution();
    },
    hide() {
      closeFull();
      clearTimeout(hideTimer);
      pane.removeAttribute("data-tools-hidden");
      interrupt();
    },
  };
}

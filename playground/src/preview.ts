/**
 * The SVG preview: the pan/zoom controller, the SVG-into-stage display, the
 * floating toolbar (zoom / fit / fullscreen and the Paths layer; copying and downloading the drawing
 * are Share → Export since card PG4, ruling PG-D5), and the hover-facts +
 * click-to-source interactions. Owns everything inside `.pz-viewport` so main.ts
 * only has to hand it each freshly compiled SVG.
 */
import { type ContentRect, createPanZoom, type ViewTransform } from "./pan-zoom.js";
import { mountInteract, type PlanHit } from "./interact.js";
import { mountRoomCard, type RoomSource } from "./room-card.js";
import { mountRoomIndex } from "./room-index.js";
import { parseViewBox, stageFrame } from "./stage-frame.js";
import { adoptInStage, showPage } from "./storey-view.js";
import { sizeFromViewBox } from "./viewer.js";
import type { RoomSummary, SceneSummary } from "archlang";

/** Whether the visitor asked the system for less motion (read at each use: it can change). */
const reducedMotion = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

export interface Preview {
  /** Inject a compiled SVG; `refit` re-centres, else preserves the current view. `fade` (default:
   *  `refit`) fades the drawing in: another plan, or another storey. `storey`: another storey of the
   *  plan on screen, which keeps every plan point where it was, or is fitted when its page cannot be
   *  laid over the last one (card RM9.214, storey-view.ts). */
  show(svg: string, refit: boolean, fade?: boolean, storey?: boolean): void;
  /**
   * Take over the drawing built into the page (`svg[data-prerendered]`, scripts/gen-static.mjs):
   * size it from its viewBox and fit it, so it pans and zooms before the compiler has loaded, and
   * drop what only the no-script page needs, so it is the element the live render would draw.
   * False when the stage holds no such drawing.
   */
  adopt(): boolean;
  /** Fit the whole sheet (the FIT button's fit). */
  fit(): void;
  /** Fit the drawing on screen to its first view again: its frame, unless FIT was pressed. */
  refit(): void;
  /**
   * The drawing on screen's first view, in its viewBox units: a plan on `paper` frames its drawing
   * (`compile(…, { drawingOnly: true })`'s viewBox, card SR4c), which the worker computes after
   * the drawing has landed. Glides there unless the visitor has moved the view since.
   */
  setFrame(frame: string | null): void;
  /**
   * Bring `box` (the drawing's viewBox units) clear of what floats over it (card RM9.357): `to` picks
   * the view, given the box in content px and the covers in viewport px. False while the drawing has no
   * size (another tab is open): ask again when it is back.
   */
  reveal(
    box: ContentRect,
    to: (
      view: ViewTransform,
      vw: number,
      vh: number,
      r: ContentRect,
      covers: readonly ContentRect[],
    ) => ViewTransform | null,
  ): boolean;
  /** Back to the view `reveal` left, unless the visitor moved it since (pan-zoom `unreveal`). */
  unreveal(): void;
  /** Another drawing: nothing goes back to that view (pan-zoom `forgetReveal`). */
  forgetReveal(): void;
  /** Before the stage changes size: where the drawing is on screen (null under reduced motion). */
  rectBefore(): DOMRect | null;
  /** After it did: glide the drawing from there to its new fit (pan-zoom `refitFrom`). */
  refitFrom(was: DOMRect | null): void;
  /** `getRooms` answers anew: a room list left open follows it. */
  factsChanged(): void;
  /** Refresh the source action of a room card left open over a mode switch. */
  refreshCard(): void;
  /** Whether the "Paths" circulation overlay toggle is on (drives the preview compile). */
  pathsEnabled(): boolean;
}

interface PreviewOpts {
  viewport: HTMLElement;
  stage: HTMLElement;
  toolbar: HTMLElement;
  /** describe() rooms for the hover tooltip (read fresh on each pointer move). */
  getRooms: () => RoomSummary[];
  /** describe() of the storey on screen, for a room's facts card. */
  getSummary: () => SceneSummary | null;
  /** The facts of the drawing on screen are not known: still to come, or they did not load. */
  factsState: () => "pending" | "failed" | undefined;
  isEditing: () => boolean;
  /** The room's position in the editor or the reason a jump is unavailable. */
  roomSource: (shape: Element) => RoomSource;
  /** Move the editor caret to a UTF-16 source offset (a room card's Jump to source). */
  jumpToOffset: (offset: number) => void;
  /** A click on an annotated shape, or a plan point on the merged wall layer. */
  pick: (shape: PlanHit) => void;
  /** Re-render the preview when the "Paths" overlay toggle flips. */
  onPathsChange: () => void;
}

/** What floats over the drawing and hides it: the toolbars, the panels, the notice. */
const COVERS =
  ".pz-toolbar, .stage-switch, #walkFromPlan, #storeys, .checks, .knobs, .knobs-tip, .room-card, .room-index.open, .stage-status";

export function createPreview(opts: PreviewOpts): Preview {
  const { viewport, stage, toolbar, getRooms, getSummary, factsState, pick, onPathsChange } = opts;
  const { isEditing, roomSource, jumpToOffset } = opts;

  // Pan/zoom controller for the preview (created once; survives every re-render).
  const pz = createPanZoom(viewport, stage, viewport.querySelector<HTMLElement>(".pz-overlay") ?? undefined);

  // "Paths" circulation overlay — off by default; a diagnostic aid shown in the
  // preview only (exports re-compile without it, so downloads stay clean).
  let pathsOn = false;

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void viewport.requestFullscreen?.();
  }
  // Fullscreen shows only where it can work (not iPhone Safari), and says when it is on.
  const fullBtn = toolbar.querySelector<HTMLButtonElement>('[data-pz="full"]');
  if (fullBtn) {
    if (!document.fullscreenEnabled) fullBtn.hidden = true;
    document.addEventListener("fullscreenchange", () => {
      const on = document.fullscreenElement === viewport;
      fullBtn.classList.toggle("active", on);
      fullBtn.setAttribute("aria-pressed", String(on));
      const name = on ? "Exit fullscreen" : "Fullscreen";
      fullBtn.setAttribute("aria-label", name);
      fullBtn.title = name;
    });
  }

  // Floating preview toolbar — pan/zoom + the Paths overlay toggle.
  toolbar.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLElement>("button");
    const action = btn?.dataset.pz;
    if (action === "in") pz.glideIn();
    else if (action === "out") pz.glideOut();
    else if (action === "fit") pz.glideFit();
    else if (action === "full") toggleFullscreen();
    else if (action === "paths") {
      pathsOn = !pathsOn;
      btn?.classList.toggle("active", pathsOn);
      btn?.setAttribute("aria-pressed", String(pathsOn));
      onPathsChange();
    }
  });

  // Preview interactions: hover a room for facts (C2), click it for its card, click any element
  // to mark its statement and jump the editor caret to it (C3, card RM9.64, via the annotate
  // data-span attributes).
  const card = mountRoomCard({ viewport, stage, getSummary, isEditing, roomSource, jumpToOffset });
  mountInteract({ viewport, stage, getRooms, pick, onRoomClick: (room) => card.show(room) });
  // The same card from the keyboard: the drawing takes no focus, so a list of its rooms does (PG.1).
  const index = mountRoomIndex({ viewport, getRooms, factsState, openCard: (room) => card.show(room, true) });

  return {
    show(svg, refit, fade = refit, storey = false) {
      showPage(stage, pz, svg, refit, storey);
      // Another plan (or storey) fades in where it lands; a recompile of this one never does. Under
      // reduced motion there is no animation (panels.css), so no end to take the class off: never add it.
      const el = fade && !reducedMotion() ? stage.querySelector("svg") : null;
      if (el) {
        el.classList.add("pg-fade-in");
        // A cancelled one (the stage hidden mid-fade) ends it as well.
        for (const type of ["animationend", "animationcancel"] as const)
          el.addEventListener(type, () => el.classList.remove("pg-fade-in"), { once: true });
      }
      // A new plan (re-fitted) closes the card; a recompile of this one re-reads it.
      if (refit) card.close();
      else card.refresh();
    },
    factsChanged: () => index.refresh(),
    refreshCard: card.refresh,
    fit: () => pz.fit(),
    refit: () => pz.refit(),
    setFrame(frame) {
      const el = stage.querySelector("svg");
      const box = parseViewBox(el?.getAttribute("viewBox"));
      const want = parseViewBox(frame);
      if (!el || !box || !want) return;
      pz.setFrame(stageFrame(box, want, sizeFromViewBox(el.getAttribute("viewBox"))));
    },
    reveal(box, to) {
      const view = viewport.getBoundingClientRect();
      const el = stage.querySelector("svg");
      const vb = parseViewBox(el?.getAttribute("viewBox"));
      if (!el || !vb || !view.width || !view.height) return false;
      const r = stageFrame(vb, box, sizeFromViewBox(el.getAttribute("viewBox")));
      if (!r) return true;
      // Measured each time the view is picked: a resize moves them (pan-zoom `reveal`).
      const covers = (): ContentRect[] => {
        const at = viewport.getBoundingClientRect();
        const boxes: ContentRect[] = [];
        for (const c of document.querySelectorAll(COVERS)) {
          const b = c.getBoundingClientRect();
          // One faded out or clipped away (the notice at rest) covers nothing; a panel that has only
          // begun to fade in stands at 0 as well, and will cover the drawing.
          const css = getComputedStyle(c);
          const fadesIn = () => c.getAnimations().some((a) => (a as CSSTransition).transitionProperty === "opacity");
          if (b.width > 1 && b.height > 1 && css.visibility !== "hidden" && (css.opacity !== "0" || fadesIn()))
            boxes.push({ x: b.left - at.left, y: b.top - at.top, w: b.width, h: b.height });
        }
        return boxes;
      };
      pz.reveal((v, vw, vh) => to(v, vw, vh, r, covers()));
      return true;
    },
    unreveal: () => pz.unreveal(),
    forgetReveal: () => pz.forgetReveal(),
    rectBefore: () => pz.rectBefore(),
    refitFrom: (was) => pz.refitFrom(was),
    pathsEnabled: () => pathsOn,
    adopt: () => adoptInStage(stage, pz),
  };
}

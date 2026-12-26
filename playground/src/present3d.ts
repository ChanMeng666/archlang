/** On-demand presentation tools shared by orbit and walk. */
import type { Daylight, Presentation, ViewControl } from "@chanmeng666/archlang-3d/browser";
import type { mountWalk } from "./walk3d.js";
import { icon, iconButton } from "./stage3d.js";
import { closePanel, isPanelClosing, openPanel, shutPanel, swapPanelBody } from "./panel-motion.js";
import { sourceDigest } from "./source-digest.js";
import { b64urlToBytes, LINK_INFLATE_CAP_BYTES } from "./share.js";
import { bytesToB64url, encodeSrc } from "./share-write.js";
import { levelFromHash } from "./levels.js";
import { type Bookmark, type Shot, MAX_VIEWS, modes, readBookmarks, readShot } from "./viewpoints.js";
import { tourControls } from "./tour3d.js";
import { download3d, recording, videoType } from "./capture3d.js";
import "./styles/present.css";

type Binding = { source: string; level: number | null; view: ViewControl; api: Presentation };
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function button(text: string, action: () => void, cls = "", label?: string) {
  const b = el("button", text, cls);
  b.type = "button";
  if (label) {
    b.title = label;
    b.setAttribute("aria-label", label);
  }
  b.onclick = action;
  return b;
}
function readLink() {
  const token = location.hash.match(/&camera=([^&]+)/)?.[1];
  if (!token || token.length > 6000 || !/[#&](?:z|src)=/.test(location.hash)) return;
  try {
    const bytes = b64urlToBytes(token);
    if (!bytes) return;
    const shot = readShot(JSON.parse(new TextDecoder().decode(bytes)));
    // A camera of All has no previous level in the address. A later explicit pick wins.
    const level = levelFromHash(location.hash);
    if (level === null || level === shot?.level) return shot;
  } catch {
    /* Bad links fall back to the standard view. */
  }
}

export function presentationTools(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  foot: HTMLElement,
  walk: ReturnType<typeof mountWalk>,
  settle: () => void,
  scope: (level: number | null) => boolean,
  fade: () => void,
  resize: () => void,
) {
  let binding: Binding | undefined;
  let daylight: Daylight = { mode: "Architectural", bearing: 295, hour: 14 };
  let auto = true;
  let bookmarks: Bookmark[] = [];
  let storageKey = "",
    currentSource: string | undefined;
  let pending = readLink();
  const launch = button(
    "Present",
    () => (panel.hidden || isPanelClosing(panel) ? open() : close(true)),
    "p3d-btn present-launch",
  );
  launch.setAttribute("aria-expanded", "false");
  launch.setAttribute("aria-controls", "present3d");
  foot.insertBefore(launch, foot.querySelector(".p3d-lead"));
  const panel = el("section", "", "present-panel");
  panel.id = "present3d";
  panel.setAttribute("aria-label", "Presentation");
  panel.hidden = true;
  const header = el("div", "", "present-row");
  const { button: quit } = iconButton("Close presentation tools", "M6 6l12 12M18 6L6 18");
  quit.onclick = () => close(true);
  header.append(el("strong", "Present"), quit);
  const tabs = el("div", "", "present-tabs");
  const body = el("div", "", "present-body");
  const status = el("p", "", "present-status");
  status.setAttribute("role", "status");
  const alert = el("span", "", "present-alert");
  alert.setAttribute("role", "status");
  alert.hidden = true;
  panel.append(header, tabs, body, status);
  stage.append(panel, alert);
  let timer = 0;
  function message(text: string) {
    if (!panel.hidden) {
      status.textContent = text;
      return;
    }
    alert.hidden = false;
    alert.textContent = text;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      alert.hidden = true;
    }, 3700);
  }
  let tab = "Look";
  const sections = [
    ["Look", "M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0"],
    ["Views", "M6 3h12v18l-6-4-6 4z"],
    ["Export", "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"],
  ];
  for (const [name, path] of sections) {
    const btn = button(name, () => {
      tab = name;
      render();
    });
    btn.prepend(icon(path).svg);
    tabs.append(btn);
  }
  function fill() {
    body.replaceChildren();
    status.textContent = "";
    if (tab === "Look") look();
    if (tab === "Views") views();
    if (tab === "Export") exports();
    body.scrollTop = 0;
  }
  function render() {
    for (const [i, b] of Array.from(tabs.children).entries())
      b.setAttribute("aria-pressed", String(sections[i][0] === tab));
    swapPanelBody(body, fill);
  }
  function close(focus = false, immediate = false) {
    launch.setAttribute("aria-expanded", "false");
    const done = () => {
      stage.removeAttribute("data-present");
      if (focus) canvas.focus({ preventScroll: true });
    };
    if (immediate) {
      shutPanel(panel);
      done();
      return;
    }
    closePanel(panel, done);
  }
  function open() {
    if (!binding) return;
    settle();
    walk.stop();
    stage.setAttribute("data-present", "");
    openPanel(panel);
    launch.setAttribute("aria-expanded", "true");
    render();
    tabs.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!panel.hidden && !panel.contains(e.target as Node) && !launch.contains(e.target as Node)) close();
    },
    true,
  );
  stage.addEventListener(
    "keydown",
    (e) => {
      if (!panel.hidden && e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    },
    true,
  );
  function row(...children: HTMLElement[]) {
    const div = el("div", "", "present-row");
    div.append(...children);
    return div;
  }
  function light(next: Daylight) {
    daylight = next;
    binding?.api.light(next);
  }
  function look() {
    const group = el("div", "", "present-modes");
    for (const mode of modes) {
      const b = button(mode, () => {
        light({ ...daylight, mode });
        render();
        body.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      b.setAttribute("aria-pressed", String(daylight.mode === mode));
      group.append(b);
    }
    body.append(group);
    function slider(name: string, key: "bearing" | "hour", min: number, max: number, step: number) {
      const input = el("input");
      input.type = "range";
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(daylight[key]);
      input.setAttribute("aria-label", name);
      const value = el("output");
      function report() {
        const n = input.valueAsNumber;
        value.textContent = key === "hour" ? String(Math.floor(n)).padStart(2, "0") + (n % 1 ? ":30" : ":00") : n + "°";
        input.setAttribute("aria-valuetext", value.textContent);
      }
      report();
      input.oninput = () => {
        report();
        light({ ...daylight, [key]: input.valueAsNumber });
      };
      const label = el("label", name, "present-slider");
      label.append(value, input);
      body.append(label);
    }
    if (daylight.mode === "Architectural")
      body.append(el("p", "Original colours and outlines. Choose Clay or Presentation for adjustable shadows."));
    else {
      slider("Sun direction", "bearing", 0, 360, 5);
      slider("Time of day", "hour", 6, 18, 0.5);
      body.append(el("p", "Illustrative light · Direction at noon, clockwise from plan up. No site or weather data."));
    }
    const box = el("input");
    box.type = "checkbox";
    box.checked = auto;
    box.onchange = () => {
      auto = box.checked;
      binding?.api.automatic(auto);
    };
    const label = el("label", "", "present-auto");
    label.append(box, "Open doors as I approach");
    body.append(
      label,
      el(
        "p",
        "Click a door or window to toggle it. In Walk, aim and press E. Fixed windows stay shut. Unspecified sashes turn at one side. Opening paths are illustrative.",
      ),
    );
    body.append(
      button(
        "Reset appearance",
        () => {
          auto = true;
          binding?.api.automatic(auto);
          light({ mode: "Architectural", bearing: 295, hour: 14 });
          render();
        },
        "present-small",
        "Reset appearance: Architectural light and open-doors default",
      ),
    );
  }
  function current(): Shot {
    const { view, level } = binding!;
    const state = view.state();
    if (state.camera === "walk") {
      const fov =
        state.pose.fov ?? Math.min(85, Math.max(50, 90 - (14 * canvas.clientWidth) / Math.max(canvas.clientHeight, 1)));
      state.pose = { ...state.pose, fov };
    }
    return { view: state, light: { ...daylight }, eye: walk.height, level: state.camera === "walk" ? null : level };
  }
  function show(shot: Shot, dissolve = true) {
    if (!binding) return false;
    if (!scope(shot.level)) return false;
    if (dissolve) fade();
    if (shot.view.camera === "walk") {
      if (!walk.restore(shot.view.pose, shot.eye)) return false;
      if (shot.view.roof !== undefined && shot.view.roof !== binding.view.roof) binding.view.showRoof(shot.view.roof);
    } else {
      binding.view.restore(shot.view);
      binding.view.at(1);
    }
    if (
      daylight.mode !== shot.light.mode ||
      daylight.hour !== shot.light.hour ||
      daylight.bearing !== shot.light.bearing
    )
      light(shot.light);
    return true;
  }
  const tour = tourControls(
    stage,
    canvas,
    walk,
    () => binding,
    show,
    (finished) => {
      if (finishWithTour) stopRecording();
      if (finished) message("Tour complete");
    },
    (paused) => {
      if (finishWithTour) stopVideo?.pause(paused);
    },
  );
  function play(route: Bookmark[]) {
    if (route.length < 2) return message("Save at least two views for a tour.");
    close();
    tour.start(route);
  }
  function persist() {
    try {
      if (storageKey) {
        localStorage.setItem(storageKey, JSON.stringify(bookmarks));
        return;
      }
    } catch {
      /* Continue in memory. */
    }
    message("Browser storage unavailable. Views will last for this visit.");
  }
  function views() {
    const count = el("strong", "Saved views · " + bookmarks.length);
    const add = button(
      "+ Save view",
      () => {
        const shot = current();
        const fallback = shot.view.camera === "walk" ? "L" + shot.view.pose.level + " · Walk" : "Exterior";
        const name = field.value.trim() || fallback + " " + (bookmarks.length + 1);
        bookmarks.push({ ...shot, name });
        render();
        persist();
        body.querySelector(".present-list")?.lastElementChild?.scrollIntoView({ block: "nearest" });
      },
      "present-primary",
    );
    add.disabled = bookmarks.length >= MAX_VIEWS;
    const field = el("input");
    field.placeholder = "Name this view";
    field.maxLength = 80;
    field.setAttribute("aria-label", "View name");
    field.onkeydown = (e) => {
      if (e.key === "Enter") add.click();
    };
    const list = el("div", "", "present-list");
    for (const [i, shot] of bookmarks.entries()) {
      const open = button(
        shot.name,
        () => {
          close(true);
          if (!show(shot)) message("View unavailable on this plan.");
        },
        "present-name",
      );
      open.title = shot.name;
      const detail =
        shot.view.camera === "walk"
          ? "Walk · L" + shot.view.pose.level
          : shot.level === null
            ? "Orbit · All"
            : "Orbit · L" + shot.level;
      open.append(el("small", detail + "  /  " + shot.light.mode));
      function move(to: number) {
        [bookmarks[i], bookmarks[to]] = [bookmarks[to], bookmarks[i]];
        render();
        persist();
        body.querySelectorAll<HTMLButtonElement>(".present-name")[to]?.focus();
      }
      const up = button("↑", () => move(i - 1), "", "Move " + shot.name + " up");
      const down = button("↓", () => move(i + 1), "", "Move " + shot.name + " down");
      up.disabled = i === 0;
      down.disabled = i === bookmarks.length - 1;
      const remove = button(
        "×",
        () => {
          bookmarks.splice(i, 1);
          render();
          persist();
          const undo = button("Undo", () => {
            bookmarks.splice(i, 0, shot);
            render();
            persist();
          });
          status.replaceChildren("View removed. ", undo);
        },
        "",
        "Delete " + shot.name,
      );
      list.append(row(open, up, down, remove));
    }
    const start = button("Play tour", () => play(bookmarks.slice()), "present-primary");
    start.disabled = bookmarks.length < 2;
    const rooms = button("Room tour", () => {
      const route = walk.rooms().map(
        ({ name, pose }): Bookmark => ({
          name,
          level: null,
          view: { camera: "walk", storeys: "all", pose },
          eye: walk.height,
          light: daylight,
        }),
      );
      if (route.length < 2) return message("This plan needs two accessible rooms.");
      play(route);
    });
    body.append(
      count,
      row(field, add),
      row(start, rooms),
      el(
        "p",
        "Views stay in this browser for this plan. Tours follow the list in order. Use Room tour for an automatic route.",
      ),
      list,
    );
  }
  async function share() {
    const { source } = binding!;
    if (new TextEncoder().encode(source).length > LINK_INFLATE_CAP_BYTES)
      return message("This plan is too large for an inline link.");
    const token = bytesToB64url(new TextEncoder().encode(JSON.stringify(current())));
    const url = location.origin + location.pathname + (await encodeSrc(source)) + "&3d&camera=" + token;
    try {
      await navigator.clipboard.writeText(url);
      message("View link copied.");
    } catch {
      const input = el("input");
      input.readOnly = true;
      input.value = url;
      input.setAttribute("aria-label", "View link");
      status.replaceChildren("Copy this link", input);
      input.focus();
      input.select();
    }
  }
  const rec = button("", () => stopRecording(), "p3d-btn present-rec", "Stop recording");
  rec.hidden = true;
  stage.append(rec);
  let stopVideo: ReturnType<typeof recording> | undefined,
    clock = 0,
    finishWithTour = false;
  let videoWidth = 0;
  function stopRecording() {
    stopVideo?.stop();
  }

  function record(tourVideo: boolean) {
    const mime = videoType();
    if (!binding || !mime || stopVideo) return;
    finishWithTour = tourVideo;
    videoWidth = 1920;
    close(true);
    if (tourVideo) play(bookmarks.slice());
    resize();
    function finish(blob?: Blob) {
      clearInterval(clock);
      rec.hidden = true;
      videoWidth = 0;
      stopVideo = undefined;
      finishWithTour = false;
      resize();
      if (blob) {
        download3d(blob, blob.type.includes("mp4") ? "tour.mp4" : "tour.webm");
        message("Video saved");
      } else message("Recording unavailable. Try a different browser.");
    }
    try {
      stopVideo = recording(canvas, mime, finish);
    } catch {
      return finish();
    }
    rec.hidden = false;
    const time = () => {
      const seconds = stopVideo?.seconds ?? 0;
      rec.textContent = "■ Stop · " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
      if (seconds >= 180) stopRecording();
    };
    time();
    clock = window.setInterval(time, 500);
  }
  let quality: 1920 | 3840 = 3840;
  function exports() {
    const qualityMenu = el("select");
    qualityMenu.setAttribute("aria-label", "PNG long edge");
    for (const n of [1920, 3840]) qualityMenu.append(new Option(n + " px", String(n), false, n === quality));
    qualityMenu.onchange = () => {
      quality = qualityMenu.value === "1920" ? 1920 : 3840;
    };
    const png = button(
      "Save PNG",
      async () => {
        png.disabled = true;
        try {
          const file = await binding!.api.snapshot(quality);
          download3d(file, "view.png");
          message("PNG saved");
        } catch {
          message("Could not save this size. Try 1920 px.");
        } finally {
          png.disabled = false;
        }
      },
      "present-primary",
    );
    const live = button("Record", () => record(false));
    const movie = button("Record tour", () => record(true));
    const mime = videoType();
    movie.disabled = !mime || !!stopVideo || bookmarks.length < 2;
    live.disabled = !mime || !!stopVideo;
    body.append(
      el("strong", "Current view"),
      row(qualityMenu, png),
      el("p", "Long edge · Original proportions, without controls."),
      button("Copy view link", share),
      el("p", "Includes the plan source, camera and lighting. Other saved views stay private."),
      el("strong", "Video"),
      row(live, movie),
      el(
        "p",
        mime
          ? "1920 px · " +
              (mime.includes("mp4") ? "MP4" : "WebM") +
              " · Up to 3 min or 192 MB. Record your own walk or a tour of two or more saved views."
          : "This browser cannot record canvas video.",
      ),
    );
  }
  return {
    capture() {
      stopVideo?.frame();
    },
    get videoWidth() {
      return videoWidth;
    },
    get active() {
      return tour.active;
    },
    bind(next?: Binding) {
      binding = next;
      launch.hidden = !next;
      if (!next) {
        close(false, true);
        tour.stop();
        stopRecording();
        return;
      }
      if (next.source !== currentSource) {
        close(false, true);
        tour.stop();
        stopRecording();
        currentSource = next.source;
        bookmarks = [];
        storageKey = "";
        void sourceDigest(next.source)
          .then((id) => {
            if (currentSource !== next.source) return;
            storageKey = "archlang.pg.views.v1." + id;
            const existing = readBookmarks(localStorage.getItem(storageKey) ?? "[]");
            const changed = bookmarks.length > 0;
            bookmarks = [...existing, ...bookmarks].slice(0, MAX_VIEWS);
            if (changed) persist();
            if (!panel.hidden && tab === "Views") render();
          })
          .catch(() => {
            storageKey = "";
          });
      }
      if (!auto) next.api.automatic(false);
      if (daylight.mode !== "Architectural") next.api.light(daylight);
    },
    restoreLink() {
      if (!pending) return false;
      const shot = pending;
      pending = undefined;
      settle();
      if (!show(shot, false)) {
        message("Shared view unavailable.");
        return false;
      }
      return true;
    },
    pause() {
      tour.pause();
      stopRecording();
    },
    hide() {
      tour.stop();
      close(false, true);
      stopRecording();
    },
  };
}

/** Capture only the 3D drawing. The DOM, pointer, editor, map and controls never enter a frame. */
export function download3d(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ArchLang-" + name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function videoType() {
  if (!("MediaRecorder" in window) || !HTMLCanvasElement.prototype.captureStream) return;
  return ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/mp4", "video/webm"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
}

export function recording(source: HTMLCanvasElement, mimeType: string, finish: (video?: Blob) => void) {
  // The source can resize during recording (fullscreen, editor, mobile rotation).
  // Keep the encoder surface fixed and preserve the full aspect in every frame.
  const screen = document.createElement("canvas");
  screen.width = Math.max(2, 2 * Math.round(source.width / 2));
  screen.height = Math.max(2, 2 * Math.round(source.height / 2));
  const ctx = screen.getContext("2d", { alpha: false })!;
  ctx.fillStyle = getComputedStyle(source).getPropertyValue("--paper").trim();
  let last = 0;
  let transition = 0;
  function blend() {
    transition = 0;
    if (performance.now() - last >= 1000 / 30) draw();
    else transition = requestAnimationFrame(blend);
  }
  function draw() {
    const k = Math.min(screen.width / source.width, screen.height / source.height);
    const w = source.width * k,
      h = source.height * k;
    last = performance.now();
    ctx.fillRect(0, 0, screen.width, screen.height);
    ctx.drawImage(source, (screen.width - w) / 2, (screen.height - h) / 2, w, h);
    // Include only the stage's cross-fade. An orbit-to-room cut otherwise drops
    // the outgoing image, which lives in a temporary sibling canvas.
    const previous = source.nextElementSibling;
    if (previous instanceof HTMLCanvasElement && previous.classList.contains("p3d-previous")) {
      ctx.globalAlpha = Number(getComputedStyle(previous).opacity);
      ctx.drawImage(previous, (screen.width - w) / 2, (screen.height - h) / 2, w, h);
      ctx.globalAlpha = 1;
      if (!transition) transition = requestAnimationFrame(blend);
    }
  }
  const stream = screen.captureStream(30);
  const parts: Blob[] = [];
  let failed = false,
    bytes = 0;
  let timer = 0;
  let done = false;
  const release = () => {
    clearInterval(timer);
    cancelAnimationFrame(transition);
    for (const track of stream.getTracks()) track.stop();
  };
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    const stop = () => {
      if (recorder.state !== "inactive") {
        draw();
        recorder.stop();
      }
    };
    recorder.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
      bytes += e.data.size;
      if (bytes >= 192 * 1024 * 1024) stop();
    };
    recorder.onerror = () => {
      failed = true;
      stop();
    };
    recorder.onstop = () => {
      if (done) return;
      done = true;
      release();
      finish(!failed && bytes ? new Blob(parts, { type: recorder.mimeType || mimeType }) : undefined);
    };
    let start = performance.now();
    let paused: number | undefined;
    recorder.start(1000);
    draw();
    // Refresh stationary shots too, so that a held viewpoint has a real duration.
    timer = window.setInterval(() => {
      if (recorder.state === "recording" && performance.now() - last >= 450) draw();
    }, 500);
    return {
      stop,
      get seconds() {
        return Math.floor(((paused ?? performance.now()) - start) / 1000);
      },
      pause(value: boolean) {
        if (value && recorder.state === "recording") {
          recorder.pause();
          paused = performance.now();
          cancelAnimationFrame(transition);
          transition = 0;
        }
        if (!value && recorder.state === "paused") {
          recorder.resume();
          if (paused !== undefined) start += performance.now() - paused;
          paused = undefined;
          draw();
        }
      },
      frame: () => {
        if (recorder.state === "recording" && performance.now() - last >= 1000 / 30) draw();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

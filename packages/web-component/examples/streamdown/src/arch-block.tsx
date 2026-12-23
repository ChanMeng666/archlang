/**
 * One ```arch block in a streamed reply, as a Streamdown custom renderer.
 *
 * - While the fence is still streaming (`isIncomplete`, which Streamdown sets only with
 *   `isAnimating`) it shows the source as text and loads nothing: no compiler, no element. A
 *   reply without a drawing never pulls the compiler.
 * - Once the fence closes it imports `@chanmeng666/arch-plan` (which imports the compiler on its
 *   first render; vite.config.ts narrows that import to `src/slim-core.ts`) and hands the source
 *   to an <arch-plan> element: the element's shadow root and sanitiser isolate the drawing, so
 *   two plans share no ids or colours.
 * - React keeps the element while later text streams in; the element redraws only when its own
 *   text changes, so continuing the reply does not recompile.
 * - ```arch static stays a readable code block. A plan that does not parse shows its
 *   diagnostics in place of the drawing (the element clears the old one), with the source kept.
 * - The block owns its actions: copy source, download SVG, full screen, each with a fallback.
 * - Inside a conversation that lets a person choose (`continue-ui.tsx`) it also offers "Use this
 *   version"; without one it shows no such button.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CustomRendererProps } from "streamdown";
import { UseThisVersion } from "./continue-ui";
import { copyText } from "./copy-text";

/** Load the element once per page; a failed load is tried again by the next block. */
let elementReady: Promise<unknown> | undefined;
function loadElement(): Promise<unknown> {
  elementReady ??= import("@chanmeng666/arch-plan").catch((e: unknown) => {
    elementReady = undefined;
    throw e;
  });
  return elementReady;
}

type Status =
  | { kind: "drawing" }
  | { kind: "ok" }
  | { kind: "error"; problems: string[] }
  | { kind: "load-failed"; why: string };

/** The block's own notice, e.g. "Source copied" or a fallback hint. */
function useNotice(): [string, (text: string, ms?: number) => void] {
  const [notice, setNotice] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((text: string, ms = 4000) => {
    setNotice(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), ms);
  }, []);
  return [notice, show];
}

function SourceBlock({ code, label }: { code: string; label: string }) {
  return (
    <figure className="arch-source">
      <figcaption>{label}</figcaption>
      <pre>
        <code className="language-arch">{code}</code>
      </pre>
    </figure>
  );
}

export function ArchBlock({ code, isIncomplete, meta }: CustomRendererProps) {
  const flags = (meta ?? "").split(/\s+/);
  if (flags.includes("static")) return <SourceBlock code={code} label="arch" />;
  if (isIncomplete) return <SourceBlock code={code} label="arch · drawing when the block is complete" />;
  if (code.trim() === "") return <SourceBlock code={code} label="arch · an empty plan" />;
  return <LivePlan code={code} />;
}

function LivePlan({ code }: { code: string }) {
  const host = useRef<HTMLElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wentFull = useRef(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "drawing" });
  const [overlay, setOverlay] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [svgToSelect, setSvgToSelect] = useState<string | null>(null);
  const [notice, notify] = useNotice();

  useEffect(() => {
    let live = true;
    loadElement().then(
      () => live && setReady(true),
      (e: unknown) => live && setStatus({ kind: "load-failed", why: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, []);

  // A callback ref, not an effect: the element starts rendering as soon as React connects it, and
  // with the compiler already loaded its `render` event can come before an effect would run.
  const attach = useCallback((el: HTMLElement | null) => {
    host.current = el;
    if (!el) return;
    const onRender = (e: Event) => {
      const detail = (e as CustomEvent<{ ok: boolean; problems: string[] }>).detail;
      setSvgToSelect(null);
      setStatus(detail.ok ? { kind: "ok" } : { kind: "error", problems: detail.problems });
    };
    el.addEventListener("render", onRender);
    return () => el.removeEventListener("render", onRender);
  }, []);

  /** The drawing as a standalone SVG file (serialised as XML, so `&nbsp;` never appears). */
  const svgText = (): string | null => {
    const svg = host.current?.shadowRoot?.querySelector("svg");
    return svg ? new XMLSerializer().serializeToString(svg) : null;
  };

  const copySource = async () => {
    if (await copyText(code)) return notify("Source copied");
    notify("Copying is blocked here: select the source below and copy it", 8000);
    setShowSource(true);
  };

  const copySvg = async () => {
    const svg = svgText();
    if (!svg) return notify("Nothing to copy: the plan has no drawing");
    if (await copyText(svg)) return notify("SVG copied: paste it into a file named .svg");
    // Selecting and copying by hand still works where the clipboard API is refused.
    notify("Copying is blocked here too: select the SVG below and copy it", 8000);
    setSvgToSelect(svg);
  };

  const download = () => {
    const svg = svgText();
    if (!svg) return notify("Nothing to download: the plan has no drawing");
    try {
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${planName(code) ?? "floor-plan"}.svg`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      // A sandboxed host drops the click without an error, so this cannot claim success.
      notify("Download requested. No file? This page may not allow downloads: use Copy SVG", 10_000);
    } catch {
      notify("Downloads are blocked here: use Copy SVG", 10_000);
    }
  };

  const fullScreen = async (e: React.MouseEvent<HTMLButtonElement>) => {
    // The button itself: Safari does not focus a button on click, so activeElement would be <body>.
    opener.current = e.currentTarget;
    const target = frame.current;
    if (target?.requestFullscreen && document.fullscreenEnabled) {
      try {
        await target.requestFullscreen();
        wentFull.current = true;
        return;
      } catch {
        // fall through to the in-page view
      }
    }
    setOverlay(true);
  };

  // Leaving the browser's full screen returns focus to the button that opened it: only for this
  // block's own full screen, so another plan (or a video) leaving full screen moves nothing here.
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement || !wentFull.current) return;
      wentFull.current = false;
      opener.current?.focus();
      opener.current = null;
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // The in-page view: Escape closes it, Tab stays inside it, focus goes back where it came from.
  useEffect(() => {
    if (!overlay) return;
    const box = frame.current?.parentElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverlay(false);
      if (e.key === "Tab" && box) {
        const items = [...box.querySelectorAll<HTMLElement>("button:not([disabled]), textarea")];
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        const outside = !at || !box.contains(at) || at === frame.current;
        if (e.shiftKey && (at === first || outside)) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && (at === last || outside)) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    frame.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      opener.current?.focus();
      opener.current = null;
    };
  }, [overlay]);

  const drawn = status.kind === "ok";

  return (
    <div
      className={`arch-block${overlay ? " arch-block--overlay" : ""}`}
      data-status={status.kind}
      role={overlay ? "dialog" : undefined}
      aria-modal={overlay ? true : undefined}
      aria-label={overlay ? "Floor plan" : undefined}
    >
      <div className="arch-actions" role="toolbar" aria-label="Floor plan">
        <UseThisVersion code={code} drawn={drawn} />
        <button type="button" onClick={copySource}>
          Copy source
        </button>
        <button type="button" onClick={download} disabled={!drawn}>
          Download SVG
        </button>
        <button type="button" onClick={copySvg} disabled={!drawn}>
          Copy SVG
        </button>
        {overlay ? (
          <button type="button" onClick={() => setOverlay(false)}>
            Close
          </button>
        ) : (
          <button type="button" onClick={fullScreen} disabled={!drawn}>
            Full screen
          </button>
        )}
        <button type="button" onClick={() => setShowSource((s) => !s)} aria-expanded={showSource}>
          {showSource ? "Hide source" : "Show source"}
        </button>
        <span className="arch-notice" role="status">
          {notice}
        </span>
      </div>
      <div className="arch-frame" ref={frame} tabIndex={-1}>
        {ready && <arch-plan ref={attach}>{code}</arch-plan>}
        {!ready && status.kind !== "load-failed" && <p className="arch-wait">Loading the drawing…</p>}
        {status.kind === "load-failed" && <p className="arch-error">Could not load the drawing ({status.why}).</p>}
      </div>
      {svgToSelect !== null && (
        <textarea className="arch-svg-text" readOnly aria-label="The drawing as SVG" value={svgToSelect} />
      )}
      {(showSource || status.kind === "error" || status.kind === "load-failed") && (
        <SourceBlock code={code} label="arch" />
      )}
    </div>
  );
}

/** A file name from the plan's own name, any script kept (marks too): `plan "花园 工作室"` → `花园-工作室`. */
function planName(source: string): string | undefined {
  const name = /^\s*plan\s+"([^"]+)"/m
    .exec(source)?.[1]
    ?.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  return name || undefined;
}

/**
 * One ```arch block in a streamed reply, as a Streamdown custom renderer.
 *
 * - While the fence is still streaming (`isIncomplete`) it shows the source as text and loads
 *   nothing: no compiler, no element. A reply without a drawing never pulls the compiler.
 * - Once the fence closes it imports `@chanmeng666/arch-plan` (which imports the compiler on its
 *   first render) and hands the source to an <arch-plan> element: the element's shadow root and
 *   sanitiser isolate the drawing, so two plans share no ids or colours.
 * - React keeps the element while later text streams in; the element redraws only when its own
 *   text changes, so continuing the reply does not recompile.
 * - ```arch static stays a readable code block. A plan that does not parse shows its
 *   diagnostics in place of the drawing (the element clears the old one), with the source kept.
 * - The block owns its actions: copy source, download SVG, full screen, each with a fallback.
 */
import { type CustomRendererProps } from "streamdown";
import { useCallback, useEffect, useRef, useState } from "react";

/** Load the element once per page; resolves when `<arch-plan>` is defined. */
let elementReady: Promise<unknown> | undefined;
function loadElement(): Promise<unknown> {
  elementReady ??= import("@chanmeng666/arch-plan");
  return elementReady;
}

type Status = { kind: "drawing" } | { kind: "ok" } | { kind: "error"; problems: string[] } | { kind: "load-failed"; why: string };

/** The block's own short-lived notice, e.g. "Copied" or a fallback hint. */
function useNotice(): [string, (text: string) => void] {
  const [notice, setNotice] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 4000);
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
  return <LivePlan code={code} />;
}

function LivePlan({ code }: { code: string }) {
  const host = useRef<HTMLElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "drawing" });
  const [overlay, setOverlay] = useState(false);
  const [notice, notify] = useNotice();
  const opener = useRef<HTMLElement | null>(null);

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
    if (host.current && host.current !== el) host.current.removeEventListener("render", onRender);
    host.current = el;
    el?.addEventListener("render", onRender);
  }, []);
  function onRender(e: Event) {
    const detail = (e as CustomEvent<{ ok: boolean; problems: string[] }>).detail;
    // Counted for the example's own checks (verify.mjs): one render per completed source.
    const w = window as unknown as { __archRenders?: number };
    w.__archRenders = (w.__archRenders ?? 0) + 1;
    setStatus(detail.ok ? { kind: "ok" } : { kind: "error", problems: detail.problems });
  }

  const svgText = (): string | null => host.current?.shadowRoot?.querySelector("svg")?.outerHTML ?? null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      notify("Source copied");
    } catch {
      notify("Copying is blocked here: select the source below and copy it");
      setShowSource(true);
    }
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
      notify("Download started (SVG)");
    } catch {
      notify("Downloads are blocked here: right-click the drawing to save it");
    }
  };

  const fullScreen = async () => {
    opener.current = document.activeElement as HTMLElement | null;
    const target = frame.current;
    if (target?.requestFullscreen && document.fullscreenEnabled) {
      try {
        await target.requestFullscreen();
        return;
      } catch {
        // fall through to the in-page view
      }
    }
    setOverlay(true);
  };

  useEffect(() => {
    if (!overlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverlay(false);
    };
    document.addEventListener("keydown", onKey);
    frame.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      opener.current?.focus();
    };
  }, [overlay]);

  const [showSource, setShowSource] = useState(false);
  const drawn = status.kind === "ok";

  return (
    <div className={`arch-block${overlay ? " arch-block--overlay" : ""}`} data-status={status.kind}>
      <div className="arch-actions" role="toolbar" aria-label="Floor plan">
        <button type="button" onClick={copy}>
          Copy source
        </button>
        <button type="button" onClick={download} disabled={!drawn}>
          Download SVG
        </button>
        <button type="button" onClick={overlay ? () => setOverlay(false) : fullScreen} disabled={!drawn}>
          {overlay ? "Close" : "Full screen"}
        </button>
        <button type="button" onClick={() => setShowSource((s) => !s)} aria-expanded={showSource}>
          {showSource ? "Hide source" : "Show source"}
        </button>
        <span className="arch-notice" role="status">
          {notice}
        </span>
      </div>
      <div className="arch-frame" ref={frame} tabIndex={-1}>
        {ready ? <arch-plan ref={attach}>{code}</arch-plan> : <p className="arch-wait">Loading the drawing…</p>}
        {status.kind === "load-failed" && <p className="arch-error">Could not load the drawing ({status.why}).</p>}
      </div>
      {(showSource || status.kind === "error" || status.kind === "load-failed") && <SourceBlock code={code} label="arch" />}
    </div>
  );
}

function planName(source: string): string | undefined {
  return /^\s*plan\s+"([^"]+)"/m.exec(source)?.[1]?.replace(/[^\w.-]+/g, "-");
}

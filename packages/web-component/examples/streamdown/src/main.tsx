/**
 * A chat-like page that streams one scripted reply through Streamdown, with the ArchLang renderer
 * registered for ```arch. `window.__demo` lets verify.mjs drive the stream one step at a time.
 */
import "streamdown/styles.css";
import "./styles.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Streamdown } from "streamdown";
import { ArchBlock } from "./arch-block";
import { ContinueDemo } from "./continue-demo";
import { REPLY, REPLY_WITHOUT_PLAN } from "./reply-data.mjs";

const renderers = [{ language: "arch", component: ArchBlock }];

type DemoState = { text: string; streaming: boolean; registered: boolean };
declare global {
  interface Window {
    __demo?: { set(next: Partial<DemoState>): void; reply: string; plain: string };
  }
}

function App() {
  const [state, setState] = useState<DemoState>({ text: "", streaming: false, registered: true });

  useEffect(() => {
    window.__demo = { set: (next) => setState((s) => ({ ...s, ...next })), reply: REPLY, plain: REPLY_WITHOUT_PLAN };
  }, []);

  const stream = (reply: string) => {
    let i = 0;
    setState((s) => ({ ...s, text: "", streaming: true }));
    const tick = window.setInterval(() => {
      i = Math.min(reply.length, i + 24);
      setState((s) => ({ ...s, text: reply.slice(0, i), streaming: i < reply.length }));
      if (i >= reply.length) window.clearInterval(tick);
    }, 30);
  };

  return (
    <main>
      <header>
        <h1>ArchLang in a streamed reply</h1>
        <div className="demo-controls">
          <button type="button" onClick={() => stream(REPLY)}>
            Stream a reply with plans
          </button>
          <button type="button" onClick={() => stream(REPLY_WITHOUT_PLAN)}>
            Stream a plain reply
          </button>
          <a href="#continue">Continue from a chosen plan</a>
          <label>
            <input
              type="checkbox"
              checked={state.registered}
              onChange={(e) => setState((s) => ({ ...s, registered: e.target.checked }))}
            />{" "}
            arch renderer registered
          </label>
        </div>
      </header>
      <article className="reply">
        <Streamdown isAnimating={state.streaming} plugins={state.registered ? { renderers } : undefined}>
          {state.text}
        </Streamdown>
      </article>
    </main>
  );
}

/** `#continue` opens the second demo; the hash survives a reload. */
function Page() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onHash = () => setHash(location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return hash === "#continue" ? <ContinueDemo /> : <App />;
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
}

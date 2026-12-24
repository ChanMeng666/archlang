/**
 * `#continue`: a conversation with two plans that both meet the brief. The page plays the host: it
 * keeps the replies, saves the choice's reference (no plan) in `sessionStorage`, and answers a sent
 * request with a scripted edit and a receipt: what that edit did to the agreement. `window.__chat` lets verify.mjs play late and repeated replies.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Streamdown } from "streamdown";
import own from "../package.json";
import { ArchBlock } from "./arch-block";
import type { Explained } from "./agreement";
import { archBlocks, type EditRequest, Handoff, type Reply, type Saved } from "./continue-from";
import { HandoffContext, MessageContext, NextEdit, NotCompared } from "./continue-ui";
import { AGREEMENT, BRIEF, INSTRUCTION, REPLY_A, REPLY_B, REPLY_TURNED, scriptedAnswer } from "./two-desks.mjs";

/** Fetched with the first answer, like the worker behind it: a page without one does not
 * pay for it. A panel that does not load says so in its own place instead of taking the page with it. */
const AgreementReceipt = lazy(() =>
  import("./receipt-ui").then(
    (m) => ({ default: m.AgreementReceipt }),
    () => ({ default: NotCompared }),
  ),
);

const renderers = [{ language: "arch", component: ArchBlock }];
const CONVERSATION = "two-desks";
const KEY = `archlang-example:choice:${CONVERSATION}`;

/** Storage may be refused (a sandboxed frame): the choice then lasts as long as the page. */
function load(): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}
function save(saved: Saved): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // nothing to do: see `load`
  }
}

declare global {
  interface Window {
    __chat?: { deliver(reply: Reply): void; sent: EditRequest[] };
  }
}

export function ContinueDemo() {
  const [replies, setReplies] = useState<Reply[]>([]);
  const [takesContext, setTakesContext] = useState(true);
  const [answers, setAnswers] = useState<Record<string, Omit<Explained, "tools">>>({});
  const [saved, setSaved] = useState<Saved | null>(null);

  const chat = useMemo(() => {
    const handoff = new Handoff({
      conversation: CONVERSATION,
      compiler: own.dependencies["@chanmeng666/archlang"],
      brief: BRIEF,
      saved: load(),
      onChange: (s) => {
        save(s);
        setSaved(s);
      },
    });
    const deliver = (reply: Reply) => {
      handoff.receive(reply);
      setReplies((all) =>
        all.some((r) => r.id === reply.id) ? all.map((r) => (r.id === reply.id ? reply : r)) : [...all, reply],
      );
    };
    return { handoff, deliver, sent: [] as EditRequest[] };
  }, []);

  useEffect(() => {
    // The replies the host holds. A real host reads its own transcript here.
    chat.deliver(REPLY_A);
    chat.deliver(REPLY_B);
    window.__chat = { deliver: chat.deliver, sent: chat.sent };
  }, [chat]);

  const send = async (request: EditRequest) => {
    chat.sent.push(request);
    const answer = scriptedAnswer(request);
    const [source] = archBlocks(answer.text);
    // In the first round the person chose between the first two plans, and the receipt follows what
    // set them apart. An answer chosen later was not chosen over either, so nothing is claimed of it.
    const first = [REPLY_A, REPLY_B];
    const between = first.some((r) => r.id === request.parent.message);
    const other = between ? first.find((r) => r.id !== request.parent.message) : undefined;
    const [otherSource] = other ? archBlocks(other.text) : [];
    if (source !== undefined) {
      const about = {
        request,
        candidate: { source, message: answer.id, revision: answer.revision },
        agreement: AGREEMENT,
        ...(other && otherSource !== undefined ? { other: { message: other.id, source: otherSource } } : {}),
      };
      setAnswers((all) => ({ ...all, [answer.id]: about }));
    }
    chat.deliver(answer);
    return true;
  };

  const context = useMemo(() => ({ handoff: chat.handoff, saved: saved ?? chat.handoff.saved }), [chat, saved]);
  return (
    <HandoffContext.Provider value={context}>
      <main>
        <header>
          <h1>Continue from the plan you chose</h1>
          <div className="demo-controls">
            <button type="button" onClick={() => chat.deliver(REPLY_TURNED)}>
              A late reply arrives
            </button>
            <label>
              <input type="checkbox" checked={takesContext} onChange={(e) => setTakesContext(e.target.checked)} /> the
              host takes context
            </label>
          </div>
        </header>
        {replies.map((r) => (
          <article className="reply" key={r.id} data-message={r.id}>
            <h2>{r.id}</h2>
            <MessageContext.Provider value={r.id}>
              <Streamdown plugins={{ renderers }}>{r.text}</Streamdown>
            </MessageContext.Provider>
            {answers[r.id] && (
              <Suspense fallback={<p className="receipt">Comparing with the agreement…</p>}>
                <AgreementReceipt about={answers[r.id]} />
              </Suspense>
            )}
          </article>
        ))}
        <NextEdit send={takesContext ? send : null} initialInstruction={INSTRUCTION} />
      </main>
    </HandoffContext.Provider>
  );
}

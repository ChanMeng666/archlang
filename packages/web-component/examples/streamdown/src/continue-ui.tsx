/**
 * The React side of `continue-from.ts`: the "Use this version" button a drawn block shows, and the
 * panel that says what the next edit starts from and hands it over.
 */
import { createContext, useContext, useEffect, useState } from "react";
import {
  type Ask,
  type Choice,
  type Handoff,
  type EditRequest,
  type Saved,
  type VersionRef,
  requestText,
  sameVersion,
} from "./continue-from";
import { copyText } from "./copy-text";

/** The open conversation's handoff and its current state. Absent: a block offers no choice. */
export const HandoffContext = createContext<{ handoff: Handoff; saved: Saved } | null>(null);
/** The message a block belongs to; set only once that reply is complete. */
export const MessageContext = createContext<string | null>(null);

/** Set, or show, whether the next edit starts from this block's plan. */
export function UseThisVersion({ code, drawn }: { code: string; drawn: boolean }) {
  const context = useContext(HandoffContext);
  const message = useContext(MessageContext);
  const [ref, setRef] = useState<VersionRef | undefined>(undefined);
  const handoff = context?.handoff;

  useEffect(() => {
    let live = true;
    setRef(undefined);
    if (handoff && message !== null)
      handoff.refOf(message, code).then(
        (r) => live && setRef(r),
        // No Web Crypto on this page: the version cannot be identified, so it is not offered.
        () => {},
      );
    return () => {
      live = false;
    };
  }, [handoff, message, code]);

  if (!context || !ref) return null;
  const { choice } = context.saved;
  const chosen = choice !== null && sameVersion(choice.ref, ref);
  return (
    <button
      type="button"
      className="arch-use"
      aria-pressed={chosen}
      disabled={!drawn}
      onClick={() => context.handoff.choose(ref)}
    >
      {chosen ? "Next edit starts here" : "Use this version"}
    </button>
  );
}

const ASK: Record<Ask, string> = {
  "nothing-chosen": "Which version should the next edit start from? Press “Use this version” on one.",
  "no-instruction": "What should change? Write it above.",
  "source-missing":
    "The chosen version’s source is no longer available here. Choose a version again, or paste its source.",
  "source-denied":
    "You no longer have access to the chosen version’s source. Choose another version, or ask its owner.",
  "source-changed": "That reply no longer holds the plan you chose. Which version should the next edit start from?",
  "moved-on": "The choice changed meanwhile. Check it and try again.",
};

/** In place of a receipt that could not be made, or whose panel did not load. */
export function NotCompared() {
  return <p className="receipt">The comparison did not run here. Whether the agreement holds is not checked.</p>;
}

/**
 * What the next edit starts from. `send` hands the request to a host that takes context and says
 * whether it did; without it, or when it says no, the request is shown to copy instead.
 */
export function NextEdit({
  send,
  initialInstruction = "",
}: {
  send: ((request: EditRequest) => Promise<boolean>) | null;
  initialInstruction?: string;
}) {
  const context = useContext(HandoffContext);
  const [instruction, setInstruction] = useState(initialInstruction);
  const choice = context?.saved.choice ?? null;
  // What the panel says, and the request to copy, belong to the choice they were made from.
  const [said, setSaid] = useState<{ choice: Choice | null; says: string; toCopy: EditRequest | null }>();
  const { says, toCopy } = said?.choice === choice ? said : { says: "", toCopy: null };
  const say = (text: string, request: EditRequest | null = null) =>
    setSaid({ choice: context?.handoff.saved.choice ?? null, says: text, toCopy: request });

  if (!context) return null;
  const { handoff } = context;

  const go = async () => {
    const got = await handoff.prepare(instruction);
    if (!got.ok) return say(ASK[got.ask]);
    const { request } = got;
    if (!send) return say("This host takes no context. Copy the request into your next message.", request);
    // Marked before it leaves, so an answer that comes straight back is recognised.
    const leaving = handoff.handOver(request);
    if (leaving === "moved-on") return say(ASK["moved-on"]);
    if (leaving === "again") return say("Already sent, no answer yet. If it was lost, copy the request.", request);
    say("Sent with the chosen version.");
    if (await send(request).catch(() => false)) return;
    handoff.notTaken(request);
    say("The host did not take the request. Copy it instead.", request);
  };

  const copy = async (what: string, text: string) => {
    const ok = await copyText(text);
    say(ok ? `${what} copied.` : "Copying is blocked here: select the text below and copy it.", toCopy);
  };

  return (
    <section className="next-edit" aria-label="Next edit">
      <p className="next-edit-from">
        {choice ? (
          <>
            The next edit starts from <strong>{choice.ref.message}</strong>
            {choice.by.kind === "person" ? ", chosen by you." : `, chosen by the rule “${choice.by.rule}”.`}{" "}
            <button type="button" onClick={() => handoff.cancel()}>
              Cancel the choice
            </button>
          </>
        ) : (
          "No version is chosen for the next edit."
        )}
      </p>
      <label>
        What should change?
        <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={2} />
      </label>
      <button type="button" onClick={go}>
        {send ? "Send this edit" : "Prepare this edit"}
      </button>
      <p className="next-edit-says" role="status">
        {says}
      </p>
      {toCopy && (
        <div className="next-edit-copy">
          <button
            type="button"
            onClick={() => {
              handoff.handOver(toCopy);
              void copy("Request", requestText(toCopy));
            }}
          >
            Copy request
          </button>
          <button type="button" onClick={() => void copy("Source", toCopy.source)}>
            Copy original source
          </button>
          <textarea readOnly aria-label="The request to copy" value={requestText(toCopy)} rows={10} />
        </div>
      )}
    </section>
  );
}

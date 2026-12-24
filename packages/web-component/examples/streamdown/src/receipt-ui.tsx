/**
 * What an answer did to the agreement, under that answer: the verdict, what became of the agreement,
 * what else changed and what is still open. Where it all comes from is folded, and the whole receipt,
 * record included, can be copied.
 */
import { useEffect, useState } from "react";
import { type Explained, OWN_CHECK, type Receipt, receiptText, writeReceipt } from "./agreement";
import { copyText } from "./copy-text";

/** One worker per answer: it ends with its receipt, so nothing is left running. */
function ask(about: Omit<Explained, "tools">, done: (r: Receipt | null) => void): () => void {
  const worker = new Worker(new URL("./agreement-worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<Receipt | null>) => {
    worker.terminate();
    done(data);
  };
  worker.onerror = () => {
    worker.terminate();
    done(null);
  };
  worker.postMessage(about);
  return () => worker.terminate();
}

/** `about` must keep its identity while it is the same answer. */
export function AgreementReceipt({ about }: { about: Omit<Explained, "tools"> }) {
  const [receipt, setReceipt] = useState<Receipt | null | undefined>(undefined);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    setReceipt(undefined);
    return ask(about, setReceipt);
  }, [about]);

  if (receipt === undefined) return <p className="receipt">Comparing with the agreement…</p>;
  if (receipt === null)
    return <p className="receipt">The comparison did not run here. Whether the agreement holds is not checked.</p>;
  const [verdict = "", ...rest] = receiptText(receipt).split("\n");
  const origin = rest.indexOf(OWN_CHECK);
  const whole = writeReceipt(receipt);
  return (
    <section className="receipt" data-next={receipt.next} aria-label="Against the agreement">
      <strong>{verdict}</strong>
      <pre className="receipt-first">{rest.slice(0, origin - 1).join("\n")}</pre>
      <details>
        <summary>What was checked, and from which plan</summary>
        <pre>{rest.slice(origin).join("\n")}</pre>
      </details>
      <button
        type="button"
        onClick={() =>
          void copyText(whole).then((ok) => setCopied(ok ? "Receipt copied." : "Copying is blocked here."))
        }
      >
        Copy receipt
      </button>{" "}
      <span role="status">{copied}</span>
    </section>
  );
}

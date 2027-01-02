/** RM9.916: the steps can run out between the proof of a moved choice and the count of its new rank. */
import { expect, it, vi } from "vitest";
import { suggestTopology } from "../src/suggest.js";

/** Stop at the charge that `advance` makes: the one that ranks a moved choice. */
const stop = vi.hoisted(() => ({ on: false, hits: 0 }));
vi.mock("../src/expr.js", async (load) => {
  const real = await load<typeof import("../src/expr.js")>();
  /** The name of the function that called `chargeSteps`. */
  const caller = (): string | null => {
    const { prepareStackTrace } = Error;
    Error.prepareStackTrace = (_, sites) => sites[2]?.getFunctionName();
    const name = new Error().stack as unknown as string | null;
    Error.prepareStackTrace = prepareStackTrace;
    return name;
  };
  return {
    ...real,
    chargeSteps: (n: number) => {
      // It counts the choices passed, here a few.
      if (stop.on && n < 5 && caller() === "advance") {
        stop.hits++;
        throw new real.StepLimitSignal({ span: undefined, file: undefined, frame: undefined });
      }
      real.chargeSteps(n);
    },
  };
});

it("keeps a choice whose proof was the last thing the steps paid for", () => {
  // The middle of the partition meets the other door's leaf: the door is proved in another place, and ranks anew.
  const source = `plan "P" {
    room id=a at (2400,0) size 2600x3800 uses living
    room id=b at (0,0) size 2400x3800 uses storage
    walls from rooms exterior 200 partition 100
    door id=front on a.right at center width 900
    wall id=cl partition thickness 100 { (1400,500) (1400,3300) }
    door id=cd on cl at 1400 width 800 swing out
    furniture table at (2500,300) size 400x1400
  }`;
  let incomplete = false;
  stop.on = true;
  const cut = suggestTopology(source, {}, () => {
    incomplete = true;
  });
  stop.on = false;
  expect(stop.hits).toBe(1);
  expect(incomplete).toBe(true);
  // Every wall left to read is longer, so a whole search would rank three other choices before this one.
  expect(cut.map((h) => h.candidates.map((c) => c.insertText))).toEqual([["door at (2400, 2950) width 900"]]);
});

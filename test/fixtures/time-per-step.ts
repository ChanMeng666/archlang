/** A quadratic pass whose inner loop can be charged or left invisible to the analysis meter. */
import { noteAnalysisSteps } from "../../src/analysis-steps.js";

type Time = (stage: string, run: () => void) => void;

export function pairScan(chargePairs: boolean) {
  let ticks = 0;
  return {
    now: () => ticks,
    measure(n: number, time: Time) {
      time("pairs", () => {
        for (let i = 0; i < n; i++) {
          noteAnalysisSteps(1);
          for (let j = 0; j < n; j++) {
            if (chargePairs) noteAnalysisSteps(1);
            ticks++;
          }
        }
      });
      // A different constant cost, a fresh tally, and a pass with no counter.
      time("linear", () => {
        noteAnalysisSteps(n);
        ticks += 100 * n;
      });
      time("uncounted", () => {
        ticks += n * n;
      });
    },
  };
}

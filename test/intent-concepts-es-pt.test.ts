/**
 * The concept table's Spanish and Portuguese names (backlog M.20a) and the `dining-room` key (M.20).
 *
 * The false friends come first. Each row names a label, the concept it must not satisfy and the
 * looser reading that would let it: a phrase read anywhere in the label, or a phrase read without the words
 * that follow it. The row fails if the guard it stands for is taken out.
 */

import { describe, expect, it } from "vitest";
import { phraseNamesLabel } from "../src/vocabulary-words.js";

const MASTER = ["quarto principal", "dormitorio principal", "habitación principal", "suíte principal"];

describe("M.20a guards: a phrase names a label only at its start", () => {
  for (const label of [
    "Quarto de banho principal",
    "Banheiro do quarto principal",
    "Banheiro da suíte principal",
    "Baño del dormitorio principal",
    "Baño dormitorio principal",
    "Baño - Dormitorio principal",
    "Baño (dormitorio principal)",
    "Vestidor de la habitación principal",
    "Quarto de arrumos principal",
  ])
    it(`"${label}" is no master bedroom`, () => expect(phraseNamesLabel(MASTER, [], label)).toBe(false));

  it("'Sala de recepción' names a sala, and 'Mostrador de recepción' a desk", () => {
    expect(phraseNamesLabel(["recepción"], [], "Sala de recepción")).toBe(false);
    expect(phraseNamesLabel(["recepción"], [], "Mostrador de recepción")).toBe(false);
  });

  it("a part set off by a slash, a plus or an ampersand starts afresh; a leading number is passed over", () => {
    for (const l of ["Espera / Recepción", "Espera+Recepción", "Bar & Recepción", "01 Recepción", "1.02 - Recepción"])
      expect(phraseNamesLabel(["recepción"], [], l), l).toBe(true);
    for (const l of ["", " ", "/", "01", "123 / 4", "接待"])
      expect(phraseNamesLabel(["recepción"], [], l), l).toBe(false);
  });
});

describe("M.20a guards: the words straight after a phrase can make it something else", () => {
  it("'Recepción de mercancías' is a goods entrance, 'Recepción del hotel' a reception", () => {
    expect(phraseNamesLabel(["recepción"], ["de"], "Recepción de mercancías")).toBe(false);
    expect(phraseNamesLabel(["recepción"], ["de"], "Recepción del hotel")).toBe(true);
    expect(phraseNamesLabel(["recepción"], ["de"], "Recepción")).toBe(true);
  });
  it("a guarded phrase does not hide the next part of the label", () => {
    expect(phraseNamesLabel(["recepción"], ["de"], "Recepción de mercancías / Recepción")).toBe(true);
  });
});

describe("M.20a: accents are folded on both sides, and whole words still bound the match", () => {
  it("'Recepcion' is 'Recepción', composed, decomposed and in capitals", () => {
    const decomposed = `Recepcio${String.fromCharCode(0x301)}n`;
    for (const l of ["Recepción", "Recepcion", "RECEPCIÓN", decomposed, "Recepción 2", "Recepción2"])
      for (const p of ["recepción", "recepcion"]) expect(phraseNamesLabel([p], [], l), `${p} / ${l}`).toBe(true);
  });
  it("a longer word is another word", () => {
    for (const l of ["Recepciones", "Recepcionista", "Subrecepción"])
      expect(phraseNamesLabel(["recepción"], [], l), l).toBe(false);
  });
});

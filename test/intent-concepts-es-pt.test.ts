/**
 * The concept table's Spanish and Portuguese names (backlog M.20a) and the `dining-room` key (M.20).
 *
 * The false friends come first. Each row names a label, the concept it must not satisfy and the
 * looser reading that would let it: a phrase read anywhere in the label, or a phrase read without the words
 * that follow it. The row fails if the guard it stands for is taken out.
 */

import { describe, expect, it } from "vitest";
import type { RoomSummary } from "../src/describe.js";
import { compile, describe as describePlan, validateIntent } from "../src/index.js";
import { CONCEPTS, SYNONYMS_VERSION, roomMatchesConcept, roomsMatchingConcept } from "../src/intent-concepts.js";
import { phraseReader } from "../src/vocabulary-words.js";

const phraseNamesLabel = (phrases: readonly string[], notNext: readonly string[], label: string): boolean =>
  phraseReader(phrases, notNext)(label);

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

/** The one room of a real plan, so its `uses` and `room_type` are what `describe()` reports. */
function drawn(label: string, clause = ""): RoomSummary {
  const src = `plan "t" {\n  units mm\n  room id=r at (0,0) size 4000x3000 label "${label}"${clause}\n}`;
  return describePlan(src).rooms[0]!;
}
const met = (label: string, clause = ""): string[] =>
  Object.keys(CONCEPTS).filter((c) => roomsMatchingConcept(c, [drawn(label, clause)]).length === 1);

describe("M.20a: the false friends, through the table", () => {
  it("'Quarto de banho principal' is a bathroom and no kind of bedroom", () => {
    const got = met("Quarto de banho principal");
    expect(got).toContain("bathroom");
    expect(got).not.toContain("bedroom");
    expect(got).not.toContain("master-bedroom");
  });

  it("a bare 'Suíte' is neither a bedroom and a bathroom nor the commercial suite", () => {
    expect(met("Suíte")).toEqual([]);
    expect(met("Suíte 2")).toEqual([]);
    expect(met("Banheiro da suíte")).not.toContain("suite");
    expect(met("Suíte principal")).toEqual(["master-bedroom"]);
  });

  it("an unaccented 'Suite' is the commercial suite, as it was before the Spanish and Portuguese names", () => {
    expect(met("Suite")).toEqual(["suite"]);
  });

  /** [label, the concept it must not satisfy]. Each room is tagged `uses storage`, so only its label can answer. */
  const FRIENDS: readonly (readonly [string, string])[] = [
    ["Banheiro da suíte principal", "master-bedroom"],
    ["Suíte master - closet", "master-bedroom"],
    ["Suíte principal - casa de banho", "master-bedroom"],
    ["Suíte master - WC", "master-bedroom"],
    ["Suíte principal – banheiro", "master-bedroom"],
    ["Suíte principal–banheiro", "master-bedroom"],
    ["Suíte principal (banheiro)", "master-bedroom"],
    ["Suíte principal 2 - quarto de banho", "master-bedroom"],
    ["Dormitorio principal - Baño", "master-bedroom"],
    ["Quarto principal de arrumos", "master-bedroom"],
    ["Recepción de mercancías", "reception"],
    ["Recepção de mercadorias", "reception"],
    ["Recepción mercancías", "reception"],
    ["Despacho de mercadorias", "private-office"],
    ["Despacho aduaneiro", "private-office"],
    ["Escritório aberto", "private-office"],
    ["Oficina", "private-office"],
    ["Oficina mecânica", "private-office"],
    ["Consulta de libros", "consulting-room"],
    ["Sala de estar", "meeting-room"],
    ["Sala de máquinas", "meeting-room"],
    ["Archivo de la sala de juntas", "meeting-room"],
    ["Local de basuras", "suite"],
    ["Unidad exterior", "unit"],
    ["Basuras del apartamento", "unit"],
  ];
  for (const [label, concept] of FRIENDS)
    it(`"${label}" does not satisfy ${concept}`, () =>
      expect(roomsMatchingConcept(concept, [drawn(label, " uses storage")])).toEqual([]));
});

/** [concept, Spanish labels, Portuguese labels] */
const NAMES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ["consulting-room", ["Consultorio", "Consulta 2"], ["Consultório", "Consultorio 1"]],
  [
    "master-bedroom",
    ["Dormitorio principal", "Recámara principal", "Habitación principal"],
    ["Quarto principal", "Dormitório principal", "Quarto de casal com casa de banho"],
  ],
  ["meeting-room", ["Sala de reuniones", "Reuniones", "Sala de juntas"], ["Sala de reuniões", "Reuniões"]],
  ["private-office", ["Despacho", "Despacho privado", "Oficina privada"], ["Escritório", "Escritório 2"]],
  ["reception", ["Recepción", "Recepción / Espera"], ["Recepção", "Receção"]],
  ["suite", ["Local comercial 3"], ["Conjunto comercial", "Sala comercial"]],
  ["unit", ["Apartamento 2", "Vivienda A"], ["Apartamento"]],
];
const strip = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "");

describe("M.20a: Spanish and Portuguese names, with and without accents", () => {
  for (const [concept, es, pt] of NAMES)
    it(concept, () => {
      // `uses storage`: neither the room's kind nor its type can answer for the label.
      for (const l of [...es, ...pt].flatMap((x) => [x, strip(x), x.toUpperCase()]))
        expect(roomsMatchingConcept(concept, [drawn(l, " uses storage")]), l).toHaveLength(1);
    });

  it("every concept with no room kind and no room type has names in `phrases`", () => {
    const labelOnly = Object.entries(CONCEPTS).filter(([, c]) => !c.roomTypes && !c.uses);
    expect(labelOnly.map(([k]) => k)).toEqual(NAMES.map(([k]) => k).filter((k) => k !== "master-bedroom"));
    for (const [k, c] of labelOnly) expect(c.phrases?.length ?? 0, k).toBeGreaterThan(0);
  });

  it("no phrase names two concepts, in `phrases` or in English `labels`, that the capacity proof keeps apart", () => {
    // `suite` and `master-bedroom` already share the English "suite".
    const shared: string[] = [];
    for (const [a, ca] of Object.entries(CONCEPTS))
      for (const p of ca.phrases ?? [])
        for (const [b, cb] of Object.entries(CONCEPTS))
          if (a !== b && roomMatchesConcept({ ...cb, roomTypes: [], uses: [] }, { ...drawn("x"), label: p }))
            shared.push(`${p}: ${a}, ${b}`);
    expect(shared).toEqual([]);
  });
});

describe("M.20: `dining-room` is `dining` by its other name", () => {
  const score = (label: string, concept: string, clause = "", id = "r") => {
    const src = `plan "t" {\n  units mm\n  room id=${id} at (0,0) size 4000x3000 label "${label}"${clause}\n}`;
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return validateIntent(src, { roomsInclude: [{ concept }] }).violations.map((v) => v.code);
  };

  it("one-word labels meet it, as they meet `dining`", () => {
    for (const l of ["Dining", "Dining Room", "Comedor", "Sala de jantar", "Kitchen / Dining"])
      for (const c of ["dining", "dining-room"]) expect(score(l, c), `${l} / ${c}`).toEqual([]);
    for (const l of ["Kitchen", "Diningroomette", "Sala"])
      expect(score(l, "dining-room"), l).toEqual(["E_INTENT_ROOM_MISSING"]);
  });

  it("a kitchen and dining room in one meets it in Spanish and Portuguese, as 'Kitchen / Dining' does", () => {
    for (const l of ["Kitchen / Dining", "Cocina-comedor", "Cozinha / sala de jantar"])
      for (const c of ["kitchen", "dining", "dining-room"]) expect(score(l, c), `${l} / ${c}`).toEqual([]);
    expect(met("Comedor")).toEqual(["dining", "dining-room"]);
  });

  it("the two entries hold the same words", () => expect(CONCEPTS["dining-room"]).toEqual(CONCEPTS.dining));

  it("a room that met it by its id alone still does", () => {
    for (const id of ["dining-room", "dining_room"])
      expect(roomsMatchingConcept("dining-room", [{ ...drawn("Salon"), id }]), id).toHaveLength(1);
    expect(roomsMatchingConcept("dining-room", [{ ...drawn("Salon"), id: "salon" }])).toEqual([]);
  });
});

describe("M.20 / M.20a: the version", () => {
  it("moved once", () => expect(SYNONYMS_VERSION).toBe(2));
});

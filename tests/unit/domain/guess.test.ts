import { describe, expect, it } from "vitest";
import { editDistance, isCorrectGuess, normalizeGuess } from "../../../src/domain/guess.js";

describe("normalizeGuess", () => {
  it("removes accents, case, punctuation and extra spaces", () => {
    expect(normalizeGuess("  Pão-de   Queijo!! ")).toBe("pao de queijo");
  });
});

describe("editDistance", () => {
  it.each([
    ["gato", "gato", 0],
    ["gato", "rato", 1],
    ["abacaxi", "abacachi", 2],
    ["abacaxi", "abacax", 1],
    ["", "abc", 3],
  ])("%s → %s = %i", (a, b, d) => {
    expect(editDistance(a, b)).toBe(d);
  });
});

describe("isCorrectGuess", () => {
  it.each([
    ["Pão de Queijo", "pao de queijo"],
    ["ABACAXI", "abacaxi"],
    ["abacaxu", "abacaxi"],
    ["abacax", "abacaxi"],
    ["girasol", "girassol"],
  ])("accepts %j for %j", (guess, word) => {
    expect(isCorrectGuess(guess, word)).toBe(true);
  });

  it.each([
    ["rato", "gato"],
    ["bola", "bolo"],
    ["abacachi", "abacaxi"],
    ["", "gato"],
    ["cachorro quente", "cachorro"],
  ])("rejects %j for %j", (guess, word) => {
    expect(isCorrectGuess(guess, word)).toBe(false);
  });
});

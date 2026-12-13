import { describe, expect, it } from "vitest";
import { normalizeGuess } from "../../../src/domain/guess.js";
import {
  CATEGORIES,
  MIXED_CATEGORY_ID,
  findCategory,
  pickWord,
} from "../../../src/domain/words.js";
import { FakeRandom } from "../../support/FakeRandom.js";

describe("word bank", () => {
  it("has the 11 planned categories", () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      "food",
      "animals",
      "places",
      "jobs",
      "home",
      "sports",
      "transport",
      "body",
      "clothes",
      "nature",
      "parties",
    ]);
  });

  it.each(CATEGORIES.map((c) => [c.id, c] as const))(
    "%s has 60–80 non-empty words without duplicates",
    (_, category) => {
      const normalized = category.words.map(normalizeGuess);

      expect(category.words.length).toBeGreaterThanOrEqual(60);
      expect(category.words.length).toBeLessThanOrEqual(80);
      expect(normalized.every((w) => w.length > 0)).toBe(true);
      expect(new Set(normalized).size).toBe(normalized.length);
    },
  );

  it("finds categories by id, including mixed", () => {
    expect(findCategory("food")?.name).toBe("Comidas");
    expect(findCategory(MIXED_CATEGORY_ID)?.name).toBe("Misturado");
    expect(findCategory("nope")).toBeUndefined();
  });
});

describe("pickWord", () => {
  it("picks from the chosen category and records it as used", () => {
    const food = findCategory("food")!;

    const pick = pickWord("food", {}, new FakeRandom([2]));

    expect(pick.word).toBe(food.words[2]);
    expect(pick.categoryId).toBe("food");
    expect(pick.used.food).toEqual([food.words[2]]);
  });

  it("never repeats a word until the category is exhausted", () => {
    const food = findCategory("food")!;
    let used: Record<string, string[]> = {};
    const seen = new Set<string>();

    for (let i = 0; i < food.words.length; i++) {
      const pick = pickWord("food", used, new FakeRandom([0]));
      seen.add(pick.word);
      used = pick.used;
    }

    expect(seen.size).toBe(food.words.length);
  });

  it("starts over when every word was used", () => {
    const food = findCategory("food")!;

    const pick = pickWord("food", { food: [...food.words] }, new FakeRandom([0]));

    expect(pick.used.food).toEqual([pick.word]);
  });

  it("mixed draws a category first and then a word from it", () => {
    const pick = pickWord(MIXED_CATEGORY_ID, {}, new FakeRandom([1, 0]));

    expect(pick.categoryId).toBe(CATEGORIES[1]!.id);
    expect(pick.word).toBe(CATEGORIES[1]!.words[0]);
  });
});

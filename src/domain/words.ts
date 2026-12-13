import { animals } from "../data/words/animals.js";
import { body } from "../data/words/body.js";
import { clothes } from "../data/words/clothes.js";
import { food } from "../data/words/food.js";
import { home } from "../data/words/home.js";
import { jobs } from "../data/words/jobs.js";
import { nature } from "../data/words/nature.js";
import { parties } from "../data/words/parties.js";
import { places } from "../data/words/places.js";
import { sports } from "../data/words/sports.js";
import { transport } from "../data/words/transport.js";
import type { RandomSource } from "./RandomSource.js";

export interface Category {
  id: string;
  name: string;
  words: readonly string[];
}

export const MIXED_CATEGORY_ID = "mixed";

export const CATEGORIES: readonly Category[] = [
  { id: "food", name: "Comidas", words: food },
  { id: "animals", name: "Animais", words: animals },
  { id: "places", name: "Lugares", words: places },
  { id: "jobs", name: "Profissões", words: jobs },
  { id: "home", name: "Objetos de casa", words: home },
  { id: "sports", name: "Esportes", words: sports },
  { id: "transport", name: "Transportes", words: transport },
  { id: "body", name: "Corpo humano", words: body },
  { id: "clothes", name: "Roupas", words: clothes },
  { id: "nature", name: "Natureza", words: nature },
  { id: "parties", name: "Festas e datas", words: parties },
];

const MIXED: Category = {
  id: MIXED_CATEGORY_ID,
  name: "Misturado",
  words: CATEGORIES.flatMap((c) => c.words),
};

export type UsedWords = Record<string, string[]>;

export interface WordPick {
  word: string;
  categoryId: string;
  used: UsedWords;
}

/**
 * Busca a categoria pelo id, incluindo a "Misturado".
 */
export function findCategory(id: string): Category | undefined {
  return id === MIXED_CATEGORY_ID ? MIXED : CATEGORIES.find((c) => c.id === id);
}

/**
 * Sorteia uma palavra ainda não usada na sala; em "Misturado", sorteia antes a categoria.
 * Quando a categoria se esgota, a lista de usadas dela recomeça.
 */
export function pickWord(categoryId: string, used: UsedWords, random: RandomSource): WordPick {
  const category =
    categoryId === MIXED_CATEGORY_ID
      ? CATEGORIES[random.int(CATEGORIES.length)]
      : findCategory(categoryId);
  if (!category) throw new Error(`Categoria inexistente: ${categoryId}`);
  const alreadyUsed = used[category.id] ?? [];
  let available = category.words.filter((w) => !alreadyUsed.includes(w));
  let history = alreadyUsed;
  if (available.length === 0) {
    available = [...category.words];
    history = [];
  }
  const word = available[random.int(available.length)] ?? category.words[0] ?? "";
  return { word, categoryId: category.id, used: { ...used, [category.id]: [...history, word] } };
}

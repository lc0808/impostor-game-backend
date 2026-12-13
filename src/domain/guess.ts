const TOLERANCE_MIN_LENGTH = 6;

/**
 * Reduz um texto à forma comparável: sem acentos, minúsculo, sem pontuação e com espaços simples.
 */
export function normalizeGuess(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Quantas inserções, remoções ou trocas de letra transformam um texto no outro.
 */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * Decide se o chute do impostor vale como acerto, tolerando um erro de digitação em palavras longas.
 */
export function isCorrectGuess(guess: string, word: string): boolean {
  const g = normalizeGuess(guess);
  const w = normalizeGuess(word);
  if (!g) return false;
  if (g === w) return true;
  return w.length >= TOLERANCE_MIN_LENGTH && editDistance(g, w) <= 1;
}

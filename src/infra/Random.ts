import { randomBytes, randomInt } from "node:crypto";

import type { RandomSource } from "../domain/RandomSource.js";

export interface Random extends RandomSource {
  bytes(size: number): Buffer;
}

/**
 * Fonte de aleatoriedade criptográfica usada em produção para sorteios e tokens.
 */
export class CryptoRandom implements Random {
  /**
   * Sorteia um inteiro entre 0 (inclusive) e o limite (exclusive).
   */
  int(maxExclusive: number): number {
    return randomInt(maxExclusive);
  }

  /**
   * Gera bytes aleatórios para tokens.
   */
  bytes(size: number): Buffer {
    return randomBytes(size);
  }
}

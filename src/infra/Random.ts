import { randomBytes, randomInt } from "node:crypto";

export interface Random {
  int(maxExclusive: number): number;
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

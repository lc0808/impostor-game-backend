import type { Random } from "../../src/infra/Random.js";

/**
 * Aleatoriedade previsível para testes: devolve os inteiros da fila em ordem, depois zero.
 */
export class FakeRandom implements Random {
  private byteSeed = 0;

  constructor(private readonly ints: number[] = []) {}

  /**
   * Devolve o próximo inteiro da fila, limitado ao máximo pedido.
   */
  int(maxExclusive: number): number {
    return (this.ints.shift() ?? 0) % maxExclusive;
  }

  /**
   * Devolve bytes distintos a cada chamada para gerar tokens diferentes.
   */
  bytes(size: number): Buffer {
    this.byteSeed += 1;
    return Buffer.alloc(size, this.byteSeed);
  }
}

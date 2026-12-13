import type { ErrorCode } from "../protocol/errors.js";

/**
 * Erro de regra de negócio com o código que será devolvido ao cliente no ack.
 */
export class DomainError extends Error {
  /**
   * Cria o erro a partir do código do protocolo.
   */
  constructor(public readonly code: ErrorCode) {
    super(code);
    this.name = "DomainError";
  }
}

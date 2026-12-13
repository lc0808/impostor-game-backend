import { ErrorCode } from "../protocol/errors.js";
import { PLAYER_NAME_MAX } from "../protocol/schemas.js";
import { DomainError } from "./DomainError.js";

const CONTROL_CHARS = /\p{Cc}/u;

/**
 * Limpa o nome digitado e garante que ele cabe nas regras de exibição da sala.
 *
 * @throws DomainError `INVALID_PAYLOAD` para nome vazio, longo demais ou com caracteres de controle
 */
export function normalizePlayerName(raw: string): string {
  if (CONTROL_CHARS.test(raw)) throw new DomainError(ErrorCode.INVALID_PAYLOAD);
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > PLAYER_NAME_MAX) {
    throw new DomainError(ErrorCode.INVALID_PAYLOAD);
  }
  return name;
}

/**
 * Indica se dois nomes seriam confundidos na sala, ignorando acentos e maiúsculas.
 */
export function namesCollide(a: string, b: string): boolean {
  return foldName(a) === foldName(b);
}

/**
 * Reduz o nome à forma usada na comparação.
 */
function foldName(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

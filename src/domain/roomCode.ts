import type { RandomSource } from "./RandomSource.js";
import { ErrorCode } from "../protocol/errors.js";
import { ROOM_CODE_LENGTH } from "../protocol/schemas.js";
import { DomainError } from "./DomainError.js";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MAX_ATTEMPTS = 10;

/**
 * Gera um código de sala fácil de ditar e que ainda não está em uso.
 *
 * @throws DomainError `INTERNAL` quando não encontra código livre após 10 tentativas
 */
export function generateRoomCode(random: RandomSource, isTaken: (code: string) => boolean): string {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = Array.from(
      { length: ROOM_CODE_LENGTH },
      () => ROOM_CODE_ALPHABET[random.int(ROOM_CODE_ALPHABET.length)],
    ).join("");
    if (!isTaken(code)) return code;
  }
  throw new DomainError(ErrorCode.INTERNAL);
}

/**
 * Coloca o código digitado pelo jogador no formato canônico.
 */
export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

import type { ZodType } from "zod";
import { DomainError } from "../domain/DomainError.js";
import type { Logger } from "../infra/logger.js";
import { ErrorCode, type Ack } from "../protocol/errors.js";
import type { RateLimiter } from "./rateLimit.js";

export interface AckContext {
  socketId: string;
  limiter: RateLimiter;
  logger: Logger;
}

/**
 * Transforma um caso de uso num listener de socket: limita, valida e responde sempre pelo ack.
 */
export function withAck<S, R>(
  ctx: AckContext,
  schema: ZodType<S>,
  handler: (data: S) => R,
): (payload: unknown, ack: unknown) => void {
  return (payload, ack) => {
    if (typeof ack !== "function") return;
    const reply = ack as (res: Ack<R>) => void;
    if (!ctx.limiter.allow(ctx.socketId)) {
      ctx.logger.warn({ socketId: ctx.socketId }, "Limite de ações excedido");
      reply({ ok: false, code: ErrorCode.RATE_LIMITED });
      return;
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      reply({ ok: false, code: ErrorCode.INVALID_PAYLOAD });
      return;
    }
    try {
      reply({ ok: true, data: handler(parsed.data) });
    } catch (error) {
      if (error instanceof DomainError) {
        reply({ ok: false, code: error.code });
        return;
      }
      ctx.logger.error({ err: error, socketId: ctx.socketId }, "Erro inesperado no evento");
      reply({ ok: false, code: ErrorCode.INTERNAL });
    }
  };
}

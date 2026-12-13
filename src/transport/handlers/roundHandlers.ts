import type { Socket } from "socket.io";
import type { RoundService } from "../../application/RoundService.js";
import type { Logger } from "../../infra/logger.js";
import { emptySchema, guessSchema, updateSettingsSchema } from "../../protocol/schemas.js";
import type { RateLimiter } from "../rateLimit.js";
import { withAck } from "../withAck.js";

interface RoundHandlerDeps {
  roundService: RoundService;
  limiter: RateLimiter;
  logger: Logger;
}

/**
 * Liga os eventos da rodada do socket aos casos de uso.
 */
export function registerRoundHandlers(socket: Socket, deps: RoundHandlerDeps): void {
  const ctx = { socketId: socket.id, limiter: deps.limiter, logger: deps.logger };
  const rounds = deps.roundService;
  const ack =
    <S>(run: (data: S) => void) =>
    (data: S) => {
      run(data);
      return null;
    };

  socket.on(
    "room:updateSettings",
    withAck(
      ctx,
      updateSettingsSchema,
      ack((p) => rounds.updateSettings(socket.id, p)),
    ),
  );
  socket.on(
    "round:start",
    withAck(
      ctx,
      emptySchema,
      ack(() => rounds.start(socket.id)),
    ),
  );
  socket.on(
    "round:end",
    withAck(
      ctx,
      emptySchema,
      ack(() => rounds.end(socket.id)),
    ),
  );
  socket.on(
    "guess:submit",
    withAck(
      ctx,
      guessSchema,
      ack((p) => rounds.submitGuess(socket.id, p)),
    ),
  );
  socket.on(
    "round:skipGuess",
    withAck(
      ctx,
      emptySchema,
      ack(() => rounds.skipGuess(socket.id)),
    ),
  );
  socket.on(
    "room:backToLobby",
    withAck(
      ctx,
      emptySchema,
      ack(() => rounds.backToLobby(socket.id)),
    ),
  );
}

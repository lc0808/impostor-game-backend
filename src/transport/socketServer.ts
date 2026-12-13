import type { RoomService } from "../application/RoomService.js";
import type { RoundService } from "../application/RoundService.js";
import { DomainError } from "../domain/DomainError.js";
import type { Logger } from "../infra/logger.js";
import { ErrorCode } from "../protocol/errors.js";
import type { HandshakeAuth } from "../protocol/events.js";
import { PROTOCOL_VERSION } from "../protocol/version.js";
import type { GameServer } from "./broadcaster.js";
import { registerRoomHandlers } from "./handlers/roomHandlers.js";
import { registerRoundHandlers } from "./handlers/roundHandlers.js";
import type { RateLimiter } from "./rateLimit.js";

export interface SocketDeps {
  io: GameServer;
  roomService: RoomService;
  roundService: RoundService;
  limiter: RateLimiter;
  logger: Logger;
}

/**
 * Cria o erro de handshake que o cliente recebe em `connect_error` com `data.code`.
 */
function handshakeError(code: ErrorCode): Error & { data: { code: ErrorCode } } {
  return Object.assign(new Error(code), { data: { code } });
}

/**
 * Liga autenticação do handshake, reconexão e handlers de eventos ao servidor Socket.IO.
 */
export function setupSocketServer(deps: SocketDeps): void {
  const { io, roomService, roundService, limiter, logger } = deps;

  io.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as Partial<HandshakeAuth>;
    if (auth.protocolVersion !== PROTOCOL_VERSION) {
      logger.warn({ reason: ErrorCode.PROTOCOL_MISMATCH }, "Handshake recusado");
      next(handshakeError(ErrorCode.PROTOCOL_MISMATCH));
      return;
    }
    if (typeof auth.sessionToken === "string" && !roomService.canResume(auth.sessionToken)) {
      logger.warn({ reason: ErrorCode.SESSION_EXPIRED }, "Handshake recusado");
      next(handshakeError(ErrorCode.SESSION_EXPIRED));
      return;
    }
    next();
  });

  io.on("connection", (socket) => {
    const auth = socket.handshake.auth as Partial<HandshakeAuth>;
    if (typeof auth.sessionToken === "string") {
      try {
        roomService.connect(socket.id, auth.sessionToken);
      } catch (error) {
        if (!(error instanceof DomainError)) logger.error({ err: error }, "Falha ao reconectar");
        socket.disconnect(true);
        return;
      }
    }

    registerRoomHandlers(socket, { roomService, limiter, logger });
    registerRoundHandlers(socket, { roundService, limiter, logger });

    socket.on("disconnect", () => {
      limiter.forget(socket.id);
      try {
        roomService.disconnect(socket.id);
      } catch (error) {
        logger.error({ err: error }, "Falha ao tratar desconexão");
      }
    });
  });
}

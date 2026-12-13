import type { Socket } from "socket.io";
import type { RoomService } from "../../application/RoomService.js";
import type { Logger } from "../../infra/logger.js";
import {
  createRoomSchema,
  emptySchema,
  joinRoomSchema,
  kickPlayerSchema,
} from "../../protocol/schemas.js";
import type { RateLimiter } from "../rateLimit.js";
import { withAck } from "../withAck.js";

interface RoomHandlerDeps {
  roomService: RoomService;
  limiter: RateLimiter;
  logger: Logger;
}

/**
 * Liga os eventos de sala do socket aos casos de uso.
 */
export function registerRoomHandlers(socket: Socket, deps: RoomHandlerDeps): void {
  const ctx = { socketId: socket.id, limiter: deps.limiter, logger: deps.logger };
  const { roomService } = deps;

  socket.on(
    "room:create",
    withAck(ctx, createRoomSchema, (p) => roomService.create(socket.id, p)),
  );
  socket.on(
    "room:join",
    withAck(ctx, joinRoomSchema, (p) => roomService.join(socket.id, p)),
  );
  socket.on(
    "room:leave",
    withAck(ctx, emptySchema, () => {
      roomService.leave(socket.id);
      return null;
    }),
  );
  socket.on(
    "room:kick",
    withAck(ctx, kickPlayerSchema, (p) => {
      roomService.kick(socket.id, p);
      return null;
    }),
  );
}

import type { Room } from "../domain/room.js";
import type { Logger } from "../infra/logger.js";
import type { RoomStore } from "../infra/RoomStore.js";
import type { RoomNotifier } from "./RoomService.js";
import type { RoomTimers } from "./RoomTimers.js";
import type { SessionService } from "./SessionService.js";

/**
 * Ponto único de gravação das salas: versiona, grava e publica cada mudança, e apaga salas.
 */
export class RoomCommitter {
  /**
   * Recebe onde guardar, como avisar os clientes e o que limpar na destruição.
   */
  constructor(
    private readonly store: RoomStore,
    private readonly notifier: RoomNotifier,
    private readonly timers: RoomTimers,
    private readonly sessions: SessionService,
    private readonly logger: Logger,
  ) {}

  /**
   * Versiona, grava e publica a nova versão da sala.
   */
  commit(room: Room): Room {
    const next = { ...room, stateVersion: room.stateVersion + 1 };
    this.store.save(next);
    this.notifier.publish(next);
    return next;
  }

  /**
   * Apaga a sala, seus timers e todos os tokens.
   */
  destroy(roomCode: string, reason: string): void {
    this.timers.cancelAll(roomCode);
    this.sessions.revokeRoom(roomCode);
    this.store.delete(roomCode);
    this.notifier.roomDestroyed(roomCode);
    this.logger.info({ roomCode, reason }, "Sala destruída");
  }
}

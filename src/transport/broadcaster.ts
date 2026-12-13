import type { Server } from "socket.io";
import type { RoomNotifier } from "../application/RoomService.js";
import type { SessionService } from "../application/SessionService.js";
import { activeMembers, type Room } from "../domain/room.js";
import { toRoomView } from "../domain/views.js";
import type { Clock } from "../infra/Clock.js";
import type { ClientToServerEvents, ServerToClientEvents } from "../protocol/events.js";

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;

/**
 * Entrega as mudanças de sala aos clientes, com uma view personalizada por jogador.
 */
export class Broadcaster implements RoomNotifier {
  /**
   * Recebe o servidor Socket.IO e de onde tirar o socket ativo de cada jogador.
   */
  constructor(
    private readonly io: GameServer,
    private readonly sessions: SessionService,
    private readonly clock: Clock,
  ) {}

  /**
   * Envia a cada jogador conectado o snapshot que ele pode ver.
   */
  publish(room: Room): void {
    const now = this.clock.now();
    for (const player of activeMembers(room)) {
      const socketId = this.sessions.socketForPlayer(player.id);
      if (!socketId) continue;
      this.io.sockets.sockets
        .get(socketId)
        ?.emit("room:snapshot", toRoomView(room, player.id, now));
    }
  }

  /**
   * Avisa a aba antiga que outra assumiu a sessão e a desconecta.
   */
  sessionReplaced(socketId: string): void {
    const socket = this.io.sockets.sockets.get(socketId);
    socket?.emit("session:replaced");
    socket?.disconnect(true);
  }

  /**
   * Coloca o socket no canal da sala.
   */
  attach(socketId: string, roomCode: string): void {
    void this.io.sockets.sockets.get(socketId)?.join(roomCode);
  }

  /**
   * Tira o socket do canal da sala.
   */
  detach(socketId: string, roomCode: string): void {
    void this.io.sockets.sockets.get(socketId)?.leave(roomCode);
  }

  /**
   * Esvazia o canal de uma sala apagada.
   */
  roomDestroyed(roomCode: string): void {
    this.io.in(roomCode).socketsLeave(roomCode);
  }
}

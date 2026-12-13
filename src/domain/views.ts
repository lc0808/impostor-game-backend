import type { RoomView } from "../protocol/views.js";
import { activeMembers, type Room } from "./room.js";

/**
 * Monta o que um jogador específico pode ver da sala, sem campos internos nem segredos.
 */
export function toRoomView(room: Room, viewerId: string, now: number): RoomView {
  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    meId: viewerId,
    stateVersion: room.stateVersion,
    serverNow: now,
    settings: room.settings,
    players: activeMembers(room).map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connection: p.connection,
      status: p.status,
    })),
  };
}

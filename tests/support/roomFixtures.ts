import { addPlayer, createRoom, type Room } from "../../src/domain/room.js";

export const HOST_ID = "00000000-0000-4000-8000-000000000001";
export const BIA_ID = "00000000-0000-4000-8000-000000000002";
export const CAIO_ID = "00000000-0000-4000-8000-000000000003";

/**
 * Monta uma sala no lobby com host e dois jogadores que entraram em sequência.
 */
export function lobbyWithThree(): Room {
  let room = createRoom("ABCDE", { id: HOST_ID, name: "Ana" }, 1000);
  room = addPlayer(room, { id: BIA_ID, name: "Bia" }, 2000, 15);
  return addPlayer(room, { id: CAIO_ID, name: "Caio" }, 3000, 15);
}

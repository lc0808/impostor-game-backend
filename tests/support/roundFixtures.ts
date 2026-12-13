import { markDisconnected, type Room } from "../../src/domain/room.js";
import { endRound, startRound, updateSettings } from "../../src/domain/round.js";
import { FakeRandom } from "./FakeRandom.js";
import { BIA_ID, CAIO_ID, HOST_ID, lobbyWithThree } from "./roomFixtures.js";

export const DUDA_ID = "00000000-0000-4000-8000-000000000004";

/**
 * Inicia uma rodada de "Comidas" com Bia como impostora e a palavra de índice 0 ("Arroz").
 */
export function playingWithBiaImpostor(): Room {
  const room = updateSettings(lobbyWithThree(), HOST_ID, { categoryId: "food" });
  return startRound(room, HOST_ID, new FakeRandom([1, 0]));
}

/**
 * Mesma rodada, já no chute final.
 */
export function lastGuessWithBiaImpostor(): Room {
  return endRound(playingWithBiaImpostor(), HOST_ID, 20_000);
}

/**
 * Sala com Caio offline no momento do início.
 */
export function lobbyWithCaioOffline(): Room {
  return markDisconnected(lobbyWithThree(), CAIO_ID, 5_000);
}

export { BIA_ID, CAIO_ID, HOST_ID };

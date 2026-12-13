import { describe, expect, it } from "vitest";
import { markDisconnected, removePlayer } from "../../../src/domain/room.js";
import { toRoomView } from "../../../src/domain/views.js";
import { BIA_ID, CAIO_ID, HOST_ID, lobbyWithThree } from "../../support/roomFixtures.js";

describe("toRoomView", () => {
  it("builds the view for the given viewer", () => {
    const room = markDisconnected(lobbyWithThree(), CAIO_ID, 4000);

    const view = toRoomView(room, BIA_ID, 9000);

    expect(view).toEqual({
      code: "ABCDE",
      phase: "LOBBY",
      hostId: HOST_ID,
      meId: BIA_ID,
      stateVersion: room.stateVersion,
      serverNow: 9000,
      settings: room.settings,
      round: null,
      scores: {},
      categories: expect.any(Array) as unknown,
      players: [
        { id: HOST_ID, name: "Ana", isHost: true, connection: "connected", status: "active" },
        { id: BIA_ID, name: "Bia", isHost: false, connection: "connected", status: "active" },
        { id: CAIO_ID, name: "Caio", isHost: false, connection: "disconnected", status: "active" },
      ],
    });
  });

  it("hides players pending removal", () => {
    const room = removePlayer({ ...lobbyWithThree(), phase: "PLAYING" }, CAIO_ID);

    expect(toRoomView(room, HOST_ID, 0).players.map((p) => p.id)).toEqual([HOST_ID, BIA_ID]);
  });

  it("never exposes internal fields", () => {
    const json = JSON.stringify(toRoomView(lobbyWithThree(), HOST_ID, 0));

    expect(json).not.toMatch(/joinedAt|disconnectedAt|pendingRemoval|socket|token/i);
  });
});

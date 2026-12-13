import { describe, expect, it } from "vitest";
import {
  addPlayer,
  createRoom,
  hasActiveMembers,
  kickPlayer,
  markConnected,
  markDisconnected,
  removePlayer,
  transferHost,
  type Room,
} from "../../../src/domain/room.js";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { BIA_ID, CAIO_ID, HOST_ID, lobbyWithThree } from "../../support/roomFixtures.js";

const withCode = (code: string) => expect.objectContaining({ code }) as Error;

describe("createRoom", () => {
  it("creates a lobby where the creator is the connected host", () => {
    const room = createRoom("ABCDE", { id: HOST_ID, name: "Ana" }, 1000);

    expect(room.phase).toBe("LOBBY");
    expect(room.hostId).toBe(HOST_ID);
    expect(room.stateVersion).toBe(1);
    expect(room.players).toEqual([
      expect.objectContaining({
        id: HOST_ID,
        name: "Ana",
        connection: "connected",
        joinedAt: 1000,
      }),
    ]);
    expect(room.settings).toEqual({ impostorCount: 1, categoryId: "mixed", lastGuessSeconds: 60 });
  });
});

describe("addPlayer", () => {
  it("appends the player as connected", () => {
    const room = lobbyWithThree();

    expect(room.players.map((p) => p.id)).toEqual([HOST_ID, BIA_ID, CAIO_ID]);
  });

  it("rejects a name already used, ignoring accents and case", () => {
    expect(() => addPlayer(lobbyWithThree(), { id: "x", name: "BÍA" }, 4000, 15)).toThrowError(
      withCode(ErrorCode.NAME_TAKEN),
    );
  });

  it("counts offline players for name collisions", () => {
    const room = markDisconnected(lobbyWithThree(), BIA_ID, 4000);

    expect(() => addPlayer(room, { id: "x", name: "bia" }, 5000, 15)).toThrowError(
      withCode(ErrorCode.NAME_TAKEN),
    );
  });

  it("rejects when the room is full", () => {
    expect(() => addPlayer(lobbyWithThree(), { id: "x", name: "Duda" }, 4000, 3)).toThrowError(
      withCode(ErrorCode.ROOM_FULL),
    );
  });

  it("rejects outside the lobby", () => {
    const room: Room = { ...lobbyWithThree(), phase: "PLAYING" };

    expect(() => addPlayer(room, { id: "x", name: "Duda" }, 4000, 15)).toThrowError(
      withCode(ErrorCode.ROUND_IN_PROGRESS),
    );
  });
});

describe("connection state", () => {
  it("marks a player offline with the timestamp and back online", () => {
    const offline = markDisconnected(lobbyWithThree(), BIA_ID, 4000);
    const bia = offline.players[1];

    expect(bia).toMatchObject({ connection: "disconnected", disconnectedAt: 4000 });
    expect(markConnected(offline, BIA_ID).players[1]).toMatchObject({
      connection: "connected",
      disconnectedAt: null,
    });
  });
});

describe("transferHost", () => {
  it("hands the host to the connected player who joined first", () => {
    let room = markDisconnected(lobbyWithThree(), HOST_ID, 4000);
    room = markDisconnected(room, BIA_ID, 4000);

    expect(transferHost(room).hostId).toBe(CAIO_ID);
  });

  it("keeps the host when nobody else is connected", () => {
    let room = markDisconnected(lobbyWithThree(), BIA_ID, 4000);
    room = markDisconnected(room, CAIO_ID, 4000);

    expect(transferHost(room).hostId).toBe(HOST_ID);
  });
});

describe("removePlayer", () => {
  it("removes immediately in the lobby", () => {
    expect(removePlayer(lobbyWithThree(), BIA_ID).players.map((p) => p.id)).toEqual([
      HOST_ID,
      CAIO_ID,
    ]);
  });

  it("transfers the host when the host leaves", () => {
    expect(removePlayer(lobbyWithThree(), HOST_ID).hostId).toBe(BIA_ID);
  });

  it("keeps the player as pending removal during a round", () => {
    const room = removePlayer({ ...lobbyWithThree(), phase: "PLAYING" }, BIA_ID);

    expect(room.players[1]).toMatchObject({ pendingRemoval: true, connection: "disconnected" });
  });

  it("leaves no active members when the last one leaves", () => {
    let room = createRoom("ABCDE", { id: HOST_ID, name: "Ana" }, 1000);
    room = removePlayer(room, HOST_ID);

    expect(hasActiveMembers(room)).toBe(false);
  });
});

describe("kickPlayer", () => {
  const offlineBia = () => markDisconnected(lobbyWithThree(), BIA_ID, 4000);

  it("removes an offline player when asked by the host", () => {
    expect(kickPlayer(offlineBia(), HOST_ID, BIA_ID).players).toHaveLength(2);
  });

  it.each([
    ["NOT_HOST", CAIO_ID, BIA_ID],
    ["CANNOT_KICK_SELF", HOST_ID, HOST_ID],
    ["PLAYER_NOT_FOUND", HOST_ID, "00000000-0000-4000-8000-000000000099"],
    ["PLAYER_ONLINE", HOST_ID, CAIO_ID],
  ])("rejects with %s", (code, requester, target) => {
    expect(() => kickPlayer(offlineBia(), requester, target)).toThrowError(withCode(code));
  });
});

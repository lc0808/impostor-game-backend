import { describe, expect, it } from "vitest";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { createHarness } from "../../support/serviceHarness.js";

const withCode = (code: string) => expect.objectContaining({ code }) as Error;
const HOUR = 3_600_000;

/**
 * Cria uma sala com Ana (host), Bia e Caio, cada um no seu socket.
 */
function roomWithThree(h = createHarness()) {
  const ana = h.service.create("s-ana", { playerName: "Ana" });
  const bia = h.service.join("s-bia", { roomCode: ana.roomCode, playerName: "Bia" });
  const caio = h.service.join("s-caio", { roomCode: ana.roomCode, playerName: "Caio" });
  return { ...h, ana, bia, caio, code: ana.roomCode };
}

describe("RoomService.create", () => {
  it("creates the room, issues a token and attaches the socket", () => {
    const h = createHarness();

    const res = h.service.create("s1", { playerName: "  Ana " });

    expect(res.snapshot).toMatchObject({
      phase: "LOBBY",
      hostId: res.playerId,
      meId: res.playerId,
    });
    expect(res.snapshot.players[0]?.name).toBe("Ana");
    expect(h.sessions.resolve(res.sessionToken)).toEqual({
      roomCode: res.roomCode,
      playerId: res.playerId,
    });
    expect(h.notifier.attached).toEqual([["s1", res.roomCode]]);
    expect(JSON.stringify(res.snapshot)).not.toContain(res.sessionToken);
  });

  it("rejects a socket already in a room", () => {
    const h = createHarness();
    h.service.create("s1", { playerName: "Ana" });

    expect(() => h.service.create("s1", { playerName: "Ana" })).toThrowError(
      withCode(ErrorCode.ALREADY_IN_ROOM),
    );
  });

  it("rejects when the server reached the room limit", () => {
    const h = createHarness({ maxRooms: 1 });
    h.service.create("s1", { playerName: "Ana" });

    expect(() => h.service.create("s2", { playerName: "Bia" })).toThrowError(
      withCode(ErrorCode.SERVER_FULL),
    );
  });

  it("rejects an invalid name", () => {
    expect(() => createHarness().service.create("s1", { playerName: " " })).toThrowError(
      withCode(ErrorCode.INVALID_PAYLOAD),
    );
  });
});

describe("RoomService.join", () => {
  it("joins with a lowercase code and publishes a newer version", () => {
    const h = createHarness();
    const ana = h.service.create("s-ana", { playerName: "Ana" });

    const bia = h.service.join("s-bia", {
      roomCode: ana.roomCode.toLowerCase(),
      playerName: "Bia",
    });

    expect(bia.snapshot.players.map((p) => p.name)).toEqual(["Ana", "Bia"]);
    expect(bia.snapshot.stateVersion).toBeGreaterThan(ana.snapshot.stateVersion);
    expect(h.notifier.published.at(-1)?.players).toHaveLength(2);
  });

  it("rejects an unknown room", () => {
    expect(() =>
      createHarness().service.join("s1", { roomCode: "ZZZZZ", playerName: "Ana" }),
    ).toThrowError(withCode(ErrorCode.ROOM_NOT_FOUND));
  });

  it("rejects a socket already in a room", () => {
    const { service, code } = roomWithThree();

    expect(() => service.join("s-bia", { roomCode: code, playerName: "Outra" })).toThrowError(
      withCode(ErrorCode.ALREADY_IN_ROOM),
    );
  });
});

describe("RoomService.leave", () => {
  it("removes the player, revokes the token and transfers the host", () => {
    const h = roomWithThree();

    h.service.leave("s-ana");

    const room = h.store.get(h.code)!;
    expect(room.hostId).toBe(h.bia.playerId);
    expect(h.sessions.resolve(h.ana.sessionToken)).toBeNull();
    expect(h.notifier.detached).toContainEqual(["s-ana", h.code]);
  });

  it("destroys the room when the last player leaves", () => {
    const h = createHarness();
    const ana = h.service.create("s1", { playerName: "Ana" });

    h.service.leave("s1");

    expect(h.store.has(ana.roomCode)).toBe(false);
    expect(h.notifier.destroyed).toEqual([ana.roomCode]);
  });

  it("rejects a socket outside any room", () => {
    expect(() => createHarness().service.leave("s1")).toThrowError(withCode(ErrorCode.NOT_IN_ROOM));
  });
});

describe("RoomService.kick", () => {
  it("lets the host remove an offline player and revokes the token", () => {
    const h = roomWithThree();
    h.service.disconnect("s-bia");

    h.service.kick("s-ana", { playerId: h.bia.playerId });

    expect(h.store.get(h.code)!.players.map((p) => p.name)).toEqual(["Ana", "Caio"]);
    expect(h.sessions.resolve(h.bia.sessionToken)).toBeNull();
  });

  it("rejects kicking an online player", () => {
    const h = roomWithThree();

    expect(() => h.service.kick("s-ana", { playerId: h.bia.playerId })).toThrowError(
      withCode(ErrorCode.PLAYER_ONLINE),
    );
  });
});

describe("RoomService.connect / disconnect", () => {
  it("marks offline on disconnect and back online on reconnect with the same player", () => {
    const h = roomWithThree();

    h.service.disconnect("s-bia");
    expect(h.store.get(h.code)!.players[1]?.connection).toBe("disconnected");

    const ref = h.service.connect("s-bia-2", h.bia.sessionToken);

    expect(ref).toEqual({ roomCode: h.code, playerId: h.bia.playerId });
    expect(h.store.get(h.code)!.players[1]?.connection).toBe("connected");
  });

  it("keeps an offline player for hours while the room is alive", () => {
    const h = roomWithThree();
    h.service.disconnect("s-bia");

    h.clock.advance(5 * HOUR);

    expect(h.service.connect("s-bia-2", h.bia.sessionToken).playerId).toBe(h.bia.playerId);
  });

  it("replaces the previous socket when the same token connects again", () => {
    const h = roomWithThree();

    h.service.connect("s-bia-2", h.bia.sessionToken);

    expect(h.notifier.replaced).toEqual(["s-bia"]);
    h.service.disconnect("s-bia");
    expect(h.store.get(h.code)!.players[1]?.connection).toBe("connected");
  });

  it("rejects an unknown token", () => {
    expect(() => createHarness().service.connect("s1", "nope")).toThrowError(
      withCode(ErrorCode.SESSION_EXPIRED),
    );
  });

  it("transfers the host after the host stays offline for the transfer delay", () => {
    const h = roomWithThree();
    h.service.disconnect("s-ana");

    h.clock.advance(59_999);
    expect(h.store.get(h.code)!.hostId).toBe(h.ana.playerId);
    h.clock.advance(1);
    expect(h.store.get(h.code)!.hostId).toBe(h.bia.playerId);
  });

  it("keeps the host when it comes back before the delay", () => {
    const h = roomWithThree();
    h.service.disconnect("s-ana");
    h.clock.advance(59_999);

    h.service.connect("s-ana-2", h.ana.sessionToken);
    h.clock.advance(HOUR);

    expect(h.store.get(h.code)!.hostId).toBe(h.ana.playerId);
  });

  it("destroys the room after it stays without connected players for the TTL", () => {
    const h = roomWithThree();
    ["s-ana", "s-bia", "s-caio"].forEach((s) => h.service.disconnect(s));

    h.clock.advance(599_999);
    expect(h.store.has(h.code)).toBe(true);
    h.clock.advance(1);

    expect(h.store.has(h.code)).toBe(false);
    expect(() => h.service.connect("x", h.bia.sessionToken)).toThrowError(
      withCode(ErrorCode.SESSION_EXPIRED),
    );
  });

  it("cancels the room destruction when someone reconnects", () => {
    const h = roomWithThree();
    ["s-ana", "s-bia", "s-caio"].forEach((s) => h.service.disconnect(s));
    h.clock.advance(500_000);

    h.service.connect("x", h.caio.sessionToken);
    h.clock.advance(HOUR);

    expect(h.store.has(h.code)).toBe(true);
  });

  it("always increases the state version", () => {
    const h = roomWithThree();
    h.service.disconnect("s-bia");
    h.service.connect("s-bia-2", h.bia.sessionToken);

    const versions = h.notifier.published.map((r) => r.stateVersion);

    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(new Set(versions).size).toBe(versions.length);
  });
});

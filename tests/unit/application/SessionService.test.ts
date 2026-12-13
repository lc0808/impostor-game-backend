import { describe, expect, it } from "vitest";
import { SessionService } from "../../../src/application/SessionService.js";
import { FakeRandom } from "../../support/FakeRandom.js";

const setup = () => new SessionService(new FakeRandom());

describe("SessionService", () => {
  it("issues a 43 character base64url token that resolves to the player", () => {
    const sessions = setup();

    const token = sessions.issue("ABCDE", "p1");

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessions.resolve(token)).toEqual({ roomCode: "ABCDE", playerId: "p1" });
  });

  it("issues different tokens for different players", () => {
    const sessions = setup();

    expect(sessions.issue("ABCDE", "p1")).not.toBe(sessions.issue("ABCDE", "p2"));
  });

  it("returns null for unknown tokens", () => {
    expect(setup().resolve("nope")).toBeNull();
  });

  it("revokes the token of a player", () => {
    const sessions = setup();
    const token = sessions.issue("ABCDE", "p1");

    sessions.revokePlayer("p1");

    expect(sessions.resolve(token)).toBeNull();
  });

  it("revokes every token of a room", () => {
    const sessions = setup();
    const a = sessions.issue("ABCDE", "p1");
    const b = sessions.issue("ABCDE", "p2");
    const other = sessions.issue("ZZZZZ", "p3");

    sessions.revokeRoom("ABCDE");

    expect([sessions.resolve(a), sessions.resolve(b)]).toEqual([null, null]);
    expect(sessions.resolve(other)).not.toBeNull();
  });

  it("binds a socket and returns the socket it replaced", () => {
    const sessions = setup();
    sessions.issue("ABCDE", "p1");

    expect(sessions.bindSocket("p1", "s1")).toBeNull();
    expect(sessions.bindSocket("p1", "s2")).toBe("s1");
    expect(sessions.playerForSocket("s2")).toEqual({ roomCode: "ABCDE", playerId: "p1" });
    expect(sessions.playerForSocket("s1")).toBeNull();
  });

  it("unbinds only the active socket of the player", () => {
    const sessions = setup();
    sessions.issue("ABCDE", "p1");
    sessions.bindSocket("p1", "s1");
    sessions.bindSocket("p1", "s2");

    expect(sessions.unbindSocket("s1")).toBeNull();
    expect(sessions.unbindSocket("s2")).toEqual({ roomCode: "ABCDE", playerId: "p1" });
  });
});

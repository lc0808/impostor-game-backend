import { describe, expect, it } from "vitest";
import { ROOM_CODE_ALPHABET, generateRoomCode } from "../../../src/domain/roomCode.js";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { FakeRandom } from "../../support/FakeRandom.js";

describe("generateRoomCode", () => {
  it("builds a 5 character code from the unambiguous alphabet", () => {
    const code = generateRoomCode(new FakeRandom([0, 1, 2, 3, 4]), () => false);

    expect(code).toBe("ABCDE");
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01IOL]/);
  });

  it("retries when the code is already taken", () => {
    const random = new FakeRandom([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);

    const code = generateRoomCode(random, (candidate) => candidate === "AAAAA");

    expect(code).toBe("BBBBB");
  });

  it("gives up with INTERNAL after 10 collisions", () => {
    expect(() => generateRoomCode(new FakeRandom(), () => true)).toThrowError(
      expect.objectContaining({ code: ErrorCode.INTERNAL }) as Error,
    );
  });
});

describe("normalizeRoomCode", () => {
  it("uppercases and strips whitespace", async () => {
    const { normalizeRoomCode } = await import("../../../src/domain/roomCode.js");
    expect(normalizeRoomCode(" ab cd2 ")).toBe("ABCD2");
  });
});

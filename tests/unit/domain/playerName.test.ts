import { describe, expect, it } from "vitest";
import { namesCollide, normalizePlayerName } from "../../../src/domain/playerName.js";
import { DomainError } from "../../../src/domain/DomainError.js";
import { ErrorCode } from "../../../src/protocol/errors.js";

describe("normalizePlayerName", () => {
  it("trims surrounding whitespace and collapses inner spaces", () => {
    expect(normalizePlayerName("  Ana   Clara ")).toBe("Ana Clara");
  });

  it.each([[""], ["    "], ["a".repeat(21)], ["Ana\u0007"]])("rejects invalid name %j", (raw) => {
    expect(() => normalizePlayerName(raw)).toThrowError(
      expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }) as DomainError,
    );
  });

  it("accepts exactly 20 characters", () => {
    expect(normalizePlayerName("a".repeat(20))).toHaveLength(20);
  });
});

describe("namesCollide", () => {
  it("ignores case and accents", () => {
    expect(namesCollide("João", "joao")).toBe(true);
  });

  it("returns false for different names", () => {
    expect(namesCollide("Ana", "Bia")).toBe(false);
  });
});

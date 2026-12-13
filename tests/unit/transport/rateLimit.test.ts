import { describe, expect, it } from "vitest";
import { RateLimiter } from "../../../src/transport/rateLimit.js";
import { FakeClock } from "../../support/FakeClock.js";

describe("RateLimiter", () => {
  it("allows up to the capacity and then blocks", () => {
    const limiter = new RateLimiter(new FakeClock(), { capacity: 3, refillMs: 1000 });

    const results = Array.from({ length: 4 }, () => limiter.allow("s1"));

    expect(results).toEqual([true, true, true, false]);
  });

  it("refills proportionally to the elapsed time", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(clock, { capacity: 2, refillMs: 1000 });
    limiter.allow("s1");
    limiter.allow("s1");

    clock.advance(500);

    expect(limiter.allow("s1")).toBe(true);
    expect(limiter.allow("s1")).toBe(false);
  });

  it("tracks each key separately and forgets on request", () => {
    const limiter = new RateLimiter(new FakeClock(), { capacity: 1, refillMs: 1000 });
    limiter.allow("s1");

    expect(limiter.allow("s2")).toBe(true);
    limiter.forget("s1");
    expect(limiter.allow("s1")).toBe(true);
  });
});

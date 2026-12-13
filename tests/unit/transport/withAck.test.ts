import { pino } from "pino";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DomainError } from "../../../src/domain/DomainError.js";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { RateLimiter } from "../../../src/transport/rateLimit.js";
import { withAck } from "../../../src/transport/withAck.js";
import { FakeClock } from "../../support/FakeClock.js";

const schema = z.object({ n: z.number() });

/**
 * Monta o contexto do wrapper com limite configurável.
 */
function ctx(capacity = 10) {
  return {
    socketId: "s1",
    limiter: new RateLimiter(new FakeClock(), { capacity, refillMs: 1000 }),
    logger: pino({ level: "silent" }),
  };
}

describe("withAck", () => {
  it("validates the payload and acks the handler result", () => {
    const ack = vi.fn();

    withAck(ctx(), schema, (data) => data.n * 2)({ n: 21 }, ack);

    expect(ack).toHaveBeenCalledWith({ ok: true, data: 42 });
  });

  it("acks INVALID_PAYLOAD without calling the handler", () => {
    const ack = vi.fn();
    const handler = vi.fn();

    withAck(ctx(), schema, handler)({ n: "x" }, ack);

    expect(handler).not.toHaveBeenCalled();
    expect(ack).toHaveBeenCalledWith({ ok: false, code: ErrorCode.INVALID_PAYLOAD });
  });

  it("acks the domain error code", () => {
    const ack = vi.fn();

    withAck(ctx(), schema, () => {
      throw new DomainError(ErrorCode.ROOM_FULL);
    })({ n: 1 }, ack);

    expect(ack).toHaveBeenCalledWith({ ok: false, code: ErrorCode.ROOM_FULL });
  });

  it("acks INTERNAL and logs unexpected errors", () => {
    const ack = vi.fn();
    const c = ctx();
    const error = vi.spyOn(c.logger, "error");

    withAck(c, schema, () => {
      throw new Error("boom");
    })({ n: 1 }, ack);

    expect(ack).toHaveBeenCalledWith({ ok: false, code: ErrorCode.INTERNAL });
    expect(error).toHaveBeenCalledOnce();
  });

  it("acks RATE_LIMITED when the socket exceeds the limit", () => {
    const ack = vi.fn();
    const listener = withAck(ctx(1), schema, () => "ok");

    listener({ n: 1 }, ack);
    listener({ n: 1 }, ack);

    expect(ack).toHaveBeenLastCalledWith({ ok: false, code: ErrorCode.RATE_LIMITED });
  });

  it("ignores calls without an ack callback", () => {
    const handler = vi.fn();

    expect(() => withAck(ctx(), schema, handler)({ n: 1 }, undefined)).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });
});

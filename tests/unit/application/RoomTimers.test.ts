import { describe, expect, it, vi } from "vitest";
import { RoomTimers } from "../../../src/application/RoomTimers.js";
import { FakeClock } from "../../support/FakeClock.js";

describe("RoomTimers", () => {
  it("runs the callback after the delay", () => {
    const clock = new FakeClock();
    const timers = new RoomTimers(clock);
    const fn = vi.fn();

    timers.schedule("ABCDE", "host", 1000, fn);
    clock.advance(999);
    expect(fn).not.toHaveBeenCalled();
    clock.advance(1);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("replaces a timer scheduled with the same key", () => {
    const clock = new FakeClock();
    const timers = new RoomTimers(clock);
    const first = vi.fn();
    const second = vi.fn();

    timers.schedule("ABCDE", "host", 1000, first);
    timers.schedule("ABCDE", "host", 2000, second);
    clock.advance(5000);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it("cancels one key or every timer of a room", () => {
    const clock = new FakeClock();
    const timers = new RoomTimers(clock);
    const fns = [vi.fn(), vi.fn(), vi.fn()];

    timers.schedule("ABCDE", "a", 10, fns[0]!);
    timers.schedule("ABCDE", "b", 10, fns[1]!);
    timers.schedule("ZZZZZ", "a", 10, fns[2]!);
    timers.cancel("ABCDE", "a");
    timers.cancelAll("ABCDE");
    clock.advance(100);

    expect(fns.map((f) => f.mock.calls.length)).toEqual([0, 0, 1]);
  });

  it("reports whether a key is pending", () => {
    const clock = new FakeClock();
    const timers = new RoomTimers(clock);

    timers.schedule("ABCDE", "host", 10, () => undefined);
    expect(timers.has("ABCDE", "host")).toBe(true);
    clock.advance(10);
    expect(timers.has("ABCDE", "host")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { createHarness } from "../../support/serviceHarness.js";

const withCode = (code: string) => expect.objectContaining({ code }) as Error;

/**
 * Sala com Ana (host), Bia e Caio em "Comidas"; o sorteio torna Bia impostora e "Arroz" a palavra.
 */
function readyRoom() {
  const h = createHarness({}, [1, 0]);
  const ana = h.service.create("s-ana", { playerName: "Ana" });
  const bia = h.service.join("s-bia", { roomCode: ana.roomCode, playerName: "Bia" });
  const caio = h.service.join("s-caio", { roomCode: ana.roomCode, playerName: "Caio" });
  h.rounds.updateSettings("s-ana", { categoryId: "food", lastGuessSeconds: 30 });
  const room = () => h.store.get(ana.roomCode)!;
  return { ...h, ana, bia, caio, room };
}

describe("RoundService", () => {
  it("updates settings and starts the round with the drawn impostor", () => {
    const h = readyRoom();

    h.rounds.start("s-ana");

    expect(h.room().phase).toBe("PLAYING");
    expect(h.room().round?.impostorIds).toEqual([h.bia.playerId]);
    expect(h.room().round?.word).toBe("Arroz");
  });

  it("keeps settings that were not sent", () => {
    const h = readyRoom();

    h.rounds.updateSettings("s-ana", { impostorCount: undefined, lastGuessSeconds: 90 });

    expect(h.room().settings).toEqual({
      impostorCount: 1,
      categoryId: "food",
      lastGuessSeconds: 90,
    });
  });

  it("rejects actions from outside a room", () => {
    const h = createHarness();

    expect(() => h.rounds.start("ghost")).toThrowError(withCode(ErrorCode.NOT_IN_ROOM));
  });

  it("finishes the last guess when the deadline passes", () => {
    const h = readyRoom();
    h.rounds.start("s-ana");
    h.rounds.end("s-ana");

    h.clock.advance(29_999);
    expect(h.room().phase).toBe("LAST_GUESS");
    h.clock.advance(1);

    expect(h.room().phase).toBe("RESULT");
    expect(h.room().round?.winner).toBe("crew");
  });

  it("finishes right away when every impostor guessed", () => {
    const h = readyRoom();
    h.rounds.start("s-ana");
    h.rounds.end("s-ana");

    h.rounds.submitGuess("s-bia", { guess: "arroz" });

    expect(h.room().phase).toBe("RESULT");
    expect(h.room().round?.winner).toBe("impostors");
    h.clock.advance(60_000);
    expect(h.room().phase).toBe("RESULT");
  });

  it("finishes when the only impostor leaves during the last guess", () => {
    const h = readyRoom();
    h.rounds.start("s-ana");
    h.rounds.end("s-ana");

    h.service.leave("s-bia");

    expect(h.room().phase).toBe("RESULT");
  });

  it("goes straight to the result when the impostors already left before the end", () => {
    const h = readyRoom();
    h.rounds.start("s-ana");
    h.service.leave("s-bia");

    h.rounds.end("s-ana");

    expect(h.room().phase).toBe("RESULT");
  });

  it("lets the host skip the guess and go back to the lobby", () => {
    const h = readyRoom();
    h.rounds.start("s-ana");
    h.rounds.end("s-ana");

    h.rounds.skipGuess("s-ana");
    expect(h.room().phase).toBe("RESULT");
    h.rounds.backToLobby("s-ana");

    expect(h.room().phase).toBe("LOBBY");
    h.clock.advance(60_000);
    expect(h.room().phase).toBe("LOBBY");
  });

  it("publishes a newer version for each step", () => {
    const h = readyRoom();
    const before = h.notifier.published.length;

    h.rounds.start("s-ana");
    h.rounds.end("s-ana");

    expect(h.notifier.published.length).toBe(before + 2);
  });
});

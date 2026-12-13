import { describe, expect, it } from "vitest";
import { addPlayer, removePlayer } from "../../../src/domain/room.js";
import {
  allImpostorsGuessed,
  backToLobby,
  endRound,
  finishRound,
  maxImpostors,
  skipGuess,
  startRound,
  submitGuess,
  updateSettings,
} from "../../../src/domain/round.js";
import { ErrorCode } from "../../../src/protocol/errors.js";
import { FakeRandom } from "../../support/FakeRandom.js";
import {
  BIA_ID,
  CAIO_ID,
  DUDA_ID,
  HOST_ID,
  lastGuessWithBiaImpostor,
  lobbyWithCaioOffline,
  playingWithBiaImpostor,
} from "../../support/roundFixtures.js";
import { lobbyWithThree } from "../../support/roomFixtures.js";

const withCode = (code: string) => expect.objectContaining({ code }) as Error;

describe("maxImpostors", () => {
  it.each([
    [3, 1],
    [4, 1],
    [5, 2],
    [9, 4],
  ])("%i players → %i", (n, max) => {
    expect(maxImpostors(n)).toBe(max);
  });
});

describe("updateSettings", () => {
  it("lets the host change the settings in the lobby", () => {
    const room = updateSettings(lobbyWithThree(), HOST_ID, {
      impostorCount: 2,
      categoryId: "animals",
      lastGuessSeconds: 90,
    });

    expect(room.settings).toEqual({
      impostorCount: 2,
      categoryId: "animals",
      lastGuessSeconds: 90,
    });
  });

  it.each([
    [{ impostorCount: 0 }],
    [{ lastGuessSeconds: 20 }],
    [{ lastGuessSeconds: 121 }],
    [{ categoryId: "nope" }],
  ])("rejects %j", (patch) => {
    expect(() => updateSettings(lobbyWithThree(), HOST_ID, patch)).toThrowError(
      withCode(ErrorCode.INVALID_PAYLOAD),
    );
  });

  it("rejects non-hosts and other phases", () => {
    expect(() => updateSettings(lobbyWithThree(), BIA_ID, {})).toThrowError(
      withCode(ErrorCode.NOT_HOST),
    );
    expect(() => updateSettings(playingWithBiaImpostor(), HOST_ID, {})).toThrowError(
      withCode(ErrorCode.WRONG_PHASE),
    );
  });
});

describe("startRound", () => {
  it("draws the impostor and the word among connected players", () => {
    const room = playingWithBiaImpostor();

    expect(room.phase).toBe("PLAYING");
    expect(room.round).toMatchObject({
      number: 1,
      categoryId: "food",
      word: "Arroz",
      impostorIds: [BIA_ID],
      participantIds: [HOST_ID, BIA_ID, CAIO_ID],
      phaseEndsAt: null,
      winner: null,
    });
    expect(room.usedWords.food).toEqual(["Arroz"]);
  });

  it("makes offline players spectators of the round", () => {
    const room = addPlayer(lobbyWithCaioOffline(), { id: DUDA_ID, name: "Duda" }, 6_000, 15);

    const started = startRound(room, HOST_ID, new FakeRandom([0]));

    expect(started.players.find((p) => p.id === CAIO_ID)?.status).toBe("spectator");
    expect(started.round?.participantIds).toEqual([HOST_ID, BIA_ID, DUDA_ID]);
  });

  it("requires three connected players", () => {
    expect(() => startRound(lobbyWithCaioOffline(), HOST_ID, new FakeRandom())).toThrowError(
      withCode(ErrorCode.NOT_ENOUGH_PLAYERS),
    );
  });

  it("rejects more impostors than the connected players allow", () => {
    const room = updateSettings(lobbyWithThree(), HOST_ID, { impostorCount: 2 });

    expect(() => startRound(room, HOST_ID, new FakeRandom())).toThrowError(
      withCode(ErrorCode.TOO_MANY_IMPOSTORS),
    );
  });

  it("rejects non-hosts and a round already running", () => {
    expect(() => startRound(lobbyWithThree(), BIA_ID, new FakeRandom())).toThrowError(
      withCode(ErrorCode.NOT_HOST),
    );
    expect(() => startRound(playingWithBiaImpostor(), HOST_ID, new FakeRandom())).toThrowError(
      withCode(ErrorCode.WRONG_PHASE),
    );
  });

  it("starts a new round from the result keeping scores and removing who left", () => {
    let room = removePlayer(lastGuessWithBiaImpostor(), CAIO_ID);
    room = finishRound(room);
    room = addSomeoneOnline(room);

    const next = startRound(room, HOST_ID, new FakeRandom([0]));

    expect(next.round?.number).toBe(2);
    expect(next.players.map((p) => p.id)).not.toContain(CAIO_ID);
    expect(next.scores[HOST_ID]).toBe(room.scores[HOST_ID]);
    expect(next.usedWords.food).toHaveLength(2);
  });
});

describe("endRound and last guess", () => {
  it("moves to the last guess with a deadline", () => {
    const room = lastGuessWithBiaImpostor();

    expect(room.phase).toBe("LAST_GUESS");
    expect(room.round?.phaseEndsAt).toBe(20_000 + 60_000);
  });

  it("only the host ends, and only while playing", () => {
    expect(() => endRound(playingWithBiaImpostor(), BIA_ID, 0)).toThrowError(
      withCode(ErrorCode.NOT_HOST),
    );
    expect(() => endRound(lobbyWithThree(), HOST_ID, 0)).toThrowError(
      withCode(ErrorCode.WRONG_PHASE),
    );
  });

  it("records the impostor guess once", () => {
    const room = submitGuess(lastGuessWithBiaImpostor(), BIA_ID, "arroz");

    expect(room.round?.guesses[BIA_ID]).toEqual({ guess: "arroz", correct: true });
    expect(allImpostorsGuessed(room)).toBe(true);
    expect(() => submitGuess(room, BIA_ID, "feijão")).toThrowError(
      withCode(ErrorCode.ALREADY_GUESSED),
    );
  });

  it("rejects guesses from the crew or outside the last guess", () => {
    expect(() => submitGuess(lastGuessWithBiaImpostor(), CAIO_ID, "x")).toThrowError(
      withCode(ErrorCode.NOT_IMPOSTOR),
    );
    expect(() => submitGuess(playingWithBiaImpostor(), BIA_ID, "x")).toThrowError(
      withCode(ErrorCode.WRONG_PHASE),
    );
  });

  it("treats impostors who left as already done", () => {
    const room = removePlayer(lastGuessWithBiaImpostor(), BIA_ID);

    expect(allImpostorsGuessed(room)).toBe(true);
  });

  it("lets only the host skip the guess", () => {
    expect(skipGuess(lastGuessWithBiaImpostor(), HOST_ID).phase).toBe("RESULT");
    expect(() => skipGuess(lastGuessWithBiaImpostor(), CAIO_ID)).toThrowError(
      withCode(ErrorCode.NOT_HOST),
    );
  });
});

describe("finishRound", () => {
  it("gives +2 to an impostor who guessed right", () => {
    const room = finishRound(submitGuess(lastGuessWithBiaImpostor(), BIA_ID, "Arroz"));

    expect(room.phase).toBe("RESULT");
    expect(room.round?.winner).toBe("impostors");
    expect(room.scores).toEqual({ [HOST_ID]: 0, [BIA_ID]: 2, [CAIO_ID]: 0 });
  });

  it("gives +1 to each crew member when nobody guessed right", () => {
    const room = finishRound(submitGuess(lastGuessWithBiaImpostor(), BIA_ID, "Feijão"));

    expect(room.round?.winner).toBe("crew");
    expect(room.scores).toEqual({ [HOST_ID]: 1, [BIA_ID]: 0, [CAIO_ID]: 1 });
  });

  it("counts a missing guess as wrong", () => {
    expect(finishRound(lastGuessWithBiaImpostor()).round?.winner).toBe("crew");
  });
});

describe("backToLobby", () => {
  it("returns everyone to the lobby as active and removes who left", () => {
    let room = removePlayer(lastGuessWithBiaImpostor(), CAIO_ID);
    room = finishRound(room);

    const lobby = backToLobby(room, HOST_ID);

    expect(lobby.phase).toBe("LOBBY");
    expect(lobby.round).toBeNull();
    expect(lobby.players.map((p) => p.id)).toEqual([HOST_ID, BIA_ID]);
    expect(lobby.players.every((p) => p.status === "active")).toBe(true);
  });

  it("only from the result and only by the host", () => {
    const result = finishRound(lastGuessWithBiaImpostor());

    expect(() => backToLobby(result, BIA_ID)).toThrowError(withCode(ErrorCode.NOT_HOST));
    expect(() => backToLobby(playingWithBiaImpostor(), HOST_ID)).toThrowError(
      withCode(ErrorCode.WRONG_PHASE),
    );
  });
});

/**
 * Coloca um quarto jogador conectado direto no estado, para a nova rodada ter 3 conectados.
 */
function addSomeoneOnline(room: ReturnType<typeof finishRound>) {
  return {
    ...room,
    players: [
      ...room.players,
      {
        id: DUDA_ID,
        name: "Duda",
        joinedAt: 9_000,
        connection: "connected" as const,
        disconnectedAt: null,
        status: "active" as const,
        pendingRemoval: false,
      },
    ],
  };
}

import { describe, expect, it } from "vitest";
import { removePlayer } from "../../../src/domain/room.js";
import { finishRound, submitGuess } from "../../../src/domain/round.js";
import { toRoomView } from "../../../src/domain/views.js";
import { CATEGORIES } from "../../../src/domain/words.js";
import {
  BIA_ID,
  CAIO_ID,
  HOST_ID,
  lastGuessWithBiaImpostor,
  lobbyWithCaioOffline,
  playingWithBiaImpostor,
} from "../../support/roundFixtures.js";
import { addPlayer } from "../../../src/domain/room.js";
import { startRound } from "../../../src/domain/round.js";
import { FakeRandom } from "../../support/FakeRandom.js";

const WORD = "Arroz";
const leaks = (view: unknown) => JSON.stringify(view).toLowerCase().includes(WORD.toLowerCase());

describe("round views", () => {
  it("lists categories and scores for everyone", () => {
    const view = toRoomView(playingWithBiaImpostor(), HOST_ID, 0);

    expect(view.categories).toHaveLength(CATEGORIES.length + 1);
    expect(view.categories[0]).toEqual({ id: "mixed", name: "Misturado" });
    expect(view.scores).toEqual({ [HOST_ID]: 0, [BIA_ID]: 0, [CAIO_ID]: 0 });
  });

  it("gives the crew the word and the category while playing", () => {
    const round = toRoomView(playingWithBiaImpostor(), CAIO_ID, 0).round;

    expect(round).toEqual({
      number: 1,
      categoryId: "food",
      categoryName: "Comidas",
      myRole: "crew",
      secretWord: WORD,
      impostorCount: 1,
      impostors: null,
      phaseEndsAt: null,
      winner: null,
    });
  });

  it("never sends the word to the impostor while playing or guessing", () => {
    const playing = toRoomView(playingWithBiaImpostor(), BIA_ID, 0);
    const guessing = toRoomView(lastGuessWithBiaImpostor(), BIA_ID, 0);

    expect(playing.round?.myRole).toBe("impostor");
    expect(leaks(playing)).toBe(false);
    expect(leaks(guessing)).toBe(false);
  });

  it("never sends the word to a spectator before the result", () => {
    let room = addPlayer(lobbyWithCaioOffline(), { id: "duda", name: "Duda" }, 6_000, 15);
    room = startRound(
      { ...room, settings: { ...room.settings, categoryId: "food" } },
      HOST_ID,
      new FakeRandom([0, 0]),
    );

    const view = toRoomView(room, CAIO_ID, 0);

    expect(view.round?.myRole).toBe("spectator");
    expect(leaks(view)).toBe(false);
  });

  it("hides who the impostors are while playing, even from other impostors", () => {
    const json = JSON.stringify(toRoomView(playingWithBiaImpostor(), CAIO_ID, 0).round);

    expect(json).not.toContain(BIA_ID);
  });

  it("reveals impostors with guess status but not the guess during the last guess", () => {
    const room = submitGuess(lastGuessWithBiaImpostor(), BIA_ID, "feijão");

    const round = toRoomView(room, HOST_ID, 0).round;

    expect(round?.impostors).toEqual([
      { id: BIA_ID, name: "Bia", guessed: true, guess: null, correct: null },
    ]);
    expect(round?.phaseEndsAt).toBe(80_000);
    expect(JSON.stringify(round)).not.toContain("feij");
  });

  it("shows everything to everyone in the result", () => {
    const room = finishRound(submitGuess(lastGuessWithBiaImpostor(), BIA_ID, "feijão"));

    for (const viewer of [HOST_ID, BIA_ID, CAIO_ID]) {
      const round = toRoomView(room, viewer, 0).round;
      expect(round?.secretWord).toBe(WORD);
      expect(round?.winner).toBe("crew");
      expect(round?.impostors).toEqual([
        { id: BIA_ID, name: "Bia", guessed: true, guess: "feijão", correct: false },
      ]);
    }
  });

  it("keeps the name of an impostor who left the room", () => {
    const room = removePlayer(lastGuessWithBiaImpostor(), BIA_ID);

    expect(toRoomView(room, HOST_ID, 0).round?.impostors?.[0]?.name).toBe("Bia");
  });

  it("has no round in the lobby", () => {
    expect(toRoomView(lobbyWithCaioOffline(), HOST_ID, 0).round).toBeNull();
  });
});

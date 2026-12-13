import { afterEach, describe, expect, it } from "vitest";
import { ErrorCode } from "../../src/protocol/errors.js";
import type { RoomView } from "../../src/protocol/views.js";
import {
  call,
  callOk,
  collectSnapshots,
  startServer,
  waitFor,
  type JoinResult,
} from "../support/integration.js";

let server: Awaited<ReturnType<typeof startServer>>;

afterEach(async () => {
  await server?.stop();
});

const last = (views: RoomView[]) => views.at(-1);

/**
 * Sala de três com o sorteio fixo: código "AAAAA" (5 zeros), Bia impostora, palavra "Arroz".
 */
async function roomOfThree() {
  server = await startServer({}, [0, 0, 0, 0, 0, 1, 0]);
  const anaSocket = await server.client();
  const ana = await callOk<JoinResult>(anaSocket, "room:create", { playerName: "Ana" });
  const biaSocket = await server.client();
  const bia = await callOk<JoinResult>(biaSocket, "room:join", {
    roomCode: ana.roomCode,
    playerName: "Bia",
  });
  const caioSocket = await server.client();
  const caio = await callOk<JoinResult>(caioSocket, "room:join", {
    roomCode: ana.roomCode,
    playerName: "Caio",
  });
  await callOk(anaSocket, "room:updateSettings", { categoryId: "food" });
  return {
    ana,
    bia,
    caio,
    anaSocket,
    biaSocket,
    caioSocket,
    views: {
      ana: collectSnapshots(anaSocket),
      bia: collectSnapshots(biaSocket),
      caio: collectSnapshots(caioSocket),
    },
  };
}

describe("round over sockets", () => {
  it("plays a full round: cards, end, guess and result", async () => {
    const r = await roomOfThree();

    await callOk(r.anaSocket, "round:start", {});
    await waitFor(
      () => last(r.views.bia)?.phase === "PLAYING" && last(r.views.caio)?.phase === "PLAYING",
    );

    expect(last(r.views.bia)?.round).toMatchObject({ myRole: "impostor", secretWord: null });
    expect(last(r.views.caio)?.round).toMatchObject({ myRole: "crew", secretWord: "Arroz" });
    expect(last(r.views.ana)?.round?.secretWord).toBe("Arroz");
    expect(JSON.stringify(r.views.bia)).not.toContain("Arroz");

    await callOk(r.anaSocket, "round:end", {});
    await waitFor(() => last(r.views.caio)?.phase === "LAST_GUESS");
    expect(last(r.views.caio)?.round?.impostors?.[0]?.name).toBe("Bia");

    const notImpostor = await call(r.caioSocket, "guess:submit", { guess: "x" });
    expect(notImpostor).toEqual({ ok: false, code: ErrorCode.NOT_IMPOSTOR });

    await callOk(r.biaSocket, "guess:submit", { guess: "arroz" });
    await waitFor(() => last(r.views.caio)?.phase === "RESULT");

    expect(last(r.views.caio)?.round?.winner).toBe("impostors");
    expect(last(r.views.caio)?.scores[r.bia.playerId]).toBe(2);
  });

  it("the impostor drops during the last guess, comes back and still guesses", async () => {
    const r = await roomOfThree();
    await callOk(r.anaSocket, "round:start", {});
    await callOk(r.anaSocket, "round:end", {});

    r.biaSocket.disconnect();
    const back = await server.client({ sessionToken: r.bia.sessionToken });
    const backViews = collectSnapshots(back);
    await waitFor(() => last(backViews)?.phase === "LAST_GUESS");
    expect(last(backViews)?.round?.myRole).toBe("impostor");

    await callOk(back, "guess:submit", { guess: "feijão" });
    await waitFor(() => last(r.views.ana)?.phase === "RESULT");
    expect(last(r.views.ana)?.round?.winner).toBe("crew");
  });

  it("refuses to start with too many impostors and goes back to the lobby after a round", async () => {
    const r = await roomOfThree();

    await callOk(r.anaSocket, "room:updateSettings", { impostorCount: 2 });
    expect(await call(r.anaSocket, "round:start", {})).toEqual({
      ok: false,
      code: ErrorCode.TOO_MANY_IMPOSTORS,
    });

    await callOk(r.anaSocket, "room:updateSettings", { impostorCount: 1 });
    await callOk(r.anaSocket, "round:start", {});
    await callOk(r.anaSocket, "round:end", {});
    await callOk(r.anaSocket, "round:skipGuess", {});
    await callOk(r.anaSocket, "room:backToLobby", {});

    await waitFor(() => last(r.views.caio)?.phase === "LOBBY");
    expect(last(r.views.caio)?.round).toBeNull();
  });

  it("rejects unknown settings fields", async () => {
    const r = await roomOfThree();

    expect(await call(r.anaSocket, "room:updateSettings", { hack: true })).toEqual({
      ok: false,
      code: ErrorCode.INVALID_PAYLOAD,
    });
  });
});

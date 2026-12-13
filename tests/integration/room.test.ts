import { afterEach, describe, expect, it } from "vitest";
import { ErrorCode } from "../../src/protocol/errors.js";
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

/**
 * Sobe o servidor e monta uma sala com Ana (host), Bia e Caio.
 */
async function roomWithThree() {
  server = await startServer();
  const anaSocket = await server.client();
  const anaViews = collectSnapshots(anaSocket);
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
  return { ana, bia, caio, anaSocket, biaSocket, caioSocket, anaViews };
}

describe("room lifecycle over sockets", () => {
  it("three players end up seeing the same room with increasing versions", async () => {
    const { anaViews, caio } = await roomWithThree();

    await waitFor(() => anaViews.at(-1)?.players.length === 3);

    const versions = anaViews.map((v) => v.stateVersion);
    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(anaViews.at(-1)?.players.map((p) => p.name)).toEqual(["Ana", "Bia", "Caio"]);
    expect(caio.snapshot.meId).toBe(caio.playerId);
    expect(JSON.stringify(anaViews)).not.toContain(caio.sessionToken);
  });

  it("a player who drops comes back with the token to the same seat", async () => {
    const { bia, biaSocket, anaViews } = await roomWithThree();

    biaSocket.disconnect();
    await waitFor(() => anaViews.at(-1)?.players[1]?.connection === "disconnected");
    server.clock.advance(5 * 3_600_000);

    const back = await server.client({ sessionToken: bia.sessionToken });
    const views = collectSnapshots(back);

    await waitFor(() => views.length > 0);
    expect(views[0]?.meId).toBe(bia.playerId);
    await waitFor(() => anaViews.at(-1)?.players[1]?.connection === "connected");
  });

  it("a second tab with the same token replaces the first one", async () => {
    const { bia, biaSocket } = await roomWithThree();
    let replaced = false;
    biaSocket.on("session:replaced", () => (replaced = true));

    await server.client({ sessionToken: bia.sessionToken });

    await waitFor(() => replaced && biaSocket.disconnected);
  });

  it("rejects an invalid token and a wrong protocol version in the handshake", async () => {
    server = await startServer();

    await expect(server.client({ sessionToken: "nope" })).rejects.toMatchObject({
      data: { code: ErrorCode.SESSION_EXPIRED },
    });
    await expect(server.client({ protocolVersion: 999 })).rejects.toMatchObject({
      data: { code: ErrorCode.PROTOCOL_MISMATCH },
    });
  });

  it("answers INVALID_PAYLOAD for malformed payloads and keeps serving", async () => {
    server = await startServer();
    const socket = await server.client();

    const bad = await call(socket, "room:create", { playerName: 42 });
    const good = await call(socket, "room:create", { playerName: "Ana" });

    expect(bad).toEqual({ ok: false, code: ErrorCode.INVALID_PAYLOAD });
    expect(good.ok).toBe(true);
  });

  it("answers RATE_LIMITED after too many actions", async () => {
    server = await startServer();
    const socket = await server.client();

    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        call(socket, "room:join", { roomCode: "ZZZZZ", playerName: "x" }),
      ),
    );

    expect(results.at(-1)).toEqual({ ok: false, code: ErrorCode.RATE_LIMITED });
  });

  it("host leaving transfers the host and the last one leaving deletes the room", async () => {
    const { ana, anaSocket, biaSocket, caioSocket, bia } = await roomWithThree();
    const biaViews = collectSnapshots(biaSocket);

    await callOk(anaSocket, "room:leave", {});
    await waitFor(() => biaViews.at(-1)?.hostId === bia.playerId);
    await callOk(biaSocket, "room:leave", {});
    await callOk(caioSocket, "room:leave", {});

    const res = await fetch(`${server.url}/rooms/${ana.roomCode}/exists`);
    expect(await res.json()).toEqual({ exists: false, joinable: false });
  });

  it("host kicks an offline player whose token stops working", async () => {
    const { anaSocket, biaSocket, bia } = await roomWithThree();
    biaSocket.disconnect();
    await new Promise((r) => setTimeout(r, 50));

    await callOk(anaSocket, "room:kick", { playerId: bia.playerId });

    await expect(server.client({ sessionToken: bia.sessionToken })).rejects.toMatchObject({
      data: { code: ErrorCode.SESSION_EXPIRED },
    });
  });
});

describe("http", () => {
  it("serves health and room existence", async () => {
    const { ana } = await roomWithThree();

    const health = await fetch(`${server.url}/health`);
    const exists = await fetch(`${server.url}/rooms/${ana.roomCode.toLowerCase()}/exists`);

    expect(await health.json()).toEqual({ status: "ok" });
    expect(await exists.json()).toEqual({ exists: true, joinable: true });
  });
});

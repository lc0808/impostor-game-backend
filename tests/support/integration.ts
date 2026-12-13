import { io as connectClient, type Socket } from "socket.io-client";
import { pino } from "pino";
import { createApp, type App } from "../../src/app.js";
import type { ClientToServerEvents, ServerToClientEvents } from "../../src/protocol/events.js";
import type { Ack } from "../../src/protocol/errors.js";
import type { JoinResult, RoomView } from "../../src/protocol/views.js";
import { PROTOCOL_VERSION } from "../../src/protocol/version.js";
import { FakeClock } from "./FakeClock.js";
import { FakeRandom } from "./FakeRandom.js";

export type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const received = new WeakMap<Client, RoomView[]>();

/**
 * Sobe a aplicação real numa porta livre, com relógio falso para controlar os timers.
 */
export async function startServer(
  overrides: Partial<{ maxRooms: number }> = {},
  randomInts?: number[],
) {
  const clock = new FakeClock();
  const app: App = createApp({
    clock,
    ...(randomInts ? { random: new FakeRandom(randomInts) } : {}),
    logger: pino({ level: "silent" }),
    config: {
      corsOrigin: "*",
      maxRooms: 500,
      maxPlayersPerRoom: 15,
      hostTransferMs: 60_000,
      emptyRoomTtlMs: 600_000,
      ...overrides,
    },
  });
  const url = await app.listen(0);
  const clients: Client[] = [];

  /**
   * Abre um cliente já conectado, opcionalmente com token e versão de protocolo.
   */
  async function client(
    auth: { sessionToken?: string; protocolVersion?: number } = {},
  ): Promise<Client> {
    const socket: Client = connectClient(url, {
      transports: ["websocket"],
      reconnection: false,
      auth: { protocolVersion: PROTOCOL_VERSION, ...auth },
    });
    clients.push(socket);
    const views: RoomView[] = [];
    received.set(socket, views);
    socket.on("room:snapshot", (v) => views.push(v));
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("connect_error", (err) => reject(err));
    });
    return socket;
  }

  /**
   * Fecha todos os clientes e o servidor.
   */
  async function stop(): Promise<void> {
    clients.forEach((c) => c.disconnect());
    await app.close();
  }

  return { app, clock, url, client, stop };
}

/**
 * Emite um evento e aguarda o ack.
 */
export function call<T>(socket: Client, event: string, payload: unknown): Promise<Ack<T>> {
  return (socket as unknown as Socket).timeout(2000).emitWithAck(event, payload) as Promise<Ack<T>>;
}

/**
 * Emite e exige ack de sucesso, devolvendo os dados.
 */
export async function callOk<T>(socket: Client, event: string, payload: unknown): Promise<T> {
  const res = await call<T>(socket, event, payload);
  if (!res.ok) throw new Error(`ack falhou: ${res.code}`);
  return res.data;
}

/**
 * Devolve a lista viva de snapshots recebidos pelo cliente desde a conexão.
 */
export function collectSnapshots(socket: Client): RoomView[] {
  return received.get(socket) ?? [];
}

/**
 * Espera até a condição ser verdadeira ou estoura em 2 s.
 */
export async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("waitFor: tempo esgotado");
    await new Promise((r) => setTimeout(r, 10));
  }
}

export type { JoinResult };

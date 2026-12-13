import cors from "@fastify/cors";
import Fastify from "fastify";
import { Server } from "socket.io";
import { RoomCommitter } from "./application/RoomCommitter.js";
import { RoomService } from "./application/RoomService.js";
import { RoundService } from "./application/RoundService.js";
import { RoomTimers } from "./application/RoomTimers.js";
import { SessionService } from "./application/SessionService.js";
import type { Clock } from "./infra/Clock.js";
import type { Logger } from "./infra/logger.js";
import { CryptoRandom, type Random } from "./infra/Random.js";
import { InMemoryRoomStore } from "./infra/RoomStore.js";
import { Broadcaster, type GameServer } from "./transport/broadcaster.js";
import { RateLimiter } from "./transport/rateLimit.js";
import { setupSocketServer } from "./transport/socketServer.js";

export interface AppConfig {
  corsOrigin: string;
  maxRooms: number;
  maxPlayersPerRoom: number;
  hostTransferMs: number;
  emptyRoomTtlMs: number;
}

export interface AppDeps {
  config: AppConfig;
  clock: Clock;
  logger: Logger;
  random?: Random;
}

export interface App {
  listen(port: number, host?: string): Promise<string>;
  close(): Promise<void>;
}

/**
 * Monta servidor HTTP e Socket.IO com todas as dependências ligadas.
 */
export function createApp(deps: AppDeps): App {
  const { config, clock, logger } = deps;
  const origin = config.corsOrigin === "*" ? true : config.corsOrigin.split(",");
  const http = Fastify({ logger: false });
  void http.register(cors, { origin });

  const io: GameServer = new Server(http.server, {
    cors: { origin },
    transports: ["websocket", "polling"],
    maxHttpBufferSize: 16_384,
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  const random = deps.random ?? new CryptoRandom();
  const sessions = new SessionService(new CryptoRandom());
  const store = new InMemoryRoomStore();
  const timers = new RoomTimers(clock);
  const notifier = new Broadcaster(io, sessions, clock);
  const committer = new RoomCommitter(store, notifier, timers, sessions, logger);
  const roomService = new RoomService({
    store,
    sessions,
    timers,
    clock,
    random,
    notifier,
    logger,
    config,
    committer,
  });
  const roundService = new RoundService({
    store,
    sessions,
    timers,
    clock,
    random,
    committer,
    logger,
  });
  roomService.onMembershipChange((code) => roundService.settleLastGuess(code));
  const socketLimiter = new RateLimiter(clock, { capacity: 10, refillMs: 5_000 });
  const httpLimiter = new RateLimiter(clock, { capacity: 30, refillMs: 10_000 });

  setupSocketServer({ io, roomService, roundService, limiter: socketLimiter, logger });

  http.get("/health", () => ({ status: "ok" }));
  http.get<{ Params: { code: string } }>("/rooms/:code/exists", (req, reply) => {
    if (!httpLimiter.allow(req.ip)) return reply.code(429).send({ code: "RATE_LIMITED" });
    return roomService.roomStatus(req.params.code.slice(0, 20));
  });

  return {
    async listen(port, host = "0.0.0.0") {
      await http.listen({ port, host });
      const address = http.server.address();
      const actualPort = typeof address === "object" && address ? address.port : port;
      return `http://127.0.0.1:${actualPort}`;
    },
    async close() {
      await io.close();
      await http.close().catch(() => undefined);
    },
  };
}

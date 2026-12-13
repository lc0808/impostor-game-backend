import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { SystemClock } from "./infra/Clock.js";
import { createLogger } from "./infra/logger.js";

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === "development");
const app = createApp({
  clock: new SystemClock(),
  logger,
  config: {
    corsOrigin: env.CORS_ORIGIN,
    maxRooms: env.MAX_ROOMS,
    maxPlayersPerRoom: env.MAX_PLAYERS_PER_ROOM,
    hostTransferMs: env.HOST_TRANSFER_MS,
    emptyRoomTtlMs: env.EMPTY_ROOM_TTL_MS,
  },
});

const url = await app.listen(env.PORT);
logger.info({ url }, "Servidor iniciado");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    logger.info({ signal }, "Encerrando servidor");
    void app.close().then(() => process.exit(0));
  });
}

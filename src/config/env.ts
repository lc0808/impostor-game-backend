import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  MAX_ROOMS: z.coerce.number().int().positive().default(500),
  MAX_PLAYERS_PER_ROOM: z.coerce.number().int().min(3).default(15),
  HOST_TRANSFER_MS: z.coerce.number().int().positive().default(60_000),
  EMPTY_ROOM_TTL_MS: z.coerce.number().int().positive().default(600_000),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Lê e valida as variáveis de ambiente, falhando na subida se algo estiver errado.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}

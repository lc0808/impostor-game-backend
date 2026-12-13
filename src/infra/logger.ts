import { pino, type Logger } from "pino";

export type { Logger };

/**
 * Cria o logger da aplicação: legível no desenvolvimento e JSON em produção.
 */
export function createLogger(level: string, pretty: boolean): Logger {
  return pino({
    level,
    redact: { paths: ["sessionToken", "*.sessionToken", "token"], censor: "[redacted]" },
    ...(pretty ? { transport: { target: "pino-pretty", options: { colorize: true } } } : {}),
  });
}

# Impostor Game — Backend

> Working title. Real-time server for a party word game: everyone gets the same secret word — except the impostor.

## How it plays

1. The host creates a room and shares the 5-letter code.
2. When the round starts, the server draws a word and the impostor(s). Everybody sees the word on their phone; impostors only see **IMPOSTOR**.
3. Talk, bluff and accuse in real life. The round lasts until the host ends it.
4. Impostors are revealed and get one last chance to guess the word. A correct guess steals the win.

## Highlights

- **Server-authoritative** state machine; clients only send intents.
- **Per-player views** — the secret word never reaches the impostor's device.
- **Reconnection that just works**: a secret session token lets a player return to the same seat for as long as the room is alive. Duplicate tabs are detected and the host role is handed over if the host disappears.
- **Versioned snapshots** (`stateVersion`) instead of incremental events, so clients never drift.
- Typed protocol with acknowledgements on every action, Zod validation and per-socket rate limiting.

## Stack

Node.js 22 · TypeScript · Socket.IO 4 · Fastify 5 · Zod · Pino · Vitest

## Getting started

```bash
corepack enable
pnpm install
cp .env.example .env
pnpm dev          # http://localhost:3000
```

| Script                         | Description                                       |
| ------------------------------ | ------------------------------------------------- |
| `pnpm test`                    | Unit + integration tests (real Socket.IO clients) |
| `pnpm lint` / `pnpm typecheck` | Quality gate                                      |
| `pnpm build` / `pnpm start`    | Production build                                  |

## Architecture

```
src/
├── protocol/     # Contract shared with the frontend (events, views, error codes)
├── domain/       # Pure game rules — no sockets, no timers
├── application/  # Use cases, sessions, per-room timers
├── infra/        # Clock, randomness, room store, logger
└── transport/    # Socket.IO handlers, handshake auth, broadcasting
```

Protocol reference (Portuguese): [`docs/protocolo-socket.md`](docs/protocolo-socket.md).

## Deploy

A `Dockerfile` and `render.yaml` are included. State is in memory, so run a **single instance**.

## Frontend

[`impostor-game-frontend`](https://github.com/lc0808/impostor-game-frontend)

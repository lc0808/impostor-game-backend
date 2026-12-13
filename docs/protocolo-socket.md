# Protocolo Socket

Contrato entre `impostor-game-backend` e `impostor-game-frontend`. Fonte da verdade no código: `src/protocol/`. O front mantém uma cópia em `src/protocol/` — toda mudança aqui é espelhada lá na mesma entrega.

**Versão atual:** `PROTOCOL_VERSION = 1`. Mudança incompatível sobe a versão.

## Conexão

```ts
io(URL, { auth: { protocolVersion: 1, sessionToken?: string } })
```

| Situação                                           | Resultado                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Sem `sessionToken`                                 | Conecta anônimo; pode `room:create` ou `room:join`               |
| Token válido                                       | Conecta, volta ao jogador e recebe `room:snapshot` imediatamente |
| Token inválido, sala destruída ou jogador removido | `connect_error` com `err.data.code = "SESSION_EXPIRED"`          |
| `protocolVersion` diferente                        | `connect_error` com `err.data.code = "PROTOCOL_MISMATCH"`        |

- O token vale **enquanto a sala existir**. Não há prazo por jogador.
- Mesmo token em outro socket: o novo assume; o antigo recebe `session:replaced` e é desconectado pelo servidor (o cliente não deve reconectar sozinho nesse caso).
- O cliente guarda só `{ sessionToken, roomCode }`. Todo o estado vem do snapshot.

## Envelope de resposta (ack)

Todo evento do cliente leva callback e sempre recebe:

```ts
type Ack<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
```

Evento sem callback é ignorado. O texto mostrado ao usuário é escolhido pelo front a partir do `code`.

## Eventos cliente → servidor

| Evento        | Payload                    | `data` no sucesso | Códigos de erro                                                                                        |
| ------------- | -------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------ |
| `room:create` | `{ playerName }`           | `JoinResult`      | `INVALID_PAYLOAD`, `ALREADY_IN_ROOM`, `SERVER_FULL`                                                    |
| `room:join`   | `{ roomCode, playerName }` | `JoinResult`      | `INVALID_PAYLOAD`, `ALREADY_IN_ROOM`, `ROOM_NOT_FOUND`, `ROUND_IN_PROGRESS`, `ROOM_FULL`, `NAME_TAKEN` |
| `room:leave`  | `{}`                       | `null`            | `NOT_IN_ROOM`                                                                                          |
| `room:kick`   | `{ playerId }`             | `null`            | `INVALID_PAYLOAD`, `NOT_IN_ROOM`, `NOT_HOST`, `CANNOT_KICK_SELF`, `PLAYER_NOT_FOUND`, `PLAYER_ONLINE`  |

Todos podem responder também `RATE_LIMITED` (10 ações por socket, recarga total em 5 s) e `INTERNAL`.

- `playerName`: espaços nas pontas removidos e internos colapsados; 1–20 caracteres; sem caracteres de controle; único na sala ignorando acento e maiúsculas (jogadores offline contam).
- `roomCode`: 5 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZ23456789`; aceito em minúsculas e com espaços.

```ts
interface JoinResult {
  roomCode: string;
  playerId: string;
  sessionToken: string; // único momento em que o token trafega
  snapshot: RoomView;
}
```

## Eventos servidor → cliente

| Evento             | Payload    | Quando                                                  |
| ------------------ | ---------- | ------------------------------------------------------- |
| `room:snapshot`    | `RoomView` | Em toda mudança da sala e em todo (re)connect com token |
| `session:replaced` | —          | Outra aba/dispositivo assumiu a mesma sessão            |

```ts
interface RoomView {
  code: string;
  phase: "LOBBY" | "PLAYING" | "LAST_GUESS" | "RESULT";
  hostId: string;
  meId: string;
  players: PlayerView[]; // ordem de entrada
  settings: { impostorCount: number; categoryId: string; lastGuessSeconds: number };
  stateVersion: number; // só cresce; descartar snapshot com versão menor ou igual
  serverNow: number; // epoch ms do servidor, para calcular o offset de relógio
}

interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  connection: "connected" | "disconnected";
  status: "active" | "spectator";
}
```

## Regras de presença

- Queda: jogador fica `disconnected` e continua na sala, sem prazo.
- Host offline por `HOST_TRANSFER_MS` (60 s): host passa ao jogador conectado há mais tempo na sala; ao voltar, o antigo host é jogador comum.
- Sala sem nenhum conectado por `EMPTY_ROOM_TTL_MS` (10 min): destruída, tokens invalidados.
- `room:leave` e `room:kick` invalidam o token. No lobby a remoção é imediata; durante a rodada o jogador some da lista e é removido de vez ao voltar ao lobby.
- Último jogador saindo destrói a sala.

## HTTP

| Rota                      | Resposta                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `GET /health`             | `{ "status": "ok" }`                                                                                      |
| `GET /rooms/:code/exists` | `{ "exists": boolean, "joinable": boolean }` — `429 { code: "RATE_LIMITED" }` acima de 30 req/10 s por IP |

## Códigos de erro

`INVALID_PAYLOAD`, `ALREADY_IN_ROOM`, `NOT_IN_ROOM`, `SERVER_FULL`, `ROOM_NOT_FOUND`, `ROUND_IN_PROGRESS`, `ROOM_FULL`, `NAME_TAKEN`, `NOT_HOST`, `PLAYER_NOT_FOUND`, `PLAYER_ONLINE`, `CANNOT_KICK_SELF`, `SESSION_EXPIRED`, `PROTOCOL_MISMATCH`, `RATE_LIMITED`, `INTERNAL`.

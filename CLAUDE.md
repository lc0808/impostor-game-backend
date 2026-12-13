# Impostor Game — Backend

> Nome do jogo ainda não definido — "Impostor Game" é provisório ("Voak" é só a pasta, não o nome).

Servidor de tempo real do jogo do impostor: salas por código, todos recebem a mesma palavra secreta exceto o(s) impostor(es), que recebem apenas "IMPOSTOR". A rodada fica aberta por tempo indeterminado até o host encerrá-la; então os impostores são revelados e têm uma chance de chutar a palavra. Tudo controlado pelo servidor. Prioridades, nesta ordem: **estabilidade da sala → reconexão sem perda de estado → jogabilidade**.

> Responda e escreva textos de documentação em **português**. Código e commits em **inglês** (conventional commits).
> Frontend em repositório separado: `../impostor-game-frontend` (ver o CLAUDE.md de lá).

---

## Tech Stack

| Camada     | Tecnologia                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| Runtime    | Node.js 22 LTS, TypeScript 6 (`strict`), ESM                                                              |
| Tempo real | Socket.IO 4 (transporte `websocket` com fallback `polling`)                                               |
| HTTP       | Fastify 5 — só `GET /health` e `GET /rooms/:code/exists`; todo o jogo é socket                            |
| Validação  | Zod — todo payload recebido do cliente                                                                    |
| Estado     | Em memória, atrás da interface `RoomStore` (trocável por Redis sem mexer no domínio)                      |
| Logs       | Pino (JSON em produção, `pino-pretty` no dev)                                                             |
| Testes     | Vitest (unit com relógio falso) + integração com `socket.io-client` real contra servidor em porta efêmera |
| Qualidade  | ESLint (typescript-eslint), Prettier                                                                      |
| Pacotes    | pnpm                                                                                                      |
| Deploy     | Uma instância (estado em memória exige sticky/instância única até existir `RedisRoomStore`)               |

---

## Estrutura do Projeto

```
src/
├── server.ts                  # Bootstrap: lê env, cria logger e sobe o app. Sem regra de negócio
├── app.ts                     # createApp(deps): Fastify + Socket.IO + DI manual (testes de integração usam este)
├── config/env.ts              # Leitura e validação (Zod) das variáveis de ambiente
├── protocol/                  # CONTRATO com o front — fonte da verdade (ver "Protocolo")
│   ├── events.ts              # ClientToServerEvents / ServerToClientEvents tipados
│   ├── schemas.ts             # Schemas Zod dos payloads de entrada
│   ├── views.ts               # Tipos das views enviadas ao cliente (RoomView, PlayerView...)
│   ├── errors.ts              # enum ErrorCode
│   └── version.ts             # PROTOCOL_VERSION
├── domain/                    # Regras do jogo — funções puras, sem Socket.IO, sem timers reais
│   ├── room.ts                # Entidade Room, jogadores e presença
│   ├── round.ts               # Fases da rodada (LOBBY → PLAYING → LAST_GUESS → RESULT), sorteio e pontos
│   ├── words.ts               # Categorias e pickWord (sem repetir até esgotar)
│   ├── guess.ts               # Chute final: normalização e comparação com a palavra
│   └── views.ts               # toRoomView(room, viewerId): o que CADA jogador pode ver
├── application/               # Casos de uso: orquestram domínio + store + scheduler + broadcast
│   ├── RoomService.ts         # Criar, entrar, sair, remover, presença
│   ├── RoundService.ts        # Configurar, iniciar, encerrar, chutar (timer "last-guess")
│   ├── RoomCommitter.ts       # Único caminho de mutação: salva, sobe stateVersion e publica
│   ├── SessionService.ts      # Tokens de sessão, troca de socket, transferência de host
│   └── RoomTimers.ts          # Timers por sala e por chave (host-transfer, empty-room...), com Clock injetável
├── infra/
│   ├── RoomStore.ts           # interface + InMemoryRoomStore
│   ├── Clock.ts               # interface + SystemClock (testes usam FakeClock)
│   └── logger.ts
├── transport/                 # Camada Socket.IO: fina, sem regra
│   ├── socketServer.ts        # Opções do io, middleware de handshake (auth)
│   ├── handlers/              # Um arquivo por grupo: roomHandlers, roundHandlers
│   ├── withAck.ts             # Wrapper: valida (Zod) → chama service → responde ack padrão
│   ├── rateLimit.ts
│   └── broadcaster.ts         # Envia snapshot personalizado a cada jogador da sala
└── data/words/                # Palavras por categoria (pt-BR), uma categoria por arquivo
tests/
├── unit/<area>/*.test.ts
└── integration/*.test.ts      # Servidor real + vários clientes
docs/
├── protocolo-socket.md        # Eventos, payloads, ack, códigos de erro, fluxo de reconexão
├── regras-do-jogo.md          # Regras oficiais da partida
└── changelog.md
specs/                         # Ver "Spec-Driven Development"
```

---

## Comandos

```bash
pnpm install
pnpm dev                 # tsx watch, http://localhost:3000
pnpm test                # Vitest completo
pnpm test -- tests/unit/domain/guess.test.ts
pnpm test:coverage
pnpm lint && pnpm typecheck
pnpm build               # tsc → dist/
```

---

## Lições do "Quem Sou Eu" (`lc0808/whoami-backend`) — o que NÃO repetir

O quem sou eu é **referência de produto, não de código**. Problemas encontrados e a regra que os evita aqui:

| No quem sou eu                                                                                                                           | Regra aqui                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `rejoin-room` aceita só `{ roomId, playerId }`, e o `playerId` vai para todos no objeto da sala → qualquer um pode assumir outro jogador | Reconexão só com `sessionToken` secreto, entregue apenas ao dono e nunca transmitido a terceiros    |
| `io.to(room).emit("room-updated", room)` envia a sala inteira (socketIds, atribuições) a todos                                           | Nunca emitir o objeto `Room`. Sempre `toRoomView(room, viewerId)` por jogador                       |
| Erros como `socket.emit("error", "texto")` solto, sem relação com o pedido                                                               | Todo evento do cliente usa **ack** com `{ ok, data }` ou `{ ok: false, code }`                      |
| `pendingDisconnects` indexado por socketId, limpeza em `connection`                                                                      | Estado de conexão vive no próprio `Player` (`connection`, `disconnectedAt`); um scheduler por sala  |
| Validação manual com `if` espalhados                                                                                                     | Schemas Zod em `protocol/schemas.ts`, aplicados pelo `withAck`                                      |
| Regra de jogo dentro dos handlers                                                                                                        | Handlers só traduzem evento → caso de uso                                                           |
| Front com 6 hooks de recuperação competindo                                                                                              | Servidor manda um snapshot completo e versionado em todo (re)connect; o front só substitui o estado |

---

## Protocolo e Reconexão (núcleo do projeto)

Documento completo em `docs/protocolo-socket.md` — **atualizar o doc antes de mudar qualquer evento**.

### Identidade

- Ao criar/entrar numa sala o servidor gera `playerId` (público, UUID) e `sessionToken` (secreto, 32 bytes `crypto.randomBytes`, base64url). O ack de `room:create`/`room:join` é o **único** lugar onde o token trafega.
- O cliente reconecta abrindo o socket com `auth: { sessionToken, protocolVersion }`. O middleware do handshake resolve token → `{ roomCode, playerId }` e liga o socket ao jogador **antes** de qualquer handler rodar.
- `protocolVersion` diferente de `PROTOCOL_VERSION` → handshake recusado com `ErrorCode.PROTOCOL_MISMATCH` (front pede recarregar).
- Mesmo token em um segundo socket (outra aba): o novo assume, o antigo recebe `session:replaced` e é desconectado. Nunca dois sockets ativos por jogador.

### Snapshot como fonte da verdade

- Em toda mudança de estado, `broadcaster` envia `room:snapshot` (a `RoomView` daquele jogador) para cada jogador conectado.
- `RoomView` carrega `stateVersion` (inteiro que só cresce a cada mutação) e `serverNow`; o cliente descarta snapshot com versão menor que a que já tem.
- Em todo connect/reconnect autenticado o servidor envia o snapshot atual imediatamente. O cliente não "pede para sincronizar" nem reconstrói estado a partir de eventos.
- `connectionStateRecovery` do Socket.IO fica **desligado**: o snapshot já resolve e evita dois mecanismos concorrentes.
- Eventos efêmeros (`room:reaction`, toasts de "fulano entrou") podem se perder na queda sem prejuízo; nada essencial depende deles.

### Desconexão — reconexão sem prazo enquanto a sala existir

- `disconnect` marca `player.connection = "disconnected"` e `disconnectedAt`; a sala recebe snapshot (o front mostra o jogador "offline").
- **Não há prazo de reconexão por jogador:** o token vale enquanto a sala existir. Voltando, tudo continua como estava (papel, carta, chute, placar).
- Jogador offline **nunca é removido por tempo**. Só sai por `room:leave`, por `room:kick` do host ou com a destruição da sala.
- **Início de rodada:** cartas vão só para jogadores conectados. Quem está offline fica como espectador da rodada (volta e vê "aguardando a próxima rodada") e entra na seguinte.
- **Impostor offline no `LAST_GUESS`:** se não voltar até o prazo do chute, o chute conta como não dado.
- **Host offline:** após `HOST_TRANSFER_MS` (padrão 60 s) o host passa ao jogador conectado há mais tempo na sala, para a sala não travar. O antigo host volta como jogador comum.
- Jogadores offline ocupam vaga e nome (é o lugar deles); o host pode liberar com `room:kick`.
- **Fim da sala:** sem nenhum jogador conectado por `EMPTY_ROOM_TTL_MS` (padrão 10 min), a sala é destruída e todos os tokens invalidados — é o único limite da reconexão.
- Saída voluntária (`room:leave`) é imediata e invalida o token.

### Tempo

- `PLAYING` **não tem prazo** (dura até o host encerrar). Só `LAST_GUESS` tem prazo. Fases com prazo guardam `phaseEndsAt` (epoch ms absoluto), nunca "segundos restantes". O front calcula com o offset `serverNow - Date.now()`.
- Timers por sala e por chave no `RoomTimers` (agendar com a mesma chave substitui o anterior; `cancelAll` na destruição). `Clock` injetado — proibido `Date.now()`/`setTimeout` direto no domínio e nos services.

### Envelope de ack

```ts
type Ack<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
```

- Mensagens de erro para o usuário ficam **no front** (por `ErrorCode`); o backend nunca manda texto de UI.
- Erro inesperado → log `error` + `ErrorCode.INTERNAL`; nunca vazar stack para o cliente.

---

## Regras do Jogo (resumo — oficial em `docs/regras-do-jogo.md`)

- 3 a 15 jogadores. Impostores: 1 por padrão, configurável pelo host até `floor((n - 1) / 2)`.
- Host escolhe categoria (11 + "Misturado"; sem palavras próprias por enquanto) e o tempo do chute final (30–120 s) antes de iniciar.
- **Sem ordem de fala, sem votação no app.** A conversa e as acusações acontecem fora do app.
- **PLAYING:** o host inicia; o servidor sorteia a palavra e os impostores e distribui as cartas (palavra ou "IMPOSTOR"). A rodada fica em andamento **por tempo indeterminado**; cada jogador pode rever a própria carta a qualquer momento. Só o host encerra (`round:end`).
- **LAST_GUESS:** ao encerrar, os impostores são revelados para todos e cada impostor tem uma chance de chutar a palavra (texto livre, comparação sem acento/caixa/pontuação; 1 erro de digitação tolerado em palavras de 6+ letras), com prazo configurável (padrão 60 s). O host pode pular.
- **RESULT:** mostra impostores, palavra e chutes. Algum impostor acertou → vitória dos impostores; ninguém acertou → vitória da tripulação.
- Entrada de jogador novo só no lobby; quem chega durante a rodada espera a próxima.
- Host pode iniciar nova rodada com os mesmos jogadores; placar acumulado por sala (impostor que acerta +2; senão cada tripulante +1).
- Regras ainda abertas devem ser decididas na spec antes de implementar — não inventar.

---

## Regras de Arquitetura

- **Servidor autoritativo:** o cliente envia intenções (`round:end`, `guess:submit`); o servidor valida permissão, fase e prazo. Nada do cliente é confiado.
- **Segredos:** a palavra só existe na view de não-impostores; papéis só aparecem para todos em `RESULT`. Teste obrigatório para cada view garantindo que não vaza.
- **Domínio puro:** `domain/` não importa `socket.io`, `infra/` nem `application/`. Funções recebem estado + `now` e devolvem novo estado ou erro de domínio.
- **Mutação centralizada:** toda alteração de sala passa pelo `RoomCommitter` (compartilhado por `RoomService` e `RoundService`), que incrementa `stateVersion`, agenda timers e chama `broadcaster` uma vez no fim.
- **Handlers finos:** `withAck(ctx, schema, useCase)` — nenhum `if` de regra em `transport/`.
- **Autorização:** ações de host checam `room.hostId === playerId` no service, nunca no handler.
- **Rate limit** por socket (`rateLimit.ts`): excedeu → ack `RATE_LIMITED`, sem desconectar.
- **Limites duros:** nome 1–20 chars (trim, sem controle), máx. de salas e jogadores por config; payload acima do limite é recusado pelo `maxHttpBufferSize`.
- **Código de sala:** 5 caracteres do alfabeto sem ambíguos (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), único entre salas vivas.
- **Aleatoriedade:** `crypto.randomInt` para sorteios, injetável nos testes.
- Nada de `any`; `unknown` + Zod nas bordas.

---

## Logs

- Pino via `infra/logger.ts`; `logger.child({ roomCode })` nos services.
- `info` — sala criada/destruída, jogador entrou/saiu/reconectou, partida iniciada, fase trocada, resultado.
- `warning` — ação recusada por regra (fase errada, não é host), rate limit, token inválido, protocolo incompatível.
- `error` — exceção inesperada, sempre com `err` no contexto.
- Mensagem fixa e curta em português; variáveis só no objeto de contexto.
- **Nunca logar** `sessionToken`, a palavra secreta, papéis antes do `RESULT` ou payload inteiro.

---

## Estilo de Código

- Identificadores, arquivos, eventos e chaves do protocolo em **inglês**. Docs, logs e docblocks em **português**.
- Eventos no formato `<namespace>:<ação>` — `room:join`, `round:start`, `round:end`, `guess:submit`, `room:snapshot`.
- Classes com DI por construtor; sem singletons de módulo (exceto `logger`).
- **Todo método/função tem JSDoc; nenhum tem comentário.** Uma frase em português dizendo o que faz e para quê; `@param`/`@returns`/`@throws` só quando agregam. Se o código precisa de comentário, renomeie ou extraia função. Exceção: `// Arrange / Act / Assert` nos testes.

```ts
/**
 * Registra o chute final do impostor e indica se ele acertou a palavra secreta.
 *
 * @throws DomainError com `WRONG_PHASE` fora do chute final ou `NOT_IMPOSTOR` para quem não é impostor
 */
export function submitGuess(room: Room, playerId: string, guess: string, now: number): Room {
```

### Glossário (PT → EN)

| Português            | Inglês       |     | Português                 | Inglês          |
| -------------------- | ------------ | --- | ------------------------- | --------------- |
| Sala                 | Room         |     | Código da sala            | Room code       |
| Anfitrião            | Host         |     | Jogador                   | Player          |
| Impostor             | Impostor     |     | Tripulante (não impostor) | Crew            |
| Palavra secreta      | Secret word  |     | Categoria                 | Category        |
| Rodada               | Round        |     | Fase                      | Phase           |
| Partida em andamento | Playing      |     | Resultado                 | Result          |
| Encerrar rodada      | End round    |     | Carta                     | Card            |
| Chute final          | Last guess   |     | Placar                    | Scoreboard      |
| Reconexão            | Reconnection |     | Espectador da rodada      | Round spectator |
| Remover jogador      | Kick         |     | Transferência de host     | Host transfer   |

---

## Testes e TDD

**Red → Green → Refactor** em todo código novo e correção de bug. Nenhum código de produção antes de um teste vermelho pelo motivo certo. Sempre mostrar a saída real dos testes.

- **Unit (`tests/unit`)** — domínio e services com `FakeClock`, `FakeRandom` e `InMemoryRoomStore`. Sem rede.
- **Integração (`tests/integration`)** — servidor real em porta 0 + vários `socket.io-client`. Cenários obrigatórios mantidos sempre verdes:
  - criar sala, 3+ entram, partida inicia, cada um recebe a view correta (impostor não vê a palavra);
  - jogador cai no meio da rodada e volta com o token → mesmo papel, mesma palavra, snapshot atual;
  - impostor cai no `LAST_GUESS` e volta dentro do prazo → ainda pode chutar;
  - jogador fica offline por horas (FakeClock) com a sala ativa e volta → mesmo lugar;
  - host offline além de `HOST_TRANSFER_MS` → host migra;
  - offline no início da rodada → vira espectador e entra na próxima;
  - token de outra sala / inválido → recusado;
  - segunda aba com o mesmo token → a primeira recebe `session:replaced`;
  - `stateVersion` sempre crescente na sequência recebida.
- Matriz mínima por feature: happy path, payload inválido, fase errada, sem permissão, sala inexistente, desconexão no meio, prazo estourado, vazamento de segredo.
- Proibido `it.only`/`it.skip` commitado e `setTimeout` real em teste.

### Gate antes de commit

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

---

## Spec-Driven Development e Pair Programming

Mesmo processo do ViaCalc, adaptado:

- `specs/backend/<module>/<resource>-<action>.yaml` — evento, payload (schema), ack de sucesso, `ErrorCode`s, efeito no snapshot, regras, casos de borda, logs, definition of done. Nome em inglês, conteúdo em português.
- Fases: **0 Spec** (entrevista com todas as perguntas numa mensagem, aprovação) → **1 Descoberta** → **2 Plano** (assinaturas, lista de testes, arquivos, ordem dos ciclos — aprovação) → **3 Red** → **4 Green** → **5 Refactor** (gate verde, aprovação) → **6 Documentação** (`docs/changelog.md` em "Não lançado", `docs/protocolo-socket.md`, bloco `delivery:` na spec — aprovação antes do commit).
- Bugs começam na Fase 1; o teste que reproduz o bug fica como regressão.
- **Mudança de protocolo** (evento, payload, view, `ErrorCode`): atualizar `docs/protocolo-socket.md`, subir `PROTOCOL_VERSION` se quebrar compatibilidade e espelhar em `../impostor-game-frontend/src/protocol/` na mesma entrega.
- Não ampliar escopo, não pular fase, incerteza nova → voltar à fase adequada.

---

## Git

- `main` estável; branches `feat/<descricao>`, `fix/...`, `refactor/...`, `chore/...`.
- Conventional commits em inglês com escopo: `feat(guess): ...`, `fix(reconnection): ...`, `docs(protocol): ...`.
- Uma mudança lógica por commit.
- **Nunca adicionar `Co-Authored-By: Claude`** nem qualquer atribuição ao Claude em commits ou PRs.
- Só commitar/abrir PR quando o usuário pedir. Nunca commitar `.env`.

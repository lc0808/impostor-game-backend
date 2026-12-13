import { DomainError } from "../domain/DomainError.js";
import type { Room } from "../domain/room.js";
import {
  allImpostorsGuessed,
  backToLobby,
  endRound,
  finishRound,
  skipGuess,
  startRound,
  submitGuess,
  updateSettings,
} from "../domain/round.js";
import type { Clock } from "../infra/Clock.js";
import type { Logger } from "../infra/logger.js";
import type { Random } from "../infra/Random.js";
import type { RoomStore } from "../infra/RoomStore.js";
import { ErrorCode } from "../protocol/errors.js";
import type { GuessPayload, UpdateSettingsPayload } from "../protocol/schemas.js";
import type { RoomSettings } from "../protocol/views.js";
import type { RoomCommitter } from "./RoomCommitter.js";
import type { RoomTimers } from "./RoomTimers.js";
import type { SessionRef, SessionService } from "./SessionService.js";

export interface RoundServiceDeps {
  store: RoomStore;
  sessions: SessionService;
  timers: RoomTimers;
  clock: Clock;
  random: Random;
  committer: RoomCommitter;
  logger: Logger;
}

const LAST_GUESS_TIMER = "last-guess";

/**
 * Casos de uso da rodada: configurar, iniciar, encerrar, chutar e voltar ao lobby.
 */
export class RoundService {
  /**
   * Recebe as dependências já construídas (o committer é o mesmo da sala).
   */
  constructor(private readonly deps: RoundServiceDeps) {}

  /**
   * Host altera as configurações da próxima rodada.
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST`, `WRONG_PHASE` ou `INVALID_PAYLOAD`
   */
  updateSettings(socketId: string, patch: UpdateSettingsPayload): void {
    const { ref, room } = this.context(socketId);
    const changes = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined),
    ) as Partial<RoomSettings>;
    const next = this.deps.committer.commit(updateSettings(room, ref.playerId, changes));
    this.deps.logger.info({ roomCode: ref.roomCode, ...next.settings }, "Configurações alteradas");
  }

  /**
   * Host inicia uma rodada (do lobby ou como "Nova rodada" no resultado).
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST`, `WRONG_PHASE`, `NOT_ENOUGH_PLAYERS` ou `TOO_MANY_IMPOSTORS`
   */
  start(socketId: string): void {
    const { ref, room } = this.context(socketId);
    try {
      const next = this.deps.committer.commit(startRound(room, ref.playerId, this.deps.random));
      this.deps.logger.info(
        {
          roomCode: ref.roomCode,
          round: next.round?.number,
          players: next.round?.participantIds.length,
          impostorCount: next.round?.impostorIds.length,
          categoryId: next.round?.categoryId,
        },
        "Rodada iniciada",
      );
    } catch (error) {
      if (error instanceof DomainError) {
        this.deps.logger.warn(
          { roomCode: ref.roomCode, reason: error.code },
          "Início de rodada recusado",
        );
      }
      throw error;
    }
  }

  /**
   * Host encerra a conversa; começa o prazo do chute final.
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST` ou `WRONG_PHASE`
   */
  end(socketId: string): void {
    const { ref, room } = this.context(socketId);
    const next = this.deps.committer.commit(endRound(room, ref.playerId, this.deps.clock.now()));
    this.deps.logger.info(
      { roomCode: ref.roomCode, round: next.round?.number },
      "Rodada encerrada",
    );
    this.deps.timers.schedule(
      ref.roomCode,
      LAST_GUESS_TIMER,
      next.settings.lastGuessSeconds * 1000,
      () => this.finish(ref.roomCode, "prazo"),
    );
    this.settleLastGuess(ref.roomCode);
  }

  /**
   * Impostor envia o chute; se era o último que faltava, a rodada fecha.
   *
   * @throws DomainError `NOT_IN_ROOM`, `WRONG_PHASE`, `NOT_IMPOSTOR` ou `ALREADY_GUESSED`
   */
  submitGuess(socketId: string, payload: GuessPayload): void {
    const { ref, room } = this.context(socketId);
    const next = this.deps.committer.commit(submitGuess(room, ref.playerId, payload.guess));
    this.deps.logger.info(
      {
        roomCode: ref.roomCode,
        round: next.round?.number,
        playerId: ref.playerId,
        correct: next.round?.guesses[ref.playerId]?.correct,
      },
      "Chute recebido",
    );
    this.settleLastGuess(ref.roomCode);
  }

  /**
   * Host pula o chute final.
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST` ou `WRONG_PHASE`
   */
  skipGuess(socketId: string): void {
    const { ref, room } = this.context(socketId);
    this.deps.timers.cancel(ref.roomCode, LAST_GUESS_TIMER);
    this.publishResult(this.deps.committer.commit(skipGuess(room, ref.playerId)), "pulado");
  }

  /**
   * Host volta ao lobby a partir do resultado.
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST` ou `WRONG_PHASE`
   */
  backToLobby(socketId: string): void {
    const { ref, room } = this.context(socketId);
    this.deps.committer.commit(backToLobby(room, ref.playerId));
  }

  /**
   * Fecha o chute final se não falta chute de nenhum impostor presente.
   */
  settleLastGuess(roomCode: string): void {
    const room = this.deps.store.get(roomCode);
    if (room?.phase === "LAST_GUESS" && allImpostorsGuessed(room))
      this.finish(roomCode, "todos chutaram");
  }

  /**
   * Leva a rodada ao resultado.
   */
  private finish(roomCode: string, reason: string): void {
    const room = this.deps.store.get(roomCode);
    if (room?.phase !== "LAST_GUESS") return;
    this.deps.timers.cancel(roomCode, LAST_GUESS_TIMER);
    this.publishResult(this.deps.committer.commit(finishRound(room)), reason);
  }

  /**
   * Registra nos logs o fechamento e o resultado da rodada.
   */
  private publishResult(room: Room, reason: string): void {
    this.deps.logger.info(
      { roomCode: room.code, round: room.round?.number, reason },
      "Chute final encerrado",
    );
    this.deps.logger.info(
      { roomCode: room.code, round: room.round?.number, winner: room.round?.winner },
      "Resultado da rodada",
    );
  }

  /**
   * Busca o jogador do socket e a sala dele.
   *
   * @throws DomainError `NOT_IN_ROOM`
   */
  private context(socketId: string): { ref: SessionRef; room: Room } {
    const ref = this.deps.sessions.playerForSocket(socketId);
    const room = ref ? this.deps.store.get(ref.roomCode) : undefined;
    if (!ref || !room) throw new DomainError(ErrorCode.NOT_IN_ROOM);
    return { ref, room };
  }
}

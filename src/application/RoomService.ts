import { randomUUID } from "node:crypto";
import { DomainError } from "../domain/DomainError.js";
import { normalizePlayerName } from "../domain/playerName.js";
import {
  addPlayer,
  createRoom,
  findMember,
  hasActiveMembers,
  hasConnectedPlayers,
  kickPlayer,
  markConnected,
  markDisconnected,
  removePlayer,
  transferHost,
  type Room,
} from "../domain/room.js";
import { generateRoomCode, normalizeRoomCode } from "../domain/roomCode.js";
import { toRoomView } from "../domain/views.js";
import type { Clock } from "../infra/Clock.js";
import type { Logger } from "../infra/logger.js";
import type { Random } from "../infra/Random.js";
import type { RoomStore } from "../infra/RoomStore.js";
import { ErrorCode } from "../protocol/errors.js";
import type { CreateRoomPayload, JoinRoomPayload, KickPlayerPayload } from "../protocol/schemas.js";
import type { JoinResult } from "../protocol/views.js";
import { RoomCommitter } from "./RoomCommitter.js";
import type { RoomTimers } from "./RoomTimers.js";
import type { SessionRef, SessionService } from "./SessionService.js";

export interface RoomNotifier {
  publish(room: Room): void;
  sessionReplaced(socketId: string): void;
  attach(socketId: string, roomCode: string): void;
  detach(socketId: string, roomCode: string): void;
  roomDestroyed(roomCode: string): void;
}

export interface RoomServiceConfig {
  maxRooms: number;
  maxPlayersPerRoom: number;
  hostTransferMs: number;
  emptyRoomTtlMs: number;
}

export interface RoomServiceDeps {
  store: RoomStore;
  sessions: SessionService;
  timers: RoomTimers;
  clock: Clock;
  random: Random;
  notifier: RoomNotifier;
  logger: Logger;
  config: RoomServiceConfig;
  committer?: RoomCommitter;
}

const HOST_TIMER = "host-transfer";
const EMPTY_TIMER = "empty-room";

/**
 * Casos de uso da sala: entrada, saída, remoção e o ciclo de conexão dos jogadores.
 * Toda mudança passa por `commit`, que versiona, grava e publica a sala.
 */
export class RoomService {
  /**
   * Recebe as dependências já construídas.
   */
  constructor(private readonly deps: RoomServiceDeps) {
    this.committer =
      deps.committer ??
      new RoomCommitter(deps.store, deps.notifier, deps.timers, deps.sessions, deps.logger);
  }

  private readonly committer: RoomCommitter;

  /**
   * Cria uma sala com o jogador do socket como host.
   *
   * @throws DomainError `ALREADY_IN_ROOM`, `SERVER_FULL` ou `INVALID_PAYLOAD`
   */
  create(socketId: string, payload: CreateRoomPayload): JoinResult {
    this.assertFreeSocket(socketId);
    const name = normalizePlayerName(payload.playerName);
    if (this.deps.store.count() >= this.deps.config.maxRooms) {
      this.deps.logger.warn({ reason: ErrorCode.SERVER_FULL }, "Criação de sala recusada");
      throw new DomainError(ErrorCode.SERVER_FULL);
    }
    const code = generateRoomCode(this.deps.random, (c) => this.deps.store.has(c));
    const playerId = randomUUID();
    const room = createRoom(code, { id: playerId, name }, this.deps.clock.now());
    this.deps.store.save(room);
    this.deps.logger.info({ roomCode: code, playerId }, "Sala criada");
    const result = this.enter(socketId, room, playerId);
    this.deps.notifier.publish(room);
    return result;
  }

  /**
   * Coloca o jogador do socket numa sala existente.
   *
   * @throws DomainError `ALREADY_IN_ROOM`, `ROOM_NOT_FOUND`, `ROUND_IN_PROGRESS`, `ROOM_FULL`, `NAME_TAKEN` ou `INVALID_PAYLOAD`
   */
  join(socketId: string, payload: JoinRoomPayload): JoinResult {
    this.assertFreeSocket(socketId);
    const code = normalizeRoomCode(payload.roomCode);
    const name = normalizePlayerName(payload.playerName);
    const room = this.requireRoom(code, ErrorCode.ROOM_NOT_FOUND);
    const playerId = randomUUID();
    try {
      const next = addPlayer(
        room,
        { id: playerId, name },
        this.deps.clock.now(),
        this.deps.config.maxPlayersPerRoom,
      );
      const committed = this.commit(next);
      this.deps.logger.info({ roomCode: code, playerId }, "Jogador entrou na sala");
      return this.enter(socketId, committed, playerId);
    } catch (error) {
      if (error instanceof DomainError) {
        this.deps.logger.warn({ roomCode: code, reason: error.code }, "Entrada na sala recusada");
      }
      throw error;
    }
  }

  /**
   * Tira da sala o jogador do socket, por vontade própria.
   *
   * @throws DomainError `NOT_IN_ROOM`
   */
  leave(socketId: string): void {
    const ref = this.requireSocket(socketId);
    const room = this.requireRoom(ref.roomCode, ErrorCode.NOT_IN_ROOM);
    this.deps.sessions.revokePlayer(ref.playerId);
    this.deps.notifier.detach(socketId, ref.roomCode);
    this.deps.logger.info(ref, "Jogador saiu da sala");
    this.afterMembershipChange(removePlayer(room, ref.playerId));
  }

  /**
   * Remove, a pedido do host, um jogador offline.
   *
   * @throws DomainError `NOT_IN_ROOM`, `NOT_HOST`, `CANNOT_KICK_SELF`, `PLAYER_NOT_FOUND` ou `PLAYER_ONLINE`
   */
  kick(socketId: string, payload: KickPlayerPayload): void {
    const ref = this.requireSocket(socketId);
    const room = this.requireRoom(ref.roomCode, ErrorCode.NOT_IN_ROOM);
    try {
      const next = kickPlayer(room, ref.playerId, payload.playerId);
      this.deps.sessions.revokePlayer(payload.playerId);
      this.deps.logger.info(
        { roomCode: ref.roomCode, playerId: payload.playerId, hostId: ref.playerId },
        "Jogador removido pelo host",
      );
      this.afterMembershipChange(next);
    } catch (error) {
      if (error instanceof DomainError) {
        this.deps.logger.warn({ roomCode: ref.roomCode, reason: error.code }, "Remoção recusada");
      }
      throw error;
    }
  }

  /**
   * Liga um socket ao jogador dono do token, derrubando o socket anterior se houver.
   *
   * @throws DomainError `SESSION_EXPIRED` quando o token, a sala ou o jogador não existem mais
   */
  connect(socketId: string, token: string): SessionRef {
    const ref = this.deps.sessions.resolve(token);
    const room = ref ? this.deps.store.get(ref.roomCode) : undefined;
    if (!ref || !room || !findMember(room, ref.playerId)) {
      throw new DomainError(ErrorCode.SESSION_EXPIRED);
    }
    const previous = this.deps.sessions.bindSocket(ref.playerId, socketId);
    if (previous) {
      this.deps.notifier.detach(previous, ref.roomCode);
      this.deps.notifier.sessionReplaced(previous);
    }
    this.deps.notifier.attach(socketId, ref.roomCode);
    this.deps.timers.cancel(ref.roomCode, EMPTY_TIMER);
    if (room.hostId === ref.playerId) this.deps.timers.cancel(ref.roomCode, HOST_TIMER);
    const offlineSince = findMember(room, ref.playerId)?.disconnectedAt;
    this.commit(markConnected(room, ref.playerId));
    this.deps.logger.info(
      { ...ref, offlineMs: offlineSince ? this.deps.clock.now() - offlineSince : 0 },
      "Jogador reconectou",
    );
    return ref;
  }

  /**
   * Trata a queda de um socket; quedas de sockets já substituídos são ignoradas.
   */
  disconnect(socketId: string): void {
    const ref = this.deps.sessions.unbindSocket(socketId);
    if (!ref) return;
    const room = this.deps.store.get(ref.roomCode);
    if (!room || !findMember(room, ref.playerId)) return;
    const next = this.commit(markDisconnected(room, ref.playerId, this.deps.clock.now()));
    this.deps.logger.info(ref, "Jogador desconectou");
    if (next.hostId === ref.playerId) {
      this.deps.timers.schedule(ref.roomCode, HOST_TIMER, this.deps.config.hostTransferMs, () =>
        this.transferHostIfOffline(ref.roomCode),
      );
    }
    this.scheduleEmptyRoomCheck(next);
  }

  /**
   * Registra quem deve ser avisado quando alguém sai ou é removido (a rodada pode precisar fechar).
   */
  onMembershipChange(listener: (roomCode: string) => void): void {
    this.membershipListener = listener;
  }

  private membershipListener: (roomCode: string) => void = () => undefined;

  /**
   * Diz se o token ainda permite voltar a uma sala viva.
   */
  canResume(token: string): boolean {
    const ref = this.deps.sessions.resolve(token);
    const room = ref ? this.deps.store.get(ref.roomCode) : undefined;
    return !!ref && !!room && !!findMember(room, ref.playerId);
  }

  /**
   * Indica se o código corresponde a uma sala e se ela aceita novos jogadores agora.
   */
  roomStatus(rawCode: string): { exists: boolean; joinable: boolean } {
    const room = this.deps.store.get(normalizeRoomCode(rawCode));
    return { exists: !!room, joinable: room?.phase === "LOBBY" };
  }

  /**
   * Conclui a entrada do socket na sala: token, vínculo, canal e resposta.
   */
  private enter(socketId: string, room: Room, playerId: string): JoinResult {
    const sessionToken = this.deps.sessions.issue(room.code, playerId);
    this.deps.sessions.bindSocket(playerId, socketId);
    this.deps.notifier.attach(socketId, room.code);
    return {
      roomCode: room.code,
      playerId,
      sessionToken,
      snapshot: toRoomView(room, playerId, this.deps.clock.now()),
    };
  }

  /**
   * Versiona, grava e publica a nova versão da sala.
   */
  private commit(room: Room): Room {
    return this.committer.commit(room);
  }

  /**
   * Depois que alguém sai: apaga a sala vazia ou publica e confere se ficou sem conectados.
   */
  private afterMembershipChange(room: Room): void {
    if (!hasActiveMembers(room)) {
      this.destroy(room.code, "sem jogadores");
      return;
    }
    this.scheduleEmptyRoomCheck(this.commit(room));
    this.membershipListener(room.code);
  }

  /**
   * Agenda a destruição da sala se não sobrou ninguém conectado.
   */
  private scheduleEmptyRoomCheck(room: Room): void {
    if (hasConnectedPlayers(room)) return;
    this.deps.timers.schedule(room.code, EMPTY_TIMER, this.deps.config.emptyRoomTtlMs, () =>
      this.destroy(room.code, "sem conectados"),
    );
  }

  /**
   * Passa o host adiante se o host atual continua offline.
   */
  private transferHostIfOffline(roomCode: string): void {
    const room = this.deps.store.get(roomCode);
    if (!room) return;
    const host = findMember(room, room.hostId);
    if (host?.connection === "connected") return;
    const next = transferHost(room);
    if (next.hostId === room.hostId) return;
    this.commit(next);
    this.deps.logger.info(
      { roomCode, fromPlayerId: room.hostId, toPlayerId: next.hostId },
      "Host transferido",
    );
  }

  /**
   * Apaga a sala, seus timers e todos os tokens.
   */
  private destroy(roomCode: string, reason: string): void {
    this.committer.destroy(roomCode, reason);
  }

  /**
   * Garante que o socket ainda não está numa sala.
   *
   * @throws DomainError `ALREADY_IN_ROOM`
   */
  private assertFreeSocket(socketId: string): void {
    if (this.deps.sessions.playerForSocket(socketId)) {
      throw new DomainError(ErrorCode.ALREADY_IN_ROOM);
    }
  }

  /**
   * Busca o jogador do socket.
   *
   * @throws DomainError `NOT_IN_ROOM`
   */
  private requireSocket(socketId: string): SessionRef {
    const ref = this.deps.sessions.playerForSocket(socketId);
    if (!ref) throw new DomainError(ErrorCode.NOT_IN_ROOM);
    return ref;
  }

  /**
   * Busca a sala ou lança o código informado.
   */
  private requireRoom(code: string, missing: ErrorCode): Room {
    const room = this.deps.store.get(code);
    if (!room) throw new DomainError(missing);
    return room;
  }
}

import { ErrorCode } from "../protocol/errors.js";
import type { Connection, Phase, PlayerStatus, RoomSettings } from "../protocol/views.js";
import { DomainError } from "./DomainError.js";
import { namesCollide } from "./playerName.js";
import type { UsedWords } from "./words.js";

export interface NewPlayer {
  id: string;
  name: string;
}

export interface Player {
  id: string;
  name: string;
  joinedAt: number;
  connection: Connection;
  disconnectedAt: number | null;
  status: PlayerStatus;
  pendingRemoval: boolean;
}

export interface GuessRecord {
  guess: string;
  correct: boolean;
}

export type Winner = "crew" | "impostors";

export interface RoundState {
  number: number;
  categoryId: string;
  word: string;
  impostorIds: string[];
  participantIds: string[];
  guesses: Record<string, GuessRecord>;
  phaseEndsAt: number | null;
  winner: Winner | null;
}

export interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  players: Player[];
  settings: RoomSettings;
  stateVersion: number;
  createdAt: number;
  round: RoundState | null;
  roundsPlayed: number;
  scores: Record<string, number>;
  usedWords: UsedWords;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  impostorCount: 1,
  categoryId: "mixed",
  lastGuessSeconds: 60,
};

/**
 * Cria uma sala no lobby com o criador como host.
 */
export function createRoom(code: string, host: NewPlayer, now: number): Room {
  return {
    code,
    phase: "LOBBY",
    hostId: host.id,
    players: [newPlayer(host, now)],
    settings: { ...DEFAULT_SETTINGS },
    stateVersion: 1,
    createdAt: now,
    round: null,
    roundsPlayed: 0,
    scores: {},
    usedWords: {},
  };
}

/**
 * Coloca um jogador novo na sala, respeitando fase, lotação e nomes únicos.
 *
 * @throws DomainError `ROUND_IN_PROGRESS`, `ROOM_FULL` ou `NAME_TAKEN`
 */
export function addPlayer(room: Room, player: NewPlayer, now: number, maxPlayers: number): Room {
  if (room.phase !== "LOBBY") throw new DomainError(ErrorCode.ROUND_IN_PROGRESS);
  const members = activeMembers(room);
  if (members.length >= maxPlayers) throw new DomainError(ErrorCode.ROOM_FULL);
  if (members.some((p) => namesCollide(p.name, player.name))) {
    throw new DomainError(ErrorCode.NAME_TAKEN);
  }
  return { ...room, players: [...room.players, newPlayer(player, now)] };
}

/**
 * Marca o jogador como offline, guardando quando caiu.
 */
export function markDisconnected(room: Room, playerId: string, now: number): Room {
  return updatePlayer(room, playerId, { connection: "disconnected", disconnectedAt: now });
}

/**
 * Marca o jogador como online de novo.
 */
export function markConnected(room: Room, playerId: string): Room {
  return updatePlayer(room, playerId, { connection: "connected", disconnectedAt: null });
}

/**
 * Passa o host ao jogador conectado que está há mais tempo na sala; sem candidato, mantém o atual.
 */
export function transferHost(room: Room): Room {
  const candidate = activeMembers(room)
    .filter((p) => p.id !== room.hostId && p.connection === "connected")
    .sort((a, b) => a.joinedAt - b.joinedAt)[0];
  return candidate ? { ...room, hostId: candidate.id } : room;
}

/**
 * Tira o jogador da sala: na hora no lobby, ou como ausente até o fim da rodada.
 */
export function removePlayer(room: Room, playerId: string): Room {
  const next =
    room.phase === "LOBBY"
      ? { ...room, players: room.players.filter((p) => p.id !== playerId) }
      : updatePlayer(room, playerId, {
          pendingRemoval: true,
          connection: "disconnected",
          disconnectedAt: null,
        });
  if (next.hostId !== playerId) return next;
  const transferred = transferHost(next);
  if (transferred.hostId !== playerId) return transferred;
  const anyMember = activeMembers(next)[0];
  return anyMember ? { ...next, hostId: anyMember.id } : next;
}

/**
 * Remove, a pedido do host, um jogador que está offline.
 *
 * @throws DomainError `NOT_HOST`, `CANNOT_KICK_SELF`, `PLAYER_NOT_FOUND` ou `PLAYER_ONLINE`
 */
export function kickPlayer(room: Room, requesterId: string, targetId: string): Room {
  if (room.hostId !== requesterId) throw new DomainError(ErrorCode.NOT_HOST);
  if (requesterId === targetId) throw new DomainError(ErrorCode.CANNOT_KICK_SELF);
  const target = activeMembers(room).find((p) => p.id === targetId);
  if (!target) throw new DomainError(ErrorCode.PLAYER_NOT_FOUND);
  if (target.connection === "connected") throw new DomainError(ErrorCode.PLAYER_ONLINE);
  return removePlayer(room, targetId);
}

/**
 * Indica se ainda resta alguém que faz parte da sala.
 */
export function hasActiveMembers(room: Room): boolean {
  return activeMembers(room).length > 0;
}

/**
 * Indica se há pelo menos um jogador conectado.
 */
export function hasConnectedPlayers(room: Room): boolean {
  return activeMembers(room).some((p) => p.connection === "connected");
}

/**
 * Busca um membro ativo da sala pelo id.
 */
export function findMember(room: Room, playerId: string): Player | undefined {
  return activeMembers(room).find((p) => p.id === playerId);
}

/**
 * Lista os jogadores que ainda fazem parte da sala.
 */
export function activeMembers(room: Room): Player[] {
  return room.players.filter((p) => !p.pendingRemoval);
}

/**
 * Apaga de vez os jogadores que saíram durante a rodada, junto com os pontos deles.
 */
export function purgeDeparted(room: Room): Room {
  const departed = new Set(room.players.filter((p) => p.pendingRemoval).map((p) => p.id));
  if (departed.size === 0) return room;
  return {
    ...room,
    players: room.players.filter((p) => !departed.has(p.id)),
    scores: Object.fromEntries(Object.entries(room.scores).filter(([id]) => !departed.has(id))),
  };
}

/**
 * Monta o registro de um jogador que acabou de entrar.
 */
function newPlayer(player: NewPlayer, now: number): Player {
  return {
    id: player.id,
    name: player.name,
    joinedAt: now,
    connection: "connected",
    disconnectedAt: null,
    status: "active",
    pendingRemoval: false,
  };
}

/**
 * Aplica alterações a um jogador específico, devolvendo uma sala nova.
 */
function updatePlayer(room: Room, playerId: string, changes: Partial<Player>): Room {
  return {
    ...room,
    players: room.players.map((p) => (p.id === playerId ? { ...p, ...changes } : p)),
  };
}

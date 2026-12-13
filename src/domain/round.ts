import type { RandomSource } from "./RandomSource.js";
import { ErrorCode } from "../protocol/errors.js";
import type { RoomSettings } from "../protocol/views.js";
import { DomainError } from "./DomainError.js";
import { isCorrectGuess } from "./guess.js";
import { activeMembers, purgeDeparted, type Room, type RoundState } from "./room.js";
import { findCategory, pickWord } from "./words.js";

export const MIN_PLAYERS = 3;
export const LAST_GUESS_MIN_SECONDS = 30;
export const LAST_GUESS_MAX_SECONDS = 120;
const IMPOSTOR_HIT_POINTS = 2;
const CREW_WIN_POINTS = 1;

/**
 * Maior número de impostores permitido para a quantidade de jogadores conectados.
 */
export function maxImpostors(connected: number): number {
  return Math.max(0, Math.floor((connected - 1) / 2));
}

/**
 * Aplica as configurações escolhidas pelo host para a próxima rodada.
 *
 * @throws DomainError `NOT_HOST`, `WRONG_PHASE` ou `INVALID_PAYLOAD`
 */
export function updateSettings(
  room: Room,
  requesterId: string,
  patch: Partial<RoomSettings>,
): Room {
  assertHost(room, requesterId);
  assertPhase(room, "LOBBY");
  const settings = { ...room.settings, ...patch };
  const valid =
    Number.isInteger(settings.impostorCount) &&
    settings.impostorCount >= 1 &&
    Number.isInteger(settings.lastGuessSeconds) &&
    settings.lastGuessSeconds >= LAST_GUESS_MIN_SECONDS &&
    settings.lastGuessSeconds <= LAST_GUESS_MAX_SECONDS &&
    !!findCategory(settings.categoryId);
  if (!valid) throw new DomainError(ErrorCode.INVALID_PAYLOAD);
  return { ...room, settings };
}

/**
 * Começa uma rodada: sorteia impostores entre os conectados e a palavra da categoria.
 * Offline viram espectadores desta rodada.
 *
 * @throws DomainError `NOT_HOST`, `WRONG_PHASE`, `NOT_ENOUGH_PLAYERS` ou `TOO_MANY_IMPOSTORS`
 */
export function startRound(room: Room, requesterId: string, random: RandomSource): Room {
  assertHost(room, requesterId);
  if (room.phase !== "LOBBY" && room.phase !== "RESULT") {
    throw new DomainError(ErrorCode.WRONG_PHASE);
  }
  const base = purgeDeparted(room);
  const participants = activeMembers(base).filter((p) => p.connection === "connected");
  if (participants.length < MIN_PLAYERS) throw new DomainError(ErrorCode.NOT_ENOUGH_PLAYERS);
  if (base.settings.impostorCount > maxImpostors(participants.length)) {
    throw new DomainError(ErrorCode.TOO_MANY_IMPOSTORS);
  }

  const participantIds = participants.map((p) => p.id);
  const impostorIds = drawImpostors(participantIds, base.settings.impostorCount, random);
  const pick = pickWord(base.settings.categoryId, base.usedWords, random);
  const round: RoundState = {
    number: base.roundsPlayed + 1,
    categoryId: pick.categoryId,
    word: pick.word,
    impostorIds,
    participantIds,
    guesses: {},
    phaseEndsAt: null,
    winner: null,
  };
  return {
    ...base,
    phase: "PLAYING",
    round,
    roundsPlayed: round.number,
    usedWords: pick.used,
    players: base.players.map((p) => ({
      ...p,
      status: participantIds.includes(p.id) ? "active" : "spectator",
    })),
    scores: Object.fromEntries(base.players.map((p) => [p.id, base.scores[p.id] ?? 0])),
  };
}

/**
 * Encerra a conversa: revela os impostores e abre o prazo do chute final.
 *
 * @throws DomainError `NOT_HOST` ou `WRONG_PHASE`
 */
export function endRound(room: Room, requesterId: string, now: number): Room {
  assertHost(room, requesterId);
  assertPhase(room, "PLAYING");
  const round = requireRound(room);
  return {
    ...room,
    phase: "LAST_GUESS",
    round: { ...round, phaseEndsAt: now + room.settings.lastGuessSeconds * 1000 },
  };
}

/**
 * Registra o único chute de um impostor e se ele acertou a palavra.
 *
 * @throws DomainError `WRONG_PHASE`, `NOT_IMPOSTOR` ou `ALREADY_GUESSED`
 */
export function submitGuess(room: Room, playerId: string, guess: string): Room {
  assertPhase(room, "LAST_GUESS");
  const round = requireRound(room);
  if (!round.impostorIds.includes(playerId)) throw new DomainError(ErrorCode.NOT_IMPOSTOR);
  if (round.guesses[playerId]) throw new DomainError(ErrorCode.ALREADY_GUESSED);
  const record = { guess: guess.trim(), correct: isCorrectGuess(guess, round.word) };
  return { ...room, round: { ...round, guesses: { ...round.guesses, [playerId]: record } } };
}

/**
 * Indica se não falta chute de nenhum impostor que ainda está na sala.
 */
export function allImpostorsGuessed(room: Room): boolean {
  const round = room.round;
  if (!round) return true;
  const members = new Set(activeMembers(room).map((p) => p.id));
  return round.impostorIds.every((id) => !members.has(id) || !!round.guesses[id]);
}

/**
 * Fecha a rodada: define o vencedor e distribui os pontos.
 */
export function finishRound(room: Room): Room {
  const round = requireRound(room);
  const hits = round.impostorIds.filter((id) => round.guesses[id]?.correct);
  const winner = hits.length > 0 ? "impostors" : "crew";
  const scores = { ...room.scores };
  const award = (id: string, points: number) => {
    scores[id] = (scores[id] ?? 0) + points;
  };
  if (winner === "impostors") hits.forEach((id) => award(id, IMPOSTOR_HIT_POINTS));
  else
    round.participantIds
      .filter((id) => !round.impostorIds.includes(id))
      .forEach((id) => award(id, CREW_WIN_POINTS));
  return { ...room, phase: "RESULT", scores, round: { ...round, phaseEndsAt: null, winner } };
}

/**
 * Host pula o chute final e vai direto ao resultado.
 *
 * @throws DomainError `NOT_HOST` ou `WRONG_PHASE`
 */
export function skipGuess(room: Room, requesterId: string): Room {
  assertHost(room, requesterId);
  assertPhase(room, "LAST_GUESS");
  return finishRound(room);
}

/**
 * Volta ao lobby depois do resultado, para mudar configurações e receber gente nova.
 *
 * @throws DomainError `NOT_HOST` ou `WRONG_PHASE`
 */
export function backToLobby(room: Room, requesterId: string): Room {
  assertHost(room, requesterId);
  assertPhase(room, "RESULT");
  const base = purgeDeparted(room);
  return {
    ...base,
    phase: "LOBBY",
    round: null,
    players: base.players.map((p) => ({ ...p, status: "active" })),
  };
}

/**
 * Sorteia, sem repetição, quem serão os impostores.
 */
function drawImpostors(ids: string[], count: number, random: RandomSource): string[] {
  const pool = [...ids];
  const chosen: string[] = [];
  for (let i = 0; i < count; i++) {
    const [id] = pool.splice(random.int(pool.length), 1);
    if (id) chosen.push(id);
  }
  return chosen;
}

/**
 * Garante que quem pediu é o host.
 *
 * @throws DomainError `NOT_HOST`
 */
function assertHost(room: Room, requesterId: string): void {
  if (room.hostId !== requesterId) throw new DomainError(ErrorCode.NOT_HOST);
}

/**
 * Garante que a sala está na fase esperada.
 *
 * @throws DomainError `WRONG_PHASE`
 */
function assertPhase(room: Room, phase: Room["phase"]): void {
  if (room.phase !== phase) throw new DomainError(ErrorCode.WRONG_PHASE);
}

/**
 * Devolve a rodada atual, que deve existir nas fases de jogo.
 *
 * @throws DomainError `WRONG_PHASE` se não houver rodada
 */
function requireRound(room: Room): RoundState {
  if (!room.round) throw new DomainError(ErrorCode.WRONG_PHASE);
  return room.round;
}

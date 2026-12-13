import type { CategoryView, Role, RoomView, RoundView } from "../protocol/views.js";
import { activeMembers, type Room, type RoundState } from "./room.js";
import { CATEGORIES, MIXED_CATEGORY_ID, findCategory } from "./words.js";

const CATEGORY_LIST: CategoryView[] = [
  { id: MIXED_CATEGORY_ID, name: findCategory(MIXED_CATEGORY_ID)?.name ?? "" },
  ...CATEGORIES.map((c) => ({ id: c.id, name: c.name })),
];

/**
 * Monta o que um jogador específico pode ver da sala, sem campos internos nem segredos.
 */
export function toRoomView(room: Room, viewerId: string, now: number): RoomView {
  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    meId: viewerId,
    stateVersion: room.stateVersion,
    serverNow: now,
    settings: room.settings,
    players: activeMembers(room).map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connection: p.connection,
      status: p.status,
    })),
    round: room.round ? toRoundView(room, room.round, viewerId) : null,
    scores: room.scores,
    categories: CATEGORY_LIST,
  };
}

/**
 * Recorta a rodada para o papel de quem está vendo: a palavra só vai para a tripulação
 * (e para todos no resultado); impostores só aparecem depois do encerramento.
 */
function toRoundView(room: Room, round: RoundState, viewerId: string): RoundView {
  const myRole = roleOf(round, viewerId);
  const result = room.phase === "RESULT";
  const revealed = result || room.phase === "LAST_GUESS";
  return {
    number: round.number,
    categoryId: round.categoryId,
    categoryName: findCategory(round.categoryId)?.name ?? "",
    myRole,
    secretWord: result || myRole === "crew" ? round.word : null,
    impostorCount: round.impostorIds.length,
    impostors: revealed
      ? round.impostorIds.map((id) => {
          const record = round.guesses[id];
          return {
            id,
            name: room.players.find((p) => p.id === id)?.name ?? "",
            guessed: !!record,
            guess: result ? (record?.guess ?? null) : null,
            correct: result ? (record?.correct ?? false) : null,
          };
        })
      : null,
    phaseEndsAt: round.phaseEndsAt,
    winner: round.winner,
  };
}

/**
 * Papel do jogador na rodada.
 */
function roleOf(round: RoundState, playerId: string): Role {
  if (round.impostorIds.includes(playerId)) return "impostor";
  return round.participantIds.includes(playerId) ? "crew" : "spectator";
}

export type Phase = "LOBBY" | "PLAYING" | "LAST_GUESS" | "RESULT";
export type Connection = "connected" | "disconnected";
export type PlayerStatus = "active" | "spectator";

export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  connection: Connection;
  status: PlayerStatus;
}

export interface RoomSettings {
  impostorCount: number;
  categoryId: string;
  lastGuessSeconds: number;
}

export type Role = "crew" | "impostor" | "spectator";
export type Winner = "crew" | "impostors";

export interface ImpostorView {
  id: string;
  name: string;
  guessed: boolean;
  guess: string | null;
  correct: boolean | null;
}

export interface RoundView {
  number: number;
  categoryId: string;
  categoryName: string;
  myRole: Role;
  secretWord: string | null;
  impostorCount: number;
  impostors: ImpostorView[] | null;
  phaseEndsAt: number | null;
  winner: Winner | null;
}

export interface CategoryView {
  id: string;
  name: string;
}

export interface RoomView {
  code: string;
  phase: Phase;
  hostId: string;
  meId: string;
  players: PlayerView[];
  settings: RoomSettings;
  stateVersion: number;
  serverNow: number;
  round: RoundView | null;
  scores: Record<string, number>;
  categories: CategoryView[];
}

export interface JoinResult {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: RoomView;
}

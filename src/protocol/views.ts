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

export interface RoomView {
  code: string;
  phase: Phase;
  hostId: string;
  meId: string;
  players: PlayerView[];
  settings: RoomSettings;
  stateVersion: number;
  serverNow: number;
}

export interface JoinResult {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: RoomView;
}

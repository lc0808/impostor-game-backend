import type { Ack } from "./errors.js";
import type {
  CreateRoomPayload,
  GuessPayload,
  JoinRoomPayload,
  KickPlayerPayload,
  UpdateSettingsPayload,
} from "./schemas.js";
import type { JoinResult, RoomView } from "./views.js";

export interface ClientToServerEvents {
  "room:create": (payload: CreateRoomPayload, ack: (res: Ack<JoinResult>) => void) => void;
  "room:join": (payload: JoinRoomPayload, ack: (res: Ack<JoinResult>) => void) => void;
  "room:leave": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
  "room:kick": (payload: KickPlayerPayload, ack: (res: Ack<null>) => void) => void;
  "room:updateSettings": (payload: UpdateSettingsPayload, ack: (res: Ack<null>) => void) => void;
  "round:start": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
  "round:end": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
  "guess:submit": (payload: GuessPayload, ack: (res: Ack<null>) => void) => void;
  "round:skipGuess": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
  "room:backToLobby": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
}

export interface ServerToClientEvents {
  "room:snapshot": (view: RoomView) => void;
  "session:replaced": () => void;
}

export interface HandshakeAuth {
  sessionToken?: string;
  protocolVersion: number;
}

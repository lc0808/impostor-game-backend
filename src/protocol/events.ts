import type { Ack } from "./errors.js";
import type { CreateRoomPayload, JoinRoomPayload, KickPlayerPayload } from "./schemas.js";
import type { JoinResult, RoomView } from "./views.js";

export interface ClientToServerEvents {
  "room:create": (payload: CreateRoomPayload, ack: (res: Ack<JoinResult>) => void) => void;
  "room:join": (payload: JoinRoomPayload, ack: (res: Ack<JoinResult>) => void) => void;
  "room:leave": (payload: Record<string, never>, ack: (res: Ack<null>) => void) => void;
  "room:kick": (payload: KickPlayerPayload, ack: (res: Ack<null>) => void) => void;
}

export interface ServerToClientEvents {
  "room:snapshot": (view: RoomView) => void;
  "session:replaced": () => void;
}

export interface HandshakeAuth {
  sessionToken?: string;
  protocolVersion: number;
}

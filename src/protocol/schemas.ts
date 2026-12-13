import { z } from "zod";

export const PLAYER_NAME_MAX = 20;
export const ROOM_CODE_LENGTH = 5;

const playerName = z.string().max(200);

export const createRoomSchema = z.object({ playerName });
export const joinRoomSchema = z.object({ roomCode: z.string().max(20), playerName });
export const kickPlayerSchema = z.object({ playerId: z.uuid() });
export const emptySchema = z.object({}).optional();

export type CreateRoomPayload = z.infer<typeof createRoomSchema>;
export type JoinRoomPayload = z.infer<typeof joinRoomSchema>;
export type KickPlayerPayload = z.infer<typeof kickPlayerSchema>;

import { z } from "zod";

export const PLAYER_NAME_MAX = 20;
export const ROOM_CODE_LENGTH = 5;

const playerName = z.string().max(200);

export const createRoomSchema = z.object({ playerName });
export const joinRoomSchema = z.object({ roomCode: z.string().max(20), playerName });
export const kickPlayerSchema = z.object({ playerId: z.uuid() });
export const updateSettingsSchema = z
  .object({
    impostorCount: z.int().min(1).max(7).optional(),
    categoryId: z.string().max(30).optional(),
    lastGuessSeconds: z.int().min(30).max(120).optional(),
  })
  .strict();
export const guessSchema = z.object({ guess: z.string().trim().min(1).max(40) });
export const emptySchema = z.object({}).optional();

export type CreateRoomPayload = z.infer<typeof createRoomSchema>;
export type JoinRoomPayload = z.infer<typeof joinRoomSchema>;
export type KickPlayerPayload = z.infer<typeof kickPlayerSchema>;
export type UpdateSettingsPayload = z.infer<typeof updateSettingsSchema>;
export type GuessPayload = z.infer<typeof guessSchema>;

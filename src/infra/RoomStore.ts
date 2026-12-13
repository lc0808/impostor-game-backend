import type { Room } from "../domain/room.js";

export interface RoomStore {
  get(code: string): Room | undefined;
  save(room: Room): void;
  delete(code: string): void;
  has(code: string): boolean;
  count(): number;
}

/**
 * Guarda as salas na memória do processo.
 */
export class InMemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, Room>();

  /**
   * Busca a sala pelo código.
   */
  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /**
   * Grava a versão atual da sala.
   */
  save(room: Room): void {
    this.rooms.set(room.code, room);
  }

  /**
   * Apaga a sala.
   */
  delete(code: string): void {
    this.rooms.delete(code);
  }

  /**
   * Indica se o código pertence a uma sala viva.
   */
  has(code: string): boolean {
    return this.rooms.has(code);
  }

  /**
   * Quantidade de salas vivas.
   */
  count(): number {
    return this.rooms.size;
  }
}

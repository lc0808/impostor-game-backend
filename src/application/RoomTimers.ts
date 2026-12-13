import type { Clock, TimerHandle } from "../infra/Clock.js";

/**
 * Agendamentos por sala e por chave, para nunca haver dois timers do mesmo tipo numa sala.
 */
export class RoomTimers {
  private readonly handles = new Map<string, TimerHandle>();

  /**
   * Injeta o relógio usado para agendar.
   */
  constructor(private readonly clock: Clock) {}

  /**
   * Agenda a função, substituindo um agendamento anterior com a mesma chave.
   */
  schedule(roomCode: string, key: string, delayMs: number, callback: () => void): void {
    this.cancel(roomCode, key);
    const id = timerId(roomCode, key);
    const handle = this.clock.setTimer(() => {
      this.handles.delete(id);
      callback();
    }, delayMs);
    this.handles.set(id, handle);
  }

  /**
   * Cancela o agendamento da chave na sala.
   */
  cancel(roomCode: string, key: string): void {
    const id = timerId(roomCode, key);
    const handle = this.handles.get(id);
    if (handle) this.clock.clearTimer(handle);
    this.handles.delete(id);
  }

  /**
   * Cancela todos os agendamentos da sala.
   */
  cancelAll(roomCode: string): void {
    const prefix = `${roomCode}:`;
    for (const id of [...this.handles.keys()]) {
      if (id.startsWith(prefix)) this.cancel(roomCode, id.slice(prefix.length));
    }
  }

  /**
   * Indica se há agendamento pendente para a chave na sala.
   */
  has(roomCode: string, key: string): boolean {
    return this.handles.has(timerId(roomCode, key));
  }
}

/**
 * Monta a chave interna do agendamento.
 */
function timerId(roomCode: string, key: string): string {
  return `${roomCode}:${key}`;
}

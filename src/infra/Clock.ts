export type TimerHandle = { readonly id: number };

export interface Clock {
  now(): number;
  setTimer(callback: () => void, delayMs: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
}

/**
 * Relógio real usado em produção.
 */
export class SystemClock implements Clock {
  private readonly timers = new Map<number, NodeJS.Timeout>();
  private nextId = 1;

  /**
   * Devolve o horário atual em epoch ms.
   */
  now(): number {
    return Date.now();
  }

  /**
   * Agenda a execução da função após o atraso informado.
   */
  setTimer(callback: () => void, delayMs: number): TimerHandle {
    const id = this.nextId++;
    const timeout = setTimeout(() => {
      this.timers.delete(id);
      callback();
    }, delayMs);
    timeout.unref();
    this.timers.set(id, timeout);
    return { id };
  }

  /**
   * Cancela um agendamento ainda pendente.
   */
  clearTimer(handle: TimerHandle): void {
    clearTimeout(this.timers.get(handle.id));
    this.timers.delete(handle.id);
  }
}

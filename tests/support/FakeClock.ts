import type { Clock, TimerHandle } from "../../src/infra/Clock.js";

interface Pending {
  id: number;
  at: number;
  callback: () => void;
}

/**
 * Relógio controlado pelo teste: o tempo só anda com `advance`.
 */
export class FakeClock implements Clock {
  private pending: Pending[] = [];
  private nextId = 1;

  constructor(private current = 1_000_000) {}

  /**
   * Devolve o horário simulado.
   */
  now(): number {
    return this.current;
  }

  /**
   * Agenda a função para o horário simulado futuro.
   */
  setTimer(callback: () => void, delayMs: number): TimerHandle {
    const id = this.nextId++;
    this.pending.push({ id, at: this.current + delayMs, callback });
    return { id };
  }

  /**
   * Cancela um agendamento pendente.
   */
  clearTimer(handle: TimerHandle): void {
    this.pending = this.pending.filter((p) => p.id !== handle.id);
  }

  /**
   * Avança o tempo executando, em ordem, os agendamentos que vencerem.
   */
  advance(ms: number): void {
    const target = this.current + ms;
    for (;;) {
      const next = this.pending
        .filter((p) => p.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.pending = this.pending.filter((p) => p !== next);
      this.current = next.at;
      next.callback();
    }
    this.current = target;
  }
}

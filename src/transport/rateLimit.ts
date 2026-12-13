import type { Clock } from "../infra/Clock.js";

export interface RateLimitOptions {
  capacity: number;
  refillMs: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

/**
 * Limita ações por chave (socket ou IP) com balde de fichas que se recarrega ao longo do tempo.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  /**
   * Define o tamanho do balde e o tempo para recarregá-lo por inteiro.
   */
  constructor(
    private readonly clock: Clock,
    private readonly options: RateLimitOptions,
  ) {}

  /**
   * Consome uma ficha da chave e diz se a ação pode seguir.
   */
  allow(key: string): boolean {
    const now = this.clock.now();
    const bucket = this.buckets.get(key) ?? { tokens: this.options.capacity, updatedAt: now };
    const refill = ((now - bucket.updatedAt) / this.options.refillMs) * this.options.capacity;
    const tokens = Math.min(this.options.capacity, bucket.tokens + refill);
    const allowed = tokens >= 1;
    this.buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, updatedAt: now });
    return allowed;
  }

  /**
   * Descarta o balde da chave, por exemplo quando o socket cai.
   */
  forget(key: string): void {
    this.buckets.delete(key);
  }
}

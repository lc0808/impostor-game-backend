import { pino } from "pino";
import { RoomCommitter } from "../../src/application/RoomCommitter.js";
import { RoomService, type RoomNotifier } from "../../src/application/RoomService.js";
import { RoundService } from "../../src/application/RoundService.js";
import { RoomTimers } from "../../src/application/RoomTimers.js";
import { SessionService } from "../../src/application/SessionService.js";
import type { Room } from "../../src/domain/room.js";
import { InMemoryRoomStore } from "../../src/infra/RoomStore.js";
import { FakeClock } from "./FakeClock.js";
import { FakeRandom } from "./FakeRandom.js";

/**
 * Notificador que só registra o que seria enviado aos clientes.
 */
export class RecordingNotifier implements RoomNotifier {
  published: Room[] = [];
  replaced: string[] = [];
  attached: [string, string][] = [];
  detached: [string, string][] = [];
  destroyed: string[] = [];

  /** Registra a publicação da sala. */
  publish(room: Room): void {
    this.published.push(room);
  }

  /** Registra o socket substituído. */
  sessionReplaced(socketId: string): void {
    this.replaced.push(socketId);
  }

  /** Registra a entrada do socket no canal. */
  attach(socketId: string, roomCode: string): void {
    this.attached.push([socketId, roomCode]);
  }

  /** Registra a saída do socket do canal. */
  detach(socketId: string, roomCode: string): void {
    this.detached.push([socketId, roomCode]);
  }

  /** Registra a destruição da sala. */
  roomDestroyed(roomCode: string): void {
    this.destroyed.push(roomCode);
  }
}

/**
 * Monta o RoomService com dependências falsas e limites pequenos para teste.
 */
export function createHarness(
  overrides: Partial<{ maxRooms: number; maxPlayersPerRoom: number }> = {},
  randomInts: number[] = [],
) {
  const clock = new FakeClock();
  const store = new InMemoryRoomStore();
  const sessions = new SessionService(new FakeRandom());
  const notifier = new RecordingNotifier();
  const timers = new RoomTimers(clock);
  const logger = pino({ level: "silent" });
  const random = new FakeRandom(randomInts);
  const committer = new RoomCommitter(store, notifier, timers, sessions, logger);
  const service = new RoomService({
    store,
    sessions,
    timers,
    clock,
    random: new FakeRandom(),
    notifier,
    logger,
    committer,
    config: {
      maxRooms: 500,
      maxPlayersPerRoom: 15,
      hostTransferMs: 60_000,
      emptyRoomTtlMs: 600_000,
      ...overrides,
    },
  });
  const rounds = new RoundService({ store, sessions, timers, clock, random, committer, logger });
  service.onMembershipChange((code) => rounds.settleLastGuess(code));
  return { clock, store, sessions, notifier, service, rounds };
}

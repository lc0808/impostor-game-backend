import { createHash } from "node:crypto";
import type { Random } from "../infra/Random.js";

export interface SessionRef {
  roomCode: string;
  playerId: string;
}

const TOKEN_BYTES = 32;

/**
 * Guarda as credenciais de reconexão e qual socket está ativo para cada jogador.
 * Tokens ficam indexados pelo hash, nunca em texto puro.
 */
export class SessionService {
  private readonly byTokenHash = new Map<string, SessionRef>();
  private readonly tokenHashByPlayer = new Map<string, string>();
  private readonly socketByPlayer = new Map<string, string>();
  private readonly playerBySocket = new Map<string, SessionRef>();

  /**
   * Injeta a fonte de aleatoriedade dos tokens.
   */
  constructor(private readonly random: Random) {}

  /**
   * Cria o token secreto que permite ao jogador voltar à sala.
   */
  issue(roomCode: string, playerId: string): string {
    const token = this.random.bytes(TOKEN_BYTES).toString("base64url");
    const hash = hashToken(token);
    this.byTokenHash.set(hash, { roomCode, playerId });
    this.tokenHashByPlayer.set(playerId, hash);
    return token;
  }

  /**
   * Descobre a qual jogador o token pertence, ou null se não vale mais.
   */
  resolve(token: string): SessionRef | null {
    return this.byTokenHash.get(hashToken(token)) ?? null;
  }

  /**
   * Invalida o token do jogador e esquece o socket dele.
   */
  revokePlayer(playerId: string): void {
    const hash = this.tokenHashByPlayer.get(playerId);
    if (hash) this.byTokenHash.delete(hash);
    this.tokenHashByPlayer.delete(playerId);
    const socketId = this.socketByPlayer.get(playerId);
    if (socketId) this.playerBySocket.delete(socketId);
    this.socketByPlayer.delete(playerId);
  }

  /**
   * Invalida os tokens de todos os jogadores da sala.
   */
  revokeRoom(roomCode: string): void {
    for (const ref of [...this.byTokenHash.values()]) {
      if (ref.roomCode === roomCode) this.revokePlayer(ref.playerId);
    }
  }

  /**
   * Torna o socket o canal ativo do jogador e devolve o socket que ele substituiu.
   */
  bindSocket(playerId: string, socketId: string): string | null {
    const hash = this.tokenHashByPlayer.get(playerId);
    const ref = hash ? this.byTokenHash.get(hash) : undefined;
    if (!ref) return null;
    const previous = this.socketByPlayer.get(playerId) ?? null;
    if (previous) this.playerBySocket.delete(previous);
    this.socketByPlayer.set(playerId, socketId);
    this.playerBySocket.set(socketId, ref);
    return previous;
  }

  /**
   * Desliga o socket do jogador; devolve null se o socket não era o ativo.
   */
  unbindSocket(socketId: string): SessionRef | null {
    const ref = this.playerBySocket.get(socketId);
    if (!ref) return null;
    this.playerBySocket.delete(socketId);
    this.socketByPlayer.delete(ref.playerId);
    return ref;
  }

  /**
   * Diz a qual jogador o socket ativo pertence.
   */
  playerForSocket(socketId: string): SessionRef | null {
    return this.playerBySocket.get(socketId) ?? null;
  }

  /**
   * Devolve o socket ativo do jogador, se houver.
   */
  socketForPlayer(playerId: string): string | null {
    return this.socketByPlayer.get(playerId) ?? null;
  }
}

/**
 * Calcula o hash usado como chave do token.
 */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

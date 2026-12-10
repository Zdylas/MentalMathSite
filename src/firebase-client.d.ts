import type { TestRecord } from './types';
import type { LeaderboardDuration, LeaderboardEntry } from './leaderboard';

export interface ScoreAccount {
  uid: string;
  email: string | null;
  listen(update: (records: unknown[], fromCache: boolean, pending: boolean) => void,
    error: (error: Error) => void): () => void;
  save(round: TestRecord): Promise<void>;
  clear(): Promise<void>;
  syncLeaderboard(rounds: TestRecord[]): Promise<void>;
}

export function connectFirebase(
  config: Record<string, string>,
  accountChanged: (account: ScoreAccount | null) => void,
  reportError: (error: Error) => void,
): {
  stop(): void;
  signIn(): Promise<unknown>;
  signOut(): Promise<void>;
  listenLeaderboard(duration: LeaderboardDuration,
    update: (entries: LeaderboardEntry[], fromCache: boolean) => void, error: (error: Error) => void): () => void;
};

import type { Ranges, TestRecord } from './types';

export const leaderboardDurations = [30, 60, 120] as const;
export type LeaderboardDuration = typeof leaderboardDurations[number];
export const displayNameChangeLimit = 3;

export interface ScoreProfile {
  displayName: string;
  nameChangesUsed: number;
}

const standardRanges: Ranges = {
  add_left_min: 2,
  add_left_max: 100,
  add_right_min: 2,
  add_right_max: 100,
  mul_left_min: 2,
  mul_left_max: 12,
  mul_right_min: 2,
  mul_right_max: 100,
};

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  hasCustomDisplayName: true;
  duration: LeaderboardDuration;
  score: number;
  qpm: number;
  accuracy: number | null;
  ts: number;
  roundId: string;
}

export function qualifiesForLeaderboard(round: TestRecord): round is TestRecord & { duration: LeaderboardDuration } {
  return leaderboardDurations.some(duration => duration === round.duration)
    && round.ops?.add === true && round.ops.sub === true && round.ops.mul === true && round.ops.div === true
    && Object.entries(standardRanges).every(([key, value]) => round.ranges?.[key as keyof Ranges] === value);
}

export function normalizeDisplayName(input: string) {
  const name = input.trim();
  if (!/^[^@]{2,24}$/u.test(name) || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(input)) {
    throw new Error('Use 2–24 characters without @ or line breaks.');
  }
  return name;
}

function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry) {
  return b.score - a.score || (b.accuracy ?? -1) - (a.accuracy ?? -1)
    || a.ts - b.ts || compareIds(a.uid, b.uid) || compareIds(a.roundId, b.roundId);
}

function compareIds(a: string, b: string) {
  return Number(a > b) - Number(a < b);
}

export function bestLeaderboardEntries(rounds: TestRecord[], uid: string, displayName: string) {
  const best = new Map<LeaderboardDuration, LeaderboardEntry>();
  for (const round of rounds) {
    if (!qualifiesForLeaderboard(round) || !/^[A-Za-z0-9_-]{1,120}$/.test(round.id)
      || !(Number.isInteger(round.score) && round.score >= 0 && round.score <= Number.MAX_SAFE_INTEGER)
      || round.qpm !== round.score / (round.duration / 60)
      || !(round.accuracy === null || (round.accuracy >= 0 && round.accuracy <= 100))
      || !(Math.abs(round.ts) <= 8640000000000000)) continue;
    const entry: LeaderboardEntry = {
      uid, displayName, hasCustomDisplayName: true, duration: round.duration, score: round.score, qpm: round.qpm,
      accuracy: round.accuracy, ts: round.ts, roundId: round.id,
    };
    const previous = best.get(entry.duration);
    if (!previous || compareEntries(entry, previous) < 0) best.set(entry.duration, entry);
  }
  return best;
}

export function sameLeaderboardEntry(a?: LeaderboardEntry, b?: LeaderboardEntry) {
  return a === b || (!!a && !!b && a.uid === b.uid && a.displayName === b.displayName
    && a.hasCustomDisplayName === b.hasCustomDisplayName
    && a.duration === b.duration && a.score === b.score && a.qpm === b.qpm
    && a.accuracy === b.accuracy && a.ts === b.ts && a.roundId === b.roundId);
}

export function rankLeaderboardEntries(entries: LeaderboardEntry[], duration: LeaderboardDuration) {
  const best = new Map<string, LeaderboardEntry>();
  for (const entry of entries) {
    if (entry.duration !== duration) continue;
    const previous = best.get(entry.uid);
    if (!previous || compareEntries(entry, previous) < 0) best.set(entry.uid, entry);
  }
  return [...best.values()].sort(compareEntries);
}

export interface Reward {
  xp: number;
  coins: number;
}

const BASE_XP = 10;
const STREAK_BONUS_THRESHOLD = 3;

export const STRICT_ABANDON_PENALTY = 5;

export function abandonPenaltyDelta(currentCoins: number): number {
  return -Math.min(STRICT_ABANDON_PENALTY, Math.max(0, Math.floor(currentCoins)));
}

export function rewardForSession(streakDays: number): Reward {
  const bonus =
    streakDays >= STREAK_BONUS_THRESHOLD ? Math.min(streakDays, 10) : 0;
  return { xp: BASE_XP + bonus, coins: 1 };
}

export interface LevelInfo {
  level: number;
  intoLevelXp: number;
  levelSpanXp: number;
}

export function levelForXp(xp: number): LevelInfo {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  while (remaining >= 50 * level) {
    remaining -= 50 * level;
    level += 1;
  }
  return { level, intoLevelXp: remaining, levelSpanXp: 50 * level };
}

export function streakFromDays(days: string[], today: string): number {
  const sorted = [...days].sort().reverse();
  if (sorted.length === 0) return 0;

  const yesterday = dayOffset(today, -1);
  let cursor: string;
  if (sorted[0] === today) {
    cursor = today;
  } else if (sorted[0] === yesterday) {
    cursor = yesterday;
  } else {
    return 0;
  }

  let streak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = dayOffset(cursor, -1);
    if (sorted[i] === prev) {
      cursor = prev;
      streak += 1;
    } else if (sorted[i] < cursor) {
      break;
    }
  }
  return streak;
}

export function longestStreakFrom(days: string[]): number {
  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of sorted) {
    if (prev !== null && dayOffset(day, -1) === prev) {
      run += 1;
    } else {
      run = 1;
    }
    prev = day;
    if (run > longest) longest = run;
  }
  return longest;
}

function dayOffset(day: string, offset: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + offset);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

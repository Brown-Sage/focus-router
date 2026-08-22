export const HELPER_VERSION = 2;

export interface HelperVersionInfo {
  version?: number;
}

export function isHelperCompatible(
  status: HelperVersionInfo | null | undefined,
): boolean {
  return status?.version === HELPER_VERSION;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (v: string): number[] =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10));
  const candidateParts = parse(candidate);
  const currentParts = parse(current);
  if (
    candidateParts.some((n) => !Number.isFinite(n)) ||
    currentParts.some((n) => !Number.isFinite(n))
  ) {
    return false;
  }
  for (let i = 0; i < Math.max(candidateParts.length, currentParts.length); i++) {
    const diff = (candidateParts[i] ?? 0) - (currentParts[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

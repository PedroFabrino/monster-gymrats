import type { BrandId, Challenge, CheckInStatus } from "@/types/domain";

export interface EligibilityCheckIn {
  readonly id: string;
  readonly memberId: string;
  readonly brand: BrandId;
  readonly flavorId: string | null;
  readonly consumedAt: string;
  readonly status: CheckInStatus;
}

export type EligibilityChallenge = Pick<Challenge, "brandRule" | "startsAt" | "endsAt">;

export function isCounted(checkIn: Pick<EligibilityCheckIn, "status">): boolean {
  return checkIn.status !== "voided";
}

export function isMonsterCheckIn(checkIn: Pick<EligibilityCheckIn, "brand" | "status">): boolean {
  return checkIn.brand === "monster" && isCounted(checkIn);
}

export function isOffBrand(checkIn: Pick<EligibilityCheckIn, "brand">): boolean {
  return checkIn.brand !== "monster";
}

export function isChallengeActiveAt(
  challenge: Pick<Challenge, "startsAt" | "endsAt">,
  iso: string,
): boolean {
  const targetMs = Date.parse(iso);
  const startMs = Date.parse(challenge.startsAt);
  const endMs = Date.parse(challenge.endsAt);
  if (!Number.isFinite(targetMs) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return false;
  }
  return targetMs >= startMs && targetMs <= endMs;
}

export function brandAllowed(challenge: Pick<Challenge, "brandRule">, brand: BrandId): boolean {
  return challenge.brandRule === "multi_brand" || brand === "monster";
}

export function isEligibleForChallenge(
  checkIn: EligibilityCheckIn,
  challenge: EligibilityChallenge,
): boolean {
  return (
    isCounted(checkIn) &&
    brandAllowed(challenge, checkIn.brand) &&
    isChallengeActiveAt(challenge, checkIn.consumedAt)
  );
}

/** Deduplicates Check-Ins by ID and filters to records eligible for a Challenge (and optional Member). */
export function dedupeEligibleCheckIns(
  checkIns: readonly EligibilityCheckIn[],
  challenge: EligibilityChallenge,
  memberId?: string,
): readonly EligibilityCheckIn[] {
  const seen = new Set<string>();
  const filtered: EligibilityCheckIn[] = [];
  for (const checkIn of checkIns) {
    if (seen.has(checkIn.id)) continue;
    seen.add(checkIn.id);
    if (memberId !== undefined && checkIn.memberId !== memberId) continue;
    if (isEligibleForChallenge(checkIn, challenge)) filtered.push(checkIn);
  }
  return filtered;
}

import { ME_ID } from "@/data/mock-data";
import { createCheckIn, evaluateCheckInTiming, type CreateCheckInInput } from "@/domain/check-in";
import type { ShareOption } from "@/domain/fanout";
import { addHours, hoursBetween } from "@/domain/time";
import type { PostCheckInPayload } from "@/state/app-state";
import type { CheckIn, GroupShare, StoredCheckIn } from "@/types/domain";
import { priceToCents, type CheckInDraft } from "./draft";

export interface BuildCheckInPayloadInput {
  readonly draft: CheckInDraft;
  readonly options: readonly ShareOption[];
  readonly seq: number;
  readonly nowIso: string;
  readonly realNowIso?: string;
  readonly memberId?: string;
}

function resolveLocalTiming(draft: CheckInDraft, stateNowIso: string, realNowIso?: string) {
  const uploaded = draft.uploadedPhoto;
  if (uploaded === null) {
    return {
      consumedAt: addHours(stateNowIso, -draft.retroHours),
      retroactive: draft.retroHours >= 1,
    };
  }
  const evalNow = realNowIso ?? stateNowIso;
  const timing = evaluateCheckInTiming({
    consumedAt: addHours(evalNow, -draft.retroHours),
    exifCapturedAt: uploaded.exifCapturedAt,
    postedAt: evalNow,
  });
  if (!timing.ok) {
    return {
      consumedAt: addHours(stateNowIso, -draft.retroHours),
      retroactive: draft.retroHours >= 1,
    };
  }
  const elapsedHours = Math.min(24, Math.max(0, hoursBetween(timing.effectiveConsumedAt, evalNow)));
  return {
    consumedAt: addHours(stateNowIso, -elapsedHours),
    retroactive: timing.retroactive,
  };
}

function attachUploadedFields(base: CheckIn, draft: CheckInDraft): CheckIn {
  const uploaded = draft.uploadedPhoto;
  if (uploaded === null) return base;
  return {
    ...base,
    photoDataUrl: uploaded.dataUrl,
    ...(uploaded.exifCapturedAt === null ? {} : { exifCapturedAt: uploaded.exifCapturedAt }),
  };
}

function requestNameForDraft(draft: CheckInDraft): string | null {
  return draft.flavorId === null ? (draft.request?.name.trim() ?? null) : null;
}

function buildFingerprint(id: string, draft: CheckInDraft) {
  const uploaded = draft.uploadedPhoto;
  return uploaded === null
    ? undefined
    : { checkInId: id, sha256: uploaded.sha256, pHash: uploaded.pHash };
}

function requestForDraft(draft: CheckInDraft) {
  return draft.flavorId === null && draft.request !== null
    ? { name: draft.request.name.trim(), series: draft.request.series }
    : null;
}

/** Builds optimistic Check-In payload and shares for local AppState updates. */
export function buildCheckInPayload(input: BuildCheckInPayloadInput): PostCheckInPayload {
  const { draft, options, seq, nowIso, realNowIso } = input;
  const id = `ci-new-${seq}`;
  const timing = resolveLocalTiming(draft, nowIso, realNowIso);
  const baseCheckIn = createCheckIn({
    id,
    memberId: input.memberId ?? ME_ID,
    brand: draft.brand,
    flavorId: draft.flavorId,
    requestedFlavorName: requestNameForDraft(draft),
    volumeMl: draft.volumeMl,
    rating: draft.rating,
    priceCents: priceToCents(draft.priceText),
    caption: draft.caption.trim(),
    consumedAt: timing.consumedAt,
    postedAt: nowIso,
    scene: draft.preset.scene,
    unverified: draft.unverified,
    retroactive: timing.retroactive,
  });
  const shares = options
    .filter((o) => o.selected)
    .map((o) => ({ checkInId: id, targetType: o.targetType, targetId: o.targetId }));
  return {
    checkIn: attachUploadedFields(baseCheckIn, draft),
    shares,
    flavorRequest: requestForDraft(draft),
    fingerprint: buildFingerprint(id, draft),
  };
}

/** Maps an uploaded CheckInDraft against real wall time to a POST /api/check-ins payload. */
export function buildCreateCheckInApiInput(
  draft: CheckInDraft,
  realNowIso: string,
  options?: readonly ShareOption[],
): CreateCheckInInput | null {
  const uploaded = draft.uploadedPhoto;
  if (uploaded === null) return null;
  const visionDetectedCan = draft.result.kind !== "non_can" && !draft.unverified;
  const clubIds = (options ?? [])
    .filter((o) => o.targetType === "club" && o.selected)
    .map((o) => o.targetId);
  return {
    flavorId: draft.flavorId,
    brand: draft.brand,
    volumeMl: draft.volumeMl,
    rating: draft.rating,
    priceCents: priceToCents(draft.priceText),
    caption: draft.caption.trim(),
    consumedAt: addHours(realNowIso, -draft.retroHours),
    photoDataUrl: uploaded.dataUrl,
    photoPhash: uploaded.pHash,
    exifCapturedAt: uploaded.exifCapturedAt,
    visionDetectedCan,
    overrideUnverified: draft.unverified,
    flavorRequest: requestForDraft(draft),
    clubIds,
  };
}

/** Syncs server-assigned IDs, flags, Group Shares, and fingerprint CheckIn ID onto a local payload. */
export function applyServerCheckInToPayload(
  payload: PostCheckInPayload,
  serverCheckIn: StoredCheckIn,
  serverShares?: readonly GroupShare[],
): PostCheckInPayload {
  const checkInId = serverCheckIn.id;
  const nonClubShares = payload.shares
    .filter((s) => s.targetType !== "club")
    .map((s) => ({ ...s, checkInId }));
  const shares =
    serverShares === undefined
      ? payload.shares.map((s) => ({ ...s, checkInId }))
      : [...serverShares, ...nonClubShares];
  return {
    ...payload,
    checkIn: {
      ...payload.checkIn,
      id: checkInId,
      flavorId: serverCheckIn.status === "pending_flavor" ? null : serverCheckIn.flavorId,
      retroactive: serverCheckIn.retroactive,
      unverified: serverCheckIn.unverified,
      status: serverCheckIn.status,
    },
    shares,
    fingerprint:
      payload.fingerprint === undefined ? undefined : { ...payload.fingerprint, checkInId },
  };
}

/** Buckets an EXIF timestamp difference into the closest retroactive preset pill. */
export function inferRetroHours(exifCapturedAt: string | null, realNowIso: string): number {
  if (exifCapturedAt === null) return 0;
  const diff = hoursBetween(exifCapturedAt, realNowIso);
  if (diff < 1) return 0;
  return [1, 3, 6, 12, 24].find((bucket) => bucket >= Math.ceil(diff)) ?? 24;
}

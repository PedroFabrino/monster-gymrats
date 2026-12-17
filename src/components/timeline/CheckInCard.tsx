"use client";

import type { CheckIn, Club, Flavor, Member, ReactionKind } from "@/types/domain";
import { Avatar } from "@/components/ui/Avatar";
import { BadgeChip } from "@/components/ui/BadgeChip";
import { StarRating } from "@/components/ui/Controls";
import { FlavorPill } from "@/components/ui/FlavorPill";
import { formatPrice } from "@/domain/check-in";
import { checkInContextualBadges } from "@/domain/timeline";
import { formatRelative } from "@/domain/time";
import { useAppState } from "@/state/AppStateProvider";
import { flavorById, memberById } from "@/state/selectors";
import { CanMediaImage } from "./CanMediaImage";
import { DisputeCard } from "./DisputeCard";
import { ReactionBar } from "./ReactionBar";

function CheckInBadges({ checkIn }: { readonly checkIn: CheckIn }) {
  const badges = checkInContextualBadges({
    brand: checkIn.brand,
    consumedAt: checkIn.consumedAt,
    postedAt: checkIn.postedAt,
    exifCapturedAt: checkIn.exifCapturedAt,
    retroactive: checkIn.retroactive,
    unverified: checkIn.unverified,
    status: checkIn.status,
    hasOpenDispute: checkIn.dispute?.status === "open",
  });
  if (badges.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {badges.map((badge) => (
        <BadgeChip key={`${badge.kind}:${badge.label}`} kind={badge.kind}>
          {badge.label}
        </BadgeChip>
      ))}
    </div>
  );
}

function CheckInHeader({
  author,
  flair,
  postedAt,
  nowIso,
  rating,
}: {
  readonly author: Member | undefined;
  readonly flair: Flavor | undefined;
  readonly postedAt: string;
  readonly nowIso: string;
  readonly rating: number;
}) {
  return (
    <header className="flex items-center gap-3 p-3">
      {author !== undefined && <Avatar member={author} size="sm" />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          {author?.displayName ?? "Unknown"}
          {flair !== undefined && (
            <span
              className="truncate rounded px-1.5 py-px text-[10px] font-medium"
              style={{ color: flair.accent, background: `${flair.accent}18` }}
            >
              {flair.name}
            </span>
          )}
        </p>
        <p className="metric text-[11px] text-ink-faint">{formatRelative(postedAt, nowIso)} ago</p>
      </div>
      <StarRating value={rating} size="sm" />
    </header>
  );
}

function heroAltText(checkIn: CheckIn, flavor: Flavor | undefined): string {
  return flavor?.name ?? checkIn.requestedFlavorName ?? "Can Check-In";
}

function CheckInPhotoFrame({
  checkIn,
  flavor,
  photoUrl,
}: {
  readonly checkIn: CheckIn;
  readonly flavor: Flavor | undefined;
  readonly photoUrl?: string | null | undefined;
}) {
  const price = formatPrice(checkIn.priceCents);
  return (
    <div className="relative">
      <CanMediaImage
        photoDataUrl={checkIn.photoDataUrl}
        photoUrl={photoUrl}
        scene={checkIn.scene}
        flavor={flavor}
        alt={heroAltText(checkIn, flavor)}
        className="aspect-[4/3] w-full"
        voided={checkIn.status === "voided"}
      />
      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        {flavor !== undefined ? (
          <FlavorPill flavor={flavor} volumeMl={checkIn.volumeMl} />
        ) : (
          <span className="rounded-full border border-series-reserve/50 bg-void/80 px-3 py-1.5 text-xs font-medium text-series-reserve backdrop-blur">
            {checkIn.requestedFlavorName ?? "Unknown flavor"} • Flavor Request
          </span>
        )}
        {price !== null && (
          <span className="metric rounded-full bg-void/80 px-2.5 py-1.5 text-xs text-ink backdrop-blur">
            {price}
          </span>
        )}
      </div>
    </div>
  );
}

export interface CheckInCardProps {
  readonly checkIn: CheckIn;
  readonly club: Club | null;
  readonly authorOverride?: Member | undefined;
  readonly membersOverride?: ReadonlyMap<string, Member> | undefined;
  readonly nowIsoOverride?: string | undefined;
  readonly photoUrl?: string | null | undefined;
  readonly onToggleReaction?: ((kind: ReactionKind) => void | Promise<boolean | void>) | undefined;
  readonly onOpenComments?: (() => void) | undefined;
}

export function CheckInCard(props: CheckInCardProps) {
  const { state } = useAppState();
  const { checkIn, club } = props;
  const author = props.authorOverride ?? memberById(state, checkIn.memberId);
  const flavor = flavorById(checkIn.flavorId);
  const flair = author === undefined ? undefined : flavorById(author.signatureFlavorId);
  return (
    <article
      className={`card overflow-hidden animate-pop-in ${checkIn.status === "voided" ? "opacity-70" : ""}`}
    >
      <CheckInHeader
        author={author}
        flair={flair}
        postedAt={checkIn.postedAt}
        nowIso={props.nowIsoOverride ?? state.nowIso}
        rating={checkIn.rating}
      />
      <CheckInPhotoFrame checkIn={checkIn} flavor={flavor} photoUrl={props.photoUrl} />
      <div className="flex flex-col gap-3 p-3">
        <CheckInBadges checkIn={checkIn} />
        {checkIn.caption !== "" && <p className="text-sm text-ink">{checkIn.caption}</p>}
        {checkIn.dispute !== null && (
          <DisputeCard
            checkIn={checkIn}
            club={club}
            membersById={props.membersOverride}
            nowIsoOverride={props.nowIsoOverride}
          />
        )}
        <ReactionBar
          checkIn={checkIn}
          clubId={club?.id ?? null}
          nowIsoOverride={props.nowIsoOverride}
          onToggleReaction={props.onToggleReaction}
          onOpenComments={props.onOpenComments}
        />
      </div>
    </article>
  );
}

"use client";

import { Info, Users } from "lucide-react";
import { Segmented } from "@/components/ui/Controls";
import type { ClubVsClubMode } from "@/domain/scoring";
import { SCORING_HINT, SCORING_LABEL } from "@/domain/scoring";
import type {
  ChallengeClubStanding,
  ChallengeDetailView,
  ChallengeIndividualStanding,
} from "@/domain/challenge";
import { daysUntil, formatDateRange } from "@/domain/time";
import { RankRow } from "@/components/ui/RankRow";
import type { Challenge, Club, Member } from "@/types/domain";
import { BrandRulePill, CapPill } from "./ChallengeCard";
import { ChallengeDetailSkeleton, ChallengeStandingsSkeleton } from "./ChallengeSkeletons";

const ORDINAL = ["1st", "2nd", "3rd"];

export function ChallengeOverview({
  challenge,
  nowIso,
}: {
  readonly challenge: Challenge;
  readonly nowIso: string;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        <BrandRulePill challenge={challenge} />
        <CapPill cap={challenge.dailyPointCap} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Scoring", SCORING_LABEL[challenge.scoring]],
          ["Players", challenge.playerCount.toLocaleString("en-US")],
          ["Ends in", `${daysUntil(nowIso, challenge.endsAt)}d`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-carbon p-2.5">
            <p className="text-[10px] uppercase tracking-wider text-ink-faint">{label}</p>
            <p className="metric mt-0.5 text-sm font-bold">{value}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-muted">
        {SCORING_HINT[challenge.scoring]} • {formatDateRange(challenge.startsAt, challenge.endsAt)}
      </p>
    </>
  );
}

export function CapExplainer({
  detail,
  meId,
}: {
  readonly detail: ChallengeDetailView;
  readonly meId: string;
}) {
  const { challenge, viewerCapNotice, individualStandings, unlockedFlavorIds } = detail;
  const capped = challenge.scoring === "total_cans" || challenge.scoring === "flavor_hunter";
  if (!capped || viewerCapNotice.cansToday <= challenge.dailyPointCap) return null;
  const nth = ORDINAL[viewerCapNotice.cansToday - 1] ?? `${viewerCapNotice.cansToday}th`;
  const viewerUnlocked =
    individualStandings.find((row) => row.memberId === meId)?.unlockedFlavors ??
    unlockedFlavorIds.length;
  return (
    <div className="flex gap-3 rounded-2xl border border-status-unverified/40 bg-status-unverified/[0.08] p-3 text-xs leading-5 text-ink">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-unverified" />
      <p>
        <span className="font-bold text-status-unverified">
          Daily Point Cap ({challenge.dailyPointCap}/day):
        </span>{" "}
        Your {nth} can today gave +0 volume points here, but still counted +1 to Flavor Counts
        across {viewerUnlocked} unlocked Flavor Dex slot{viewerUnlocked === 1 ? "" : "s"}!
      </p>
    </div>
  );
}

function standingToMember(row: ChallengeIndividualStanding): Member {
  return {
    id: row.memberId,
    displayName: row.displayName,
    handle: row.handle,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  };
}

function ClubStandingsList({
  rows,
  mode,
  myClubIds,
}: {
  readonly rows: readonly ChallengeClubStanding[];
  readonly mode: ClubVsClubMode;
  readonly myClubIds: ReadonlySet<string>;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-ink-muted">
        No Clubs enrolled yet. Enroll your Club below to enter Club vs. Club standings.
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-1.5">
      {rows.map((row) => (
        <RankRow
          key={row.clubId}
          rank={row.rank}
          name={row.name}
          value={(mode === "average" ? row.averagePoints : row.totalPoints).toLocaleString("en-US")}
          sub={`${row.memberCount} members${mode === "average" ? " • pts / member" : ""}`}
          highlight={myClubIds.has(row.clubId)}
        />
      ))}
    </ol>
  );
}

export function ChallengeStandings({
  detail,
  view,
  meId,
  myClubIds,
}: {
  readonly detail: ChallengeDetailView;
  readonly view: "individual" | ClubVsClubMode;
  readonly meId: string;
  readonly myClubIds: ReadonlySet<string>;
}) {
  if (view !== "individual") {
    const clubRows = view === "average" ? detail.clubAverageStandings : detail.clubTotalStandings;
    return <ClubStandingsList rows={clubRows} mode={view} myClubIds={myClubIds} />;
  }
  if (detail.individualStandings.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-ink-muted">
        No competitors yet. Join to claim Rank #1.
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-1.5">
      {detail.individualStandings.slice(0, 15).map((row) => (
        <RankRow
          key={row.memberId}
          rank={row.rank}
          name={row.displayName}
          member={row.isPreviewRival === true ? undefined : standingToMember(row)}
          value={row.points}
          sub={row.cappedOut > 0 ? `${row.cappedOut} cans past the cap` : undefined}
          highlight={row.memberId === meId}
        />
      ))}
    </ol>
  );
}

export function ClubEnrollmentSection(input: {
  readonly adminClubs: readonly Club[];
  readonly enrolledClubIds: readonly string[];
  readonly busyClubId: string | null;
  readonly onToggleClub: (clubId: string, enroll: boolean) => void;
}) {
  if (input.adminClubs.length === 0) return null;
  const enrolledSet = new Set(input.enrolledClubIds);
  return (
    <section className="card p-3">
      <h3 className="eyebrow mb-2 flex items-center gap-1.5">
        <Users className="h-3.5 w-3.5 text-volt" /> Enroll Your Club
      </h3>
      <ul className="flex flex-col gap-2">
        {input.adminClubs.map((club) => {
          const enrolled = enrolledSet.has(club.id);
          return (
            <li key={club.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold">{club.name}</span>
              <button
                type="button"
                disabled={input.busyClubId !== null}
                onClick={() => input.onToggleClub(club.id, !enrolled)}
                className={
                  enrolled ? "btn-ghost px-3 py-1 text-xs" : "btn-primary px-3 py-1 text-xs"
                }
              >
                {input.busyClubId === club.id
                  ? "Saving..."
                  : enrolled
                    ? "Leave Club Entry"
                    : "Enter Club"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const VIEWS: readonly { readonly value: "individual" | ClubVsClubMode; readonly label: string }[] =
  [
    { value: "individual", label: "Individual" },
    { value: "total", label: "Club vs. Club (Total)" },
    { value: "average", label: "(Average)" },
  ];

function ActionErrorAlert({ message }: { readonly message: string | null }) {
  if (message === null) return null;
  return (
    <p role="alert" className="rounded-xl bg-status-dispute/10 p-3 text-xs text-status-dispute">
      {message}
    </p>
  );
}

export function ChallengeDetailBody(input: {
  readonly detail: ChallengeDetailView;
  readonly nowIso: string;
  readonly view: "individual" | ClubVsClubMode;
  readonly meId: string;
  readonly canEnrollClubs: boolean;
  readonly myClubIds: ReadonlySet<string>;
  readonly adminClubs: readonly Club[];
  readonly busyClubId: string | null;
  readonly actionError: string | null;
  readonly onView: (v: "individual" | ClubVsClubMode) => void;
  readonly onToggleClub: (clubId: string, enroll: boolean) => void;
}) {
  const { detail } = input;
  const community = detail.challenge.scope === "community";
  return (
    <div className="flex flex-col gap-4">
      <ActionErrorAlert message={input.actionError} />
      <ChallengeOverview challenge={detail.challenge} nowIso={input.nowIso} />
      {detail.challenge.joined && <CapExplainer detail={detail} meId={input.meId} />}
      {community && <Segmented options={VIEWS} value={input.view} onChange={input.onView} />}
      <ChallengeStandings
        detail={detail}
        view={community ? input.view : "individual"}
        meId={input.meId}
        myClubIds={input.myClubIds}
      />
      {input.canEnrollClubs && community && (
        <ClubEnrollmentSection
          adminClubs={input.adminClubs}
          enrolledClubIds={detail.enrolledClubIds}
          busyClubId={input.busyClubId}
          onToggleClub={input.onToggleClub}
        />
      )}
    </div>
  );
}

/** Known fields (when available) followed by skeletons while the detail loads. */
export function ChallengeLoadingPreview({
  preview,
  nowIso,
}: {
  readonly preview: Challenge | undefined;
  readonly nowIso: string;
}) {
  if (preview === undefined) return <ChallengeDetailSkeleton />;
  return (
    <div className="flex flex-col gap-4">
      <ChallengeOverview challenge={preview} nowIso={nowIso} />
      <ChallengeStandingsSkeleton />
    </div>
  );
}

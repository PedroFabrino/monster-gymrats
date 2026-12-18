"use client";

import { Crown } from "lucide-react";
import { useState } from "react";
import type { Club, Member, TimeWindow } from "@/types/domain";
import { Segmented, Toggle } from "@/components/ui/Controls";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { ProgressBar } from "@/components/ui/Progress";
import { RankRow } from "@/components/ui/RankRow";
import type { ClubDetailView, ClubFlavorCountItem } from "@/domain/club";
import { TIME_WINDOW_LABEL } from "@/domain/time";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberId } from "@/state/clubs-state";
import { flavorById } from "@/state/selectors";
import { useClubDetail } from "@/state/useClubs";
import { LeaderboardSkeleton } from "./ClubSkeletons";

const WINDOWS: readonly { readonly value: TimeWindow; readonly label: string }[] = (
  ["all", "year", "month", "week"] as const
).map((value) => ({ value, label: TIME_WINDOW_LABEL[value] }));

function CrownBadge({ count }: { readonly count: number }) {
  if (count <= 0) return undefined;
  return (
    <span className="inline-flex items-center gap-1 text-series-rehab">
      <Crown className="h-3 w-3 fill-current" /> {count} Flavor Champion crown
      {count === 1 ? "" : "s"}
    </span>
  );
}

function FlavorChampionTag({
  championName,
  championCount,
}: {
  readonly championName: string | null;
  readonly championCount: number;
}) {
  if (championName === null) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-series-rehab">
      <Crown className="h-3 w-3 fill-current" /> {championName} ({championCount})
    </span>
  );
}

function FlavorBreakdownRow({
  item,
  max,
  championName,
}: {
  readonly item: ClubFlavorCountItem;
  readonly max: number;
  readonly championName: string | null;
}) {
  const flavor = flavorById(item.flavorId);
  return (
    <li>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium">
          <span className="metric mr-1 text-ink-faint">#{item.rank}</span>
          {flavor?.name ?? item.flavorId}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <FlavorChampionTag championName={championName} championCount={item.championCount} />
          <span className="metric text-ink-muted">{item.count}</span>
        </span>
      </div>
      <ProgressBar pct={(item.count / max) * 100} color={flavor?.color ?? "#95D600"} />
    </li>
  );
}

function FlavorBreakdown({
  flavors,
  members,
  offBrand,
  onToggleOffBrand,
}: {
  readonly flavors: readonly ClubFlavorCountItem[];
  readonly members: readonly Member[];
  readonly offBrand: boolean;
  readonly onToggleOffBrand: () => void;
}) {
  const topFlavor = flavors[0]?.count ?? 1;
  const memberName = (id: string | null) =>
    id === null ? null : (members.find((m) => m.id === id)?.displayName ?? "Member");

  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="eyebrow">Flavor Counts</h3>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          Off-Brand
          <Toggle checked={offBrand} onChange={onToggleOffBrand} label="Show Off-Brand Flavors" />
        </label>
      </div>
      {flavors.length === 0 ? (
        <p className="py-4 text-center text-xs text-ink-muted">No cans logged in this window.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {flavors.slice(0, 8).map((f) => (
            <FlavorBreakdownRow
              key={f.flavorId}
              item={f}
              max={topFlavor}
              championName={memberName(f.championMemberId)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LeaderboardMembers({
  detail,
  meId,
}: {
  readonly detail: ClubDetailView;
  readonly meId: string;
}) {
  return (
    <section>
      <h3 className="eyebrow mb-2">Cans logged</h3>
      <ol className="flex flex-col gap-1.5">
        {detail.leaderboard.map((r) => {
          const member = detail.members.find((m) => m.id === r.memberId);
          return (
            <RankRow
              key={r.memberId}
              rank={r.rank}
              name={member?.displayName ?? "Member"}
              member={member}
              value={r.count}
              highlight={r.memberId === meId}
              sub={CrownBadge({ count: r.crowns })}
            />
          );
        })}
      </ol>
    </section>
  );
}

function LeaderboardLoaded({
  detail,
  meId,
  offBrand,
  onToggleOffBrand,
}: {
  readonly detail: ClubDetailView;
  readonly meId: string;
  readonly offBrand: boolean;
  readonly onToggleOffBrand: () => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <LeaderboardMembers detail={detail} meId={meId} />
      <FlavorBreakdown
        flavors={offBrand ? detail.offBrandFlavorCounts : detail.flavorCounts}
        members={detail.members}
        offBrand={offBrand}
        onToggleOffBrand={onToggleOffBrand}
      />
    </div>
  );
}

export function ClubLeaderboard({ club }: { readonly club: Club }) {
  const auth = useAuth();
  const [window, setWindow] = useState<TimeWindow>("month");
  const [offBrand, setOffBrand] = useState(false);
  const detailState = useClubDetail(club.id, window);
  const meId = activeMemberId({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });

  if (detailState.mode !== "ready" && detailState.mode !== "loading") {
    return (
      <p role="alert" className="px-4 pt-8 text-center text-sm text-status-dispute">
        {detailState.mode === "error" ? detailState.message : "Unable to load standings"}
      </p>
    );
  }
  const detail = detailState.mode === "ready" ? detailState.data : null;
  return (
    <div className="flex flex-col gap-5 px-4 pt-4">
      <Segmented options={WINDOWS} value={window} onChange={setWindow} />
      <RevealOnLoad loading={detail === null} skeleton={<LeaderboardSkeleton />} label="standings">
        {detail !== null && (
          <LeaderboardLoaded
            detail={detail}
            meId={meId}
            offBrand={offBrand}
            onToggleOffBrand={() => setOffBrand((v) => !v)}
          />
        )}
      </RevealOnLoad>
    </div>
  );
}

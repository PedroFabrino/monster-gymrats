"use client";

import { Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { CheckIn, Club, Member, StoredCheckIn } from "@/types/domain";
import { CanPhoto } from "@/components/ui/CanArt";
import { ChipRow } from "@/components/ui/Controls";
import { useAppState } from "@/state/AppStateProvider";
import { useUi } from "@/state/UiProvider";
import { clubFeed, flavorById, memberById, type FeedItem } from "@/state/selectors";
import { CheckInCard } from "./CheckInCard";
import { ChatBubble, SystemEvent } from "./FeedEvents";

type Filter = "all" | "check_ins" | "media";
const PAGE = 20;

const FILTERS: readonly { readonly value: Filter; readonly label: string }[] = [
  { value: "all", label: "All Activity" },
  { value: "check_ins", label: "Check-Ins Only" },
  { value: "media", label: "Media Gallery" },
];

function MediaGallery({ items }: { readonly items: readonly FeedItem[] }) {
  const { openSheet } = useUi();
  const photos = items.flatMap((i) => (i.kind === "check_in" ? [i.checkIn] : [])).toReversed();
  return (
    <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-2xl">
      {photos.slice(0, 60).map((c) => {
        const flavor = flavorById(c.flavorId);
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => openSheet({ kind: "comments", checkInId: c.id })}
            className="press"
            aria-label={`Open ${flavor?.name ?? "Check-In"}`}
          >
            <CanPhoto
              scene={c.scene}
              color={flavor?.color ?? "#A3E635"}
              accent={flavor?.accent ?? "#0A0B0E"}
              className="aspect-square w-full"
              voided={c.status === "voided"}
            />
          </button>
        );
      })}
    </div>
  );
}

function ChatInput({ club }: { readonly club: Club }) {
  const { dispatch } = useAppState();
  const [body, setBody] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim() === "") return;
    dispatch({ type: "send_chat", clubId: club.id, body });
    setBody("");
  };
  return (
    <form
      onSubmit={submit}
      className="sticky bottom-[84px] z-10 mx-4 mt-4 flex items-center gap-2 rounded-2xl border border-hairline bg-graphite/95 p-1.5 shadow-2xl backdrop-blur"
    >
      <input
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={`Message ${club.name}...`}
        aria-label="Chat message"
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none"
      />
      <button
        type="submit"
        disabled={body.trim() === ""}
        aria-label="Send"
        className="press rounded-xl bg-volt p-2.5 text-void disabled:opacity-30"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  );
}

function storedToCheckIn(s: StoredCheckIn): CheckIn {
  return {
    id: s.id,
    memberId: s.memberId,
    brand: s.brand,
    flavorId: s.flavorId === "" ? null : s.flavorId,
    requestedFlavorName: s.requestedFlavorName,
    volumeMl: s.volumeMl,
    rating: s.rating ?? 5,
    priceCents: s.priceCents,
    caption: s.caption,
    consumedAt: s.consumedAt,
    postedAt: s.postedAt,
    ...(s.exifCapturedAt === null ? {} : { exifCapturedAt: s.exifCapturedAt }),
    retroactive: s.retroactive,
    unverified: s.unverified,
    status: s.status,
    scene: "gym",
    reactions: { bolt: [], heart: [], siren: [] },
    comments: [],
    dispute: null,
  };
}

function FeedRow({
  item,
  club,
  liveMembersById,
  liveNowIso,
}: {
  readonly item: FeedItem;
  readonly club: Club;
  readonly liveMembersById: ReadonlyMap<string, Member> | undefined;
  readonly liveNowIso: string | undefined;
}) {
  const { state } = useAppState();
  if (item.kind === "check_in") {
    return (
      <CheckInCard
        checkIn={item.checkIn}
        club={club}
        authorOverride={liveMembersById?.get(item.checkIn.memberId)}
        nowIsoOverride={liveNowIso}
      />
    );
  }
  if (item.kind === "system") return <SystemEvent body={item.body} />;
  return (
    <ChatBubble
      author={memberById(state, item.memberId)}
      body={item.body}
      postedAt={item.postedAt}
      nowIso={state.nowIso}
    />
  );
}

function TimelineList({
  items,
  club,
  liveMembersById,
  liveNowIso,
  hasMore,
  onMore,
}: {
  readonly items: readonly FeedItem[];
  readonly club: Club;
  readonly liveMembersById: ReadonlyMap<string, Member> | undefined;
  readonly liveNowIso: string | undefined;
  readonly hasMore: boolean;
  readonly onMore: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {hasMore && (
        <button type="button" className="btn-ghost self-center !py-2 text-xs" onClick={onMore}>
          Show earlier activity
        </button>
      )}
      {items.map((item) => (
        <FeedRow
          key={item.id}
          item={item}
          club={club}
          liveMembersById={liveMembersById}
          liveNowIso={liveNowIso}
        />
      ))}
      {items.length === 0 && (
        <p className="py-12 text-center text-sm text-ink-muted">
          No activity yet. Post the first Check-In!
        </p>
      )}
    </div>
  );
}

function buildTimelineFeed(
  liveCheckIns: readonly StoredCheckIn[] | undefined,
  state: ReturnType<typeof useAppState>["state"],
  clubId: string,
): readonly FeedItem[] {
  if (liveCheckIns === undefined) return clubFeed(state, clubId);
  return liveCheckIns
    .map((s) => ({
      kind: "check_in" as const,
      id: s.id,
      postedAt: s.postedAt,
      checkIn: storedToCheckIn(s),
    }))
    .toSorted((a, b) => a.postedAt.localeCompare(b.postedAt));
}

function useTimelineModel(input: {
  readonly clubId: string;
  readonly liveCheckIns: readonly StoredCheckIn[] | undefined;
  readonly liveMembers: readonly Member[] | undefined;
}) {
  const { state } = useAppState();
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [liveNowIso] = useState(() => new Date().toISOString());
  const endRef = useRef<HTMLDivElement>(null);
  const liveMembersById = useMemo(
    () =>
      input.liveMembers === undefined
        ? undefined
        : new Map(input.liveMembers.map((m) => [m.id, m])),
    [input.liveMembers],
  );
  const feed = useMemo(
    () => buildTimelineFeed(input.liveCheckIns, state, input.clubId),
    [input.liveCheckIns, state, input.clubId],
  );
  const filtered = filter === "check_ins" ? feed.filter((i) => i.kind === "check_in") : feed;
  const lastId = feed.at(-1)?.id;

  useEffect(() => {
    if (filter !== "media") endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId, filter]);

  return {
    filter,
    setFilter,
    limit,
    showMore: () => setLimit((l) => l + PAGE),
    endRef,
    liveNowIso: input.liveCheckIns === undefined ? undefined : liveNowIso,
    liveMembersById,
    feed,
    filtered,
  };
}

export function TimelineTab({
  club,
  liveCheckIns,
  liveMembers,
}: {
  readonly club: Club;
  readonly liveCheckIns?: readonly StoredCheckIn[];
  readonly liveMembers?: readonly Member[];
}) {
  const model = useTimelineModel({ clubId: club.id, liveCheckIns, liveMembers });
  return (
    <div className="pt-3">
      <div className="px-4">
        <ChipRow options={FILTERS} value={model.filter} onChange={model.setFilter} />
      </div>
      <div className="mt-4 px-4">
        {model.filter === "media" ? (
          <MediaGallery items={model.feed} />
        ) : (
          <TimelineList
            items={model.filtered.slice(-model.limit)}
            club={club}
            liveMembersById={model.liveMembersById}
            liveNowIso={model.liveNowIso}
            hasMore={model.filtered.length > model.limit}
            onMore={model.showMore}
          />
        )}
        <div ref={model.endRef} />
      </div>
      {model.filter !== "media" && liveCheckIns === undefined && <ChatInput club={club} />}
    </div>
  );
}

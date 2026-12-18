"use client";

import { Send } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Club, Member, ReactionKind } from "@/types/domain";
import { TimelineSkeleton } from "@/components/clubs/ClubSkeletons";
import { ChipRow } from "@/components/ui/Controls";
import { RevealOnLoad } from "@/components/ui/RevealOnLoad";
import { filterClubTimelineItems, type TimelineFilter } from "@/domain/timeline";
import { flavorById } from "@/state/selectors";
import {
  useClubTimeline,
  useClubTimelineActions,
  type DisplayTimelineItem,
} from "@/state/useClubTimeline";
import { useUi } from "@/state/UiProvider";
import { CanMediaImage } from "./CanMediaImage";
import { CheckInCard } from "./CheckInCard";
import { ChatBubble, SystemEvent } from "./FeedEvents";

const PAGE = 20;

const FILTERS: readonly { readonly value: TimelineFilter; readonly label: string }[] = [
  { value: "all", label: "All Activity" },
  { value: "check_ins", label: "Check-Ins Only" },
  { value: "media", label: "Media Gallery" },
];

type CheckInTimelineItem = Extract<DisplayTimelineItem, { readonly kind: "check_in" }>;

function MediaGalleryTile({
  item,
  onOpen,
}: {
  readonly item: CheckInTimelineItem;
  readonly onOpen: () => void;
}) {
  const flavor = flavorById(item.checkIn.flavorId);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="press"
      aria-label={`Open ${flavor?.name ?? "Check-In"}`}
    >
      <CanMediaImage
        photoDataUrl={item.checkIn.photoDataUrl}
        photoUrl={item.photoUrl}
        scene={item.checkIn.scene}
        flavor={flavor}
        alt={flavor?.name ?? item.checkIn.requestedFlavorName ?? "Check-In"}
        className="aspect-square w-full"
        voided={item.checkIn.status === "voided"}
      />
    </button>
  );
}

function MediaGallery({
  items,
  clubId,
}: {
  readonly items: readonly DisplayTimelineItem[];
  readonly clubId: string;
}) {
  const { openSheet } = useUi();
  const photos = items.flatMap((i) => (i.kind === "check_in" ? [i] : []));
  if (photos.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-ink-muted">
        No Check-In photos shared in this Club yet.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-2xl">
      {photos.slice(0, 60).map((item) => (
        <MediaGalleryTile
          key={item.id}
          item={item}
          onOpen={() => openSheet({ kind: "comments", checkInId: item.checkIn.id, clubId })}
        />
      ))}
    </div>
  );
}

function useChatComposer(onSend: (body: string) => Promise<string | null>) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (body.trim() === "" || busy) return;
    setBusy(true);
    try {
      const err = await onSend(body);
      if (err === null) setBody("");
    } finally {
      setBusy(false);
    }
  };
  return { body, setBody, busy, submit };
}

function ChatInput({
  clubName,
  onSend,
}: {
  readonly clubName: string;
  readonly onSend: (body: string) => Promise<string | null>;
}) {
  const composer = useChatComposer(onSend);
  return (
    <form
      onSubmit={(e) => void composer.submit(e)}
      className="sticky bottom-[calc(max(env(safe-area-inset-bottom),8px)-36px)] z-10 mx-4 mb-[calc(max(env(safe-area-inset-bottom),8px)-36px)] mt-4 flex items-center gap-2 rounded-2xl border border-hairline bg-graphite/95 p-1.5 shadow-2xl backdrop-blur"
    >
      <input
        value={composer.body}
        onChange={(e) => composer.setBody(e.target.value)}
        placeholder={`Message ${clubName}...`}
        aria-label="Chat message"
        maxLength={500}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none"
      />
      <button
        type="submit"
        disabled={composer.busy || composer.body.trim() === ""}
        aria-label="Send"
        className="press rounded-xl bg-volt p-2.5 text-void disabled:opacity-30"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  );
}

interface FeedRowCtx {
  readonly club: Club;
  readonly membersById: ReadonlyMap<string, Member>;
  readonly nowIso: string;
  readonly meId: string;
  readonly onToggleReaction: (
    checkInId: string,
    kind: ReactionKind,
  ) => void | Promise<boolean | void>;
}

function FeedRow({ item, ctx }: { readonly item: DisplayTimelineItem; readonly ctx: FeedRowCtx }) {
  if (item.kind === "check_in") {
    return (
      <CheckInCard
        checkIn={item.checkIn}
        club={ctx.club}
        authorOverride={ctx.membersById.get(item.checkIn.memberId)}
        membersOverride={ctx.membersById}
        nowIsoOverride={ctx.nowIso}
        photoUrl={item.photoUrl}
        onToggleReaction={(kind) => ctx.onToggleReaction(item.checkIn.id, kind)}
      />
    );
  }
  if (item.kind === "system") return <SystemEvent body={item.body} />;
  return (
    <ChatBubble
      author={ctx.membersById.get(item.memberId)}
      body={item.body}
      postedAt={item.postedAt}
      nowIso={ctx.nowIso}
      isMine={item.memberId === ctx.meId}
    />
  );
}

function TimelineList(
  input: FeedRowCtx & {
    readonly items: readonly DisplayTimelineItem[];
    readonly hasMore: boolean;
    readonly onMore: () => void;
  },
) {
  return (
    <div className="flex flex-col gap-4">
      {input.hasMore && (
        <button
          type="button"
          className="btn-ghost self-center !py-2 text-xs"
          onClick={input.onMore}
        >
          Show earlier activity
        </button>
      )}
      {input.items.map((item) => (
        <FeedRow key={item.id} item={item} ctx={input} />
      ))}
      {input.items.length === 0 && (
        <p className="py-12 text-center text-sm text-ink-muted">
          No activity yet. Post the first Check-In!
        </p>
      )}
    </div>
  );
}

function useTimelineTabController(clubId: string) {
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const [limit, setLimit] = useState(PAGE);
  const endRef = useRef<HTMLDivElement>(null);
  const timeline = useClubTimeline(clubId);
  const actions = useClubTimelineActions(clubId);
  const membersById = useMemo(
    () => new Map(timeline.members.map((m) => [m.id, m])),
    [timeline.members],
  );
  const filtered = useMemo(
    () => filterClubTimelineItems(timeline.items, filter),
    [timeline.items, filter],
  );
  const lastId = timeline.items.at(-1)?.id;

  const shownFilter = useRef(filter);
  useLayoutEffect(() => {
    if (shownFilter.current !== filter) {
      shownFilter.current = filter;
      const main = endRef.current?.closest("main");
      if (main) main.scrollTop = 0;
      return;
    }
    if (filter !== "media") endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId, filter]);

  return {
    filter,
    setFilter,
    limit,
    showMore: () => setLimit((l) => l + PAGE),
    endRef,
    timeline,
    actions,
    membersById,
    filtered,
  };
}

export function TimelineTab({ club }: { readonly club: Club }) {
  const ctrl = useTimelineTabController(club.id);
  if (ctrl.timeline.mode === "error") {
    return (
      <p role="alert" className="px-4 pt-8 text-center text-sm text-status-dispute">
        {ctrl.timeline.error ?? "Unable to load Club Timeline"}
      </p>
    );
  }
  return (
    <RevealOnLoad
      loading={ctrl.timeline.mode === "loading"}
      skeleton={<TimelineSkeleton />}
      label="Club Timeline"
    >
      <TimelineLoaded club={club} ctrl={ctrl} />
    </RevealOnLoad>
  );
}

function TimelineLoaded({
  club,
  ctrl,
}: {
  readonly club: Club;
  readonly ctrl: ReturnType<typeof useTimelineTabController>;
}) {
  return (
    <div className="pt-3">
      <div className="px-4">
        <ChipRow options={FILTERS} value={ctrl.filter} onChange={ctrl.setFilter} />
      </div>
      <div className="mt-4 px-4">
        {ctrl.filter === "media" ? (
          <MediaGallery items={ctrl.filtered} clubId={club.id} />
        ) : (
          <TimelineList
            items={ctrl.filtered.slice(-ctrl.limit)}
            club={club}
            membersById={ctrl.membersById}
            nowIso={ctrl.timeline.nowIso}
            meId={ctrl.timeline.meId}
            hasMore={ctrl.filtered.length > ctrl.limit}
            onMore={ctrl.showMore}
            onToggleReaction={ctrl.actions.toggleReaction}
          />
        )}
        <div ref={ctrl.endRef} />
      </div>
      {ctrl.filter !== "media" && <ChatInput clubName={club.name} onSend={ctrl.actions.sendChat} />}
    </div>
  );
}

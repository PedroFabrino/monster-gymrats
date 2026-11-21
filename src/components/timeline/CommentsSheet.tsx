"use client";

import { Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { CheckIn, Comment, Member } from "@/types/domain";
import { Avatar } from "@/components/ui/Avatar";
import { FlavorPill } from "@/components/ui/FlavorPill";
import { Sheet } from "@/components/ui/Sheet";
import { formatRelative } from "@/domain/time";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { flavorById, memberById } from "@/state/selectors";
import { useClubTimeline, useClubTimelineActions } from "@/state/useClubTimeline";
import { CanMediaImage } from "./CanMediaImage";
import { ReactionBar } from "./ReactionBar";

function useCommentDraft(onSubmit: (body: string) => Promise<string | null>) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (body.trim() === "" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const err = await onSubmit(body);
      if (err === null) setBody("");
      else setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { body, setBody, busy, error, submit };
}

function CommentComposer({
  onSubmit,
}: {
  readonly onSubmit: (body: string) => Promise<string | null>;
}) {
  const draft = useCommentDraft(onSubmit);
  return (
    <div className="flex flex-col gap-2">
      {draft.error !== null && (
        <p role="alert" className="text-xs text-status-dispute">
          {draft.error}
        </p>
      )}
      <form onSubmit={(e) => void draft.submit(e)} className="flex items-center gap-2">
        <input
          value={draft.body}
          onChange={(e) => draft.setBody(e.target.value)}
          placeholder="Add a comment..."
          aria-label="Comment"
          maxLength={280}
          className="input flex-1"
        />
        <button
          type="submit"
          disabled={draft.busy || draft.body.trim() === ""}
          aria-label="Post comment"
          className="press rounded-xl bg-volt p-3 text-void disabled:opacity-30"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

function CommentPreview({
  checkIn,
  photoUrl,
}: {
  readonly checkIn: CheckIn;
  readonly photoUrl: string | null;
}) {
  const flavor = flavorById(checkIn.flavorId);
  return (
    <div className="flex gap-3 rounded-2xl border border-hairline bg-carbon p-2">
      <CanMediaImage
        photoDataUrl={checkIn.photoDataUrl}
        photoUrl={photoUrl}
        scene={checkIn.scene}
        flavor={flavor}
        alt={flavor?.name ?? checkIn.requestedFlavorName ?? "Can Check-In"}
        className="h-24 w-24 shrink-0 rounded-xl"
        voided={checkIn.status === "voided"}
      />
      <div className="flex min-w-0 flex-col justify-center gap-2">
        {flavor !== undefined ? (
          <FlavorPill flavor={flavor} size="sm" />
        ) : (
          <span className="text-sm text-series-reserve">
            {checkIn.requestedFlavorName ?? "Unknown flavor"}
          </span>
        )}
        {checkIn.caption !== "" && (
          <p className="line-clamp-2 text-xs text-ink-muted">{checkIn.caption}</p>
        )}
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  author,
  nowIso,
}: {
  readonly comment: Comment;
  readonly author: Member | undefined;
  readonly nowIso: string;
}) {
  return (
    <li className="flex animate-pop-in gap-2.5">
      {author !== undefined && <Avatar member={author} size="sm" />}
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-carbon px-3 py-2">
        <p className="text-xs font-semibold">
          {author?.displayName ?? "Member"}{" "}
          <span className="metric font-normal text-ink-faint">
            • {formatRelative(comment.postedAt, nowIso)}
          </span>
        </p>
        <p className="text-sm text-ink">{comment.body}</p>
      </div>
    </li>
  );
}

function CommentsList({
  comments,
  members,
  nowIso,
}: {
  readonly comments: readonly Comment[];
  readonly members: readonly Member[];
  readonly nowIso: string;
}) {
  const byId = new Map(members.map((m) => [m.id, m]));
  return (
    <ul className="flex flex-col gap-3">
      {comments.map((c) => (
        <CommentRow key={c.id} comment={c} author={byId.get(c.memberId)} nowIso={nowIso} />
      ))}
      {comments.length === 0 && (
        <p className="py-6 text-center text-sm text-ink-muted">
          No comments yet. Start the thread.
        </p>
      )}
    </ul>
  );
}

interface CommentsModel {
  readonly loading: boolean;
  readonly error: string | null;
  readonly checkIn: CheckIn | undefined;
  readonly photoUrl: string | null;
  readonly members: readonly Member[];
  readonly nowIso: string;
  readonly actions: ReturnType<typeof useClubTimelineActions>;
}

function resolveTimelineError(timeline: ReturnType<typeof useClubTimeline>): string | null {
  if (timeline.mode !== "error") return null;
  return timeline.error ?? "Unable to load comments";
}

function configuredCommentsModel(input: {
  readonly checkInId: string;
  readonly clubId: string | null;
  readonly timeline: ReturnType<typeof useClubTimeline>;
  readonly actions: ReturnType<typeof useClubTimelineActions>;
}): CommentsModel {
  const { checkInId, clubId, timeline, actions } = input;
  if (clubId === null) {
    return {
      loading: false,
      error: "Open this thread from a Club to view comments.",
      checkIn: undefined,
      photoUrl: null,
      members: [],
      nowIso: timeline.nowIso,
      actions,
    };
  }
  const liveItem = timeline.items.find(
    (item): item is Extract<typeof item, { readonly kind: "check_in" }> =>
      item.kind === "check_in" && item.id === checkInId,
  );
  return {
    loading: timeline.mode === "loading",
    error: resolveTimelineError(timeline),
    checkIn: liveItem?.checkIn,
    photoUrl: liveItem?.photoUrl ?? null,
    members: timeline.members,
    nowIso: timeline.nowIso,
    actions,
  };
}

function useCommentsModel(checkInId: string, clubId: string | null): CommentsModel {
  const { state } = useAppState();
  const auth = useAuth();
  const timeline = useClubTimeline(auth.configured ? clubId : null);
  const actions = useClubTimelineActions(clubId);

  if (auth.configured) {
    return configuredCommentsModel({ checkInId, clubId, timeline, actions });
  }
  return {
    loading: false,
    error: null,
    checkIn: state.checkIns.find((c) => c.id === checkInId),
    photoUrl: null,
    members: state.members,
    nowIso: state.nowIso,
    actions,
  };
}

function authorSubtitle(model: ReturnType<typeof useCommentsModel>, state: AppState): string {
  if (model.loading) return "Loading thread...";
  if (model.error !== null) return "Thread unavailable";
  const checkIn = model.checkIn;
  if (checkIn === undefined) return "Thread";
  const author =
    model.members.find((m) => m.id === checkIn.memberId) ?? memberById(state, checkIn.memberId);
  return `${author?.displayName ?? "Someone"}'s Check-In`;
}

function CommentsBody({
  checkInId,
  clubId,
  model,
}: {
  readonly checkInId: string;
  readonly clubId: string | null;
  readonly model: ReturnType<typeof useCommentsModel>;
}) {
  if (model.loading) {
    return <p className="py-8 text-center text-sm text-ink-muted">Loading comments...</p>;
  }
  if (model.error !== null) {
    return (
      <p role="alert" className="py-8 text-center text-sm text-status-dispute">
        {model.error}
      </p>
    );
  }
  if (model.checkIn === undefined) return null;
  return (
    <div className="flex flex-col gap-4">
      <CommentPreview checkIn={model.checkIn} photoUrl={model.photoUrl} />
      <ReactionBar
        checkIn={model.checkIn}
        clubId={clubId}
        onToggleReaction={(kind) => void model.actions.toggleReaction(checkInId, kind)}
      />
      <CommentsList
        comments={model.checkIn.comments}
        members={model.members}
        nowIso={model.nowIso}
      />
    </div>
  );
}

export function CommentsSheet({
  checkInId,
  clubId = null,
  onClose,
}: {
  readonly checkInId: string;
  readonly clubId?: string | null;
  readonly onClose: () => void;
}) {
  const { state } = useAppState();
  const model = useCommentsModel(checkInId, clubId);
  if (!model.loading && model.error === null && model.checkIn === undefined) return null;
  const canCompose = !model.loading && model.error === null && model.checkIn !== undefined;
  const footer = canCompose ? (
    <CommentComposer onSubmit={(body) => model.actions.addComment(checkInId, body)} />
  ) : undefined;

  return (
    <Sheet
      title="Comments"
      subtitle={authorSubtitle(model, state)}
      onClose={onClose}
      footer={footer}
      tall
    >
      <CommentsBody checkInId={checkInId} clubId={clubId} model={model} />
    </Sheet>
  );
}

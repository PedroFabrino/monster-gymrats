"use client";

import { AtSign, Bell, Gavel, Sparkles, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { NotificationKind } from "@/types/domain";
import { Sheet } from "@/components/ui/Sheet";
import type { NotificationRecord } from "@/domain/notifications";
import { formatRelative } from "@/domain/time";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import { useNowIso } from "@/state/hooks";
import { useNotificationActions, useNotificationsInbox } from "@/state/useNotifications";
import { useUi } from "@/state/UiProvider";

const ICON: Readonly<Record<NotificationKind, ReactNode>> = {
  check_in: <Bell className="h-4 w-4 text-volt" />,
  dispute: <Gavel className="h-4 w-4 text-status-dispute" />,
  reaction: <Zap className="h-4 w-4 text-series-rehab" />,
  mention: <AtSign className="h-4 w-4 text-series-ultra" />,
  recap: <Sparkles className="h-4 w-4 text-series-pipeline" />,
};

type ChallengeNotificationTarget =
  | { readonly kind: "challenge_recap"; readonly challengeId: string }
  | { readonly kind: "challenge"; readonly challengeId: string };

function parseChallengeNotificationTarget(url: string): ChallengeNotificationTarget | null {
  if (!url.startsWith("/challenges")) return null;
  const queryIndex = url.indexOf("?");
  if (queryIndex < 0) return null;
  const params = new URLSearchParams(url.slice(queryIndex + 1));
  const recapId = params.get("recap")?.trim();
  if (recapId !== undefined && recapId.length > 0) {
    return { kind: "challenge_recap", challengeId: recapId };
  }
  const challengeId = params.get("challenge")?.trim();
  return challengeId !== undefined && challengeId.length > 0
    ? { kind: "challenge", challengeId }
    : null;
}

function NotificationRow(input: {
  readonly item: NotificationRecord;
  readonly nowIso: string;
  readonly onOpen: (item: NotificationRecord) => void;
}) {
  const { item } = input;
  return (
    <li>
      <button
        type="button"
        onClick={() => input.onOpen(item)}
        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${item.read ? "border-hairline bg-carbon" : "border-volt/30 bg-volt/5"}`}
      >
        <span className="mt-0.5 rounded-lg bg-void p-2">{ICON[item.kind]}</span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink-muted">{item.title}</p>
          <p className="text-sm text-ink">{item.body}</p>
          <p className="metric text-[11px] text-ink-faint">
            {formatRelative(item.postedAt, input.nowIso)} ago
          </p>
        </div>
        {!item.read && <span className="mt-2 h-2 w-2 rounded-full bg-volt" />}
      </button>
    </li>
  );
}

function NotificationsBody(input: {
  readonly mode: AnalyticsLoadState<unknown>["mode"];
  readonly errorMessage: string | null;
  readonly items: readonly NotificationRecord[];
  readonly nowIso: string;
  readonly onOpen: (item: NotificationRecord) => void;
}) {
  if (input.mode === "unauthenticated") {
    return (
      <p className="py-8 text-center text-sm text-ink-muted">
        Sign in to see your Club notifications.
      </p>
    );
  }
  if (input.mode === "error") {
    return (
      <p role="alert" className="mb-3 text-xs text-status-dispute">
        {input.errorMessage ?? "Failed to load notifications"}
      </p>
    );
  }
  if (input.mode === "loading") {
    return <p className="py-8 text-center text-sm text-ink-muted">Loading notifications...</p>;
  }
  if (input.items.length === 0) {
    return <p className="py-8 text-center text-sm text-ink-muted">No notifications yet.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {input.items.map((n) => (
        <NotificationRow key={n.id} item={n} nowIso={input.nowIso} onOpen={input.onOpen} />
      ))}
    </ul>
  );
}

/** Shows the Member's activity inbox with Realtime updates and deep-link navigation. */
export function NotificationsSheet({ onClose }: { readonly onClose: () => void }) {
  const router = useRouter();
  const { openSheet } = useUi();
  const nowIso = useNowIso();
  const inboxState = useNotificationsInbox();
  const { markRead } = useNotificationActions();
  const items = inboxState.mode === "ready" ? inboxState.data.notifications : [];
  const hasUnread = items.some((n) => !n.read);

  useEffect(() => {
    if (!hasUnread) return;
    const timer = window.setTimeout(() => void markRead(), 1200);
    return () => window.clearTimeout(timer);
  }, [hasUnread, markRead]);

  const handleOpen = (item: NotificationRecord) => {
    if (!item.read) void markRead([item.id]);
    const target = parseChallengeNotificationTarget(item.url);
    if (target !== null) return openSheet(target);
    onClose();
    router.push(item.url);
  };

  return (
    <Sheet title="Notifications" subtitle="Club activity, Disputes, and recaps" onClose={onClose}>
      <NotificationsBody
        mode={inboxState.mode}
        errorMessage={inboxState.mode === "error" ? inboxState.message : null}
        items={items}
        nowIso={nowIso}
        onOpen={handleOpen}
      />
    </Sheet>
  );
}

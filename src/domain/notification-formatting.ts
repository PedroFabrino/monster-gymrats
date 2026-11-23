import type { NotificationKind } from "@/types/domain";

export type NotificationEvent =
  | {
      readonly kind: "check_in";
      readonly checkInId: string;
      readonly actorId: string;
      readonly actorName: string;
      readonly clubId: string;
      readonly clubName: string;
      readonly flavorName: string;
      readonly recipientIds: readonly string[];
    }
  | {
      readonly kind: "dispute";
      readonly phase: "opened" | "resolved";
      readonly outcome?: "cleared" | "voided" | undefined;
      readonly checkInId: string;
      readonly actorId: string;
      readonly actorName: string;
      readonly clubId: string;
      readonly clubName: string;
      readonly reason: string;
      readonly recipientIds: readonly string[];
    }
  | {
      readonly kind: "reaction";
      readonly action: "reaction" | "comment";
      readonly checkInId: string;
      readonly actorId: string;
      readonly actorName: string;
      readonly clubId: string;
      readonly clubName: string;
      readonly flavorName: string;
      readonly detail?: string | undefined;
      readonly recipientIds: readonly string[];
    }
  | {
      readonly kind: "mention";
      readonly messageId: string;
      readonly actorId: string;
      readonly actorName: string;
      readonly clubId: string;
      readonly clubName: string;
      readonly body: string;
      readonly recipientIds: readonly string[];
    }
  | {
      readonly kind: "recap";
      readonly phase: "started" | "completed";
      readonly actorId: string | null;
      readonly actorName?: string | undefined;
      readonly challengeId: string;
      readonly challengeName: string;
      readonly clubId: string | null;
      readonly winnerName?: string | undefined;
      readonly recipientIds: readonly string[];
    };

export interface PushPayload {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly kind: NotificationKind;
  readonly tag?: string | undefined;
}

export interface FormattedNotification {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly tag: string;
  readonly dedupeKey: string | null;
}

function truncateText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...`;
}

function formatDisputeNotification(
  event: Extract<NotificationEvent, { readonly kind: "dispute" }>,
): FormattedNotification {
  const clubLabel = truncateText(event.clubName, 40);
  const title =
    event.phase === "opened"
      ? `Call BS in ${clubLabel}`
      : event.outcome === "voided"
        ? `Check-In Voided in ${clubLabel}`
        : `Dispute Cleared in ${clubLabel}`;
  const rawBody =
    event.phase === "opened"
      ? `${event.actorName} called BS: ${event.reason}`
      : event.outcome === "voided"
        ? `Dispute upheld: ${event.reason}`
        : `${event.actorName} cleared a Dispute on this Check-In`;
  return {
    title,
    body: truncateText(rawBody, 220),
    url: `/clubs/${encodeURIComponent(event.clubId)}`,
    tag: `dispute-${event.checkInId}`,
    dedupeKey: null,
  };
}

function formatReactionNotification(
  event: Extract<NotificationEvent, { readonly kind: "reaction" }>,
): FormattedNotification {
  const clubLabel = truncateText(event.clubName, 40);
  const flavorLabel = truncateText(event.flavorName, 48);
  const detail = event.detail?.trim() ?? "";
  const body =
    event.action === "comment"
      ? `${event.actorName} commented on your ${flavorLabel}${detail.length > 0 ? `: "${detail}"` : ""}`
      : `${event.actorName} reacted to your ${flavorLabel}`;
  return {
    title:
      event.action === "comment" ? `New Comment in ${clubLabel}` : `New Reaction in ${clubLabel}`,
    body: truncateText(body, 220),
    url: `/clubs/${encodeURIComponent(event.clubId)}`,
    tag: `engagement-${event.checkInId}`,
    dedupeKey: null,
  };
}

function formatRecapNotification(
  event: Extract<NotificationEvent, { readonly kind: "recap" }>,
): FormattedNotification {
  const name = truncateText(event.challengeName, 48);
  const title = event.phase === "started" ? "New Challenge Started" : "Challenge Recap Ready";
  const body =
    event.phase === "started"
      ? `${event.actorName ?? "Club admin"} started ${name}`
      : event.winnerName !== undefined && event.winnerName.trim().length > 0
        ? `${name} completed! Winner: ${event.winnerName}`
        : `${name} completed. View the recap card and final podium.`;
  const queryKey = event.phase === "started" ? "challenge" : "recap";
  return {
    title,
    body: truncateText(body, 220),
    url: `/challenges?${queryKey}=${encodeURIComponent(event.challengeId)}`,
    tag: `challenge-recap-${event.phase}-${event.challengeId}`,
    dedupeKey: `challenge-recap:${event.phase}:${event.challengeId}`,
  };
}

/** Formats notification title, body, deep-link URL, and optional idempotency key per event kind. */
export function formatNotificationContent(event: NotificationEvent): FormattedNotification {
  if (event.kind === "check_in") {
    return {
      title: `New Check-In in ${truncateText(event.clubName, 40)}`,
      body: truncateText(`${event.actorName} cracked open ${event.flavorName}`, 220),
      url: `/clubs/${encodeURIComponent(event.clubId)}`,
      tag: `club-checkin-${event.clubId}`,
      dedupeKey: null,
    };
  }
  if (event.kind === "dispute") return formatDisputeNotification(event);
  if (event.kind === "reaction") return formatReactionNotification(event);
  if (event.kind === "mention") {
    return {
      title: `Mention in ${truncateText(event.clubName, 40)}`,
      body: truncateText(`${event.actorName}: ${event.body}`, 220),
      url: `/clubs/${encodeURIComponent(event.clubId)}`,
      tag: `club-mention-${event.clubId}`,
      dedupeKey: null,
    };
  }
  return formatRecapNotification(event);
}

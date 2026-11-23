"use client";

import { Bell, BellOff, Download } from "lucide-react";
import type { NotificationKind, NotificationPrefs } from "@/types/domain";
import { Toggle } from "@/components/ui/Controls";
import { DEFAULT_SERVER_NOTIFICATION_PREFS } from "@/domain/notifications";
import { useNotificationActions, useNotificationsInbox } from "@/state/useNotifications";
import { useUi } from "@/state/UiProvider";

const PUSH_LABELS: readonly { readonly kind: NotificationKind; readonly label: string }[] = [
  { kind: "check_in", label: "New Club Check-In" },
  { kind: "dispute", label: "Someone Called BS / Dispute" },
  { kind: "reaction", label: "Reactions & Comments" },
  { kind: "mention", label: "Club Chat @mentions" },
  { kind: "recap", label: "Challenge Start & Recaps" },
];

function formatBannerCopy(input: {
  readonly deviceSubscribed: boolean;
  readonly subscriptionCount: number;
  readonly pushConfigured: boolean;
  readonly permission: NotificationPermission | "unsupported";
}): { readonly title: string; readonly subtitle: string } {
  const count = input.subscriptionCount;
  if (input.deviceSubscribed) {
    const scopeLabel = count > 0 ? `${count} ${count === 1 ? "device" : "devices"}` : "this device";
    return {
      title: `Web Push Active (${scopeLabel})`,
      subtitle: "Receiving instant background alerts",
    };
  }
  if (count > 0) {
    return {
      title: "Device Web Push",
      subtitle: `Active on ${count} other ${count === 1 ? "device" : "devices"} — enable here too`,
    };
  }
  const subtitle = !input.pushConfigured
    ? "Server VAPID keys optional in preview mode"
    : input.permission === "denied"
      ? "Blocked in browser settings"
      : "Enable PWA alerts on this device";
  return { title: "Device Web Push", subtitle };
}

function IosPushPrompt({ onInstallGuide }: { readonly onInstallGuide: () => void }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-series-ultra/30 bg-series-ultra/10 px-3 py-2.5 text-xs">
      <span>Add Monster Rats to Home Screen to enable iOS Web Push alerts.</span>
      <button
        type="button"
        className="btn-ghost h-8 shrink-0 px-2.5 text-xs"
        onClick={onInstallGuide}
      >
        <Download className="h-3.5 w-3.5" /> Install
      </button>
    </div>
  );
}

function PushActionButton(input: {
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly supported: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={input.busy || (!input.enabled && !input.supported)}
      onClick={input.onToggle}
      className={input.enabled ? "btn-ghost h-8 px-3 text-xs" : "btn-primary h-8 px-3 text-xs"}
    >
      {input.enabled ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
      {input.busy ? "Saving..." : input.enabled ? "Disable" : "Enable"}
    </button>
  );
}

interface PushDeviceBannerProps {
  readonly snap: ReturnType<typeof resolveInboxSnapshot>;
  readonly actions: ReturnType<typeof useNotificationActions>;
  readonly onInstallGuide: () => void;
}

function PushDeviceBanner({ snap, actions, onInstallGuide }: PushDeviceBannerProps) {
  const { showToast } = useUi();
  if (actions.support.requiresIosHomeScreen) {
    return <IosPushPrompt onInstallGuide={onInstallGuide} />;
  }
  const enabled = actions.deviceSubscribed;
  const copy = formatBannerCopy({
    deviceSubscribed: enabled,
    subscriptionCount: snap.subscriptionCount,
    pushConfigured: snap.pushConfigured,
    permission: actions.permission,
  });
  const handleClick = () => {
    const req = enabled ? actions.disablePush() : actions.enablePush(snap.vapidPublicKey);
    void req.then((ok) => {
      if (ok) showToast(enabled ? "Web Push disabled" : "Web Push enabled");
    });
  };
  return (
    <div className="mb-3 rounded-xl border border-hairline bg-carbon px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink">{copy.title}</p>
          <p className="text-[11px] text-ink-muted">{copy.subtitle}</p>
        </div>
        <PushActionButton
          enabled={enabled}
          busy={actions.pushBusy}
          supported={actions.support.supported}
          onToggle={handleClick}
        />
      </div>
      {actions.pushError !== null && (
        <p role="alert" className="mt-2 text-[11px] text-status-dispute">
          {actions.pushError}
        </p>
      )}
    </div>
  );
}

function PushToggleList({
  prefs,
  prefBusy,
  onToggle,
}: {
  readonly prefs: NotificationPrefs;
  readonly prefBusy: boolean;
  readonly onToggle: (kind: NotificationKind, current: boolean) => void;
}) {
  return (
    <ul className="flex flex-col gap-1.5">
      {PUSH_LABELS.map((p) => (
        <li
          key={p.kind}
          className="flex items-center justify-between rounded-xl bg-carbon px-3 py-3 text-sm"
        >
          <span className={prefBusy ? "opacity-75" : undefined}>{p.label}</span>
          <Toggle
            checked={prefs[p.kind]}
            onChange={() => onToggle(p.kind, prefs[p.kind])}
            label={p.label}
          />
        </li>
      ))}
    </ul>
  );
}

function resolveInboxSnapshot(inboxState: ReturnType<typeof useNotificationsInbox>) {
  if (inboxState.mode !== "ready") {
    return {
      prefs: DEFAULT_SERVER_NOTIFICATION_PREFS,
      subscriptionCount: 0,
      pushConfigured: false,
      vapidPublicKey: null,
    };
  }
  return {
    prefs: inboxState.data.prefs,
    subscriptionCount: inboxState.data.pushSubscriptionCount,
    pushConfigured: inboxState.data.pushConfigured,
    vapidPublicKey: inboxState.data.vapidPublicKey,
  };
}

function InlineAlert({ message }: { readonly message: string | null }) {
  if (message === null) return null;
  return (
    <p role="alert" className="mb-2 text-xs text-status-dispute">
      {message}
    </p>
  );
}

/** Renders Web Push subscription control and the 5 per-category notification toggles. */
export function PushNotificationSettings({
  onInstallGuide,
}: {
  readonly onInstallGuide: () => void;
}) {
  const inboxState = useNotificationsInbox();
  const actions = useNotificationActions();
  const snap = resolveInboxSnapshot(inboxState);
  return (
    <section>
      <h3 className="eyebrow mb-2">Push notifications</h3>
      <InlineAlert message={inboxState.mode === "error" ? inboxState.message : null} />
      <PushDeviceBanner snap={snap} actions={actions} onInstallGuide={onInstallGuide} />
      <InlineAlert message={actions.prefError} />
      <PushToggleList
        prefs={snap.prefs}
        prefBusy={actions.prefBusy}
        onToggle={(kind, current) => void actions.togglePref(kind, current)}
      />
    </section>
  );
}

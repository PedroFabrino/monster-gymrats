"use client";

import { ArrowLeft, Camera, Link2, Settings, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type MouseEvent } from "react";
import type { Club } from "@/types/domain";
import { isPhotoMandatory } from "@/domain/club";
import { isPlainLeftClick } from "./club-transition";
import { ClubTabNav, type ClubTab } from "./ClubTabNav";
import { startCollapse } from "./club-collapse";
import { useClubTransition } from "./ClubTransitionProvider";

function ClubHeaderActions({
  onCopy,
  onWrapped,
  onSettings,
}: {
  readonly onCopy: () => void;
  readonly onWrapped: () => void;
  readonly onSettings: () => void;
}) {
  return (
    <div data-club-fade className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onCopy}
        className="press flex items-center gap-1.5 rounded-full border border-volt/40 bg-volt/10 px-3 py-1.5 text-xs font-semibold text-volt"
      >
        <Link2 className="h-3.5 w-3.5" /> Invite
      </button>
      <button
        type="button"
        aria-label="Club Wrapped Recap"
        onClick={onWrapped}
        className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-volt"
      >
        <Share2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Club Settings"
        onClick={onSettings}
        className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-ink"
      >
        <Settings className="h-4 w-4" />
      </button>
    </div>
  );
}

function ClubHeaderTitle({ club }: { readonly club: Club }) {
  return (
    <div className="min-w-0 flex-1">
      <h1
        data-club-title
        className="truncate font-display text-2xl font-extrabold uppercase leading-none"
      >
        {club.name}
      </h1>
      <p className="metric mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
        <span>
          {club.memberIds.length} members • Code {club.inviteCode}
        </span>
        {isPhotoMandatory(club) && (
          <span className="inline-flex items-center gap-0.5 text-volt">
            • <Camera className="h-3 w-3" /> Photo required
          </span>
        )}
      </p>
    </div>
  );
}

/** Back link that collapses the screen into the tapped card when we arrived by tapping one. */
function useBackToClubs(clubId: string) {
  const router = useRouter();
  const { peek, requestRestore } = useClubTransition();
  useEffect(() => {
    router.prefetch("/clubs");
  }, [router]);
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || !isPlainLeftClick(event)) return;
    const record = peek(clubId);
    const root = event.currentTarget.closest("[data-club-page]");
    if (record === null || !(root instanceof HTMLElement)) return;
    if (!startCollapse(root, record)) return;
    event.preventDefault();
    requestRestore(record.listScrollTop);
    router.push("/clubs", { scroll: false });
  };
}

interface ClubHeaderProps {
  readonly club: Club;
  readonly tab: ClubTab;
  readonly onTab: (tab: ClubTab) => void;
  readonly onCopy: () => void;
  readonly onWrapped: () => void;
  readonly onSettings: () => void;
}

export function ClubHeader({ club, tab, onTab, onCopy, onWrapped, onSettings }: ClubHeaderProps) {
  const onBack = useBackToClubs(club.id);
  return (
    <header className="sticky top-0 z-20 border-b border-hairline/60 bg-void/90 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur-xl">
      <div className="flex items-center gap-2.5 px-4">
        <Link
          href="/clubs"
          aria-label="Back to Clubs"
          data-club-fade
          onClick={onBack}
          className="press rounded-full bg-carbon p-2 text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <ClubHeaderTitle club={club} />
        <ClubHeaderActions onCopy={onCopy} onWrapped={onWrapped} onSettings={onSettings} />
      </div>
      <div data-club-fade>
        <ClubTabNav tab={tab} onTab={onTab} />
      </div>
    </header>
  );
}

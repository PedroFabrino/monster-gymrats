"use client";

import { useEffect, useMemo, useState } from "react";
import type { Member } from "@/types/domain";
import { ME_ID } from "@/data/mock-data";
import { dayActivity, monsterStreak, type StreakSummary } from "@/domain/streak";
import { dayKey } from "@/domain/time";
import { useAppState } from "./AppStateProvider";
import { useAuth } from "./AuthProvider";
import { me, memberById } from "./selectors";

export function useMe(): Member {
  const { state } = useAppState();
  return me(state);
}

export function useTodayKey(): string {
  const { state } = useAppState();
  return dayKey(state.nowIso, me(state).timezone);
}

/** Returns current wall-clock ISO timestamp in live Supabase mode, or deterministic DEMO_NOW in preview mode. */
export function useNowIso(): string {
  const { state } = useAppState();
  const auth = useAuth();
  const [liveIso, setLiveIso] = useState(state.nowIso);

  useEffect(() => {
    if (!auth.configured) return;
    setLiveIso(new Date().toISOString());
  }, [auth.configured]);

  return auth.configured ? liveIso : state.nowIso;
}

export function useStreak(memberId: string = ME_ID): StreakSummary {
  const { state } = useAppState();
  const timezone = memberById(state, memberId)?.timezone ?? "UTC";
  const today = dayKey(state.nowIso, timezone);
  return useMemo(
    () => monsterStreak(dayActivity(state.checkIns, memberId, timezone), today),
    [state.checkIns, memberId, timezone, today],
  );
}

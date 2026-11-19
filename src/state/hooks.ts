"use client";

import { useMemo } from "react";
import type { Member } from "@/types/domain";
import { ME_ID } from "@/data/mock-data";
import { dayActivity, monsterStreak, type StreakSummary } from "@/domain/streak";
import { dayKey } from "@/domain/time";
import { useAppState } from "./AppStateProvider";
import { me, memberById } from "./selectors";

export function useMe(): Member {
  const { state } = useAppState();
  return me(state);
}

export function useTodayKey(): string {
  const { state } = useAppState();
  return dayKey(state.nowIso, me(state).timezone);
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

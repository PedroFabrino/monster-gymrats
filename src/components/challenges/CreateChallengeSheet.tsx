"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { BrowserChallengeGateway } from "@/application/ports";
import type { Challenge, Club } from "@/types/domain";
import { Sheet } from "@/components/ui/Sheet";
import { addDays } from "@/domain/time";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useChallengeGateway, useChallengeInvalidation } from "@/state/ClubGatewayProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useNowIso } from "@/state/hooks";
import { useClubsList } from "@/state/useClubs";
import { useUi } from "@/state/UiProvider";
import { ChallengeFormFields, type ChallengeFormState } from "./CreateChallengeFields";

function validateForm(form: ChallengeFormState, club: Club | undefined): string | null {
  if (form.name.trim().length < 3) return "Name must be at least 3 characters";
  if (form.end < form.start) return "End date must be after start";
  if (form.scope === "club" && club === undefined) return "Pick a Club";
  return null;
}

function buildChallenge(form: ChallengeFormState, club: Club | undefined): Omit<Challenge, "id"> {
  return {
    name: form.name.trim(),
    scope: form.scope,
    clubId: form.scope === "club" ? form.targetClub : null,
    brandRule: form.brandRule,
    scoring: form.scoring,
    dailyPointCap: form.cap,
    startsAt: `${form.start}T00:00:00.000Z`,
    endsAt: `${form.end}T23:59:59.000Z`,
    playerCount: form.scope === "club" ? (club?.memberIds.length ?? 1) : 1,
    joined: true,
  };
}

function defaultForm(
  nowIso: string,
  clubId: string | null,
  clubs: readonly Club[],
): ChallengeFormState {
  return {
    name: "",
    start: nowIso.slice(0, 10),
    end: addDays(nowIso, 30).slice(0, 10),
    brandRule: "monster_only",
    scoring: "total_cans",
    cap: 1,
    scope: "club",
    targetClub: clubId ?? clubs[0]?.id ?? "",
  };
}

type SubmitResult =
  | { readonly kind: "ok"; readonly name: string }
  | { readonly kind: "aborted" }
  | { readonly kind: "error"; readonly message: string };

async function submitLiveChallenge(input: {
  readonly form: ChallengeFormState;
  readonly gateway: BrowserChallengeGateway;
  readonly invalidateChallenges: () => void;
  readonly signal: AbortSignal;
}): Promise<SubmitResult> {
  try {
    const res = await input.gateway.createChallenge(
      {
        name: input.form.name.trim(),
        scope: input.form.scope,
        clubId: input.form.scope === "club" ? input.form.targetClub : null,
        brandRule: input.form.brandRule,
        scoring: input.form.scoring,
        dailyPointCap: input.form.cap,
        startsAt: `${input.form.start}T00:00:00.000Z`,
        endsAt: `${input.form.end}T23:59:59.000Z`,
      },
      input.signal,
    );
    if (!res.ok) return { kind: "error", message: res.message };
    input.invalidateChallenges();
    return { kind: "ok", name: res.challenge.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return { kind: "aborted" };
    return { kind: "error", message: "Network error while creating Challenge." };
  }
}

function CreateChallengeForm(input: {
  readonly form: ChallengeFormState;
  readonly clubs: readonly Club[];
  readonly error: string | null;
  readonly submitError: string | null;
  readonly busy: boolean;
  readonly onUpdate: (patch: Partial<ChallengeFormState>) => void;
  readonly onSubmit: (e: FormEvent) => void;
}) {
  return (
    <form onSubmit={input.onSubmit} className="flex flex-col gap-5">
      {input.submitError !== null && (
        <p role="alert" className="rounded-xl bg-status-dispute/10 p-3 text-xs text-status-dispute">
          {input.submitError}
        </p>
      )}
      <ChallengeFormFields form={input.form} clubs={input.clubs} onUpdate={input.onUpdate} />
      {input.error !== null && input.form.name !== "" && (
        <p className="text-xs text-status-dispute">{input.error}</p>
      )}
      <button
        type="submit"
        disabled={input.busy || input.error !== null}
        className="btn-primary w-full disabled:opacity-40"
      >
        {input.busy ? "Creating..." : "Create Challenge"}
      </button>
    </form>
  );
}

function resolveChallengeDraft(
  form: ChallengeFormState,
  clubId: string | null,
  clubs: readonly Club[],
) {
  const preferred = clubId !== null && clubs.some((c) => c.id === clubId) ? clubId : "";
  const resolvedForm: ChallengeFormState = {
    ...form,
    targetClub: form.targetClub || preferred || clubs[0]?.id || "",
  };
  const error = validateForm(
    resolvedForm,
    clubs.find((c) => c.id === resolvedForm.targetClub),
  );
  return { resolvedForm, error };
}

function useChallengeFormDraft(clubId: string | null) {
  const auth = useAuth();
  const nowIso = useNowIso();
  const clubsState = useClubsList();
  const meId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const allClubs = clubsState.mode === "ready" ? clubsState.data : [];
  const clubs = auth.configured ? allClubs.filter((c) => c.adminIds.includes(meId)) : allClubs;
  const [form, setForm] = useState<ChallengeFormState>(() => defaultForm(nowIso, clubId, clubs));
  const { resolvedForm, error } = resolveChallengeDraft(form, clubId, clubs);
  return { clubs, resolvedForm, error, setForm };
}

async function executeCreateChallenge(input: {
  readonly form: ChallengeFormState;
  readonly clubs: readonly Club[];
  readonly authConfigured: boolean;
  readonly authStatus: string;
  readonly gateway: BrowserChallengeGateway;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateChallenges: () => void;
  readonly signal: AbortSignal;
}): Promise<SubmitResult> {
  if (input.authConfigured && input.authStatus !== "authenticated") {
    return { kind: "error", message: "Sign in required to create a Challenge." };
  }
  if (input.authStatus === "authenticated") {
    return submitLiveChallenge({
      form: input.form,
      gateway: input.gateway,
      invalidateChallenges: input.invalidateChallenges,
      signal: input.signal,
    });
  }
  const club = input.clubs.find((c) => c.id === input.form.targetClub);
  input.dispatch({ type: "create_challenge", challenge: buildChallenge(input.form, club) });
  return { kind: "ok", name: input.form.name.trim() };
}

async function runChallengeSubmission(input: {
  readonly draft: ReturnType<typeof useChallengeFormDraft>;
  readonly auth: ReturnType<typeof useAuth>;
  readonly gateway: ReturnType<typeof useChallengeGateway>;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateChallenges: () => void;
  readonly abortRef: { current: AbortController | null };
}): Promise<{ readonly status: "aborted" | "error" | "ok"; readonly message?: string }> {
  input.abortRef.current?.abort();
  const controller = new AbortController();
  input.abortRef.current = controller;
  const result = await executeCreateChallenge({
    form: input.draft.resolvedForm,
    clubs: input.draft.clubs,
    authConfigured: input.auth.configured,
    authStatus: input.auth.status,
    gateway: input.gateway,
    dispatch: input.dispatch,
    invalidateChallenges: input.invalidateChallenges,
    signal: controller.signal,
  });
  if (controller.signal.aborted || result.kind === "aborted") return { status: "aborted" };
  if (result.kind === "error") return { status: "error", message: result.message };
  return { status: "ok", message: `${result.name} is live` };
}

function useCreateChallengeController(clubId: string | null, onClose: () => void) {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useChallengeGateway();
  const { invalidateChallenges } = useChallengeInvalidation();
  const { showToast } = useUi();
  const draft = useChallengeFormDraft(clubId);
  const abortRef = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (draft.error !== null || busy) return;
    setSubmitError(null);
    setBusy(true);
    const outcome = await runChallengeSubmission({
      draft,
      auth,
      gateway,
      dispatch,
      invalidateChallenges,
      abortRef,
    });
    if (outcome.status === "aborted") return;
    setBusy(false);
    if (outcome.status === "error") return setSubmitError(outcome.message ?? "Failed to create.");
    showToast(outcome.message ?? "Challenge is live");
    onClose();
  };

  const update = (patch: Partial<ChallengeFormState>) => {
    setSubmitError(null);
    draft.setForm((f) => ({ ...f, ...patch }));
  };

  return { ...draft, submitError, busy, update, submit };
}

export function CreateChallengeSheet({
  clubId,
  onClose,
}: {
  readonly clubId: string | null;
  readonly onClose: () => void;
}) {
  const ctrl = useCreateChallengeController(clubId, onClose);
  return (
    <Sheet
      title="New Challenge"
      subtitle="Set the rules. Check-Ins fan out automatically."
      onClose={onClose}
      tall
    >
      <CreateChallengeForm
        form={ctrl.resolvedForm}
        clubs={ctrl.clubs}
        error={ctrl.error}
        submitError={ctrl.submitError}
        busy={ctrl.busy}
        onUpdate={ctrl.update}
        onSubmit={(e) => void ctrl.submit(e)}
      />
    </Sheet>
  );
}

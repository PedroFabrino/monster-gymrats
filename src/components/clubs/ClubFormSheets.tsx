"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Club } from "@/types/domain";
import { Toggle } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Sheet";
import { ME_ID } from "@/data/mock-data";
import { newClubId } from "@/domain/club";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useClubGateway, useClubInvalidation } from "@/state/ClubGatewayProvider";
import { useUi } from "@/state/UiProvider";
import { findClubByCode } from "@/state/selectors";

function ClubTextField(input: {
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
  readonly placeholder: string;
  readonly autoFocus?: boolean;
  readonly onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="eyebrow">{input.label}</span>
      <input
        className="input"
        autoFocus={input.autoFocus}
        maxLength={input.maxLength}
        value={input.value}
        onChange={(e) => input.onChange(e.target.value)}
        placeholder={input.placeholder}
      />
    </label>
  );
}

function PhotoMandatoryToggle(input: { readonly checked: boolean; readonly onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-hairline bg-carbon px-3 py-3">
      <div>
        <p className="text-sm font-semibold">Photo mandatory</p>
        <p className="text-xs text-ink-muted">Require a can photo on every Check-In</p>
      </div>
      <Toggle
        checked={input.checked}
        onChange={input.onToggle}
        label="Require photo on every Check-In"
      />
    </div>
  );
}

interface CreateClubFormProps {
  readonly name: string;
  readonly tagline: string;
  readonly photoMandatory: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onName: (v: string) => void;
  readonly onTagline: (v: string) => void;
  readonly onPhotoToggle: () => void;
  readonly onSubmit: (e: FormEvent) => void;
}

function CreateClubForm(input: CreateClubFormProps) {
  return (
    <form onSubmit={input.onSubmit} className="flex flex-col gap-4">
      {input.error !== null && (
        <p role="alert" className="rounded-xl bg-status-dispute/10 p-3 text-xs text-status-dispute">
          {input.error}
        </p>
      )}
      <ClubTextField
        label="Club name"
        value={input.name}
        maxLength={40}
        placeholder="e.g. Ultra Zero Ultras"
        autoFocus
        onChange={input.onName}
      />
      <ClubTextField
        label="Tagline"
        value={input.tagline}
        maxLength={120}
        placeholder="Optional Club motto"
        onChange={input.onTagline}
      />
      <PhotoMandatoryToggle checked={input.photoMandatory} onToggle={input.onPhotoToggle} />
      <button
        type="submit"
        className="btn-primary"
        disabled={input.busy || input.name.trim().length < 3}
      >
        {input.busy ? "Creating..." : "Create Club"}
      </button>
    </form>
  );
}

async function submitRemoteCreateClub(input: {
  readonly form: {
    readonly name: string;
    readonly tagline: string;
    readonly photoMandatory: boolean;
  };
  readonly gateway: ReturnType<typeof useClubGateway>;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateClubs: () => void;
}): Promise<Club | string> {
  try {
    const tag = input.form.tagline.trim();
    const res = await input.gateway.createClub({
      name: input.form.name,
      photoMandatory: input.form.photoMandatory,
      ...(tag.length > 0 ? { tagline: tag } : {}),
    });
    if (!res.ok) return res.message;
    input.dispatch({ type: "upsert_club", club: res.club });
    input.invalidateClubs();
    return res.club;
  } catch {
    return "Network error while creating Club.";
  }
}

function useCreateClubController(onClose: () => void) {
  const { state, dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const { invalidateClubs } = useClubInvalidation();
  const { showToast } = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (form: {
    readonly name: string;
    readonly tagline: string;
    readonly photoMandatory: boolean;
  }) => {
    if (form.name.trim().length < 3) return;
    setError(null);
    if (auth.configured && auth.status !== "authenticated") {
      return setError("Sign in required to create a Club.");
    }
    if (auth.status === "authenticated") {
      setBusy(true);
      const outcome = await submitRemoteCreateClub({ form, gateway, dispatch, invalidateClubs });
      setBusy(false);
      if (typeof outcome === "string") return setError(outcome);
      showToast(`${outcome.name} created`);
      onClose();
      return router.push(`/clubs/${outcome.id}`);
    }
    const id = newClubId(form.name, state.seq);
    dispatch({ type: "create_club", ...form });
    showToast(`${form.name.trim()} created`);
    onClose();
    router.push(`/clubs/${id}`);
  };
  return { busy, error, run };
}

export function CreateClubSheet({ onClose }: { readonly onClose: () => void }) {
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [photoMandatory, setPhotoMandatory] = useState(true);
  const ctrl = useCreateClubController(onClose);

  return (
    <Sheet title="Create Club" subtitle="A permanent home for your crew" onClose={onClose}>
      <CreateClubForm
        name={name}
        tagline={tagline}
        photoMandatory={photoMandatory}
        busy={ctrl.busy}
        error={ctrl.error}
        onName={setName}
        onTagline={setTagline}
        onPhotoToggle={() => setPhotoMandatory((v) => !v)}
        onSubmit={(e) => {
          e.preventDefault();
          void ctrl.run({ name, tagline, photoMandatory });
        }}
      />
    </Sheet>
  );
}

function validatePreviewJoin(club: Club | undefined): string | null {
  if (club === undefined) return "No Club matches that code. Double-check it with your friend.";
  if (club.memberIds.includes(ME_ID)) return `You are already in ${club.name}.`;
  return null;
}

function JoinCodeForm({
  code,
  error,
  busy,
  onCode,
  onSubmit,
}: {
  readonly code: string;
  readonly error: string | null;
  readonly busy: boolean;
  readonly onCode: (value: string) => void;
  readonly onSubmit: (e: FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <input
        className="input metric text-center text-lg uppercase tracking-[0.3em]"
        autoFocus
        value={code}
        onChange={(e) => onCode(e.target.value)}
        placeholder="GAS-777"
        aria-invalid={error !== null}
      />
      {error !== null && (
        <p role="alert" className="text-sm text-status-dispute">
          {error}
        </p>
      )}
      <p className="text-xs text-ink-faint">
        Enter a friend&apos;s Club invite code (demo: GAS-777)
      </p>
      <button type="submit" className="btn-primary" disabled={busy || code.trim().length === 0}>
        {busy ? "Joining..." : "Join Club"}
      </button>
    </form>
  );
}

function useJoinClubController(onClose: () => void) {
  const { state, dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const { invalidateClubs } = useClubInvalidation();
  const { showToast } = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (code: string) => {
    setError(null);
    if (auth.configured && auth.status !== "authenticated") {
      return setError("Sign in required to join a Club.");
    }
    if (auth.status === "authenticated") {
      setBusy(true);
      try {
        const res = await gateway.joinClubByCode(code);
        if (!res.ok) return setError(res.message);
        dispatch({ type: "upsert_club", club: res.club });
        invalidateClubs();
        showToast(`Joined ${res.club.name}`);
        onClose();
        return router.push(`/clubs/${res.club.id}`);
      } catch {
        return setError("Network error while joining Club.");
      } finally {
        setBusy(false);
      }
    }
    const club = findClubByCode(state, code);
    const issue = validatePreviewJoin(club);
    if (issue !== null || club === undefined) return setError(issue);
    dispatch({ type: "join_club", clubId: club.id });
    showToast(`Joined ${club.name}`);
    onClose();
    router.push(`/clubs/${club.id}`);
  };

  return { busy, error, clearError: () => setError(null), submit };
}

export function JoinClubSheet({ onClose }: { readonly onClose: () => void }) {
  const [code, setCode] = useState("");
  const ctrl = useJoinClubController(onClose);

  return (
    <Sheet title="Join by Code" subtitle="Enter the invite code a friend shared" onClose={onClose}>
      <JoinCodeForm
        code={code}
        error={ctrl.error}
        busy={ctrl.busy}
        onCode={(v) => {
          setCode(v);
          ctrl.clearError();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void ctrl.submit(code);
        }}
      />
    </Sheet>
  );
}

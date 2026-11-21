"use client";

import type { FormEvent } from "react";
import { Toggle } from "@/components/ui/Controls";
import { buildClubInvitePath } from "@/domain/club";
import type { Club } from "@/types/domain";

function SettingsTextInput(input: {
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
  readonly disabled: boolean;
  readonly onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="eyebrow">{input.label}</span>
      <input
        className="input"
        value={input.value}
        onChange={(e) => input.onChange(e.target.value)}
        maxLength={input.maxLength}
        disabled={input.disabled}
      />
    </label>
  );
}

function SettingsPhotoRule(input: {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-hairline bg-carbon px-3 py-3">
      <div>
        <p className="text-sm font-semibold">Photo mandatory</p>
        <p className="text-xs text-ink-muted">Require a fresh can photo on every Check-In</p>
      </div>
      <Toggle
        checked={input.checked}
        onChange={input.onToggle}
        label="Require photo on every Check-In"
        disabled={input.disabled}
      />
    </div>
  );
}

function SettingsInviteBox(input: {
  readonly inviteCode: string;
  readonly isAdmin: boolean;
  readonly busy: boolean;
  readonly regenerate: boolean;
  readonly onRegenerate: () => void;
}) {
  return (
    <div className="rounded-xl border border-hairline bg-carbon p-3 text-xs">
      <p className="eyebrow">Invite link path</p>
      <p className="metric mt-1 text-volt">{buildClubInvitePath(input.inviteCode)}</p>
      {input.isAdmin && (
        <label className="mt-2.5 flex items-center justify-between gap-2 text-ink-muted">
          <span>Regenerate invite code on save</span>
          <Toggle
            checked={input.regenerate}
            onChange={input.onRegenerate}
            label="Regenerate invite code"
            disabled={input.busy}
          />
        </label>
      )}
    </div>
  );
}

export interface ClubSettingsFormProps {
  readonly club: Club;
  readonly isAdmin: boolean;
  readonly name: string;
  readonly tagline: string;
  readonly photoMandatory: boolean;
  readonly regenerate: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onName: (v: string) => void;
  readonly onTagline: (v: string) => void;
  readonly onPhoto: () => void;
  readonly onRegenerate: () => void;
  readonly onSubmit: (e: FormEvent) => void;
}

function SettingsPrimaryFields({
  input,
  locked,
}: {
  readonly input: ClubSettingsFormProps;
  readonly locked: boolean;
}) {
  return (
    <>
      <SettingsTextInput
        label="Club name"
        value={input.name}
        maxLength={40}
        disabled={locked}
        onChange={input.onName}
      />
      <SettingsTextInput
        label="Tagline"
        value={input.tagline}
        maxLength={120}
        disabled={locked}
        onChange={input.onTagline}
      />
    </>
  );
}

export function ClubSettingsForm(input: ClubSettingsFormProps) {
  const locked = !input.isAdmin || input.busy;
  return (
    <form onSubmit={input.onSubmit} className="flex flex-col gap-4">
      {input.error !== null && (
        <p role="alert" className="rounded-xl bg-status-dispute/10 p-3 text-xs text-status-dispute">
          {input.error}
        </p>
      )}
      <SettingsPrimaryFields input={input} locked={locked} />
      <SettingsPhotoRule
        checked={input.photoMandatory}
        disabled={locked}
        onToggle={input.onPhoto}
      />
      <SettingsInviteBox
        inviteCode={input.club.inviteCode}
        isAdmin={input.isAdmin}
        busy={input.busy}
        regenerate={input.regenerate}
        onRegenerate={input.onRegenerate}
      />
      {!input.isAdmin && (
        <p className="text-xs text-ink-muted">Only Club admins can modify settings.</p>
      )}
      <button
        type="submit"
        className="btn-primary"
        disabled={locked || input.name.trim().length < 3}
      >
        {input.busy ? "Saving..." : "Save Club Settings"}
      </button>
    </form>
  );
}

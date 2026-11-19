"use client";

import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { MONSTER_FLAVORS } from "@/data/flavors";
import { AVATAR_COLORS, COMMON_TIMEZONES, detectBrowserTimezone } from "@/domain/profile";
import type { ProfileUpdate } from "@/state/app-state";

interface FlairFieldsProps {
  readonly value: ProfileUpdate;
  readonly onChange: (value: ProfileUpdate) => void;
}

function DisplayNameRow({ value, onChange }: FlairFieldsProps) {
  return (
    <div className="flex items-center gap-4">
      <Avatar
        member={{
          displayName: value.displayName === "" ? "?" : value.displayName,
          avatarColor: value.avatarColor,
          avatarUrl: value.avatarUrl,
        }}
        size="lg"
      />
      <label className="flex-1">
        <span className="eyebrow mb-1.5 block">Display name</span>
        <input
          className="input"
          value={value.displayName}
          maxLength={30}
          onChange={(e) => onChange({ ...value, displayName: e.target.value })}
          placeholder="Your name"
        />
      </label>
    </div>
  );
}

function AvatarUrlField({
  value,
  onChange,
}: {
  readonly value: string | null;
  readonly onChange: (avatarUrl: string | null) => void;
}) {
  return (
    <label>
      <span className="eyebrow mb-1.5 block">Avatar image URL (optional)</span>
      <input
        className="input"
        type="url"
        value={value ?? ""}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next === "" ? null : next);
        }}
        placeholder="https://... or leave blank for color avatar"
      />
    </label>
  );
}

function ColorSwatches({
  selected,
  onSelect,
}: {
  readonly selected: string;
  readonly onSelect: (color: string) => void;
}) {
  return (
    <div>
      <span className="eyebrow mb-2 block">Avatar color</span>
      <div className="flex flex-wrap gap-2">
        {AVATAR_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Avatar color ${c}`}
            aria-pressed={selected === c}
            onClick={() => onSelect(c)}
            className="press flex h-9 w-9 items-center justify-center rounded-full"
            style={{ background: c }}
          >
            {selected === c && <Check className="h-4 w-4 text-void" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function TimezoneSelect({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (timezone: string) => void;
}) {
  const [detectedTz, setDetectedTz] = useState<string | null>(null);

  useEffect(() => {
    setDetectedTz(detectBrowserTimezone());
  }, []);

  const options = useMemo(() => {
    const candidates =
      detectedTz === null ? [value, ...COMMON_TIMEZONES] : [value, detectedTz, ...COMMON_TIMEZONES];
    return [...new Set(candidates.filter((tz) => tz.length > 0))];
  }, [value, detectedTz]);

  return (
    <label>
      <span className="eyebrow mb-1.5 block">Timezone (for Monster Streak)</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((tz) => (
          <option key={tz} value={tz}>
            {tz}
          </option>
        ))}
      </select>
    </label>
  );
}

function SignatureFlavorSelect({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (flavorId: string) => void;
}) {
  return (
    <label>
      <span className="eyebrow mb-1.5 block">Signature flavor (flair)</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {MONSTER_FLAVORS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FlairFields({ value, onChange }: FlairFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      <DisplayNameRow value={value} onChange={onChange} />
      <AvatarUrlField
        value={value.avatarUrl}
        onChange={(avatarUrl) => onChange({ ...value, avatarUrl })}
      />
      <ColorSwatches
        selected={value.avatarColor}
        onSelect={(avatarColor) => onChange({ ...value, avatarColor })}
      />
      <TimezoneSelect
        value={value.timezone}
        onChange={(timezone) => onChange({ ...value, timezone })}
      />
      <SignatureFlavorSelect
        value={value.signatureFlavorId}
        onChange={(signatureFlavorId) => onChange({ ...value, signatureFlavorId })}
      />
    </div>
  );
}

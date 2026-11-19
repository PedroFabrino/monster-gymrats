"use client";

import { useCallback, useState } from "react";
import type { ProfileUpdate } from "@/state/app-state";
import { useAuth } from "@/state/AuthProvider";

/** Coordinates asynchronous profile saves with guaranteed busy-state cleanup. */
export function useProfileSave() {
  const { saveProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSave = useCallback(
    async (draft: ProfileUpdate): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        const result = await saveProfile(draft);
        if (!result.ok) {
          setError(result.message);
          return false;
        }
        return true;
      } catch {
        setError("Unexpected error while saving profile");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [saveProfile],
  );

  return { saving, error, runSave };
}

"use client";

import { useState, type FormEvent } from "react";
import type { AuthFlowOutcome } from "@/application/ports";
import { Segmented } from "@/components/ui/Controls";
import { useAuth } from "@/state/AuthProvider";

type EmailMode = "magic_link" | "sign_in" | "sign_up";

const EMAIL_MODES: readonly { readonly value: EmailMode; readonly label: string }[] = [
  { value: "magic_link", label: "Magic Link" },
  { value: "sign_in", label: "Sign In" },
  { value: "sign_up", label: "Sign Up" },
];

interface FeedbackMessage {
  readonly error: boolean;
  readonly text: string;
}

function submitLabel(mode: EmailMode, busy: boolean): string {
  if (busy) return "Working...";
  if (mode === "magic_link") return "Send Magic Link";
  return mode === "sign_in" ? "Sign in with Email" : "Create Account";
}

function useEmailAuth(nextPath: string, onAuthenticated: () => void) {
  const { sendMagicLink, signInWithPassword, signUpWithPassword } = useAuth();
  const [mode, setMode] = useState<EmailMode>("magic_link");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const runFlow = (): Promise<AuthFlowOutcome> => {
    if (mode === "magic_link") return sendMagicLink(email, nextPath);
    return mode === "sign_in"
      ? signInWithPassword(email, password)
      : signUpWithPassword(email, password, nextPath);
  };

  const submit = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await runFlow();
      setFeedback({ error: !outcome.ok, text: outcome.message });
      if (outcome.ok && outcome.completedSession) onAuthenticated();
    } catch {
      setFeedback({ error: true, text: "Unexpected error during email authentication" });
    } finally {
      setBusy(false);
    }
  };

  return { mode, setMode, email, setEmail, password, setPassword, busy, feedback, submit };
}

function PasswordInput({
  mode,
  password,
  onChange,
}: {
  readonly mode: "sign_in" | "sign_up";
  readonly password: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="eyebrow mb-1 block">Password</span>
      <input
        className="input"
        type="password"
        autoComplete={mode === "sign_in" ? "current-password" : "new-password"}
        minLength={8}
        value={password}
        onChange={(e) => onChange(e.target.value)}
        placeholder="At least 8 characters"
        required
      />
    </label>
  );
}

function EmailAuthFields({
  mode,
  email,
  password,
  onEmailChange,
  onPasswordChange,
}: {
  readonly mode: EmailMode;
  readonly email: string;
  readonly password: string;
  readonly onEmailChange: (value: string) => void;
  readonly onPasswordChange: (value: string) => void;
}) {
  return (
    <>
      <label>
        <span className="eyebrow mb-1 block">Email</span>
        <input
          className="input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          placeholder="you@example.com"
          required
        />
      </label>
      {mode !== "magic_link" && (
        <PasswordInput mode={mode} password={password} onChange={onPasswordChange} />
      )}
    </>
  );
}

/** Supports Supabase Email Magic Link, Email+Password Sign In, and Sign Up. */
export function EmailAuthForm({
  nextPath,
  disabled,
  onAuthenticated,
}: {
  readonly nextPath: string;
  readonly disabled: boolean;
  readonly onAuthenticated: () => void;
}) {
  const form = useEmailAuth(nextPath, onAuthenticated);
  const onFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void form.submit();
  };

  return (
    <form onSubmit={onFormSubmit} className="card flex flex-col gap-3 p-4">
      <Segmented options={EMAIL_MODES} value={form.mode} onChange={form.setMode} />
      <EmailAuthFields
        mode={form.mode}
        email={form.email}
        password={form.password}
        onEmailChange={form.setEmail}
        onPasswordChange={form.setPassword}
      />
      {form.feedback !== null && (
        <p className={`text-xs ${form.feedback.error ? "text-status-dispute" : "text-volt"}`}>
          {form.feedback.text}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={disabled || form.busy}>
        {submitLabel(form.mode, form.busy)}
      </button>
    </form>
  );
}

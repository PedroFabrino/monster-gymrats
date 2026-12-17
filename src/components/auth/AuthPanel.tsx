"use client";

import { ArrowRight, Download, Mail, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { OAuthProvider } from "@/domain/auth";
import { useAuth, type AuthStatus } from "@/state/AuthProvider";
import { EmailAuthForm } from "./EmailAuthForm";

const PROVIDERS: readonly {
  readonly id: OAuthProvider;
  readonly label: string;
  readonly cls: string;
  /** Providers not yet configured in Supabase stay hidden; flip to true once enabled there. */
  readonly enabled: boolean;
}[] = [
  { id: "google", label: "Continue with Google", cls: "bg-white text-void", enabled: false },
  { id: "discord", label: "Continue with Discord", cls: "bg-[#5865F2] text-white", enabled: true },
];

const ENABLED_PROVIDERS = PROVIDERS.filter((p) => p.enabled);

interface AuthPanelProps {
  readonly nextPath: string;
  readonly onAuthenticated: () => void;
  readonly onInstall: () => void;
  readonly onDemoContinue: (() => void) | null;
}

function StatusNotice({
  status,
  error,
  onRetry,
}: {
  readonly status: AuthStatus;
  readonly error: string | null;
  readonly onRetry: () => void;
}) {
  if (status === "loading") {
    return (
      <p className="rounded-xl border border-hairline bg-carbon/80 px-3 py-2 text-xs text-ink-muted">
        Checking session...
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute">
        <span>{error ?? "Unable to check session."}</span>
        <button type="button" className="btn-ghost h-7 px-2 text-xs" onClick={onRetry}>
          <RefreshCw className="h-3 w-3" /> Retry
        </button>
      </div>
    );
  }
  if (status === "unconfigured") {
    return (
      <p className="rounded-xl border border-hairline bg-carbon/80 px-3 py-2 text-xs text-ink-muted">
        Supabase keys not configured locally. Add{" "}
        <code className="text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable live sign-in.
      </p>
    );
  }
  return null;
}

function useOAuthAction(nextPath: string) {
  const { startOAuth } = useAuth();
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null);

  const triggerOAuth = async (provider: OAuthProvider) => {
    setOauthError(null);
    setOauthBusy(provider);
    try {
      const outcome = await startOAuth(provider, nextPath);
      if (!outcome.ok) {
        setOauthBusy(null);
        setOauthError(outcome.message);
      }
    } catch {
      setOauthBusy(null);
      setOauthError("Unable to start OAuth sign-in");
    }
  };

  return { oauthError, oauthBusy, triggerOAuth };
}

function OAuthButtonList({
  enabled,
  busyProvider,
  onSelect,
}: {
  readonly enabled: boolean;
  readonly busyProvider: OAuthProvider | null;
  readonly onSelect: (provider: OAuthProvider) => void;
}) {
  return (
    <>
      {ENABLED_PROVIDERS.map((p) => (
        <button
          key={p.id}
          type="button"
          disabled={!enabled || busyProvider !== null}
          className={`press flex h-12 items-center justify-center rounded-xl text-sm font-semibold disabled:opacity-50 ${p.cls}`}
          onClick={() => onSelect(p.id)}
        >
          {busyProvider === p.id ? "Redirecting..." : p.label}
        </button>
      ))}
    </>
  );
}

function AuthPanelFooter({
  showDemo,
  onInstall,
  onDemoContinue,
}: {
  readonly showDemo: boolean;
  readonly onInstall: () => void;
  readonly onDemoContinue: (() => void) | null;
}) {
  return (
    <>
      {showDemo && onDemoContinue !== null && (
        <button type="button" className="btn-primary h-12" onClick={onDemoContinue}>
          Continue in Preview Mode <ArrowRight className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        className="mt-2 flex items-center justify-center gap-1.5 text-xs text-ink-muted hover:text-ink"
        onClick={onInstall}
      >
        <Download className="h-3.5 w-3.5" /> How to install the app
      </button>
    </>
  );
}

function EmailToggleSection({
  nextPath,
  canSignIn,
  onAuthenticated,
}: {
  readonly nextPath: string;
  readonly canSignIn: boolean;
  readonly onAuthenticated: () => void;
}) {
  const [showEmail, setShowEmail] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn-ghost h-12"
        onClick={() => setShowEmail((open) => !open)}
      >
        <Mail className="h-4 w-4" /> Continue with Email
      </button>
      {showEmail && (
        <EmailAuthForm
          nextPath={nextPath}
          disabled={!canSignIn}
          onAuthenticated={onAuthenticated}
        />
      )}
    </>
  );
}

/** Shared sign-in/sign-up controls: enabled OAuth providers (see PROVIDERS), Email Magic Link & Password. */
export function AuthPanel({
  nextPath,
  onAuthenticated,
  onInstall,
  onDemoContinue,
}: AuthPanelProps) {
  const auth = useAuth();
  const { oauthError, oauthBusy, triggerOAuth } = useOAuthAction(nextPath);
  const canSignIn = auth.status === "unauthenticated" || auth.status === "error";

  return (
    <div className="mt-auto flex flex-col gap-2.5 pt-6">
      <StatusNotice
        status={auth.status}
        error={auth.error}
        onRetry={() => void auth.refreshSession()}
      />
      {oauthError !== null && <p className="text-xs text-status-dispute">{oauthError}</p>}
      <OAuthButtonList
        enabled={canSignIn}
        busyProvider={oauthBusy}
        onSelect={(provider) => void triggerOAuth(provider)}
      />
      <EmailToggleSection
        nextPath={nextPath}
        canSignIn={canSignIn}
        onAuthenticated={onAuthenticated}
      />
      <AuthPanelFooter
        showDemo={auth.status === "unconfigured"}
        onInstall={onInstall}
        onDemoContinue={onDemoContinue}
      />
    </div>
  );
}

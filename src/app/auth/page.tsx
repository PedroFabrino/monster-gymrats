import { AuthScreen } from "@/components/auth/AuthScreen";
import { sanitizeNextPath } from "@/domain/auth";
import { firstQueryValue } from "../query-param";

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  missing_code: "Authorization code was missing. Please try signing in again.",
  auth_callback_failed: "Sign-in callback expired or failed. Please try again.",
  auth_unavailable: "Supabase authentication is not configured for this environment.",
};

export default async function AuthPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly next?: string | string[];
    readonly error?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(firstQueryValue(params.next));
  const errorCode = firstQueryValue(params.error);
  const initialError = errorCode === null ? null : (ERROR_MESSAGES[errorCode] ?? "Sign-in failed.");
  return <AuthScreen nextPath={nextPath} initialError={initialError} />;
}

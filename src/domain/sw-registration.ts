export interface ServiceWorkerRegistrar {
  register(
    scriptURL: string,
    options?: { readonly scope?: string },
  ): Promise<{ readonly scope: string }>;
}

export interface ServiceWorkerEnv {
  readonly isSecureContext: boolean;
  readonly serviceWorker: ServiceWorkerRegistrar | undefined;
}

export type ServiceWorkerRegistrationResult =
  | { readonly status: "registered"; readonly scope: string }
  | { readonly status: "insecure_context" }
  | { readonly status: "unsupported" }
  | { readonly status: "failed"; readonly message: string };

/** Registers the root PWA service worker when running in a supported secure context. */
export async function registerAppServiceWorker(
  env: ServiceWorkerEnv,
): Promise<ServiceWorkerRegistrationResult> {
  if (!env.isSecureContext) {
    return { status: "insecure_context" };
  }
  if (env.serviceWorker === undefined) {
    return { status: "unsupported" };
  }
  try {
    const registration = await env.serviceWorker.register("/sw.js", { scope: "/" });
    return { status: "registered", scope: registration.scope };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Service worker registration failed";
    return { status: "failed", message };
  }
}

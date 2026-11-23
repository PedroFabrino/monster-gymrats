import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotificationDispatcher, PushGateway } from "@/application/notification-ports";
import { NotificationService } from "@/application/notification-service";
import type { Clock, IdGenerator } from "@/application/ports";
import { getPublicEnv } from "@/infrastructure/env";
import { WebPushGateway } from "@/infrastructure/push/web-push-gateway";
import { getServerEnv } from "@/infrastructure/server-env";
import { createSupabaseServiceRoleClient } from "./admin-client";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { SupabaseNotificationRepository } from "./notification-repository";
import { createSupabaseNotificationTableStore } from "./notification-store";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

const CRYPTO_IDS: IdGenerator = {
  nextId: () => globalThis.crypto.randomUUID(),
};

/** Builds the server PushGateway from VAPID public/private environment variables. */
export function createPushGatewayFromEnv(): PushGateway {
  const pub = getPublicEnv();
  const srv = getServerEnv();
  return new WebPushGateway({
    publicKey: pub.vapidPublicKey,
    privateKey: srv.vapidPrivateKey,
    subject: srv.vapidSubject,
    timeoutMs: srv.pushTimeoutMs,
  });
}

/** Builds a request-scoped NotificationDispatcher for event fan-out inside domain services. */
export function createNotificationDispatcherForClient(
  client: SupabaseClient,
): NotificationDispatcher {
  const adminClient = createSupabaseServiceRoleClient();
  const store = createSupabaseNotificationTableStore(client, adminClient);
  return new NotificationService({
    auth: new SupabaseAuthSessionGateway(client),
    notifications: new SupabaseNotificationRepository(store),
    pushGateway: createPushGatewayFromEnv(),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

/** Builds a request-scoped NotificationService, or null when Supabase env is absent. */
export async function createNotificationServiceFromRequest(): Promise<NotificationService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  const adminClient = createSupabaseServiceRoleClient();
  const store = createSupabaseNotificationTableStore(client, adminClient);
  return new NotificationService({
    auth: new SupabaseAuthSessionGateway(client),
    notifications: new SupabaseNotificationRepository(store),
    pushGateway: createPushGatewayFromEnv(),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

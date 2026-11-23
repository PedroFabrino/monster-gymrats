import type { PushDeliveryResult, PushGateway } from "@/application/notification-ports";
import {
  isSafePushEndpointUrl,
  type PushPayload,
  type PushSubscriptionRecord,
} from "@/domain/notifications";
import { fetchWithTimeout } from "@/infrastructure/http";
import { buildVapidAuthorizationHeader, encryptWebPushPayload } from "./web-push-crypto";

export interface WebPushGatewayConfig {
  readonly publicKey: string | null;
  readonly privateKey: string | null;
  readonly subject: string;
  readonly timeoutMs?: number | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

function mapPushResponse(response: Response): PushDeliveryResult {
  if (response.ok) return { ok: true, status: response.status };
  const gone = response.status === 404 || response.status === 410;
  return {
    ok: false,
    status: response.status,
    gone,
    message: `Push endpoint returned HTTP ${response.status}`,
  };
}

/** Sends encrypted RFC 8291 Web Push messages signed with RFC 8292 VAPID ES256 tokens. */
export class WebPushGateway implements PushGateway {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  public constructor(private readonly config: WebPushGatewayConfig) {
    this.timeoutMs = config.timeoutMs ?? 10_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public isConfigured(): boolean {
    return (
      this.config.publicKey !== null &&
      this.config.privateKey !== null &&
      this.config.publicKey.length > 0 &&
      this.config.privateKey.length > 0
    );
  }

  public getPublicKey(): string | null {
    return this.isConfigured() ? this.config.publicKey : null;
  }

  private async postEncryptedPush(input: {
    readonly endpoint: string;
    readonly authorization: string;
    readonly body: Buffer;
    readonly urgency: "high" | "normal";
  }): Promise<Response> {
    const init: RequestInit = {
      method: "POST",
      headers: {
        Authorization: input.authorization,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: input.urgency,
      },
      body: new Uint8Array(input.body),
    };
    if (this.config.fetchImpl === undefined) {
      return fetchWithTimeout(input.endpoint, init, this.timeoutMs);
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error("Web Push request timed out")),
      this.timeoutMs,
    );
    try {
      return await this.fetchImpl(input.endpoint, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  public async sendPush(input: {
    readonly subscription: PushSubscriptionRecord;
    readonly payload: PushPayload;
  }): Promise<PushDeliveryResult> {
    if (this.config.publicKey === null || this.config.privateKey === null) {
      return {
        ok: false,
        status: null,
        gone: false,
        message: "Web Push VAPID keys not configured",
      };
    }
    if (!isSafePushEndpointUrl(input.subscription.endpoint)) {
      return { ok: false, status: null, gone: true, message: "Blocked unsafe push endpoint URL" };
    }
    try {
      const authorization = buildVapidAuthorizationHeader({
        endpoint: input.subscription.endpoint,
        subject: this.config.subject,
        publicKey: this.config.publicKey,
        privateKey: this.config.privateKey,
      });
      const body = encryptWebPushPayload({
        payloadJson: JSON.stringify(input.payload),
        p256dh: input.subscription.p256dh,
        authSecret: input.subscription.auth,
      });
      const response = await this.postEncryptedPush({
        endpoint: input.subscription.endpoint,
        authorization,
        body,
        urgency: input.payload.kind === "dispute" ? "high" : "normal",
      });
      return mapPushResponse(response);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to send Web Push notification";
      return { ok: false, status: null, gone: false, message };
    }
  }
}

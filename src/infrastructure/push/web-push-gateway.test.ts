import {
  createDecipheriv,
  createECDH,
  createVerify,
  generateKeyPairSync,
  hkdfSync,
} from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PushPayload, PushSubscriptionRecord } from "@/domain/notifications";
import { WebPushGateway } from "./web-push-gateway";

function toRawEcPublicAndPrivate(keyPair: ReturnType<typeof generateKeyPairSync>) {
  const jwkPub = keyPair.publicKey.export({ format: "jwk" });
  const jwkPriv = keyPair.privateKey.export({ format: "jwk" });
  const x = Buffer.from(jwkPub.x ?? "", "base64url");
  const y = Buffer.from(jwkPub.y ?? "", "base64url");
  const uncompressed = Buffer.concat([Buffer.from([0x04]), x, y]).toString("base64url");
  return {
    publicKey: uncompressed,
    privateKey: jwkPriv.d ?? "",
    publicKeyObject: keyPair.publicKey,
  };
}

function decryptAes128Gcm(input: {
  readonly encrypted: Buffer;
  readonly clientEcdh: ReturnType<typeof createECDH>;
  readonly authSecret: Buffer;
}): string {
  const salt = input.encrypted.subarray(0, 16);
  const idLen = input.encrypted.readUInt8(20);
  const asPublic = input.encrypted.subarray(21, 21 + idLen);
  const ciphertextWithTag = input.encrypted.subarray(21 + idLen);
  const tag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
  const ciphertext = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);

  const uaPublic = input.clientEcdh.getPublicKey();
  const shared = input.clientEcdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, input.authSecret, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12),
  );
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.subarray(0, decrypted.length - 1).toString("utf8");
}

function makeSampleFixture() {
  const vapidPair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const vapid = toRawEcPublicAndPrivate(vapidPair);
  const clientEcdh = createECDH("prime256v1");
  clientEcdh.generateKeys();
  const authSecret = Buffer.from("0123456789abcdef");

  const subscription: PushSubscriptionRecord = {
    id: "sub-1",
    memberId: "m-1",
    endpoint: "https://fcm.googleapis.com/fcm/send/device-123",
    p256dh: clientEcdh.getPublicKey().toString("base64url"),
    auth: authSecret.toString("base64url"),
    userAgent: null,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  };

  const payload: PushPayload = {
    title: "Call BS in Night Shift",
    body: "Bia called BS: Store Shelf",
    url: "/clubs/night-shift",
    kind: "dispute",
    tag: "dispute-ci-1",
  };
  return { vapid, clientEcdh, authSecret, subscription, payload };
}

describe("WebPushGateway", () => {
  it("signs VAPID ES256 JWTs, encrypts RFC 8291 aes128gcm payloads, and handles status codes", async () => {
    const fixture = makeSampleFixture();
    let capturedAuth = "";
    let capturedUrgency = "";
    let capturedBody = Buffer.alloc(0);

    const gateway = new WebPushGateway({
      publicKey: fixture.vapid.publicKey,
      privateKey: fixture.vapid.privateKey,
      subject: "mailto:alerts@monstergymrats.app",
      fetchImpl: async (_url, init) => {
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get("Authorization") ?? "";
        capturedUrgency = headers.get("Urgency") ?? "";
        if (init?.body instanceof Uint8Array) capturedBody = Buffer.from(init.body);
        return new Response(null, { status: 201 });
      },
    });

    const okRes = await gateway.sendPush({
      subscription: fixture.subscription,
      payload: fixture.payload,
    });
    expect(okRes).toEqual({ ok: true, status: 201 });
    expect(capturedUrgency).toBe("high");

    // Verify ES256 JWT signature and claims
    const tokenPart = capturedAuth.split("t=")[1]?.split(",")[0] ?? "";
    const [hdr, claims, sig] = tokenPart.split(".");
    const verifier = createVerify("sha256");
    verifier.update(`${hdr}.${claims}`);
    const validSig = verifier.verify(
      { key: fixture.vapid.publicKeyObject, dsaEncoding: "ieee-p1363" },
      Buffer.from(sig ?? "", "base64url"),
    );
    expect(validSig).toBe(true);
    const decodedClaims = JSON.parse(Buffer.from(claims ?? "", "base64url").toString("utf8"));
    expect(decodedClaims.aud).toBe("https://fcm.googleapis.com");
    expect(decodedClaims.sub).toBe("mailto:alerts@monstergymrats.app");

    // Verify ciphertext decrypts cleanly back to original JSON payload
    const plaintext = decryptAes128Gcm({
      encrypted: capturedBody,
      clientEcdh: fixture.clientEcdh,
      authSecret: fixture.authSecret,
    });
    expect(JSON.parse(plaintext)).toEqual(fixture.payload);

    // 410 & 404 Gone, 500 error, network errors, SSRF blocking, and incomplete VAPID config
    for (const status of [410, 404] as const) {
      const goneGateway = new WebPushGateway({
        publicKey: fixture.vapid.publicKey,
        privateKey: fixture.vapid.privateKey,
        subject: "mailto:alerts@monstergymrats.app",
        fetchImpl: async () => new Response(null, { status }),
      });
      const goneRes = await goneGateway.sendPush({
        subscription: fixture.subscription,
        payload: fixture.payload,
      });
      expect(goneRes).toEqual({
        ok: false,
        status,
        gone: true,
        message: `Push endpoint returned HTTP ${status}`,
      });
    }

    const serverErrGateway = new WebPushGateway({
      publicKey: fixture.vapid.publicKey,
      privateKey: fixture.vapid.privateKey,
      subject: "mailto:alerts@monstergymrats.app",
      fetchImpl: async () => new Response(null, { status: 500 }),
    });
    expect(
      await serverErrGateway.sendPush({
        subscription: fixture.subscription,
        payload: fixture.payload,
      }),
    ).toEqual({
      ok: false,
      status: 500,
      gone: false,
      message: "Push endpoint returned HTTP 500",
    });

    let fetchCalls = 0;
    const ssrfRes = await new WebPushGateway({
      publicKey: fixture.vapid.publicKey,
      privateKey: fixture.vapid.privateKey,
      subject: "mailto:alerts@monstergymrats.app",
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(null, { status: 201 });
      },
    }).sendPush({
      subscription: { ...fixture.subscription, endpoint: "https://127.0.0.1/push" },
      payload: fixture.payload,
    });
    expect(ssrfRes.ok).toBe(false);
    expect(fetchCalls).toBe(0);

    const netErrGateway = new WebPushGateway({
      publicKey: fixture.vapid.publicKey,
      privateKey: fixture.vapid.privateKey,
      subject: "mailto:alerts@monstergymrats.app",
      fetchImpl: async () => {
        throw new Error("Network down");
      },
    });
    expect(
      await netErrGateway.sendPush({
        subscription: fixture.subscription,
        payload: fixture.payload,
      }),
    ).toEqual({
      ok: false,
      status: null,
      gone: false,
      message: "Network down",
    });

    const partialUnconfigured = new WebPushGateway({
      publicKey: fixture.vapid.publicKey,
      privateKey: null,
      subject: "mailto:alerts@monstergymrats.app",
    });
    expect(partialUnconfigured.isConfigured()).toBe(false);
    expect(partialUnconfigured.getPublicKey()).toBeNull();
    expect(
      (
        await partialUnconfigured.sendPush({
          subscription: fixture.subscription,
          payload: fixture.payload,
        })
      ).ok,
    ).toBe(false);
  });
});

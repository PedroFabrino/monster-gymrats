import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import { urlBase64ToUint8Array } from "@/domain/notifications";

const MAX_RECORD_SIZE = 4096;

function toBase64Url(buf: Uint8Array): string {
  return Buffer.from(buf).toString("base64url");
}

function createVapidEcPrivateKey(publicKeyB64Url: string, privateKeyB64Url: string) {
  const pub = urlBase64ToUint8Array(publicKeyB64Url);
  const priv = urlBase64ToUint8Array(privateKeyB64Url);
  if (pub.length !== 65 || pub[0] !== 0x04 || priv.length !== 32) {
    throw new Error("Invalid VAPID EC P-256 key material");
  }
  return createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(pub.subarray(1, 33)),
      y: toBase64Url(pub.subarray(33, 65)),
      d: toBase64Url(priv),
    },
    format: "jwk",
  });
}

/** Builds an RFC 8292 ES256 `Authorization: vapid t=..., k=...` header for a Web Push request. */
export function buildVapidAuthorizationHeader(input: {
  readonly endpoint: string;
  readonly subject: string;
  readonly publicKey: string;
  readonly privateKey: string;
  readonly nowSec?: number | undefined;
}): string {
  const aud = new URL(input.endpoint).origin;
  const exp = (input.nowSec ?? Math.floor(Date.now() / 1000)) + 12 * 3600;
  const header = toBase64Url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = toBase64Url(Buffer.from(JSON.stringify({ aud, exp, sub: input.subject })));
  const signingInput = `${header}.${claims}`;
  const key = createVapidEcPrivateKey(input.publicKey, input.privateKey);
  const sig = sign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${signingInput}.${toBase64Url(sig)}, k=${input.publicKey}`;
}

/** Encrypts a JSON Web Push payload using RFC 8291 + RFC 8188 `aes128gcm` content encoding. */
export function encryptWebPushPayload(input: {
  readonly payloadJson: string;
  readonly p256dh: string;
  readonly authSecret: string;
  readonly salt?: Uint8Array | undefined;
}): Buffer {
  const uaPublic = Buffer.from(urlBase64ToUint8Array(input.p256dh));
  const auth = Buffer.from(urlBase64ToUint8Array(input.authSecret));
  const salt = input.salt === undefined ? randomBytes(16) : Buffer.from(input.salt);
  const serverEcdh = createECDH("prime256v1");
  serverEcdh.generateKeys();
  const asPublic = serverEcdh.getPublicKey();
  const sharedSecret = serverEcdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, auth, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12),
  );

  const plaintext = Buffer.concat([Buffer.from(input.payloadJson, "utf8"), Buffer.from([0x02])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(MAX_RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);
  return Buffer.concat([header, ciphertext]);
}

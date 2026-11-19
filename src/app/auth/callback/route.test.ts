import { describe, expect, it } from "vitest";
import type { AuthCodeExchangeGateway } from "@/application/ports";
import { handleAuthCallback } from "./handlers";

class FakeCodeExchange implements AuthCodeExchangeGateway {
  public receivedCode: string | null = null;

  public constructor(private readonly succeeds: boolean) {}

  public async exchangeCodeForSession(code: string): Promise<boolean> {
    this.receivedCode = code;
    return this.succeeds;
  }
}

describe("handleAuthCallback", () => {
  it("redirects to sanitized relative next path when code exchange succeeds", async () => {
    const gateway = new FakeCodeExchange(true);
    const res = await handleAuthCallback(
      new Request(
        "https://app.test/auth/callback?code=ok-code&next=%2Fjoin%2Fnight-shift%3Fstep%3Dflair",
      ),
      gateway,
    );

    expect(gateway.receivedCode).toBe("ok-code");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://app.test/join/night-shift?step=flair");
  });

  it("blocks open-redirect next parameters and falls back to /clubs", async () => {
    const resA = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=ok&next=%2F%2Fevil.com"),
      new FakeCodeExchange(true),
    );
    expect(resA.headers.get("location")).toBe("https://app.test/clubs");

    const resB = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=ok&next=https%3A%2F%2Fevil.com"),
      new FakeCodeExchange(true),
    );
    expect(resB.headers.get("location")).toBe("https://app.test/clubs");

    const resC = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=ok&next=%2F..%2F%2Fevil.com"),
      new FakeCodeExchange(true),
    );
    expect(resC.headers.get("location")).toBe("https://app.test/clubs");
  });

  it("redirects to /auth error views on missing code, failed or throwing exchange, or unavailable gateway", async () => {
    const missing = await handleAuthCallback(
      new Request("https://app.test/auth/callback"),
      new FakeCodeExchange(true),
    );
    expect(missing.status).toBe(302);
    expect(missing.headers.get("location")).toBe("https://app.test/auth?error=missing_code");

    const failed = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=bad"),
      new FakeCodeExchange(false),
    );
    expect(failed.status).toBe(302);
    expect(failed.headers.get("location")).toBe("https://app.test/auth?error=auth_callback_failed");

    const throwing = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=boom"),
      {
        async exchangeCodeForSession() {
          throw new Error("timeout");
        },
      },
    );
    expect(throwing.status).toBe(302);
    expect(throwing.headers.get("location")).toBe(
      "https://app.test/auth?error=auth_callback_failed",
    );

    const unavailable = await handleAuthCallback(
      new Request("https://app.test/auth/callback?code=any"),
      null,
    );
    expect(unavailable.status).toBe(302);
    expect(unavailable.headers.get("location")).toBe(
      "https://app.test/auth?error=auth_unavailable",
    );
  });
});

import { describe, expect, it } from "vitest";
import { handleSignOut } from "./handlers";

describe("handleSignOut", () => {
  it("returns ok with configured false when gateway is unavailable", async () => {
    const res = await handleSignOut(null);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, configured: false });
  });

  it("returns ok with configured true when sign-out succeeds", async () => {
    let called = false;
    const res = await handleSignOut({
      async signOut() {
        called = true;
      },
    });
    expect(called).toBe(true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, configured: true });
  });

  it("returns sanitized 500 JSON when sign-out fails", async () => {
    const res = await handleSignOut({
      async signOut() {
        throw new Error("internal auth socket hangup");
      },
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "SIGNOUT_FAILED", message: "Failed to sign out" },
    });
  });
});

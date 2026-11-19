import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout } from "./http";

describe("fetchWithTimeout", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  it("passes signal and returns response when request completes before timeout", async () => {
    const okResponse = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const fetchMock = vi.fn().mockResolvedValue(okResponse);
    globalThis.fetch = fetchMock;

    const response = await fetchWithTimeout("https://app.test/ping", {}, 5000);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://app.test/ping",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("aborts pending request when timeout elapses", async () => {
    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });

    const pending = fetchWithTimeout("https://app.test/slow", {}, 2500);
    const assertion = expect(pending).rejects.toThrow("External request timed out");
    await vi.advanceTimersByTimeAsync(2500);
    await assertion;
  });

  it("forwards external AbortSignal cancellation immediately", async () => {
    const caller = new AbortController();
    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("caller aborted")));
      });
    });

    const pending = fetchWithTimeout("https://app.test/cancel", { signal: caller.signal }, 10_000);
    const assertion = expect(pending).rejects.toThrow("caller aborted");
    caller.abort("user-cancelled");
    await assertion;
  });
});

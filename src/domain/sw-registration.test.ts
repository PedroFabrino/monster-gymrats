import { describe, expect, it, vi } from "vitest";
import { registerAppServiceWorker } from "./sw-registration";

describe("registerAppServiceWorker", () => {
  it("registers /sw.js at root scope in secure contexts", async () => {
    const register = vi.fn().mockResolvedValue({ scope: "https://app.test/" });
    const result = await registerAppServiceWorker({
      isSecureContext: true,
      serviceWorker: { register },
    });

    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    expect(result).toEqual({ status: "registered", scope: "https://app.test/" });
  });

  it("skips registration in insecure contexts without invoking register", async () => {
    const register = vi.fn();
    const result = await registerAppServiceWorker({
      isSecureContext: false,
      serviceWorker: { register },
    });

    expect(register).not.toHaveBeenCalled();
    expect(result).toEqual({ status: "insecure_context" });
  });

  it("returns unsupported when serviceWorker API is missing", async () => {
    const result = await registerAppServiceWorker({
      isSecureContext: true,
      serviceWorker: undefined,
    });
    expect(result).toEqual({ status: "unsupported" });
  });

  it("returns failed status with error message when registration rejects", async () => {
    const register = vi.fn().mockRejectedValue(new Error("SW script 404"));
    const result = await registerAppServiceWorker({
      isSecureContext: true,
      serviceWorker: { register },
    });

    expect(result).toEqual({ status: "failed", message: "SW script 404" });
  });
});

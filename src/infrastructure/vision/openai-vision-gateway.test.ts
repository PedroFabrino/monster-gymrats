import { afterEach, describe, expect, it, vi } from "vitest";
import { VisionGatewayError } from "@/application/errors";
import { OpenAiVisionGateway } from "./openai-vision-gateway";

describe("OpenAiVisionGateway", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("sends multimodal request to OpenAI-compatible endpoint with bearer token and parses JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isBeverageCan: true,
                  isMonsterCan: true,
                  detectedBrandSlug: "monster",
                  flavorGuess: "Monster Ultra Zero",
                  topMatches: [{ flavorId: "ultra-zero", confidence: 0.96 }],
                  reason: "White textured Ultra can",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock;

    const gateway = new OpenAiVisionGateway({
      baseUrl: "http://localhost:20128/v1",
      apiKey: "test-key",
      model: "gemini-2.5-flash",
      timeoutMs: 12_000,
    });

    const result = await gateway.analyzeCanPhoto({
      photoDataUrl: "data:image/jpeg;base64,AQIDBA==",
      catalogPrompt: "ultra-zero | monster | Ultra | Ultra Zero",
    });

    expect(result).toMatchObject({
      isBeverageCan: true,
      isMonsterCan: true,
      detectedBrandSlug: "monster",
      topMatches: [{ flavorId: "ultra-zero", confidence: 0.96 }],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:20128/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        signal: expect.any(AbortSignal),
        headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      }),
    );
  });

  it("strips markdown code fences cleanly before Zod validation", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"isBeverageCan":false,"isMonsterCan":false,"detectedBrandSlug":null,"flavorGuess":null,"topMatches":[],"reason":"No can"}\n```',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const gateway = new OpenAiVisionGateway({
      baseUrl: "http://localhost:20128/v1",
      apiKey: null,
      model: "gemini-2.5-flash",
      timeoutMs: 5000,
    });
    const result = await gateway.analyzeCanPhoto({
      photoDataUrl: "data:image/jpeg;base64,AQIDBA==",
      catalogPrompt: "ultra-zero",
    });
    expect(result.isBeverageCan).toBe(false);
  });

  it("throws VisionGatewayError on HTTP failure, network error, invalid JSON, or schema violation", async () => {
    const gateway = new OpenAiVisionGateway({
      baseUrl: "http://localhost:20128/v1",
      apiKey: null,
      model: "gemini-2.5-flash",
      timeoutMs: 5000,
    });
    const input = { photoDataUrl: "data:image/jpeg;base64,AQIDBA==", catalogPrompt: "ultra-zero" };

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("upstream error", { status: 502 }));
    await expect(gateway.analyzeCanPhoto(input)).rejects.toBeInstanceOf(VisionGatewayError);

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("timeout"));
    await expect(gateway.analyzeCanPhoto(input)).rejects.toBeInstanceOf(VisionGatewayError);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: "{bad-json" } }] }), {
        status: 200,
      }),
    );
    await expect(gateway.analyzeCanPhoto(input)).rejects.toBeInstanceOf(VisionGatewayError);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ nope: 1 }) } }] }),
        {
          status: 200,
        },
      ),
    );
    await expect(gateway.analyzeCanPhoto(input)).rejects.toBeInstanceOf(VisionGatewayError);

    const abortController = new AbortController();
    abortController.abort();
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("Aborted", "AbortError"));
    await expect(gateway.analyzeCanPhoto(input, abortController.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

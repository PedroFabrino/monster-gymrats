import { z } from "zod";
import { VisionGatewayError } from "@/application/errors";
import type { VisionAnalyzeInput, VisionGateway } from "@/application/ports";
import { VisionDetectionSchema, type VisionDetection } from "@/domain/vision";
import { fetchWithTimeout } from "@/infrastructure/http";

export interface OpenAiVisionConfig {
  readonly baseUrl: string;
  readonly apiKey: string | null;
  readonly model: string;
  readonly timeoutMs: number;
}

const ChatCompletionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable(),
        }),
      }),
    )
    .min(1),
});

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  const firstNewline = trimmed.indexOf("\n");
  if (firstNewline === -1) return trimmed;
  const withoutOpen = trimmed.slice(firstNewline + 1);
  return withoutOpen.endsWith("```") ? withoutOpen.slice(0, -3).trim() : withoutOpen.trim();
}

function buildVisionPrompt(catalogPrompt: string): string {
  return [
    "You classify beverage can photos for Monster GymRats and output strict JSON.",
    "Return JSON matching: { isBeverageCan: boolean, isMonsterCan: boolean, detectedBrandSlug: 'monster'|'redbull'|'reign'|null, flavorGuess: string|null, topMatches: [{ flavorId: string, confidence: number }], reason: string }.",
    "Match flavorId strictly from this catalog (up to 4 ranked matches, confidence 0..1):",
    catalogPrompt,
  ].join("\n");
}

function buildRequestHeaders(apiKey: string | null): Readonly<Record<string, string>> {
  const base = { "Content-Type": "application/json" };
  return apiKey === null ? base : { ...base, Authorization: `Bearer ${apiKey}` };
}

function parseCompletionContent(rawBody: unknown): VisionDetection {
  const envelope = ChatCompletionResponseSchema.safeParse(rawBody);
  const content = envelope.success ? envelope.data.choices[0]?.message.content : null;
  if (content === null || content === undefined) {
    throw new VisionGatewayError("Vision endpoint returned an empty response");
  }
  let jsonPayload: unknown;
  try {
    jsonPayload = JSON.parse(stripMarkdownFences(content));
  } catch {
    throw new VisionGatewayError("Vision endpoint returned non-JSON content");
  }
  const validated = VisionDetectionSchema.safeParse(jsonPayload);
  if (!validated.success) {
    throw new VisionGatewayError("Vision endpoint failed response schema validation");
  }
  return validated.data;
}

/** OpenAI-compatible multimodal Vision client (OmniRoute / Gemini Flash). */
export class OpenAiVisionGateway implements VisionGateway {
  public constructor(private readonly config: OpenAiVisionConfig) {}

  public async analyzeCanPhoto(
    input: VisionAnalyzeInput,
    signal?: AbortSignal,
  ): Promise<VisionDetection> {
    const endpoint = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const body = JSON.stringify({
      model: this.config.model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildVisionPrompt(input.catalogPrompt) },
        {
          role: "user",
          content: [
            { type: "text", text: "Identify the beverage brand and flavor can in this image." },
            { type: "image_url", image_url: { url: input.photoDataUrl } },
          ],
        },
      ],
    });

    const response = await this.executeFetch(endpoint, body, signal);
    const rawJson = await this.readResponseJson(response);
    return parseCompletionContent(rawJson);
  }

  private async executeFetch(
    endpoint: string,
    body: string,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    try {
      const init: RequestInit = {
        method: "POST",
        headers: buildRequestHeaders(this.config.apiKey),
        body,
      };
      const withSignal = signal === undefined ? init : { ...init, signal };
      const response = await fetchWithTimeout(endpoint, withSignal, this.config.timeoutMs);
      if (!response.ok) {
        throw new VisionGatewayError(`Vision endpoint failed (${response.status})`);
      }
      return response;
    } catch (error) {
      if (signal?.aborted === true) throw error;
      if (error instanceof VisionGatewayError) throw error;
      throw new VisionGatewayError("Vision endpoint request failed");
    }
  }

  private async readResponseJson(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      throw new VisionGatewayError("Vision endpoint returned unreadable response body");
    }
  }
}

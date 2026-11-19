import { z } from "zod";

export const MemberResponseSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  handle: z.string(),
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  signatureFlavorId: z.string(),
});

export const AuthUserResponseSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  suggestedName: z.string(),
  avatarUrl: z.string().nullable(),
});

export const SessionPayloadSchema = z.object({
  configured: z.boolean(),
  authenticated: z.boolean(),
  user: AuthUserResponseSchema.nullable(),
  profile: MemberResponseSchema.nullable(),
});

export const PutProfileSuccessSchema = z.object({
  profile: MemberResponseSchema,
});

export const ApiErrorPayloadSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

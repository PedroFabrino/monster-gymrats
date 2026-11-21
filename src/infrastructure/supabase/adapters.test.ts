import { describe, expect, it } from "vitest";
import { HandleConflictError } from "@/application/errors";
import {
  SupabaseAuthCodeExchangeGateway,
  SupabaseAuthSessionGateway,
  SupabaseAuthSignOutGateway,
  type AuthClientLike,
} from "./auth-session-gateway";
import { SupabaseMemberProfileRepository } from "./member-profile-repository";
import { SupabasePhotoStorageGateway, type PhotoStorageClientLike } from "./photo-storage";

function createFakeAuthClient(overrides: Partial<AuthClientLike["auth"]> = {}): AuthClientLike {
  return {
    auth: {
      async getUser() {
        return { data: { user: null }, error: null };
      },
      async exchangeCodeForSession() {
        return { error: null };
      },
      async signOut() {
        return { error: null };
      },
      ...overrides,
    },
  };
}

describe("SupabaseAuthSessionGateway", () => {
  it("maps valid metadata even when optional OAuth fields are null and filters unsafe avatar URLs", async () => {
    const gateway = new SupabaseAuthSessionGateway(
      createFakeAuthClient({
        async getUser() {
          return {
            data: {
              user: {
                id: "u-1",
                email: "rafa@example.com",
                user_metadata: {
                  full_name: null,
                  name: "  Rafa Silva  ",
                  avatar_url: "javascript:alert(1)",
                  picture: "https://cdn.example.com/avatar.png",
                },
              },
            },
            error: null,
          };
        },
      }),
    );

    expect(await gateway.getCurrentUser()).toEqual({
      id: "u-1",
      email: "rafa@example.com",
      suggestedName: "Rafa Silva",
      avatarUrl: "https://cdn.example.com/avatar.png",
    });
  });

  it("returns null on missing-session errors and throws on unexpected backend errors", async () => {
    const missing = new SupabaseAuthSessionGateway(
      createFakeAuthClient({
        async getUser() {
          return {
            data: { user: null },
            error: { name: "AuthSessionMissingError", status: 400, message: "missing" },
          };
        },
      }),
    );
    expect(await missing.getCurrentUser()).toBeNull();

    const outage = new SupabaseAuthSessionGateway(
      createFakeAuthClient({
        async getUser() {
          return {
            data: { user: null },
            error: { name: "AuthRetryableFetchError", status: 503, message: "upstream down" },
          };
        },
      }),
    );
    await expect(outage.getCurrentUser()).rejects.toThrow("Failed to verify auth session");
  });
});

describe("SupabaseAuthCodeExchangeGateway and SupabaseAuthSignOutGateway", () => {
  it("reports code exchange success/failure and wraps sign-out errors", async () => {
    const okExchange = new SupabaseAuthCodeExchangeGateway(createFakeAuthClient());
    expect(await okExchange.exchangeCodeForSession("abc")).toBe(true);

    const badExchange = new SupabaseAuthCodeExchangeGateway(
      createFakeAuthClient({
        async exchangeCodeForSession() {
          return { error: { name: "AuthApiError", status: 400, message: "expired" } };
        },
      }),
    );
    expect(await badExchange.exchangeCodeForSession("bad")).toBe(false);

    const badSignOut = new SupabaseAuthSignOutGateway(
      createFakeAuthClient({
        async signOut() {
          return { error: { name: "AuthApiError", status: 500, message: "failure" } };
        },
      }),
    );
    await expect(badSignOut.signOut()).rejects.toThrow("Failed to sign out");
  });
});

describe("SupabaseMemberProfileRepository", () => {
  it("maps PostgreSQL snake_case rows to domain Member and back", async () => {
    const repo = new SupabaseMemberProfileRepository({
      async findRowById() {
        return {
          data: {
            id: "u-1",
            display_name: "Rafa",
            handle: "rafa_u1",
            avatar_color: "#95D600",
            avatar_url: null,
            timezone: "America/Sao_Paulo",
            signature_flavor_id: "ultra-zero",
          },
          error: null,
        };
      },
      async upsertRow(row) {
        return { data: row, error: null };
      },
    });

    const member = await repo.findById("u-1");
    expect(member).toEqual({
      id: "u-1",
      displayName: "Rafa",
      handle: "rafa_u1",
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone: "America/Sao_Paulo",
      signatureFlavorId: "ultra-zero",
    });

    const saved = await repo.upsert({
      id: "u-1",
      displayName: "Night Owl",
      handle: "nightowl_u1",
      avatarColor: "#00D4FF",
      avatarUrl: "https://cdn.example.com/p.png",
      timezone: "UTC",
      signatureFlavorId: "ultra-paradise",
    });
    expect(saved.handle).toBe("nightowl_u1");
  });

  it("maps 23505 unique conflicts to HandleConflictError and wraps other DB errors", async () => {
    const conflictRepo = new SupabaseMemberProfileRepository({
      async findRowById() {
        return { data: null, error: { message: "connection lost" } };
      },
      async upsertRow() {
        return {
          data: null,
          error: { code: "23505", message: "duplicate key members_handle_key" },
        };
      },
    });

    await expect(conflictRepo.findById("u-1")).rejects.toThrow("Failed to fetch member profile");
    await expect(
      conflictRepo.upsert({
        id: "u-1",
        displayName: "Rafa",
        handle: "rafa_u1",
        avatarColor: "#95D600",
        avatarUrl: null,
        timezone: "UTC",
        signatureFlavorId: "ultra-zero",
      }),
    ).rejects.toBeInstanceOf(HandleConflictError);
  });
});

describe("SupabasePhotoStorageGateway", () => {
  it("returns empty map for empty paths, filters unsafe signed URLs, and surfaces storage errors", async () => {
    const client: PhotoStorageClientLike = {
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          createSignedUrls: async () => ({
            data: [
              { path: "u-1/ci-1.jpg", signedUrl: "https://cdn.example.com/signed-1.jpg" },
              { path: "u-1/bad.jpg", signedUrl: "javascript:alert(1)" },
            ],
            error: null,
          }),
        }),
      },
    };
    const gateway = new SupabasePhotoStorageGateway(client);
    expect(await gateway.createSignedPhotoUrls([])).toEqual(new Map());
    const urls = await gateway.createSignedPhotoUrls(["u-1/ci-1.jpg", "u-1/bad.jpg"]);
    expect(urls.get("u-1/ci-1.jpg")).toBe("https://cdn.example.com/signed-1.jpg");
    expect(urls.has("u-1/bad.jpg")).toBe(false);

    const errGateway = new SupabasePhotoStorageGateway({
      storage: {
        from: () => ({
          upload: async () => ({ error: { message: "upload failed" } }),
          createSignedUrls: async () => ({ data: null, error: { message: "bucket offline" } }),
        }),
      },
    });
    await expect(errGateway.createSignedPhotoUrls(["u-1/ci-1.jpg"])).rejects.toThrow(
      "Failed to sign Check-In photos: bucket offline",
    );
  });
});

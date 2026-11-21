import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { HandleConflictError } from "@/application/errors";
import type { MemberProfileRepository } from "@/application/ports";
import type { Member } from "@/types/domain";

const MemberRowSchema = z.object({
  id: z.string().min(1),
  display_name: z.string(),
  handle: z.string(),
  avatar_color: z.string(),
  avatar_url: z.string().nullable(),
  timezone: z.string(),
  signature_flavor_id: z.string(),
});

export const MEMBER_COLUMNS =
  "id, display_name, handle, avatar_color, avatar_url, timezone, signature_flavor_id";

export interface MemberRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

export interface MemberTableStore {
  findRowById(id: string, columns: string): Promise<MemberRowResult>;
  upsertRow(row: Readonly<Record<string, unknown>>, columns: string): Promise<MemberRowResult>;
}

export function rowToMember(raw: unknown): Member {
  const row = MemberRowSchema.parse(raw);
  return {
    id: row.id,
    displayName: row.display_name,
    handle: row.handle,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url,
    timezone: row.timezone,
    signatureFlavorId: row.signature_flavor_id,
  };
}

function memberToRow(member: Member): Readonly<Record<string, unknown>> {
  return {
    id: member.id,
    display_name: member.displayName,
    handle: member.handle,
    avatar_color: member.avatarColor,
    avatar_url: member.avatarUrl,
    timezone: member.timezone,
    signature_flavor_id: member.signatureFlavorId,
  };
}

/** Wraps a SupabaseClient in a narrow MemberTableStore boundary. */
export function createSupabaseMemberTableStore(client: SupabaseClient): MemberTableStore {
  return {
    findRowById: (id, columns) =>
      Promise.resolve(client.from("members").select(columns).eq("id", id).maybeSingle()),
    upsertRow: (row, columns) =>
      Promise.resolve(
        client.from("members").upsert(row, { onConflict: "id" }).select(columns).single(),
      ),
  };
}

/** Supabase-backed repository for Member profile rows in public.members. */
export class SupabaseMemberProfileRepository implements MemberProfileRepository {
  public constructor(private readonly store: MemberTableStore) {}

  public async findById(id: string): Promise<Member | null> {
    const { data, error } = await this.store.findRowById(id, MEMBER_COLUMNS);
    if (error !== null) {
      throw new Error(`Failed to fetch member profile: ${error.message}`);
    }
    return data === null ? null : rowToMember(data);
  }

  public async upsert(member: Member): Promise<Member> {
    const { data, error } = await this.store.upsertRow(memberToRow(member), MEMBER_COLUMNS);
    if (error !== null) {
      if (error.code === "23505") {
        throw new HandleConflictError();
      }
      throw new Error(`Failed to save member profile: ${error.message}`);
    }
    return rowToMember(data);
  }
}

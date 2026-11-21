import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MONSTER_FLAVORS } from "@/data/flavors";
import type { ClubInvitePreview } from "@/domain/club";
import type { Club, GroupShare, Member, StoredCheckIn } from "@/types/domain";
import { CHECK_IN_COLS, rowToStoredCheckIn } from "./check-in-repository";
import { MEMBER_COLUMNS, rowToMember } from "./member-profile-repository";

export interface ClubRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

export const ClubRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  invite_code: z.string(),
  photo_mandatory: z.boolean(),
});

export const ClubMemberRowSchema = z.object({
  club_id: z.string(),
  member_id: z.string(),
  role: z.enum(["admin", "member"]),
});

export const GroupShareRowSchema = z.object({
  check_in_id: z.string(),
  target_type: z.enum(["club", "challenge"]),
  target_id: z.string(),
});

export const InvitePreviewRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  invite_code: z.string(),
  photo_mandatory: z.boolean(),
  member_count: z.coerce.number().int().min(0),
  unlocked_flavors_count: z.coerce.number().int().min(0),
  owner_id: z.string().nullable(),
  owner_display_name: z.string().nullable(),
  owner_handle: z.string().nullable(),
  owner_avatar_color: z.string().nullable(),
  owner_avatar_url: z.string().nullable(),
});

export interface ClubTableStore {
  listJoinedClubIds(memberId: string): Promise<ClubRowResult>;
  listClubRows(clubIds: readonly string[]): Promise<ClubRowResult>;
  findClubRowById(clubId: string): Promise<ClubRowResult>;
  listMemberRowsForClubs(clubIds: readonly string[]): Promise<ClubRowResult>;
  insertClubAndAdmin(club: Club, creatorId: string): Promise<ClubRowResult>;
  updateClubRow(club: Club): Promise<ClubRowResult>;
  callJoinByInviteRpc(code: string): Promise<ClubRowResult>;
  callInvitePreviewRpc(code: string): Promise<ClubRowResult>;
  listMemberProfileRows(memberIds: readonly string[]): Promise<ClubRowResult>;
  upsertGroupShareRows(rows: readonly Readonly<Record<string, unknown>>[]): Promise<ClubRowResult>;
  listClubShareRows(clubId: string): Promise<ClubRowResult>;
  listCheckInRowsByIds(checkInIds: readonly string[]): Promise<ClubRowResult>;
}

const CLUB_COLS = "id, name, tagline, invite_code, photo_mandatory";

async function insertClubWithAdmin(
  client: SupabaseClient,
  club: Club,
  creatorId: string,
): Promise<ClubRowResult> {
  const inserted = await client
    .from("clubs")
    .insert({
      id: club.id,
      name: club.name,
      tagline: club.tagline,
      invite_code: club.inviteCode,
      photo_mandatory: club.photoMandatory ?? true,
      created_by: creatorId,
    })
    .select(CLUB_COLS)
    .single();
  if (inserted.error !== null) return inserted;
  const membership = await client
    .from("club_members")
    .insert({ club_id: club.id, member_id: creatorId, role: "admin" });
  return membership.error !== null ? { data: null, error: membership.error } : inserted;
}

function createClubCrudStore(client: SupabaseClient) {
  return {
    listJoinedClubIds: (memberId: string) =>
      Promise.resolve(client.from("club_members").select("club_id").eq("member_id", memberId)),
    listClubRows: (clubIds: readonly string[]) =>
      Promise.resolve(client.from("clubs").select(CLUB_COLS).in("id", clubIds)),
    findClubRowById: (clubId: string) =>
      Promise.resolve(client.from("clubs").select(CLUB_COLS).eq("id", clubId).maybeSingle()),
    listMemberRowsForClubs: (clubIds: readonly string[]) =>
      Promise.resolve(
        client.from("club_members").select("club_id, member_id, role").in("club_id", clubIds),
      ),
    insertClubAndAdmin: (club: Club, creatorId: string) =>
      insertClubWithAdmin(client, club, creatorId),
    updateClubRow: (club: Club) =>
      Promise.resolve(
        client
          .from("clubs")
          .update({
            name: club.name,
            tagline: club.tagline,
            invite_code: club.inviteCode,
            photo_mandatory: club.photoMandatory ?? true,
          })
          .eq("id", club.id)
          .select(CLUB_COLS)
          .single(),
      ),
  };
}

function createShareAndRpcStore(client: SupabaseClient) {
  return {
    callJoinByInviteRpc: (code: string) =>
      Promise.resolve(client.rpc("join_club_by_invite", { p_code: code })),
    callInvitePreviewRpc: (code: string) =>
      Promise.resolve(client.rpc("get_club_invite_preview", { p_code: code })),
    listMemberProfileRows: (memberIds: readonly string[]) =>
      Promise.resolve(client.from("members").select(MEMBER_COLUMNS).in("id", memberIds)),
    upsertGroupShareRows: (rows: readonly Readonly<Record<string, unknown>>[]) =>
      Promise.resolve(
        client
          .from("group_shares")
          .upsert(rows, { onConflict: "check_in_id,target_type,target_id", ignoreDuplicates: true })
          .select("check_in_id, target_type, target_id"),
      ),
    listClubShareRows: (clubId: string) =>
      Promise.resolve(
        client
          .from("group_shares")
          .select("check_in_id, target_type, target_id")
          .eq("target_type", "club")
          .eq("target_id", clubId),
      ),
    listCheckInRowsByIds: (checkInIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("check_ins")
          .select(CHECK_IN_COLS)
          .in("id", checkInIds)
          .order("consumed_at", { ascending: false }),
      ),
  };
}

/** Wraps a SupabaseClient in a narrow ClubTableStore boundary. */
export function createSupabaseClubTableStore(client: SupabaseClient): ClubTableStore {
  return { ...createClubCrudStore(client), ...createShareAndRpcStore(client) };
}

export function mapClubMemberships(
  clubRows: readonly z.infer<typeof ClubRowSchema>[],
  memberRows: readonly z.infer<typeof ClubMemberRowSchema>[],
): readonly Club[] {
  return clubRows.map((row) => {
    const forClub = memberRows.filter((m) => m.club_id === row.id);
    return {
      id: row.id,
      name: row.name,
      tagline: row.tagline,
      inviteCode: row.invite_code,
      photoMandatory: row.photo_mandatory,
      memberIds: forClub.map((m) => m.member_id),
      adminIds: forClub.filter((m) => m.role === "admin").map((m) => m.member_id),
    };
  });
}

export function mapInvitePreviewRow(raw: unknown): ClubInvitePreview {
  const row = InvitePreviewRowSchema.parse(raw);
  const owner =
    row.owner_id !== null &&
    row.owner_display_name !== null &&
    row.owner_handle !== null &&
    row.owner_avatar_color !== null
      ? {
          id: row.owner_id,
          displayName: row.owner_display_name,
          handle: row.owner_handle,
          avatarColor: row.owner_avatar_color,
          avatarUrl: row.owner_avatar_url,
        }
      : null;
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    inviteCode: row.invite_code,
    photoMandatory: row.photo_mandatory,
    memberCount: row.member_count,
    unlockedFlavorsCount: row.unlocked_flavors_count,
    totalMonsterFlavors: MONSTER_FLAVORS.length,
    owner,
  };
}

export function mapGroupShareRows(raw: unknown): readonly GroupShare[] {
  return z
    .array(GroupShareRowSchema)
    .parse(raw)
    .map((r) => ({ checkInId: r.check_in_id, targetType: r.target_type, targetId: r.target_id }));
}

export function parseMemberProfiles(raw: unknown): readonly Member[] {
  return z.array(z.unknown()).parse(raw).map(rowToMember);
}

export function parseStoredCheckIns(raw: unknown): readonly StoredCheckIn[] {
  return z.array(z.unknown()).parse(raw).map(rowToStoredCheckIn);
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type {
  DisputeMutationResult,
  OpenDisputePortInput,
  ResolveDisputePortInput,
  VoteDisputePortInput,
} from "@/application/ports";
import type { CheckInDisputeRecord } from "@/domain/timeline";

interface DisputeStoreResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

const DisputeStatusSchema = z.enum(["open", "cleared", "voided"]);
const CheckInStatusSchema = z.enum(["verified", "pending_flavor", "voided"]);

const DisputeRowSchema = z.object({
  id: z.string(),
  check_in_id: z.string(),
  raised_by: z.string(),
  reason: z.string(),
  votes_needed: z.coerce.number().int().min(2),
  expires_at: z.string(),
  status: DisputeStatusSchema,
});

const DisputeVoteRowSchema = z.object({
  dispute_id: z.string(),
  voter_id: z.string(),
});

const DisputeRpcRowSchema = DisputeRowSchema.extend({
  voter_ids: z.array(z.string()),
  check_in_status: CheckInStatusSchema,
});

export interface ClubDisputeStore {
  listDisputeRows(clubId: string, checkInIds: readonly string[]): Promise<DisputeStoreResult>;
  listDisputeVoteRows(disputeIds: readonly string[]): Promise<DisputeStoreResult>;
  openDisputeRpc(input: OpenDisputePortInput): Promise<DisputeStoreResult>;
  voteDisputeRpc(input: VoteDisputePortInput): Promise<DisputeStoreResult>;
  resolveDisputeRpc(input: ResolveDisputePortInput): Promise<DisputeStoreResult>;
}

const DISPUTE_COLS = "id, check_in_id, raised_by, reason, votes_needed, expires_at, status";

function createDisputeQueryStore(client: SupabaseClient) {
  return {
    listDisputeRows: (clubId: string, checkInIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("check_in_disputes")
          .select(DISPUTE_COLS)
          .eq("club_id", clubId)
          .in("check_in_id", checkInIds),
      ),
    listDisputeVoteRows: (disputeIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("check_in_dispute_votes")
          .select("dispute_id, voter_id")
          .in("dispute_id", disputeIds)
          .order("created_at", { ascending: true }),
      ),
  };
}

function createDisputeRpcStore(client: SupabaseClient) {
  return {
    openDisputeRpc: (input: OpenDisputePortInput) =>
      Promise.resolve(
        client.rpc("open_check_in_dispute", {
          p_dispute_id: input.id,
          p_club_id: input.clubId,
          p_check_in_id: input.checkInId,
          p_reason: input.reason,
        }),
      ),
    voteDisputeRpc: (input: VoteDisputePortInput) =>
      Promise.resolve(
        client.rpc("vote_check_in_dispute", {
          p_club_id: input.clubId,
          p_check_in_id: input.checkInId,
        }),
      ),
    resolveDisputeRpc: (input: ResolveDisputePortInput) =>
      Promise.resolve(
        client.rpc("resolve_check_in_dispute", {
          p_dispute_id: input.id,
          p_club_id: input.clubId,
          p_check_in_id: input.checkInId,
          p_outcome: input.outcome,
          p_reason: input.reason ?? null,
        }),
      ),
  };
}

export function createClubDisputeStore(client: SupabaseClient): ClubDisputeStore {
  return { ...createDisputeQueryStore(client), ...createDisputeRpcStore(client) };
}

export function mapDisputeRows(
  rawDisputes: unknown,
  rawVotes: unknown,
): readonly CheckInDisputeRecord[] {
  const votesByDispute = new Map<string, string[]>();
  for (const v of z.array(DisputeVoteRowSchema).parse(rawVotes)) {
    const list = votesByDispute.get(v.dispute_id);
    if (list === undefined) votesByDispute.set(v.dispute_id, [v.voter_id]);
    else list.push(v.voter_id);
  }
  return z
    .array(DisputeRowSchema)
    .parse(rawDisputes)
    .map((d) => ({
      checkInId: d.check_in_id,
      id: d.id,
      raisedBy: d.raised_by,
      reason: d.reason,
      voterIds: votesByDispute.get(d.id) ?? [],
      votesNeeded: d.votes_needed,
      expiresAt: d.expires_at,
      status: d.status,
    }));
}

export function mapDisputeRpcRow(raw: unknown): DisputeMutationResult {
  const head = Array.isArray(raw) ? raw[0] : raw;
  const row = DisputeRpcRowSchema.parse(head);
  return {
    dispute: {
      id: row.id,
      raisedBy: row.raised_by,
      reason: row.reason,
      voterIds: row.voter_ids,
      votesNeeded: row.votes_needed,
      expiresAt: row.expires_at,
      status: row.status,
    },
    checkInStatus: row.check_in_status,
  };
}

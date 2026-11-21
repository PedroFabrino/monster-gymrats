import type { ChallengeDetailView, ChallengeRecord } from "@/domain/challenge";
import type { EligibilityCheckIn } from "@/domain/eligibility";
import type { Challenge, Club } from "@/types/domain";

export interface ChallengeRepository {
  isPlatformAdmin(memberId: string): Promise<boolean>;
  listVisibleForMember(memberId: string): Promise<readonly Challenge[]>;
  findById(challengeId: string): Promise<ChallengeRecord | null>;
  createChallenge(record: ChallengeRecord): Promise<Challenge>;
  listParticipantMemberIds(challengeId: string): Promise<readonly string[]>;
  listEnrolledClubIds(challengeId: string): Promise<readonly string[]>;
  findClubsByIds(clubIds: readonly string[]): Promise<readonly Club[]>;
  setMemberEnrollment(input: {
    readonly challengeId: string;
    readonly memberId: string;
    readonly enrolled: boolean;
  }): Promise<void>;
  setClubEnrollment(input: {
    readonly challengeId: string;
    readonly clubId: string;
    readonly enrolledBy: string;
    readonly enrolled: boolean;
  }): Promise<void>;
  listChallengeCheckIns(challengeId: string): Promise<readonly EligibilityCheckIn[]>;
}

export type ChallengeListOutcome =
  | { readonly ok: true; readonly challenges: readonly Challenge[] }
  | { readonly ok: false; readonly message: string };

export type ChallengeMutationOutcome =
  | { readonly ok: true; readonly challenge: Challenge }
  | { readonly ok: false; readonly message: string };

export type ChallengeDetailOutcome =
  | { readonly ok: true; readonly detail: ChallengeDetailView }
  | { readonly ok: false; readonly message: string };

export type ChallengeEnrollOutcome =
  | { readonly ok: true; readonly detail: ChallengeDetailView }
  | { readonly ok: false; readonly message: string };

export interface BrowserChallengeGateway {
  listChallenges(signal?: AbortSignal): Promise<ChallengeListOutcome>;
  createChallenge(input: unknown, signal?: AbortSignal): Promise<ChallengeMutationOutcome>;
  getChallengeDetail(challengeId: string, signal?: AbortSignal): Promise<ChallengeDetailOutcome>;
  enrollInChallenge(
    challengeId: string,
    input: { readonly clubId?: string | null; readonly enrolled?: boolean },
    signal?: AbortSignal,
  ): Promise<ChallengeEnrollOutcome>;
}

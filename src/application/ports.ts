import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import type { AuthUser, OAuthProvider } from "@/domain/auth";
import type { CreateCheckInInput } from "@/domain/check-in";
import type { ClubDetailView, ClubInvitePreview } from "@/domain/club";
import type { ImageMimeType } from "@/domain/image-fingerprint";
import type { FlavorCount } from "@/domain/stats";
import type {
  CheckInCommentRecord,
  CheckInReactionRecord,
  ClubChatMessage,
  ClubTimelineView,
} from "@/domain/timeline";
import type { IdentifyResult, VisionDetection } from "@/domain/vision";
import type {
  Brand,
  CatalogFlavorRequest,
  Club,
  Comment,
  Flavor,
  GroupShare,
  Member,
  PhotoFingerprint,
  ProfileUpdate,
  ReactionKind,
  StoredCheckIn,
  TimeWindow,
} from "@/types/domain";

export type {
  BrowserChallengeGateway,
  ChallengeDetailOutcome,
  ChallengeEnrollOutcome,
  ChallengeListOutcome,
  ChallengeMutationOutcome,
  ChallengeRepository,
} from "./challenge-ports";

export interface AuthSessionGateway {
  getCurrentUser(): Promise<AuthUser | null>;
}

export interface MemberProfileRepository {
  findById(id: string): Promise<Member | null>;
  upsert(member: Member): Promise<Member>;
}

export interface AuthCodeExchangeGateway {
  exchangeCodeForSession(code: string): Promise<boolean>;
}

export interface AuthSignOutGateway {
  signOut(): Promise<void>;
}

export interface Clock {
  nowIso(): string;
}

export interface IdGenerator {
  nextId(): string;
}

export interface VisionAnalyzeInput {
  readonly photoDataUrl: string;
  readonly catalogPrompt: string;
}

export interface VisionGateway {
  analyzeCanPhoto(input: VisionAnalyzeInput, signal?: AbortSignal): Promise<VisionDetection>;
}

export interface CatalogSeedPayload {
  readonly brands: readonly Brand[];
  readonly flavors: readonly Flavor[];
}

export interface MergedFlavorRequestOutcome {
  readonly request: CatalogFlavorRequest;
  readonly upgradedCheckInsCount?: number;
}

export interface CatalogRepository {
  listBrands(): Promise<readonly Brand[]>;
  listFlavors(): Promise<readonly Flavor[]>;
  findFlavorById(id: string): Promise<Flavor | null>;
  upsertCanonicalSeed(seed: CatalogSeedPayload): Promise<void>;
  createProvisionalEntry(input: {
    readonly flavor: Flavor;
    readonly request: CatalogFlavorRequest;
  }): Promise<{ readonly provisionalFlavor: Flavor; readonly request: CatalogFlavorRequest }>;
  findFlavorRequestById(id: string): Promise<CatalogFlavorRequest | null>;
  markFlavorRequestMerged(input: {
    readonly requestId: string;
    readonly provisionalFlavorId: string;
    readonly targetFlavorId: string;
  }): Promise<MergedFlavorRequestOutcome>;
}

export interface PhotoStorageGateway {
  uploadCheckInPhoto(input: {
    readonly memberId: string;
    readonly checkInId: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  }): Promise<string | null>;
  createSignedPhotoUrls(paths: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface CheckInRepository {
  findAllPhotoFingerprints(): Promise<readonly PhotoFingerprint[]>;
  createCheckIn(record: StoredCheckIn): Promise<StoredCheckIn>;
  listByMember(memberId: string): Promise<readonly StoredCheckIn[]>;
  listGlobalFlavorCounts(input: {
    readonly window: TimeWindow;
    readonly offBrand: boolean;
    readonly nowIso: string;
  }): Promise<readonly FlavorCount[]>;
  reassignFlavorForPendingCheckIns(input: {
    readonly fromFlavorId: string;
    readonly toFlavor: Flavor;
  }): Promise<number>;
}

export interface ClubRepository {
  listByMember(memberId: string): Promise<readonly Club[]>;
  findById(clubId: string): Promise<Club | null>;
  findInvitePreview(code: string): Promise<ClubInvitePreview | null>;
  createClub(club: Club, creatorId: string): Promise<Club>;
  updateClub(club: Club): Promise<Club>;
  joinByCode(code: string, memberId: string): Promise<Club | null>;
  listMembersByIds(memberIds: readonly string[]): Promise<readonly Member[]>;
  createGroupShares(
    shares: readonly GroupShare[],
    sharedBy: string,
  ): Promise<readonly GroupShare[]>;
  listClubCheckIns(clubId: string): Promise<readonly StoredCheckIn[]>;
}

export interface ClubTimelineRepository {
  isCheckInSharedToClub(checkInId: string, clubId: string): Promise<boolean>;
  listMessages(clubId: string): Promise<readonly ClubChatMessage[]>;
  createMessage(message: ClubChatMessage): Promise<ClubChatMessage>;
  listReactionsForCheckIns(
    checkInIds: readonly string[],
  ): Promise<readonly CheckInReactionRecord[]>;
  toggleReaction(input: {
    readonly checkInId: string;
    readonly memberId: string;
    readonly kind: ReactionKind;
  }): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }>;
  listCommentsForCheckIns(checkInIds: readonly string[]): Promise<readonly CheckInCommentRecord[]>;
  createComment(record: CheckInCommentRecord): Promise<Comment>;
}

export type ClubTimelineOutcome =
  | { readonly ok: true; readonly timeline: ClubTimelineView }
  | { readonly ok: false; readonly message: string };

export type ClubChatMessageOutcome =
  | { readonly ok: true; readonly message: ClubChatMessage }
  | { readonly ok: false; readonly message: string };

export type ToggleReactionOutcome =
  | {
      readonly ok: true;
      readonly added: boolean;
      readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
    }
  | { readonly ok: false; readonly message: string };

export type AddCommentOutcome =
  | { readonly ok: true; readonly comment: Comment }
  | { readonly ok: false; readonly message: string };

export interface BrowserClubTimelineGateway {
  getTimeline(clubId: string, signal?: AbortSignal): Promise<ClubTimelineOutcome>;
  sendChatMessage(
    clubId: string,
    body: string,
    signal?: AbortSignal,
  ): Promise<ClubChatMessageOutcome>;
  toggleReaction(
    input: { readonly clubId: string; readonly checkInId: string; readonly kind: ReactionKind },
    signal?: AbortSignal,
  ): Promise<ToggleReactionOutcome>;
  addComment(
    input: { readonly clubId: string; readonly checkInId: string; readonly body: string },
    signal?: AbortSignal,
  ): Promise<AddCommentOutcome>;
  subscribeClubTimeline(clubId: string, onChange: () => void): () => void;
}

export type ClubListOutcome =
  | { readonly ok: true; readonly clubs: readonly Club[] }
  | { readonly ok: false; readonly message: string };

export type ClubMutationOutcome =
  { readonly ok: true; readonly club: Club } | { readonly ok: false; readonly message: string };

export type ClubDetailOutcome =
  | { readonly ok: true; readonly detail: ClubDetailView }
  | { readonly ok: false; readonly message: string };

export type ClubInvitePreviewOutcome =
  | { readonly ok: true; readonly preview: ClubInvitePreview }
  | { readonly ok: false; readonly message: string };

export interface BrowserClubGateway {
  listMyClubs(signal?: AbortSignal): Promise<ClubListOutcome>;
  createClub(
    input: { readonly name: string; readonly tagline?: string; readonly photoMandatory?: boolean },
    signal?: AbortSignal,
  ): Promise<ClubMutationOutcome>;
  updateClubSettings(
    clubId: string,
    input: {
      readonly name?: string;
      readonly tagline?: string;
      readonly photoMandatory?: boolean;
      readonly regenerateInviteCode?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<ClubMutationOutcome>;
  joinClubByCode(code: string, signal?: AbortSignal): Promise<ClubMutationOutcome>;
  getInvitePreview(code: string, signal?: AbortSignal): Promise<ClubInvitePreviewOutcome>;
  getClubDetail(
    clubId: string,
    window: TimeWindow,
    signal?: AbortSignal,
  ): Promise<ClubDetailOutcome>;
}

export type PersonalAnalyticsOutcome =
  | { readonly ok: true; readonly data: PersonalAnalyticsResponse }
  | { readonly ok: false; readonly message: string };

export type GlobalFlavorCountsOutcome =
  | { readonly ok: true; readonly data: GlobalFlavorCountsResponse }
  | { readonly ok: false; readonly message: string };

export interface BrowserAnalyticsGateway {
  getPersonalAnalytics(
    query: { readonly window: TimeWindow; readonly offBrand: boolean; readonly month?: string },
    signal?: AbortSignal,
  ): Promise<PersonalAnalyticsOutcome>;
  getGlobalFlavorCounts(
    query: { readonly window: TimeWindow; readonly offBrand: boolean },
    signal?: AbortSignal,
  ): Promise<GlobalFlavorCountsOutcome>;
}

export type CatalogListResponse =
  | { readonly ok: true; readonly brands: readonly Brand[]; readonly flavors: readonly Flavor[] }
  | { readonly ok: false; readonly message: string };

export type VisionIdentifyResponse =
  | {
      readonly ok: true;
      readonly mode: "vision";
      readonly detection: VisionDetection;
      readonly result: IdentifyResult;
    }
  | { readonly ok: false; readonly message: string };

export type BarcodeIdentifyResponse =
  | { readonly ok: true; readonly mode: "barcode"; readonly flavor: Flavor | null }
  | { readonly ok: false; readonly message: string };

export type CreateCheckInClientOutcome =
  | {
      readonly ok: true;
      readonly checkIn: StoredCheckIn;
      readonly flavorRequest: CatalogFlavorRequest | null;
      readonly shares?: readonly GroupShare[];
    }
  | { readonly ok: false; readonly code: string; readonly message: string };

export interface BrowserCheckInGateway {
  listCatalog(signal?: AbortSignal): Promise<CatalogListResponse>;
  identifyByVision(photoDataUrl: string, signal?: AbortSignal): Promise<VisionIdentifyResponse>;
  identifyByBarcode(barcode: string, signal?: AbortSignal): Promise<BarcodeIdentifyResponse>;
  createCheckIn(
    input: CreateCheckInInput,
    signal?: AbortSignal,
  ): Promise<CreateCheckInClientOutcome>;
}

export type SessionLoadResult =
  | { readonly kind: "unconfigured" }
  | { readonly kind: "ok"; readonly user: AuthUser | null; readonly profile: Member | null }
  | { readonly kind: "error"; readonly message: string };

export type SaveProfileOutcome =
  | { readonly ok: true; readonly profile: Member | null }
  | { readonly ok: false; readonly message: string };

export type AuthFlowOutcome =
  | { readonly ok: true; readonly completedSession: boolean; readonly message: string }
  | { readonly ok: false; readonly message: string };

export interface BrowserAuthGateway {
  loadSession(signal?: AbortSignal): Promise<SessionLoadResult>;
  saveProfile(input: ProfileUpdate): Promise<SaveProfileOutcome>;
  signOut(): Promise<SaveProfileOutcome>;
  startOAuth(provider: OAuthProvider, nextPath: string): Promise<AuthFlowOutcome>;
  sendMagicLink(email: string, nextPath: string): Promise<AuthFlowOutcome>;
  signInWithPassword(email: string, password: string): Promise<AuthFlowOutcome>;
  signUpWithPassword(email: string, password: string, nextPath: string): Promise<AuthFlowOutcome>;
}

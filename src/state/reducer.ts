import type { Club, Member, NotificationKind } from "@/types/domain";
import { MEMBERS, ME_ID } from "@/data/mock-data";
import { newClubId, newInviteCode } from "@/domain/club";
import { deriveMemberHandle } from "@/domain/profile";
import type { AppAction, AppState, ProfileUpdate } from "./app-state";
import {
  addComment,
  callBs,
  postCheckIn,
  sendChat,
  settleDispute,
  toggleReaction,
  voteDispute,
} from "./check-in-handlers";

function updateProfile(state: AppState, profile: ProfileUpdate): AppState {
  const displayName = profile.displayName.trim();
  if (displayName.length === 0) return state;
  return {
    ...state,
    members: state.members.map((m) =>
      m.id === ME_ID
        ? { ...m, ...profile, displayName, handle: deriveMemberHandle(displayName) }
        : m,
    ),
  };
}

function hydrateProfile(state: AppState, profile: Omit<Member, "id">): AppState {
  return {
    ...state,
    members: state.members.map((m) => (m.id === ME_ID ? { ...m, ...profile, id: ME_ID } : m)),
  };
}

function resetProfile(state: AppState): AppState {
  const seedMe = MEMBERS.find((m) => m.id === ME_ID);
  if (seedMe === undefined) return state;
  return {
    ...state,
    members: state.members.map((m) => (m.id === ME_ID ? seedMe : m)),
  };
}

function clearSeedWorld(state: AppState): AppState {
  return {
    ...state,
    members: state.members.filter((m) => m.id === ME_ID),
    clubs: [],
    challenges: [],
    checkIns: [],
    baselineIds: new Set<string>(),
    shares: [],
    events: [],
    flavorRequests: [],
    notifications: [],
  };
}

function createClub(
  state: AppState,
  action: {
    readonly name: string;
    readonly tagline?: string | undefined;
    readonly photoMandatory?: boolean | undefined;
  },
): AppState {
  const trimmed = action.name.trim();
  if (trimmed.length === 0) return state;
  const tagline = action.tagline?.trim();
  const club = {
    id: newClubId(trimmed, state.seq),
    name: trimmed,
    inviteCode: newInviteCode(trimmed, state.seq),
    memberIds: [ME_ID],
    adminIds: [ME_ID],
    tagline:
      tagline !== undefined && tagline.length > 0
        ? tagline
        : "Fresh Club. First can sets the tone.",
    photoMandatory: action.photoMandatory ?? true,
  };
  return { ...state, seq: state.seq + 1, clubs: [...state.clubs, club] };
}

function updateClubSettings(
  state: AppState,
  action: Extract<AppAction, { readonly type: "update_club_settings" }>,
): AppState {
  return {
    ...state,
    seq: state.seq + 1,
    clubs: state.clubs.map((c) => {
      if (c.id !== action.clubId) return c;
      const nextName = action.name?.trim() || c.name;
      return {
        ...c,
        name: nextName,
        tagline: action.tagline?.trim() ?? c.tagline,
        photoMandatory: action.photoMandatory ?? c.photoMandatory ?? true,
        inviteCode: action.regenerateInviteCode ? newInviteCode(nextName, state.seq) : c.inviteCode,
      };
    }),
  };
}

function upsertClub(state: AppState, club: Club): AppState {
  const exists = state.clubs.some((c) => c.id === club.id);
  return {
    ...state,
    clubs: exists ? state.clubs.map((c) => (c.id === club.id ? club : c)) : [...state.clubs, club],
  };
}

function joinClub(state: AppState, clubId: string): AppState {
  return {
    ...state,
    clubs: state.clubs.map((c) =>
      c.id === clubId && !c.memberIds.includes(ME_ID)
        ? { ...c, memberIds: [...c.memberIds, ME_ID] }
        : c,
    ),
  };
}

function togglePref(state: AppState, kind: NotificationKind): AppState {
  return {
    ...state,
    notificationPrefs: { ...state.notificationPrefs, [kind]: !state.notificationPrefs[kind] },
  };
}

function upvoteRequest(state: AppState, requestId: string): AppState {
  return {
    ...state,
    flavorRequests: state.flavorRequests.map((r) => {
      if (r.id !== requestId) return r;
      const has = r.upvoterIds.includes(ME_ID);
      return {
        ...r,
        upvoterIds: has ? r.upvoterIds.filter((id) => id !== ME_ID) : [...r.upvoterIds, ME_ID],
      };
    }),
  };
}

function profileReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "update_profile":
      return updateProfile(state, action.profile);
    case "hydrate_profile":
      return hydrateProfile(state, action.profile);
    case "reset_profile":
      return resetProfile(state);
    case "clear_seed_world":
      return clearSeedWorld(state);
    default:
      return state;
  }
}

function clubReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "create_club":
      return createClub(state, action);
    case "update_club_settings":
      return updateClubSettings(state, action);
    case "replace_clubs":
      return { ...state, clubs: action.clubs };
    case "upsert_club":
      return upsertClub(state, action.club);
    case "join_club":
      return joinClub(state, action.clubId);
    default:
      return profileReducer(state, action);
  }
}

function socialReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "create_challenge":
      return {
        ...state,
        seq: state.seq + 1,
        challenges: [{ ...action.challenge, id: `c-new-${state.seq}` }, ...state.challenges],
      };
    case "toggle_join_challenge":
      return {
        ...state,
        challenges: state.challenges.map((c) =>
          c.id === action.challengeId ? { ...c, joined: !c.joined } : c,
        ),
      };
    case "toggle_notification_pref":
      return togglePref(state, action.kind);
    case "mark_notifications_read":
      return { ...state, notifications: state.notifications.map((n) => ({ ...n, read: true })) };
    case "upvote_request":
      return upvoteRequest(state, action.requestId);
    default:
      return clubReducer(state, action);
  }
}

function disputeReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "call_bs":
      return callBs(state, {
        checkInId: action.checkInId,
        reason: action.reason,
        clubId: action.clubId,
      });
    case "vote_dispute":
      return voteDispute(state, action.checkInId);
    case "resolve_dispute":
      return settleDispute(state, action.checkInId, {
        outcome: action.outcome,
        ...(action.reason === undefined ? {} : { reason: action.reason }),
        clubId: action.clubId,
      });
    default:
      return socialReducer(state, action);
  }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "post_check_in":
      return postCheckIn(state, action.payload);
    case "toggle_reaction":
      return toggleReaction(state, action.checkInId, action.kind);
    case "add_comment":
      return action.body.trim() === ""
        ? state
        : addComment(state, action.checkInId, action.body.trim());
    case "send_chat":
      return action.body.trim() === "" ? state : sendChat(state, action.clubId, action.body.trim());
    default:
      return disputeReducer(state, action);
  }
}

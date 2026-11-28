export enum TeamInvitationStatusEnum {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  DECLINED = 'DECLINED',
  CANCELLED = 'CANCELLED',
}

/** An invitation stays open this long before it can no longer be accepted. */
export const TEAM_INVITE_DAYS = 14;

export interface TeamInvitation {
  id: number;
  /** The owner's Corporate Team subscription the invited person would join. */
  ownerSubscriptionId: number;
  ownerUserId: number;
  inviteeEmail: string;
  /** Secret in the e-mailed link; only the invited address can use it (the account e-mail must match). */
  token: string;
  status: TeamInvitationStatusEnum;
  createdAt: string;
  expiresAt: string;
  respondedAt: string | null;
}

export interface TeamMemberRecord {
  userId: number;
  subscriptionId: number;
  joinedAt: string;
}

export interface ITeamRepository {
  createInvitation(ownerSubscriptionId: number, ownerUserId: number, email: string, token: string, expiresAt: string): TeamInvitation;
  findInvitationById(id: number): TeamInvitation | null;
  findInvitationByToken(token: string): TeamInvitation | null;
  /** Invitations of one team, newest first. */
  listInvitations(ownerSubscriptionId: number): TeamInvitation[];
  listPendingByEmail(email: string): TeamInvitation[];
  setInvitationStatus(id: number, status: TeamInvitationStatusEnum): void;

  addMember(ownerSubscriptionId: number, memberSubscriptionId: number, userId: number): void;
  /** Owner subscription of a member's subscription, or null when the subscription is not a team membership. */
  ownerSubscriptionIdOf(memberSubscriptionId: number): number | null;
  /** Members whose own (member) subscription is still ACTIVE and not past its end date. */
  listActiveMembers(ownerSubscriptionId: number, now: string): TeamMemberRecord[];
}

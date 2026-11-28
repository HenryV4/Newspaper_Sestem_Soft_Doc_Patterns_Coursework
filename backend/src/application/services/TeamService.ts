import { randomBytes } from 'node:crypto';
import type { Subscription, User } from '../../domain/entities';
import { NotificationChannelEnum, SubscriptionStatusEnum } from '../../domain/enums';
import { badRequest, conflict, forbidden, notFound } from '../../domain/errors';
import type { INotificationRepository, ISubscriptionRepository, IUserRepository } from '../../domain/repositories';
import { TEAM_INVITE_DAYS, TeamInvitationStatusEnum, type ITeamRepository, type TeamInvitation } from '../../domain/team';
import { addDays, nowSql } from '../../domain/time';
import type { NotificationFactory } from '../patterns/notification';
import type { NotificationService } from './NotificationService';
import type { SubscriptionService } from './SubscriptionService';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface TeamMemberDTO {
  userId: number;
  email: string;
  fullName: string;
  joinedAt: string;
}

export interface TeamInvitationDTO {
  id: number;
  email: string;
  createdAt: string;
  expiresAt: string;
}

export interface TeamOverviewDTO {
  /** Set only for the owner of an active Corporate Team subscription: the only one who may invite. */
  owner: {
    planName: string;
    endDate: string;
    seatLimit: number;
    members: TeamMemberDTO[];
    invitations: TeamInvitationDTO[];
  } | null;
  /** Set for someone who joined another user's team. */
  membership: { ownerName: string; ownerEmail: string; planName: string; endDate: string } | null;
}

export interface InvitationViewDTO {
  token: string;
  status: TeamInvitationStatusEnum | 'EXPIRED';
  inviteeEmail: string;
  ownerName: string;
  ownerEmail: string;
  planName: string;
  expiresAt: string;
  /** Name of the reader's own active plan that joining the team would replace, if any. */
  replacesPlan: string | null;
}

export class TeamService {
  constructor(
    private readonly teams: ITeamRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly subscriptions: ISubscriptionRepository,
    private readonly users: IUserRepository,
    private readonly notificationRepo: INotificationRepository,
    private readonly notifications: NotificationService,
    /** E-mail channel: simulated (console) for seeded test users, real SMTP for everyone else. */
    private readonly emailFactory: NotificationFactory,
    private readonly appUrl: string,
  ) {}

  // ---- reading -----------------------------------------------------------------

  overview(user: User): TeamOverviewDTO {
    const owned = this.ownedTeam(user);
    const own = this.subscriptionService.getCurrentSubscription(user.id);
    let membership: TeamOverviewDTO['membership'] = null;
    if (own && own.isActive()) {
      const ownerSubId = this.teams.ownerSubscriptionIdOf(own.id);
      const ownerSub = ownerSubId === null ? null : this.subscriptions.findById(ownerSubId);
      const owner = ownerSub ? this.users.findById(ownerSub.userId) : null;
      if (ownerSub && owner) {
        membership = { ownerName: this.nameOf(owner), ownerEmail: owner.email, planName: own.plan.name, endDate: own.endDate };
      }
    }
    if (!owned) return { owner: null, membership };
    return {
      owner: {
        planName: owned.plan.name,
        endDate: owned.endDate,
        seatLimit: owned.plan.maxSeats,
        members: this.teams.listActiveMembers(owned.id, nowSql()).map((m) => {
          const u = this.users.findById(m.userId);
          return { userId: m.userId, email: u?.email ?? 'deleted', fullName: u ? this.nameOf(u) : 'deleted', joinedAt: m.joinedAt };
        }),
        invitations: this.openInvitations(owned.id).map((i) => ({ id: i.id, email: i.inviteeEmail, createdAt: i.createdAt, expiresAt: i.expiresAt })),
      },
      membership,
    };
  }

  /** Invitations addressed to the signed-in reader's e-mail that can still be answered. */
  myInvitations(user: User): InvitationViewDTO[] {
    return this.teams
      .listPendingByEmail(user.email)
      .filter((i) => !this.isExpired(i))
      .map((i) => this.toView(i, user));
  }

  /** The invitation page: only the invited address may open it. */
  viewInvitation(user: User, token: string): InvitationViewDTO {
    return this.toView(this.ownInvitation(user, token), user);
  }

  // ---- owner actions -------------------------------------------------------------

  invite(owner: User, rawEmail: string): TeamInvitationDTO {
    const team = this.ownedTeam(owner);
    if (!team) throw forbidden('Only the owner of an active Corporate Team subscription can invite team members');

    const email = rawEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 255) throw badRequest('Enter a valid e-mail address');
    if (email === owner.email.toLowerCase()) throw badRequest('You are the owner of this team already');

    const members = this.teams.listActiveMembers(team.id, nowSql());
    if (members.some((m) => this.users.findById(m.userId)?.email.toLowerCase() === email)) {
      throw conflict('This person is already a member of your team');
    }
    const open = this.openInvitations(team.id);
    if (open.some((i) => i.inviteeEmail.toLowerCase() === email)) throw conflict('This address already has a pending invitation');
    if (members.length + open.length >= team.plan.maxSeats) {
      throw conflict(`Your team is full: at most ${team.plan.maxSeats} members (accepted members and open invitations together)`);
    }

    const token = randomBytes(24).toString('hex');
    const inv = this.teams.createInvitation(team.id, owner.id, email, token, addDays(new Date(), TEAM_INVITE_DAYS));
    this.sendInvitation(owner, team, inv);
    return { id: inv.id, email: inv.inviteeEmail, createdAt: inv.createdAt, expiresAt: inv.expiresAt };
  }

  cancelInvitation(owner: User, id: number): void {
    const team = this.requireOwnedTeam(owner);
    const inv = this.teams.findInvitationById(id);
    if (!inv || inv.ownerSubscriptionId !== team.id) throw notFound('Invitation not found');
    if (inv.status !== TeamInvitationStatusEnum.PENDING) throw conflict('This invitation was already answered');
    this.teams.setInvitationStatus(id, TeamInvitationStatusEnum.CANCELLED);
  }

  removeMember(owner: User, memberUserId: number): void {
    const team = this.requireOwnedTeam(owner);
    const member = this.teams.listActiveMembers(team.id, nowSql()).find((m) => m.userId === memberUserId);
    if (!member) throw notFound('This user is not an active member of your team');
    const sub = this.subscriptions.findById(member.subscriptionId);
    if (sub) {
      sub.cancel();
      this.subscriptions.save(sub);
      this.subscriptionService.enforceAuthorRule(memberUserId);
    }
    const user = this.users.findById(memberUserId);
    if (user) {
      this.notifications.notifyUser(
        user,
        'Removed from a team',
        `${this.nameOf(owner)} removed you from their Corporate Team. Your team access has ended.`,
        [NotificationChannelEnum.EMAIL, NotificationChannelEnum.PUSH],
        true,
        undefined,
        { kind: 'TEAM', data: { link: '/profile?tab=billing' } },
      );
    }
  }

  // ---- invitee actions -----------------------------------------------------------

  accept(user: User, token: string): ReturnType<SubscriptionService['getCurrent']> {
    const inv = this.answerable(user, token);
    const team = this.subscriptions.findById(inv.ownerSubscriptionId);
    if (!team || !team.isActive() || team.endDate < nowSql() || this.teams.ownerSubscriptionIdOf(team.id) !== null) {
      throw conflict('This team subscription is no longer active');
    }
    if (inv.ownerUserId === user.id) throw badRequest('You are the owner of this team');

    const current = this.subscriptionService.getCurrentSubscription(user.id);
    if (current && current.isActive()) {
      if (this.teams.ownerSubscriptionIdOf(current.id) !== null) throw conflict('You are already a member of a team');
      if (current.plan.isCorporate()) throw conflict('You own a Corporate Team subscription. Cancel it before joining another team');
    }
    if (this.teams.listActiveMembers(team.id, nowSql()).length >= team.plan.maxSeats) throw conflict('This team is already full');

    // Joining replaces the reader's own plan, exactly like buying a new plan does.
    for (const old of this.subscriptions.findActiveByUser(user.id)) {
      old.cancel();
      this.subscriptions.save(old);
    }
    const memberSub = this.subscriptions.insert(user.id, team.plan.id, SubscriptionStatusEnum.ACTIVE, nowSql(), team.endDate);
    this.teams.addMember(team.id, memberSub.id, user.id);
    this.teams.setInvitationStatus(inv.id, TeamInvitationStatusEnum.ACCEPTED);
    this.subscriptionService.enforceAuthorRule(user.id);

    this.tellOwner(inv, `${this.nameOf(user)} joined your team`, `${user.email} accepted your invitation and now has Corporate Team access.`);
    return this.subscriptionService.getCurrent(user);
  }

  decline(user: User, token: string): void {
    const inv = this.answerable(user, token);
    this.teams.setInvitationStatus(inv.id, TeamInvitationStatusEnum.DECLINED);
    this.tellOwner(inv, 'Team invitation declined', `${user.email} declined your invitation to join your team.`);
  }

  // ---- helpers -----------------------------------------------------------------

  /** The user's own, currently active Corporate Team subscription (not a membership in someone else's team). */
  private ownedTeam(user: User): Subscription | null {
    const sub = this.subscriptionService.getCurrentSubscription(user.id);
    if (!sub || !sub.isActive() || !sub.plan.isCorporate()) return null;
    return this.teams.ownerSubscriptionIdOf(sub.id) === null ? sub : null;
  }

  private requireOwnedTeam(user: User): Subscription {
    const team = this.ownedTeam(user);
    if (!team) throw forbidden('Only the owner of an active Corporate Team subscription can manage a team');
    return team;
  }

  private isExpired(i: TeamInvitation): boolean {
    return i.expiresAt < nowSql();
  }

  private openInvitations(ownerSubscriptionId: number): TeamInvitation[] {
    return this.teams
      .listInvitations(ownerSubscriptionId)
      .filter((i) => i.status === TeamInvitationStatusEnum.PENDING && !this.isExpired(i));
  }

  /** Loads an invitation by token; it may only be opened by the account whose e-mail it was sent to. */
  private ownInvitation(user: User, token: string): TeamInvitation {
    const inv = this.teams.findInvitationByToken(token);
    if (!inv) throw notFound('Invitation not found');
    if (inv.inviteeEmail.toLowerCase() !== user.email.toLowerCase()) {
      throw forbidden(`This invitation was sent to ${inv.inviteeEmail}. Sign in with that address to answer it.`);
    }
    return inv;
  }

  private answerable(user: User, token: string): TeamInvitation {
    const inv = this.ownInvitation(user, token);
    if (inv.status !== TeamInvitationStatusEnum.PENDING) throw conflict(`This invitation was already ${inv.status.toLowerCase()}`);
    if (this.isExpired(inv)) throw conflict('This invitation has expired. Ask the team owner to send a new one');
    return inv;
  }

  private toView(i: TeamInvitation, viewer: User): InvitationViewDTO {
    const ownerSub = this.subscriptions.findById(i.ownerSubscriptionId);
    const owner = this.users.findById(i.ownerUserId);
    const mine = this.subscriptionService.getCurrentSubscription(viewer.id);
    return {
      token: i.token,
      status: i.status === TeamInvitationStatusEnum.PENDING && this.isExpired(i) ? 'EXPIRED' : i.status,
      inviteeEmail: i.inviteeEmail,
      ownerName: owner ? this.nameOf(owner) : 'A team owner',
      ownerEmail: owner?.email ?? '',
      planName: ownerSub?.plan.name ?? 'Corporate Team',
      expiresAt: i.expiresAt,
      replacesPlan: mine && mine.isActive() && this.teams.ownerSubscriptionIdOf(mine.id) === null ? mine.plan.name : null,
    };
  }

  private nameOf(u: User): string {
    return u.profile?.fullName || u.email;
  }

  private tellOwner(inv: TeamInvitation, title: string, message: string): void {
    const owner = this.users.findById(inv.ownerUserId);
    if (owner) {
      this.notifications.notifyUser(owner, title, message, [NotificationChannelEnum.EMAIL, NotificationChannelEnum.PUSH], true, undefined, {
        kind: 'TEAM',
        data: { link: '/profile?tab=billing' },
      });
    }
  }

  /**
   * Sends the invitation e-mail through the e-mail factory: a real message for real addresses,
   * a console imitation for the seeded test users. A registered invitee also gets an in-app notification.
   */
  private sendInvitation(owner: User, team: Subscription, inv: TeamInvitation): void {
    const ownerName = this.nameOf(owner);
    const page = `${this.appUrl}/team/invite/${inv.token}`;
    const title = `${ownerName} invited you to join their team`;
    const body =
      `${ownerName} (${owner.email}) invited you to the ${team.plan.name} plan on News Platform: ` +
      `full premium access and ad-free reading while the team subscription is active.\n\n` +
      `Accept the invitation: ${page}?action=accept\n` +
      `Decline the invitation: ${page}?action=decline\n\n` +
      `Sign in (or register) with this e-mail address to answer. The invitation is valid until ${inv.expiresAt} UTC. ` +
      `If you do not know ${ownerName}, simply ignore this message.`;
    this.emailFactory.sendNotification(inv.inviteeEmail, `${title} - ${body}`);

    const invitee = this.users.findByEmail(inv.inviteeEmail);
    if (invitee) {
      this.notificationRepo.create(
        invitee.id,
        NotificationChannelEnum.EMAIL,
        title,
        `${ownerName} invited you to their ${team.plan.name} team. Accept or decline the invitation.`,
        { kind: 'TEAM_INVITE', data: { link: `/team/invite/${inv.token}` } },
      );
    }
  }
}

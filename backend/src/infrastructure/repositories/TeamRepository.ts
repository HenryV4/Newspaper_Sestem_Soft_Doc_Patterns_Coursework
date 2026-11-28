import { TeamInvitationStatusEnum, type ITeamRepository, type TeamInvitation, type TeamMemberRecord } from '../../domain/team';
import { nowSql, type Db, type Row } from '../database';

export class SqliteTeamRepository implements ITeamRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): TeamInvitation {
    return {
      id: r.id,
      ownerSubscriptionId: r.owner_subscription_id,
      ownerUserId: r.owner_user_id,
      inviteeEmail: r.invitee_email,
      token: r.token,
      status: r.status as TeamInvitationStatusEnum,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      respondedAt: r.responded_at,
    };
  }

  createInvitation(ownerSubscriptionId: number, ownerUserId: number, email: string, token: string, expiresAt: string): TeamInvitation {
    const info = this.db
      .prepare(
        `INSERT INTO team_invitations (owner_subscription_id, owner_user_id, invitee_email, token, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(ownerSubscriptionId, ownerUserId, email, token, nowSql(), expiresAt);
    return this.findInvitationById(Number(info.lastInsertRowid))!;
  }

  findInvitationById(id: number): TeamInvitation | null {
    const r = this.db.prepare('SELECT * FROM team_invitations WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  findInvitationByToken(token: string): TeamInvitation | null {
    const r = this.db.prepare('SELECT * FROM team_invitations WHERE token = ?').get(token) as Row | undefined;
    return r ? this.map(r) : null;
  }

  listInvitations(ownerSubscriptionId: number): TeamInvitation[] {
    return (
      this.db.prepare('SELECT * FROM team_invitations WHERE owner_subscription_id = ? ORDER BY id DESC').all(ownerSubscriptionId) as Row[]
    ).map((r) => this.map(r));
  }

  listPendingByEmail(email: string): TeamInvitation[] {
    return (
      this.db
        .prepare("SELECT * FROM team_invitations WHERE lower(invitee_email) = lower(?) AND status = 'PENDING' ORDER BY id DESC")
        .all(email) as Row[]
    ).map((r) => this.map(r));
  }

  setInvitationStatus(id: number, status: TeamInvitationStatusEnum): void {
    this.db.prepare('UPDATE team_invitations SET status = ?, responded_at = ? WHERE id = ?').run(status, nowSql(), id);
  }

  addMember(ownerSubscriptionId: number, memberSubscriptionId: number, userId: number): void {
    this.db
      .prepare('INSERT INTO team_members (owner_subscription_id, member_subscription_id, user_id, joined_at) VALUES (?, ?, ?, ?)')
      .run(ownerSubscriptionId, memberSubscriptionId, userId, nowSql());
  }

  ownerSubscriptionIdOf(memberSubscriptionId: number): number | null {
    const r = this.db
      .prepare('SELECT owner_subscription_id FROM team_members WHERE member_subscription_id = ?')
      .get(memberSubscriptionId) as Row | undefined;
    return r ? r.owner_subscription_id : null;
  }

  listActiveMembers(ownerSubscriptionId: number, now: string): TeamMemberRecord[] {
    return (
      this.db
        .prepare(
          `SELECT m.user_id, m.member_subscription_id, m.joined_at
           FROM team_members m JOIN subscriptions s ON s.id = m.member_subscription_id
           WHERE m.owner_subscription_id = ? AND s.status = 'ACTIVE' AND s.end_date >= ?
           ORDER BY m.id`,
        )
        .all(ownerSubscriptionId, now) as Row[]
    ).map((r) => ({ userId: r.user_id, subscriptionId: r.member_subscription_id, joinedAt: r.joined_at }));
  }
}

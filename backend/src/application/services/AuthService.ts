import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { AuthResponseDTO, UserSummaryDTO } from '../../domain/dto';
import type { User } from '../../domain/entities';
import { RoleEnum } from '../../domain/enums';
import { badRequest, conflict, forbidden, unauthorized } from '../../domain/errors';
import type { IUserRepository } from '../../domain/repositories';
import type { SubscriptionService } from './SubscriptionService';

export interface AuthSettings {
  jwtSecret: string;
  jwtExpiresIn: string;
}

export interface DemoAccountDTO {
  email: string;
  password: string;
  fullName: string;
  role: RoleEnum;
  isBanned: boolean;
  label: string;
  planName: string;
  planType: string;
  subscriptionState: string;
  canAccessPremium: boolean;
  /** A real, hand-registered account: `password` is empty and must be typed by its owner. */
  isOwn: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function toUserSummary(u: User): UserSummaryDTO {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    isBanned: u.isBlocked,
    fullName: u.profile?.fullName ?? u.username,
    avatarUrl: u.profile?.avatarUrl ?? null,
    createdAt: u.createdAt,
  };
}

export class AuthService {
  constructor(
    private readonly users: IUserRepository,
    private readonly subscriptions: SubscriptionService,
    private readonly settings: AuthSettings,
  ) {}

  async register(email: string, password: string, fullName: string): Promise<AuthResponseDTO> {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) throw badRequest('A valid email is required');
    if (password.length < 8) throw badRequest('Password must be at least 8 characters long');
    if (!fullName.trim()) throw badRequest('Full name is required');
    if (this.users.findByEmail(e)) throw conflict('An account with this email already exists');
    const hash = await bcrypt.hash(password, 10);
    const user = this.users.create(e, hash, RoleEnum.READER, fullName.trim());
    return this.issue(user);
  }

  async login(email: string, password: string): Promise<AuthResponseDTO> {
    const user = this.users.findByEmail(email.trim());
    // Same message for unknown e-mail and wrong password to avoid account enumeration.
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw unauthorized('Invalid email or password');
    if (user.isBlocked) throw forbidden('This account has been banned');
    return this.issue(user);
  }

  /**
   * Changes the signed-in user's password after checking the current one. A wrong current password is a 400,
   * not a 401: the client treats every 401 as an expired session and would sign the user out.
   */
  async changePassword(user: User, currentPassword: string, newPassword: string): Promise<void> {
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('The current password is incorrect');
    if (newPassword.length < 8) throw badRequest('The new password must be at least 8 characters long');
    if (newPassword === currentPassword) throw badRequest('The new password must be different from the current one');
    this.users.updatePasswordHash(user.id, await bcrypt.hash(newPassword, 10));
  }

  /** Resolves a bearer token to a live user (re-read on each request so bans/role changes apply at once). */
  authenticate(token: string): User {
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, this.settings.jwtSecret) as jwt.JwtPayload;
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    const user = this.users.findById(Number(payload.sub));
    if (!user) throw unauthorized('User no longer exists');
    if (user.isBlocked) throw forbidden('This account has been banned');
    return user;
  }

  /** Quick-login presets built from the live database: role + current subscription tier. */
  listDemoAccounts(emails: string[], password: string, ownEmails: string[] = []): DemoAccountDTO[] {
    const out: DemoAccountDTO[] = [];
    for (const email of [...ownEmails, ...emails.filter((e) => !ownEmails.includes(e))]) {
      const u = this.users.findByEmail(email);
      if (!u) continue;
      const sub = this.subscriptions.getCurrent(u);
      const premium = sub.canAccessPremium;
      const own = ownEmails.includes(email);
      let label: string;
      if (u.isBlocked) label = 'Banned user';
      else if (u.role === RoleEnum.ADMIN) label = 'Admin';
      else if (u.role === RoleEnum.JOURNALIST) label = premium ? 'Premium Journalist' : 'Regular Journalist';
      else label = premium ? 'Premium Reader' : 'Regular Reader';
      if (own && !u.isBlocked) label = `My account · ${label}`;
      out.push({
        email,
        password: own ? '' : password,
        isOwn: own,
        fullName: u.profile?.fullName ?? u.username,
        role: u.role,
        isBanned: u.isBlocked,
        label,
        planName: sub.planName,
        planType: sub.planType,
        subscriptionState: sub.state,
        canAccessPremium: premium,
      });
    }
    return out;
  }

  me(user: User): AuthResponseDTO['user'] & { subscription: AuthResponseDTO['subscription'] } {
    return { ...toUserSummary(user), subscription: this.subscriptions.getCurrent(user) };
  }

  private issue(user: User): AuthResponseDTO {
    const token = jwt.sign({ role: user.role }, this.settings.jwtSecret, {
      subject: String(user.id),
      expiresIn: this.settings.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });
    return { token, user: toUserSummary(user), subscription: this.subscriptions.getCurrent(user) };
  }
}

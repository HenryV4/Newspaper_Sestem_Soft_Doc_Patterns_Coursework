import type { User } from '../../domain/entities';
import { NotificationChannelEnum } from '../../domain/enums';
import { badRequest, conflict, notFound } from '../../domain/errors';
import type { IUserRepository } from '../../domain/repositories';
import {
  StudentVerificationStatusEnum,
  approvalValidUntil,
  type IStudentVerificationRepository,
  type StudentVerification,
} from '../../domain/studentVerification';
import type { LocalDocumentStorage } from '../../infrastructure/DocumentStorage';
import type { NotificationService } from './NotificationService';

export interface StudentStatusDTO {
  status: 'NONE' | StudentVerificationStatusEnum;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  documentName: string | null;
  /** While APPROVED: until when the student plan can be bought / renewed. */
  validUntil: string | null;
}

export interface AdminStudentVerificationDTO {
  id: number;
  status: StudentVerificationStatusEnum;
  submittedAt: string;
  reviewedAt: string | null;
  rejectReason: string | null;
  documentName: string | null;
  mimeType: string;
  user: { id: number; email: string; fullName: string };
}

const cleanName = (n: string | undefined): string | null => {
  const v = (n ?? '').replace(/[\r\n"\\/]/g, '').trim().slice(0, 120);
  return v || null;
};

export class StudentVerificationService {
  constructor(
    private readonly repo: IStudentVerificationRepository,
    private readonly users: IUserRepository,
    private readonly storage: LocalDocumentStorage,
    private readonly notifications: NotificationService,
  ) {}

  statusFor(userId: number): StudentStatusDTO {
    const v = this.repo.findLatestByUser(userId);
    if (!v) return { status: 'NONE', submittedAt: null, reviewedAt: null, rejectReason: null, documentName: null, validUntil: null };
    const valid = approvalValidUntil(v);
    return {
      // An approval older than its validity window counts as not verified, so the student can upload again.
      status: v.status === StudentVerificationStatusEnum.APPROVED && !valid ? 'NONE' : v.status,
      submittedAt: v.submittedAt,
      reviewedAt: v.reviewedAt,
      rejectReason: v.rejectReason,
      documentName: v.documentName,
      validUntil: valid,
    };
  }

  submit(user: User, mimeType: string, bytes: Buffer, originalName?: string): StudentStatusDTO {
    const current = this.statusFor(user.id).status;
    if (current === StudentVerificationStatusEnum.PENDING) throw conflict('Your document is already waiting for review');
    if (current === StudentVerificationStatusEnum.APPROVED) throw conflict('You are already verified as a student');
    const { file, mimeType: mime } = this.storage.save(mimeType, bytes);
    this.repo.insert(user.id, file, cleanName(originalName), mime);
    return this.statusFor(user.id);
  }

  // ---- admin -------------------------------------------------------------------

  list(status?: StudentVerificationStatusEnum): AdminStudentVerificationDTO[] {
    return this.repo.list(status).map((v) => this.toAdminDto(v));
  }

  document(id: number): { path: string; mimeType: string; name: string } {
    const v = this.require(id);
    const p = this.storage.pathOf(v.documentFile);
    if (!p) throw notFound('The document file is missing');
    return { path: p, mimeType: v.mimeType, name: v.documentName ?? v.documentFile };
  }

  approve(admin: User, id: number): AdminStudentVerificationDTO {
    const v = this.requirePending(id);
    this.repo.review(id, StudentVerificationStatusEnum.APPROVED, null, admin.id);
    this.notify(
      v.userId,
      'Student status approved',
      'Your student document was approved. The Student plan is now available in Subscription & Billing.',
    );
    return this.toAdminDto(this.require(id));
  }

  reject(admin: User, id: number, reason: string): AdminStudentVerificationDTO {
    const text = reason.trim();
    if (!text) throw badRequest('Please give the student a reason for the rejection');
    const v = this.requirePending(id);
    this.repo.review(id, StudentVerificationStatusEnum.REJECTED, text.slice(0, 500), admin.id);
    this.notify(
      v.userId,
      'Student verification declined',
      `Your student document was declined: ${text.slice(0, 500)}. You can upload a new document in Subscription & Billing.`,
    );
    return this.toAdminDto(this.require(id));
  }

  // ---- helpers -----------------------------------------------------------------

  private notify(userId: number, title: string, message: string): void {
    const user = this.users.findById(userId);
    if (user) {
      this.notifications.notifyUser(user, title, message, [NotificationChannelEnum.EMAIL, NotificationChannelEnum.PUSH], true, undefined, {
        kind: 'STUDENT',
        data: { link: '/profile?tab=billing' },
      });
    }
  }

  private require(id: number): StudentVerification {
    const v = this.repo.findById(id);
    if (!v) throw notFound('Verification request not found');
    return v;
  }

  private requirePending(id: number): StudentVerification {
    const v = this.require(id);
    if (v.status !== StudentVerificationStatusEnum.PENDING) throw conflict('This request has already been reviewed');
    return v;
  }

  private toAdminDto(v: StudentVerification): AdminStudentVerificationDTO {
    const u = this.users.findById(v.userId);
    return {
      id: v.id,
      status: v.status,
      submittedAt: v.submittedAt,
      reviewedAt: v.reviewedAt,
      rejectReason: v.rejectReason,
      documentName: v.documentName,
      mimeType: v.mimeType,
      user: { id: v.userId, email: u?.email ?? 'deleted', fullName: u?.profile?.fullName ?? u?.email ?? 'deleted' },
    };
  }
}

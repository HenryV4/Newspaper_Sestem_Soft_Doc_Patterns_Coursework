export enum StudentVerificationStatusEnum {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/** How long an admin approval stays valid for buying / renewing the student plan. */
export const STUDENT_APPROVAL_DAYS = 365;

export interface StudentVerification {
  id: number;
  userId: number;
  /** Server-side file name inside the private document directory (never exposed as a public URL). */
  documentFile: string;
  /** Original file name chosen by the student (display only). */
  documentName: string | null;
  mimeType: string;
  status: StudentVerificationStatusEnum;
  rejectReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: number | null;
}

export interface IStudentVerificationRepository {
  insert(userId: number, documentFile: string, documentName: string | null, mimeType: string): StudentVerification;
  findById(id: number): StudentVerification | null;
  findLatestByUser(userId: number): StudentVerification | null;
  list(status?: StudentVerificationStatusEnum): StudentVerification[];
  review(id: number, status: StudentVerificationStatusEnum, reason: string | null, adminId: number): void;
}

/** An approval counts only while it is APPROVED and younger than STUDENT_APPROVAL_DAYS. */
export function approvalValidUntil(v: StudentVerification | null): string | null {
  if (!v || v.status !== StudentVerificationStatusEnum.APPROVED || !v.reviewedAt) return null;
  const until = new Date(`${v.reviewedAt.replace(' ', 'T')}Z`).getTime() + STUDENT_APPROVAL_DAYS * 86_400_000;
  return until > Date.now() ? new Date(until).toISOString().replace('T', ' ').slice(0, 19) : null;
}

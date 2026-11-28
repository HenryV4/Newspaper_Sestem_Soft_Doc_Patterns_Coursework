import {
  StudentVerificationStatusEnum,
  type IStudentVerificationRepository,
  type StudentVerification,
} from '../../domain/studentVerification';
import { nowSql, type Db, type Row } from '../database';

export class SqliteStudentVerificationRepository implements IStudentVerificationRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): StudentVerification {
    return {
      id: r.id,
      userId: r.user_id,
      documentFile: r.document_file,
      documentName: r.document_name,
      mimeType: r.mime_type,
      status: r.status as StudentVerificationStatusEnum,
      rejectReason: r.reject_reason,
      submittedAt: r.submitted_at,
      reviewedAt: r.reviewed_at,
      reviewedBy: r.reviewed_by,
    };
  }

  insert(userId: number, documentFile: string, documentName: string | null, mimeType: string): StudentVerification {
    const info = this.db
      .prepare(
        'INSERT INTO student_verifications (user_id, document_file, document_name, mime_type, submitted_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(userId, documentFile, documentName, mimeType, nowSql());
    return this.findById(Number(info.lastInsertRowid))!;
  }

  findById(id: number): StudentVerification | null {
    const r = this.db.prepare('SELECT * FROM student_verifications WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  findLatestByUser(userId: number): StudentVerification | null {
    const r = this.db
      .prepare('SELECT * FROM student_verifications WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(userId) as Row | undefined;
    return r ? this.map(r) : null;
  }

  list(status?: StudentVerificationStatusEnum): StudentVerification[] {
    const rows = (
      status
        ? this.db.prepare('SELECT * FROM student_verifications WHERE status = ? ORDER BY submitted_at ASC').all(status)
        : this.db.prepare('SELECT * FROM student_verifications ORDER BY submitted_at DESC').all()
    ) as Row[];
    return rows.map((r) => this.map(r));
  }

  review(id: number, status: StudentVerificationStatusEnum, reason: string | null, adminId: number): void {
    this.db
      .prepare('UPDATE student_verifications SET status = ?, reject_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?')
      .run(status, reason, nowSql(), adminId, id);
  }
}

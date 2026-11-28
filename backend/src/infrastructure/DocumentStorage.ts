import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { badRequest } from '../domain/errors';

interface Kind {
  ext: string;
  matches: (b: Buffer) => boolean;
}

/** Allowed document types; the content must match, so a renamed file is rejected. */
const KINDS: Record<string, Kind> = {
  'application/pdf': { ext: 'pdf', matches: (b) => b.length > 5 && b.subarray(0, 5).toString('ascii') === '%PDF-' },
  'image/jpeg': { ext: 'jpg', matches: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', matches: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 },
};

export const DOCUMENT_MIME_TYPES = Object.keys(KINDS);

/**
 * Private storage for sensitive documents (student IDs). Unlike banners and article media, these files live
 * outside the public /uploads folder and are only ever served through an authenticated admin endpoint.
 */
export class LocalDocumentStorage {
  constructor(
    private readonly dir: string,
    private readonly maxBytes: number,
  ) {}

  save(mimeType: string, bytes: Buffer): { file: string; mimeType: string } {
    const mime = mimeType.split(';')[0]!.trim().toLowerCase();
    const kind = KINDS[mime];
    if (!kind) throw badRequest('Unsupported file type. Upload a PDF, JPEG or PNG document');
    if (!bytes.length) throw badRequest('The file is empty');
    if (bytes.length > this.maxBytes) throw badRequest(`The document is too large (max ${Math.round(this.maxBytes / 1024 / 1024)} MB)`);
    if (!kind.matches(bytes)) throw badRequest('The file content does not match its type');

    fs.mkdirSync(this.dir, { recursive: true });
    const file = `${randomBytes(16).toString('hex')}.${kind.ext}`;
    fs.writeFileSync(path.join(this.dir, file), bytes);
    return { file, mimeType: mime };
  }

  /** Absolute path of a stored file, or null if it is missing. basename() blocks path traversal. */
  pathOf(file: string): string | null {
    const p = path.join(this.dir, path.basename(file));
    return fs.existsSync(p) ? p : null;
  }
}

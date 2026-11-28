import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MediaTypeEnum } from '../domain/enums';
import { badRequest } from '../domain/errors';

interface Kind {
  type: MediaTypeEnum;
  ext: string;
  matches: (b: Buffer) => boolean;
}

const ascii = (b: Buffer, from: number, to: number): string => b.subarray(from, to).toString('ascii');

/** Allowed uploads by declared MIME type. The file content must match too, so renamed files are rejected. */
const KINDS: Record<string, Kind> = {
  'image/png': { type: MediaTypeEnum.IMAGE, ext: 'png', matches: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 },
  'image/jpeg': { type: MediaTypeEnum.IMAGE, ext: 'jpg', matches: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/gif': { type: MediaTypeEnum.IMAGE, ext: 'gif', matches: (b) => b.length > 6 && ['GIF87a', 'GIF89a'].includes(ascii(b, 0, 6)) },
  'image/webp': { type: MediaTypeEnum.IMAGE, ext: 'webp', matches: (b) => b.length > 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
  'video/mp4': { type: MediaTypeEnum.VIDEO, ext: 'mp4', matches: (b) => b.length > 12 && ascii(b, 4, 8) === 'ftyp' },
  'video/webm': { type: MediaTypeEnum.VIDEO, ext: 'webm', matches: (b) => b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3 },
};

export const MEDIA_MIME_TYPES = Object.keys(KINDS);

export interface StoredMedia {
  url: string;
  type: MediaTypeEnum;
}

/** Saves article photos / videos uploaded by journalists under <dir>/media, served at /uploads/media/<file>. */
export class LocalMediaStorage {
  static readonly PUBLIC_PREFIX = '/uploads/media';
  private readonly dir: string;

  constructor(
    baseDir: string,
    private readonly maxImageBytes: number,
    private readonly maxVideoBytes: number,
  ) {
    this.dir = path.join(baseDir, 'media');
  }

  save(mimeType: string, bytes: Buffer): StoredMedia {
    const kind = KINDS[mimeType.split(';')[0]!.trim().toLowerCase()];
    if (!kind) throw badRequest('Unsupported file type. Use PNG, JPEG, GIF or WebP images, or MP4 / WebM videos');
    if (!bytes.length) throw badRequest('The file is empty');
    const max = kind.type === MediaTypeEnum.IMAGE ? this.maxImageBytes : this.maxVideoBytes;
    if (bytes.length > max) {
      throw badRequest(`The ${kind.type === MediaTypeEnum.IMAGE ? 'image' : 'video'} is too large (max ${Math.round(max / 1024 / 1024)} MB)`);
    }
    if (!kind.matches(bytes)) throw badRequest('The file content does not match its type');

    fs.mkdirSync(this.dir, { recursive: true });
    const name = `${randomBytes(12).toString('hex')}.${kind.ext}`;
    fs.writeFileSync(path.join(this.dir, name), bytes);
    return { url: `${LocalMediaStorage.PUBLIC_PREFIX}/${name}`, type: kind.type };
  }
}

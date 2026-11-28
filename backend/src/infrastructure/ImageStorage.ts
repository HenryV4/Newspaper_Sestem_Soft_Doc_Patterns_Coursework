import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { badRequest } from '../domain/errors';
import type { IImageStorage } from '../domain/storage';

type Kind = 'png' | 'jpeg' | 'gif' | 'webp';

/** Magic-number check so a renamed script / SVG can never be stored as an "image". */
function matchesSignature(kind: Kind, b: Buffer): boolean {
  switch (kind) {
    case 'png':
      return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'jpeg':
      return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'gif':
      return b.length > 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii'));
    case 'webp':
      return b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
  }
}

/** Saves images on the local disk under <dir>/ads and exposes them at <publicPrefix>/<file>. */
export class LocalImageStorage implements IImageStorage {
  private readonly dir: string;

  constructor(
    baseDir: string,
    private readonly maxBytes: number,
    private readonly publicPrefix = '/uploads/ads',
  ) {
    this.dir = path.join(baseDir, 'ads');
  }

  saveImageDataUrl(dataUrl: string): string {
    // Base64 inflates data by ~4/3; reject oversized payloads before decoding.
    if (dataUrl.length > Math.ceil(this.maxBytes * 1.4) + 100) throw this.tooLarge();
    const m = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
    if (!m) throw badRequest('The banner must be a PNG, JPEG, GIF or WebP image');
    const kind = m[1] as Kind;
    const bytes = Buffer.from(m[2]!, 'base64');
    if (bytes.length > this.maxBytes) throw this.tooLarge();
    if (!matchesSignature(kind, bytes)) throw badRequest('The file content does not match its image type');

    fs.mkdirSync(this.dir, { recursive: true });
    const name = `${randomBytes(12).toString('hex')}.${kind === 'jpeg' ? 'jpg' : kind}`;
    fs.writeFileSync(path.join(this.dir, name), bytes);
    return `${this.publicPrefix}/${name}`;
  }

  delete(publicUrl: string): void {
    if (!publicUrl.startsWith(`${this.publicPrefix}/`)) return;
    // basename() prevents any path traversal out of the upload directory.
    fs.rmSync(path.join(this.dir, path.basename(publicUrl)), { force: true });
  }

  private tooLarge() {
    return badRequest(`The banner is too large (max ${Math.round(this.maxBytes / 1024 / 1024)} MB)`);
  }
}

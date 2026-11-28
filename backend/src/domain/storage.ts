/** Stores user-supplied images (ad banners) and returns a public URL path. */
export interface IImageStorage {
  /** Validates and saves a `data:image/...;base64,` URL; returns the public path (e.g. /uploads/ads/ab12.png). */
  saveImageDataUrl(dataUrl: string): string;
  /** Removes a previously stored image; ignores URLs that were not created by this storage. */
  delete(publicUrl: string): void;
}

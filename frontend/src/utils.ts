import type { CategoryNode } from './api/types';

/** The API stores UTC timestamps as "YYYY-MM-DD HH:MM:SS". */
export function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(s: string | null | undefined, withTime = false): string {
  const d = parseDate(s);
  if (!d) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function timeAgo(s: string | null | undefined): string {
  const d = parseDate(s);
  if (!d) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : formatDate(s);
}

export const money = (n: number): string => `$${n.toFixed(2)}`;

export const compact = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

/** Flattens the category tree into an indented list (used by selects and checkbox lists). */
export function flattenTree(nodes: CategoryNode[], depth = 0): { node: CategoryNode; depth: number }[] {
  return nodes.flatMap((n) => [{ node: n, depth }, ...flattenTree(n.children, depth + 1)]);
}

const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/api\/?$/, '');

/** Uploaded banners are stored by the API ("/uploads/..."); other URLs are used as they are. */
export const assetUrl = (url: string): string => (url.startsWith('/uploads/') ? API_ORIGIN + url : url);

/**
 * Turns a YouTube / Vimeo page link (watch, youtu.be, shorts, embed) into an iframe-embeddable URL.
 * Returns null for anything else (direct files are played with a <video> tag instead).
 */
export function embedUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, kind, rest] = u.pathname.split('/');
    id = kind === 'watch' ? u.searchParams.get('v') : kind === 'shorts' || kind === 'embed' || kind === 'live' ? (rest ?? null) : null;
  }
  if (id && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vid = u.pathname.split('/').filter(Boolean).find((s) => /^\d+$/.test(s));
    if (vid) return `https://player.vimeo.com/video/${vid}`;
  }
  return null;
}

export const isVideoUrl = (url: string): boolean => /\.(mp4|webm|ogg)(\?|$)/i.test(url);

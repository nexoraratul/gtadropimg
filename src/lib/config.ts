const RAW_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export const DEFAULT_GITHUB_PAGES_URL = 'https://nexoraratul.github.io/gtadropimg';
export const GITHUB_REPO_IMAGES_UPLOAD_URL =
  'https://github.com/nexoraratul/gtadropimg/upload/main/public/images';

function sanitizeApiBase(value: string): string | null {
  if (!value || value.includes('MY_')) return null;
  try {
    const parsed = new URL(value);
    // GitHub Pages serves static files only and cannot host /api/* endpoints
    if (parsed.hostname.endsWith('.github.io')) return null;
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export const API_BASE_URL = sanitizeApiBase(RAW_BASE);
export const HAS_REMOTE_API = API_BASE_URL !== null;

export function buildApiUrl(path: string): string {
  if (!API_BASE_URL) {
    throw new Error('No external backend API URL is configured.');
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

/**
 * Returns the live GitHub Pages base URL used to construct permanent embeddable image links.
 * Detects any *.github.io/<repo> deployment automatically, falling back to the configured site URL.
 */
export function getPublicSiteBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    const parts = window.location.pathname.split('/').filter(Boolean);
    const repoPath = parts.length > 0 ? `/${parts[0]}` : '';
    return `${window.location.origin}${repoPath}`.replace(/\/+$/, '');
  }
  return DEFAULT_GITHUB_PAGES_URL;
}

export function buildPublicImageUrl(fileName: string): string {
  return `${getPublicSiteBaseUrl()}/images/${fileName}`;
}

export function isValidPublicHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lowered = trimmed.toLowerCase();
  if (
    lowered.startsWith('blob:') ||
    lowered.startsWith('data:') ||
    lowered.startsWith('javascript:')
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

function sanitizeApiBase(value: string): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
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
    throw new Error('No backend API URL is configured.');
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

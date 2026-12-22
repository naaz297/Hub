import { localApi } from './localStore';

let accessToken: string | null = null;
let netlifyStandalone = false;

export const setToken = (t: string | null) => {
  accessToken = t;
};

export const getToken = () => accessToken;

export class ApiError extends Error {
  status: number;
  code?: string;
  email?: string;
  constructor(message: string, status: number, code?: string, email?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.email = email;
  }
}

function isHtmlText(text: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  const trimmed = text.trim().toLowerCase();
  return ct.includes('text/html') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<');
}

async function runLocal<T>(path: string, method: string, body?: unknown): Promise<T> {
  try {
    return (await localApi(path, method, body)) as T;
  } catch (err) {
    const e = err as Error & { code?: string; email?: string };
    throw new ApiError(e.message || 'Request failed', e.code === 'EMAIL_NOT_VERIFIED' ? 403 : 400, e.code, e.email);
  }
}

export async function api<T = unknown>(
  path: string,
  method: string = 'GET',
  body?: unknown,
  retry: boolean = true
): Promise<T> {
  const forceServer =
    path === '/auth/forgot' || path === '/auth/resend-verification' || path === '/upi' || path === '/config/status';

  if (netlifyStandalone && !forceServer) {
    return runLocal<T>(path, method, body);
  }

  const isAuth = path.startsWith('/auth');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken && !isAuth) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Network error. Please check your internet connection and try again.', 0, 'NETWORK_ERROR');
  }

  if (res.status === 401 && retry && !isAuth) {
    try {
      const refreshed = await api<{ accessToken: string }>('/auth/refresh', 'POST', undefined, false);
      setToken(refreshed.accessToken);
      return api<T>(path, method, body, false);
    } catch {
      setToken(null);
      throw new ApiError('Please log in again', 401);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let data: Record<string, unknown> = {};
  let parsedAsJson = false;

  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
      parsedAsJson = true;
    } catch {
      parsedAsJson = false;
    }
  }

  // Never dump raw HTML pages (e.g. host 404/error HTML) into the UI
  if (!parsedAsJson && isHtmlText(text, contentType)) {
    if (!forceServer) {
      netlifyStandalone = true;
      return runLocal<T>(path, method, body);
    }
    if (path === '/upi') {
      return { upiId: '9134579844@ptyes', merchantName: 'CampusCart' } as T;
    }
    throw new ApiError(
      'Email service is not active yet. Redeploy from GitHub (do not drag-and-drop only dist) and add SMTP_USER, SMTP_PASSWORD, and MAIL_FROM in your site Environment Variables.',
      res.status || 503,
      'EMAIL_SERVICE_UNAVAILABLE'
    );
  }

  // Activate standalone mode only when explicitly signaled by our serverless function
  if (res.status === 503 && data.code === 'USE_LOCAL_STORE') {
    netlifyStandalone = true;
    return runLocal<T>(path, method, body);
  }

  if (!res.ok) {
    const detail =
      typeof data.detail === 'string' && data.detail.trim()
        ? data.detail
        : `Something went wrong (${res.status}). Please try again.`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    const email = typeof data.email === 'string' ? data.email : undefined;
    throw new ApiError(detail, res.status, code, email);
  }
  return data as T;
}

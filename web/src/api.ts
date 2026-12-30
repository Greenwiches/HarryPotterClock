const STORAGE_URL_KEY = 'wfc_admin_base_url';
const STORAGE_TOKEN_KEY = 'wfc_admin_token';

export function getStoredBaseUrl(): string {
  return localStorage.getItem(STORAGE_URL_KEY) ?? '';
}

export function setStoredSession(baseUrl: string, token: string): void {
  const cleanUrl = baseUrl.trim().replace(/\/+$/, '');
  localStorage.setItem(STORAGE_URL_KEY, cleanUrl);
  localStorage.setItem(STORAGE_TOKEN_KEY, token);
}

export function getStoredToken(): string {
  return localStorage.getItem(STORAGE_TOKEN_KEY) ?? '';
}

export function clearStoredSession(): void {
  localStorage.removeItem(STORAGE_TOKEN_KEY);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { baseUrl?: string; token?: string; bodyObj?: unknown } = {}
): Promise<T> {
  const baseUrl = (options.baseUrl ?? getStoredBaseUrl()).replace(/\/+$/, '');
  const token = options.token ?? getStoredToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.bodyObj !== undefined) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
    body: options.bodyObj !== undefined ? JSON.stringify(options.bodyObj) : options.body,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
  }
  return data;
}

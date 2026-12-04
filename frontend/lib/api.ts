const BASE = '/api';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('cc_token');
}

export function setToken(token: string): void {
  if (typeof window !== 'undefined') window.localStorage.setItem('cc_token', token);
}

export function clearToken(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem('cc_token');
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as any) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data && (data.error || data.detail)) || `Request failed (${response.status})`);
  }
  return data as T;
}

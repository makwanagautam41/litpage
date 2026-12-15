
export const clientId = crypto.randomUUID();

/** Base URL of the API server when the web app is hosted separately (VITE_API_URL, e.g. https://api.example.com). Empty = same origin. */
export const apiOrigin = String((import.meta as any).env?.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

/** Resolve an API path (/api/..., /files/...) to the configured API origin when one is set. */
export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return `${apiOrigin}${path}`;
}

/** Download link for a server file (forces attachment when the API is on another origin). */
export function apiDownloadUrl(path: string): string {
  const u = apiUrl(path);
  if (!apiOrigin) return u;
  return `${u}${u.includes('?') ? '&' : '?'}download=1`;
}

export class ApiError extends Error {
  status: number;
  override name: string;
  /** the error response body */
  data?: any;
  constructor(status: number, name: string, message: string, data?: any) {
    super(message);
    this.status = status;
    this.name = name;
    this.data = data;
  }
}

export async function api<T = any>(name: string, body: unknown = {}, init?: { signal?: AbortSignal }): Promise<T> {
  const res = await fetch(apiUrl(`/api/rpc/${name}`), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-lit-client-id': clientId },
    body: JSON.stringify(body ?? {}),
    credentials: 'include',
    signal: init?.signal,
  });
  let json: any = {};
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new ApiError(res.status, json?.name ?? 'Error', json?.message ?? res.statusText, json);
  return json as T;
}

/** `blockId`: the block the file goes into (Settings › Audit log "Uploaded {fileName} to {pageName}"). */
export async function uploadFile(file: File | Blob, name: string, spaceId?: string, blockId?: string): Promise<{ url: string; id: string; name: string; size: number; mime: string }> {
  const q = new URLSearchParams({ name, type: (file as File).type || 'application/octet-stream', ...(spaceId ? { spaceId } : {}), ...(blockId ? { blockId } : {}) });
  const res = await fetch(apiUrl(`/api/upload?${q}`), { method: 'POST', body: file, credentials: 'include' });
  const json = await res.json();
  if (!res.ok) throw new ApiError(res.status, 'UploadError', json?.message ?? 'Upload failed');
  return json;
}

import type { ApiErrorBody } from '@qonnect/shared';

const API_ROOT = '/api/v1';

/**
 * Typed API failure used by every screen. Field errors are mapped directly to
 * form inputs, while the message is safe to show in a notice or toast.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  const payload: unknown = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const body = payload as ApiErrorBody | null;
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'REQUEST_FAILED',
      body?.error?.message ?? 'The request could not be completed. Please try again.',
      body?.error?.fields ?? {},
    );
  }

  return payload as T;
}

/** Attach a bearer-free JSON request; cookies carry authentication. */
export const api = {
  get<T>(path: string, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { signal });
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'POST', body });
  },
  patch<T>(path: string, body: unknown): Promise<T> {
    return request<T>(path, { method: 'PATCH', body });
  },
  put<T>(path: string, body: unknown): Promise<T> {
    return request<T>(path, { method: 'PUT', body });
  },
  delete<T = void>(path: string): Promise<T> {
    return request<T>(path, { method: 'DELETE' });
  },
};

export interface UploadedMedia {
  id: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  altText: string;
}

/**
 * Upload through XMLHttpRequest so the composer can show real per-file
 * progress. fetch() does not expose upload progress in browsers.
 */
export function uploadImage(
  file: File,
  altText: string,
  onProgress: (percent: number) => void,
): Promise<UploadedMedia> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('image', file);
    if (altText.trim()) form.append('altText', altText.trim());

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_ROOT}/media`);
    xhr.withCredentials = true;

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      let payload: unknown = null;
      try {
        payload = JSON.parse(xhr.responseText) as unknown;
      } catch {
        // The error branch below supplies a stable message for non-JSON bodies.
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const media = (payload as { media?: UploadedMedia } | null)?.media;
        if (media) resolve(media);
        else reject(new ApiError(500, 'UPLOAD_FAILED', 'The image upload returned no file.'));
        return;
      }
      const body = payload as ApiErrorBody | null;
      reject(
        new ApiError(
          xhr.status,
          body?.error?.code ?? 'UPLOAD_FAILED',
          body?.error?.message ?? 'The image could not be uploaded.',
        ),
      );
    });

    xhr.addEventListener('error', () => {
      reject(new ApiError(0, 'NETWORK_ERROR', 'The upload was interrupted. Please try again.'));
    });

    xhr.send(form);
  });
}

/** Small query builder that omits empty filters and keeps URLs readable. */
export function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const value = search.toString();
  return value ? `?${value}` : '';
}

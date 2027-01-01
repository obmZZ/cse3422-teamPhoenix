const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isSafeHttpMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value || value === 'null') return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export interface MutationOriginInput {
  origin: string | null | undefined;
  referer: string | null | undefined;
  requestOrigin: string;
  allowedOrigins: readonly string[];
  isProduction: boolean;
  fetchSite?: string | null;
}

/**
 * Cookie-authenticated writes must come from this exact origin or a configured
 * browser origin. Development and test tooling may omit Origin for non-browser
 * clients; production rejects that case so a proxy mistake cannot quietly
 * weaken the CSRF boundary. SameSite=Lax remains defence in depth, not the
 * only control.
 */
export function isMutationOriginAllowed(input: MutationOriginInput): boolean {
  const requestOrigin = normalizeOrigin(input.requestOrigin);
  const allowed = new Set(input.allowedOrigins.map((origin) => normalizeOrigin(origin)).filter(Boolean));

  if (input.origin !== null && input.origin !== undefined) {
    const origin = normalizeOrigin(input.origin);
    return Boolean(origin && (origin === requestOrigin || allowed.has(origin)));
  }

  if (input.referer) {
    const referer = normalizeOrigin(input.referer);
    return Boolean(referer && (referer === requestOrigin || allowed.has(referer)));
  }

  if (input.fetchSite?.toLowerCase() === 'cross-site') return false;
  return !input.isProduction;
}

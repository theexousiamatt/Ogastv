// Keep public links and browser-origin checks consistent behind Hostinger's proxy.
const PROD_ORIGIN = 'https://ogastvafrica.ng';
const PROD_ORIGINS = [PROD_ORIGIN, 'https://www.ogastvafrica.ng'];

export function studioOrigin(
  environment = process.env.NODE_ENV,
  configured = process.env.NEXT_PUBLIC_SERVER_URL,
): string {
  if (environment === 'production' || configured === 'https://ogastv-cms.inspirarestudio.com') {
    return PROD_ORIGIN;
  }
  return new URL(configured || 'http://localhost:3000').origin;
}

export function studioAllowedOrigins(
  environment = process.env.NODE_ENV,
  configured = process.env.NEXT_PUBLIC_SERVER_URL,
): string[] {
  const canonical = studioOrigin(environment, configured);
  return environment === 'production' || PROD_ORIGINS.includes(canonical)
    ? [...PROD_ORIGINS] : [canonical];
}

export function isStudioRequestOriginAllowed(
  headers: Pick<Headers, 'get'>,
  environment = process.env.NODE_ENV,
  configured = process.env.NEXT_PUBLIC_SERVER_URL,
): boolean {
  const origin = headers.get('origin');
  const site = headers.get('sec-fetch-site');
  // A browser marks cross-site requests itself; do not accept them even when
  // another header looks familiar.
  if (site === 'cross-site') return false;
  if (origin && origin !== 'null') {
    return studioAllowedOrigins(environment, configured).includes(origin);
  }
  // Some privacy settings / proxies omit or redact Origin. Fetch Metadata is
  // browser-controlled and same-origin is stronger than same-site. Never fall
  // back to user-supplied Host, forwarded headers or Referer.
  return site === 'same-origin';
}

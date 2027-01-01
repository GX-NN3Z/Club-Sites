const DEFAULT_SITE_URL = 'https://example.com';

// RFC 3986 scheme syntax. A bare host such as `example.org` has no colon and
// gets `https://` prepended; `host:port` is not a scheme either.
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const HOST_WITH_PORT = /^[^/:]+:\d+(?:[/?#]|$)/;

/**
 * Resolve the public site URL used by Astro (`site`) from the environment.
 * Missing/blank values fall back to `https://example.com`; a bare host gets
 * `https://` prepended; only http/https URLs are accepted, and the normalized
 * `URL.href` is returned. Invalid values fail with a message naming `SITE_URL`.
 */
export function resolveSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.SITE_URL ?? '').trim();
  if (!raw) return DEFAULT_SITE_URL;

  const candidate =
    SCHEME.test(raw) && !HOST_WITH_PORT.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`SITE_URL 不是合法的 http/https URL："${raw}"`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(
      `SITE_URL 只支持 http/https 协议；实际为 "${url.protocol}"（"${raw}"）`,
    );
  }

  return url.href;
}

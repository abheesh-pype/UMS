// @ts-nocheck
// Settings for a university's own website, kept in Organization.metadata.siteApi.
import crypto from 'crypto';

export const newSiteKey = () => `site_${crypto.randomBytes(18).toString('base64url')}`;

export const readSiteApi = (metadata: any) => ({
  key: metadata?.siteApi?.key ?? null,
  enabled: Boolean(metadata?.siteApi?.enabled),
  programs: metadata?.siteApi?.programs !== false,
  login: metadata?.siteApi?.login !== false,
  origins: Array.isArray(metadata?.siteApi?.origins) ? metadata.siteApi.origins : [],
});

/** "https://www.abc.edu/page" -> "https://www.abc.edu". Null unless https, or http on localhost. */
export const toOrigin = (value: unknown) => {
  try {
    const url = new URL(String(value).trim());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null;
  } catch {
    return null;
  }
};

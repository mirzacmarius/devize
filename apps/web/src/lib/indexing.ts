/**
 * Whether search engines may index the site built for this address. Only on
 * the site's own domain: a build without VITE_SITE_URL, or one served from
 * localhost or a *.workers.dev address, tells them to stay away, so the
 * Cloudflare address doesn't compete with the real domain later.
 */
export function isIndexable(siteUrl: string | undefined): boolean {
  if (!siteUrl) return false;
  const { hostname } = new URL(siteUrl);
  return (
    hostname !== "localhost" &&
    hostname !== "127.0.0.1" &&
    !hostname.endsWith(".workers.dev")
  );
}

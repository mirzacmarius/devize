/**
 * Sent with every response. No other site may show the app in a frame, where
 * a hidden Ofertă could trick its client into signing; the browser takes a
 * file as the type it's served as; a link to another site learns only where
 * it came from, never the token in an address; only the app itself may ask
 * for the camera or microphone; and search engines keep out.
 *
 * Cloudflare sends them with its files through _headers
 * (scripts/cloudflare-headers.ts); the Worker adds them to what it answers,
 * which _headers doesn't reach.
 */
export const securityHeaders: ReadonlyArray<readonly [string, string]> = [
  ["Content-Security-Policy", "frame-ancestors 'self'"],
  ["X-Frame-Options", "SAMEORIGIN"],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(self), microphone=(self), geolocation=()"],
  ["X-Robots-Tag", "noindex, nofollow"],
];

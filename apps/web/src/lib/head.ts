import { siteName, siteTitle } from "@/content/site";
import { absolute } from "./site-url";

/**
 * A page's title, description, canonical address and the matching Open Graph
 * and Twitter tags. The rest of the link preview (image, site name, locale)
 * comes from the root route, so every page shares it.
 */
export function pageHead({
  title,
  description,
  path,
}: {
  /** Without the site's name; the browser tab adds " · Devize". */
  title?: string;
  description: string;
  path: string;
}) {
  const shareTitle = title ?? siteTitle;
  const url = absolute(path);
  return {
    meta: [
      { title: title ? `${title} · ${siteName}` : siteTitle },
      { name: "description", content: description },
      { property: "og:title", content: shareTitle },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { name: "twitter:title", content: shareTitle },
      { name: "twitter:description", content: description },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

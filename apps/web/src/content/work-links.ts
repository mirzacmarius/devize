/**
 * The works the footer links to: the first six of `works`, by slug and short
 * name. Kept apart from works.ts, so every page doesn't download the whole
 * content of every work with its footer; work-links.test.ts checks that the
 * two agree.
 */
export const footerWorks = [
  { slug: "renovare-baie", short: "Renovare baie" },
  { slug: "renovare-bucatarie", short: "Renovare bucătărie" },
  { slug: "zugraveli-apartament", short: "Zugrăveli apartament" },
  { slug: "termosistem-fatada", short: "Termosistem fațadă" },
  { slug: "acoperis", short: "Acoperiș" },
  { slug: "instalatii-electrice", short: "Instalații electrice" },
] as const;

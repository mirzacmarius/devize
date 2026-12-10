import { normalizeText } from "../../lib/text";

// Words that name a kind of product rather than a maker, so a firm's own
// resource or a catalog search holding them says nothing about a Producător:
// a brand "Termo" would match every "termoizolație".
const genericWords = new Set([
  "adeziv",
  "adezivi",
  "amorsa",
  "beton",
  "bloc",
  "blocuri",
  "caramida",
  "chit",
  "ciment",
  "construct",
  "constructii",
  "design",
  "fatada",
  "gips",
  "glet",
  "group",
  "grup",
  "holding",
  "industries",
  "industrial",
  "industry",
  "izolatii",
  "izolatie",
  "material",
  "materiale",
  "membrana",
  "mortar",
  "parchet",
  "placa",
  "placi",
  "plus",
  "profil",
  "profile",
  "romania",
  "sistem",
  "sisteme",
  "systems",
  "tencuiala",
  "termo",
  "tigla",
  "vopsea",
  "vopsele",
]);

/**
 * The words a Producător is searched by: its name and brands, normalized
 * like resource names, without words too short or too generic to stand for
 * the firm alone. At most 8.
 */
export function brandKeys(input: {
  name: string;
  displayName?: string;
  brands: readonly string[];
}): string[] {
  const keys = new Set<string>();
  for (const value of [input.displayName, input.name, ...input.brands]) {
    if (!value) {
      continue;
    }
    const key = normalizeText(value)
      .split(" ")
      .filter((word) => !["sa", "srl", "romania"].includes(word))
      .join(" ");
    if (key.length < 4 || genericWords.has(key)) {
      continue;
    }
    keys.add(key);
  }
  return [...keys].slice(0, 8);
}

/** Whether `text` holds the words of `key` in a row, as whole words. */
export function holdsWords(text: string, key: string): boolean {
  return ` ${text} `.includes(` ${key} `);
}

/**
 * The keys a catalog search could be naming a Producător by: each word of
 * three letters or more, and each two words in a row, for brands of two
 * words. At most 16.
 */
export function searchKeys(text: string): string[] {
  const words = normalizeText(text)
    .split(" ")
    .filter((word) => word.length >= 3)
    .slice(0, 8);
  const keys = new Set(words.filter((word) => !genericWords.has(word)));
  for (let index = 0; index + 1 < words.length; index++) {
    keys.add(`${words[index]} ${words[index + 1]}`);
  }
  return [...keys].slice(0, 16);
}

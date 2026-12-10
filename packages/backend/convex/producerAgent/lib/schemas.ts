import { z } from "zod";

// The JSON the discovery returns, as structured outputs: every field is
// required there, so what wasn't found is null. The descriptions are part of
// the prompt.

const openedUrl = z
  .string()
  .describe("URL complet, copiat exact din raport sau din lista de surse.");

export const discoverySchema = z.object({
  firms: z.array(
    z.object({
      name: z
        .string()
        .describe("Numele scurt al firmei sau al mărcii, fără SRL sau SA."),
      legalName: z.string().nullable(),
      website: z.string().nullable().describe("Site-ul oficial."),
      kind: z
        .enum(["producer", "importer", "distributor"])
        .describe(
          "producer: face produsele; importer: aduce în România o marcă străină pe care o reprezintă; distributor: doar revinde.",
        ),
      brands: z.array(z.string()),
      categories: z
        .array(z.string())
        .describe("Categoriile de produse, în română."),
      mainProducts: z
        .array(z.string())
        .describe("Cel mult 5 produse sau game principale."),
      retailers: z
        .array(z.string())
        .describe(
          "Magazinele dintre Dedeman, Leroy Merlin, Hornbach și BRICO (scris BRICO).",
        ),
      sizeBand: z.enum(["large", "medium", "small"]).nullable(),
      sizeSourceUrl: openedUrl.nullable(),
      hasDatasheets: z.boolean().describe("Are fișe tehnice publice pe site."),
      reason: z
        .string()
        .describe(
          "O frază, de cel mult 30 de cuvinte: de ce contează firma pentru devizele din categorie.",
        ),
      sources: z
        .array(openedUrl)
        .describe("Paginile pe care apar firma și faptele despre ea."),
    }),
  ),
});

export type DiscoveryOutput = z.infer<typeof discoverySchema>;

"use node";

import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import {
  AiJobError,
  claudeClient,
  errorCode,
  structuredOutput,
  UsageMeter,
} from "../ai/claude";
import {
  cleanDatasheetNorm,
  datasheetNormSchema,
  datasheetRequest,
  datasheetSystemPrompt,
} from "../producers/lib/datasheet";

// An action runs for at most 10 minutes; reading the sheet gets eight.
const readMs = 8 * 60_000;

/**
 * Writes the dossier's sample norm from the Producător's public data sheet,
 * which the model reads at its address. The sheet itself is not stored, and
 * the norm stays in the dossier: it is the firm's to confirm.
 */
export const write = internalAction({
  args: { jobId: v.id("aiJobs") },
  returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const state = await ctx.runMutation(internal.producerAgent.dossiers.begin, {
      jobId,
    });
    if (!state) {
      return null;
    }
    const meter = new UsageMeter();
    try {
      const output = await structuredOutput(
        claudeClient(),
        {
          model: state.model,
          max_tokens: 16_000,
          system: datasheetSystemPrompt,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "document",
                  source: { type: "url", url: state.datasheet.url },
                  title: state.datasheet.title,
                },
                {
                  type: "text",
                  text: datasheetRequest({
                    producer: state.producer,
                    fileName: state.datasheet.title,
                  }),
                },
              ],
            },
          ],
        },
        {
          format: zodOutputFormat(datasheetNormSchema),
          effort: "high",
          deadline: Date.now() + readMs,
          meter,
        },
      );
      const draft = cleanDatasheetNorm(output);
      if (!draft.ok) {
        throw new AiJobError(draft.error);
      }
      const { product, norm, resources, sourcePages, conditions, checks } =
        draft.value;
      await ctx.runMutation(internal.producerAgent.dossiers.save, {
        jobId,
        usage: meter.total,
        norm: {
          product,
          norm,
          resources: resources.map(({ kind, name, unit, quantity, note }) => ({
            kind,
            name,
            unit,
            quantity,
            note,
          })),
          sourcePages,
          conditions,
          checks,
        },
      });
    } catch (error) {
      await ctx.runMutation(internal.producerAgent.dossiers.fail, {
        jobId,
        error: errorCode(error),
        usage: meter.total,
      });
    }
    return null;
  },
});

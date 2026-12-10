"use node";

import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import {
  AiJobError,
  claudeClient,
  errorCode,
  runToolTurn,
  structuredOutput,
  UsageMeter,
} from "../ai/claude";
import { finalText, webEvidence } from "../ai/messages";
import { webTools } from "../ai/models";
import { urlKey } from "../manufacturers/lib/text";
import { discoveryCategory } from "./lib/categories";
import { cleanDiscovery } from "./lib/discovery";
import {
  discoveryRequest,
  discoveryStructurePrompt,
  discoveryStructureRequest,
  discoverySystemPrompt,
} from "./lib/prompts";
import { discoverySchema } from "./lib/schemas";

// An action runs for at most 10 minutes: searching stops after six, to leave
// time to structure and save what it found.
const searchMs = 6 * 60_000;
const actionBudgetMs = 9 * 60_000;
const webLimits = { maxUses: 15, maxContentTokens: 30_000 };

/**
 * Looks for Producători of one category on the web, keeps the firms a page it
 * saw shows and Devize doesn't have yet, and adds them for research. Nobody
 * is contacted.
 */
export const discover = internalAction({
  args: { jobId: v.id("aiJobs") },
  returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const state = await ctx.runMutation(
      internal.producerAgent.discovery.begin,
      {
        jobId,
      },
    );
    if (!state) {
      return null;
    }
    const started = Date.now();
    const meter = new UsageMeter();
    try {
      const category = discoveryCategory(state.category);
      if (!category) {
        throw new AiJobError("not_found");
      }
      const client = claudeClient();
      const turn = await runToolTurn(
        client,
        {
          model: state.model,
          max_tokens: 32_000,
          system: discoverySystemPrompt,
          tools: webTools(state.model, webLimits),
          messages: [
            { role: "user", content: discoveryRequest(category, state.known) },
          ],
        },
        { deadline: started + searchMs, meter },
      );
      const report = finalText(turn);
      const { sources } = webEvidence(turn);
      const output = await structuredOutput(
        client,
        {
          model: state.model,
          max_tokens: 16_000,
          system: discoveryStructurePrompt,
          messages: [
            {
              role: "user",
              content: discoveryStructureRequest(category, report, sources),
            },
          ],
        },
        {
          format: zodOutputFormat(discoverySchema),
          effort: "medium",
          deadline: started + actionBudgetMs,
          meter,
        },
      );
      const titles = new Map<string, string>();
      for (const source of sources) {
        if (source.title) {
          titles.set(urlKey(source.url), source.title);
        }
      }
      const firms = cleanDiscovery(
        output,
        { urls: new Set(sources.map((source) => urlKey(source.url))), titles },
        { nameKeys: new Set(), domains: new Set() },
      );
      await ctx.runMutation(internal.producerAgent.discovery.save, {
        jobId,
        usage: meter.total,
        firms,
      });
    } catch (error) {
      await ctx.runMutation(internal.producerAgent.discovery.fail, {
        jobId,
        error: errorCode(error),
        usage: meter.total,
      });
    }
    return null;
  },
});

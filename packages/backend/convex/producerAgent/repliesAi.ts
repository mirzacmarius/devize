"use node";

import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ConvexError, type Infer, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { action } from "../_generated/server";
import {
  claudeClient,
  errorCode,
  structuredOutput,
  UsageMeter,
} from "../ai/claude";
import {
  cleanReply,
  MAX_REPLY_CHARS,
  replyRequest,
  replySchema,
  replySystemPrompt,
} from "./lib/replies";
import { replyKind } from "./validators";

// Sorting a reply is short; a person waits for it on the page.
const sortMs = 2 * 60_000;

/**
 * Sorts a firm's reply that a super admin pasted from their mailbox, and acts
 * on it (ADR 0062). `from` is the address it came from, where Claude's
 * answer goes. Neither the text nor the address is stored.
 */
export const sort = action({
  args: {
    manufacturerId: v.id("manufacturers"),
    text: v.string(),
    from: v.optional(v.string()),
  },
  returns: v.object({
    replyId: v.id("producerReplies"),
    kind: replyKind,
    answerId: v.optional(v.id("outreachMessages")),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    replyId: Id<"producerReplies">;
    kind: Infer<typeof replyKind>;
    answerId?: Id<"outreachMessages">;
  }> => {
    const text = args.text.trim();
    if (!text || text.length > MAX_REPLY_CHARS) {
      throw new ConvexError({ code: "invalid", detail: "text" });
    }
    const state = await ctx.runMutation(internal.producerAgent.replies.begin, {
      manufacturerId: args.manufacturerId,
    });
    const meter = new UsageMeter();
    try {
      const output = await structuredOutput(
        claudeClient(),
        {
          model: state.model,
          max_tokens: 4_000,
          system: replySystemPrompt,
          messages: [
            {
              role: "user",
              content: replyRequest({
                firm: state.firm,
                today: state.today,
                ourEmail: state.ourEmail,
                reply: text,
              }),
            },
          ],
        },
        {
          format: zodOutputFormat(replySchema),
          effort: "medium",
          deadline: Date.now() + sortMs,
          meter,
        },
      );
      const saved = await ctx.runMutation(internal.producerAgent.replies.save, {
        jobId: state.jobId,
        usage: meter.total,
        from: args.from?.trim() || undefined,
        reply: cleanReply(output, Date.now()),
      });
      if (!saved) {
        throw new ConvexError({ code: "not_found" });
      }
      return saved;
    } catch (error) {
      if (error instanceof ConvexError) {
        throw error;
      }
      const code = errorCode(error);
      await ctx.runMutation(internal.producerAgent.replies.fail, {
        jobId: state.jobId,
        error: code,
        usage: meter.total,
      });
      throw new ConvexError({ code });
    }
  },
});

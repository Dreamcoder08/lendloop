import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { loanStatusValidator } from "./schema";
import {
  signWebhookPayload,
  toMinimalWebhookPayload,
} from "./lib/security";

/**
 * Calls the n8n Request Notification webhook with HMAC-SHA256 signing,
 * data-minimized payload, and bounded retry handling.
 */
export const notifyRequestChange = internalAction({
  args: {
    event: v.string(),
    loanId: v.id("loans"),
    toolName: v.string(),
    status: loanStatusValidator,
    startDate: v.string(),
    endDate: v.string(),
    recipientUserId: v.id("users"),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_HMAC_SECRET;

    const payload = toMinimalWebhookPayload({
      event: args.event,
      loanId: args.loanId,
      toolName: args.toolName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
      recipientUserId: args.recipientUserId,
      idempotencyKey: args.idempotencyKey,
    });

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.loans.recordAutomationLogInternal, {
        loanId: args.loanId,
        idempotencyKey: args.idempotencyKey,
        workflow: "request_notification",
        event: args.event,
        status: "mocked",
        summary: `n8n webhook not configured; logged '${args.event}' locally.`,
      });
      return { delivered: false, mocked: true };
    }

    const rawBody = JSON.stringify(payload);
    const maxAttempts = 3;
    let lastError = "Unknown error";

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = await signWebhookPayload(secret, timestamp, rawBody);

      try {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": timestamp,
            "X-LendLoop-Signature": signature,
            "X-LendLoop-Idempotency-Key": args.idempotencyKey,
          },
          body: rawBody,
        });

        if (res.ok) {
          await ctx.runMutation(internal.loans.recordAutomationLogInternal, {
            loanId: args.loanId,
            idempotencyKey: args.idempotencyKey,
            workflow: "request_notification",
            event: args.event,
            status: "sent",
            summary: `Notification dispatched to n8n (${args.event}).`,
          });
          return { delivered: true, attempt };
        }

        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 500));
      }
    }

    await ctx.runMutation(internal.loans.recordAutomationLogInternal, {
      loanId: args.loanId,
      idempotencyKey: args.idempotencyKey,
      workflow: "request_notification",
      event: args.event,
      status: "failed",
      summary: `Failed to reach n8n after ${maxAttempts} attempts (${lastError}).`,
    });

    return { delivered: false, error: lastError };
  },
});

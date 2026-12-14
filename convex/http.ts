import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { z } from "zod";
import { verifyWebhookSignature } from "./lib/security";

const http = httpRouter();

const reminderWritebackSchema = z.object({
  loanId: z.string().min(1),
  idempotencyKey: z.string().min(4),
  status: z.enum(["sent", "failed", "mocked"]),
  summary: z.string().min(1).max(280),
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Signed HTTP endpoint called daily by n8n to fetch overdue loans.
 * Signs an empty body with `<timestamp>.` so GET requests are replay-protected.
 */
http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_HMAC_SECRET ?? "";
    const ok = await verifyWebhookSignature({
      secret,
      timestamp: request.headers.get("X-LendLoop-Timestamp"),
      signature: request.headers.get("X-LendLoop-Signature"),
      rawBody: "",
    });

    if (!ok) {
      return jsonResponse({ error: "Invalid or expired HMAC signature." }, 401);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const loans = await ctx.runQuery(internal.loans.getOverdueLoansInternal, {
      todayIso,
    });

    return jsonResponse({ todayIso, count: loans.length, loans });
  }),
});

/**
 * Signed, idempotent HTTP endpoint called by n8n to write back reminder delivery status.
 */
http.route({
  path: "/api/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_HMAC_SECRET ?? "";
    const rawBody = await request.text();

    const ok = await verifyWebhookSignature({
      secret,
      timestamp: request.headers.get("X-LendLoop-Timestamp"),
      signature: request.headers.get("X-LendLoop-Signature"),
      rawBody,
    });

    if (!ok) {
      return jsonResponse({ error: "Invalid or expired HMAC signature." }, 401);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    const parsed = reminderWritebackSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return jsonResponse(
        { error: "Validation failed.", details: parsed.error.flatten() },
        400
      );
    }

    const result = await ctx.runMutation(
      internal.loans.recordAutomationLogInternal,
      {
        loanId: parsed.data.loanId as Id<"loans">,
        idempotencyKey: parsed.data.idempotencyKey,
        workflow: "overdue_reminder",
        event: "loan.overdue_reminder",
        status: parsed.data.status,
        summary: parsed.data.summary,
      }
    );

    return jsonResponse(result, result.deduplicated ? 200 : 201);
  }),
});

export default http;

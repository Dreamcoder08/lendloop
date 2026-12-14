import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { requireAdminUser, requireCurrentUser } from "./lib/auth";
import {
  assertAdmin,
  assertCanBorrowTool,
  assertCanMarkReturned,
  assertCanRespondToLoan,
  buildNotificationIdempotencyKey,
  isLoanOverdue,
  validateLoanDateRange,
  ValidationError,
} from "./lib/security";

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const borrower = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ValidationError("Tool not found.");
    }

    assertCanBorrowTool(
      { id: borrower._id, role: borrower.role },
      { ownerId: tool.ownerId, available: tool.available }
    );
    validateLoanDateRange(args.startDate, args.endDate);

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: borrower._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "requested",
      createdAt: now,
      updatedAt: now,
    });

    const idempotencyKey = buildNotificationIdempotencyKey(
      loanId,
      "loan.requested",
      now
    );

    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestChange, {
      event: "loan.requested",
      loanId,
      toolName: tool.name,
      status: "requested",
      startDate: args.startDate,
      endDate: args.endDate,
      recipientUserId: tool.ownerId,
      idempotencyKey,
    });

    return loanId;
  },
});

export const respondToRequest = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ValidationError("Loan request not found.");
    }

    assertCanRespondToLoan(
      { id: actor._id, role: actor.role },
      {
        id: loan._id,
        toolId: loan.toolId,
        lenderId: loan.lenderId,
        borrowerId: loan.borrowerId,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
      }
    );

    const tool = await ctx.db.get(loan.toolId);
    if (!tool) {
      throw new ValidationError("Associated tool no longer exists.");
    }
    if (args.decision === "approved" && !tool.available) {
      throw new ValidationError("Tool is already lent out.");
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: args.decision,
      updatedAt: now,
    });

    if (args.decision === "approved") {
      await ctx.db.patch(tool._id, { available: false, updatedAt: now });
    }

    const event =
      args.decision === "approved" ? "loan.approved" : "loan.declined";
    const idempotencyKey = buildNotificationIdempotencyKey(loan._id, event, now);

    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestChange, {
      event,
      loanId: loan._id,
      toolName: tool.name,
      status: args.decision,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientUserId: loan.borrowerId,
      idempotencyKey,
    });

    return { loanId: loan._id, status: args.decision };
  },
});

export const markReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ValidationError("Loan not found.");
    }

    assertCanMarkReturned(
      { id: actor._id, role: actor.role },
      {
        id: loan._id,
        toolId: loan.toolId,
        lenderId: loan.lenderId,
        borrowerId: loan.borrowerId,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
      }
    );

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    const tool = await ctx.db.get(loan.toolId);
    if (tool) {
      await ctx.db.patch(tool._id, { available: true, updatedAt: now });
    }

    const recipientUserId =
      actor._id === loan.lenderId ? loan.borrowerId : loan.lenderId;
    const idempotencyKey = buildNotificationIdempotencyKey(
      loan._id,
      "loan.returned",
      now
    );

    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestChange, {
      event: "loan.returned",
      loanId: loan._id,
      toolName: tool?.name ?? "Tool",
      status: "returned",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientUserId,
      idempotencyKey,
    });

    return { loanId: loan._id, status: "returned" as const };
  },
});

async function enrichLoans(
  ctx: { db: { get: (id: any) => Promise<any>; query: (table: any) => any } },
  loans: Doc<"loans">[]
) {
  const enriched = await Promise.all(
    loans.map(async (loan) => {
      const [tool, lender, borrower, logs] = await Promise.all([
        ctx.db.get(loan.toolId),
        ctx.db.get(loan.lenderId),
        ctx.db.get(loan.borrowerId),
        ctx.db
          .query("automationLogs")
          .withIndex("by_loan", (q: any) => q.eq("loanId", loan._id))
          .collect(),
      ]);

      const recentActivity = (logs as Doc<"automationLogs">[])
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 3)
        .map((log) => ({
          _id: log._id,
          workflow: log.workflow,
          event: log.event,
          status: log.status,
          summary: log.summary,
          createdAt: log.createdAt,
        }));

      return {
        _id: loan._id,
        toolId: loan.toolId,
        toolName: tool?.name ?? "Removed tool",
        toolCategory: tool?.category ?? "other",
        lenderId: loan.lenderId,
        lenderName: lender?.displayName ?? "Neighbor",
        lenderTrusted: lender?.trustedLender ?? false,
        borrowerId: loan.borrowerId,
        borrowerName: borrower?.displayName ?? "Neighbor",
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        createdAt: loan.createdAt,
        updatedAt: loan.updatedAt,
        returnedAt: loan.returnedAt,
        lastReminderSentAt: loan.lastReminderSentAt,
        lastReminderStatus: loan.lastReminderStatus,
        recentActivity,
      };
    })
  );

  return enriched.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

/**
 * Admin-only: view all loans across the neighborhood board.
 */
export const listAllLoansForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdminUser(ctx);
    assertAdmin({ id: admin._id, role: admin.role });
    const loans = await ctx.db.query("loans").collect();
    return await enrichLoans(ctx, loans);
  },
});

/**
 * Internal query used by the signed n8n HTTP endpoint to fetch overdue loans.
 * Returns only minimal fields needed to send reminders.
 */
export const getOverdueLoansInternal = internalQuery({
  args: { todayIso: v.string() },
  handler: async (ctx, args) => {
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approvedLoans.filter((loan) =>
      isLoanOverdue({ status: loan.status, endDate: loan.endDate }, args.todayIso)
    );

    return await Promise.all(
      overdue.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "Tool",
          borrowerId: loan.borrowerId,
          endDate: loan.endDate,
          lastReminderSentAt: loan.lastReminderSentAt ?? null,
        };
      })
    );
  },
});

/**
 * Idempotent write-back for n8n notifications and overdue reminders.
 * Retries with the same idempotencyKey return deduplicated=true without creating duplicate logs.
 */
export const recordAutomationLogInternal = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    workflow: v.union(
      v.literal("request_notification"),
      v.literal("overdue_reminder")
    ),
    event: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed"), v.literal("mocked")),
    summary: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationLogs")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { deduplicated: true, logId: existing._id };
    }

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ValidationError("Loan not found for automation write-back.");
    }

    const now = Date.now();
    const logId = await ctx.db.insert("automationLogs", {
      loanId: args.loanId,
      idempotencyKey: args.idempotencyKey,
      workflow: args.workflow,
      event: args.event,
      status: args.status,
      summary: args.summary,
      createdAt: now,
    });

    if (args.workflow === "overdue_reminder") {
      await ctx.db.patch(args.loanId, {
        lastReminderSentAt: now,
        lastReminderStatus: args.status,
      });
    }

    return { deduplicated: false, logId };
  },
});

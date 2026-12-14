import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUserOrNull, requireAdminUser } from "./lib/auth";
import { assertAdmin } from "./lib/security";

/**
 * Syncs the authenticated Clerk user into Convex.
 * Role is derived from the verified Clerk JWT custom claim (`role === "admin"`)
 * and defaults to "user" — never accepted from client arguments.
 */
export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Authentication required.");
    }

    const claims = identity as Record<string, unknown>;
    const claimRole = claims.role === "admin" ? "admin" : "user";
    const displayName =
      identity.name ?? identity.nickname ?? identity.email?.split("@")[0] ?? "Neighbor";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const nextRole = existing.role === "admin" ? "admin" : claimRole;
      if (existing.displayName !== displayName || existing.role !== nextRole) {
        await ctx.db.patch(existing._id, { displayName, role: nextRole });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName,
      role: claimRole,
      trustedLender: false,
      createdAt: Date.now(),
    });
  },
});

export const getMe = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUserOrNull(ctx);
  },
});

/**
 * Admin-only: mark or unmark a lender as "Trusted Lender".
 */
export const setTrustedLender = mutation({
  args: {
    targetUserId: v.id("users"),
    trusted: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminUser(ctx);
    assertAdmin({ id: admin._id, role: admin.role });

    const target = await ctx.db.get(args.targetUserId);
    if (!target) {
      throw new Error("User not found.");
    }

    await ctx.db.patch(args.targetUserId, { trustedLender: args.trusted });
    return { userId: args.targetUserId, trustedLender: args.trusted };
  },
});

/**
 * Admin-only: list all users for moderation / Trusted Lender management.
 */
export const listUsersForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdminUser(ctx);
    assertAdmin({ id: admin._id, role: admin.role });

    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      role: u.role,
      trustedLender: u.trustedLender,
      createdAt: u.createdAt,
    }));
  },
});

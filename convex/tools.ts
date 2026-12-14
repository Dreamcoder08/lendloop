import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { toolCategoryValidator, toolConditionValidator } from "./schema";
import { requireCurrentUser } from "./lib/auth";
import {
  assertCanDeleteTool,
  assertCanEditTool,
  toPublicTool,
  ValidationError,
} from "./lib/security";

/**
 * Public read-only query: returns ONLY available tools' name and category.
 * Owner identity, descriptions, and internal metadata are never exposed to unauthenticated visitors.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_available", (q) => q.eq("available", true))
      .collect();

    return tools.map((t) =>
      toPublicTool({
        id: t._id,
        ownerId: t.ownerId,
        name: t.name,
        category: t.category,
        condition: t.condition,
        shortDescription: t.shortDescription,
        available: t.available,
      })
    );
  },
});

/**
 * Authenticated browse query: all tools with availability status, filterable by category.
 */
export const listAllForUsers = query({
  args: {
    category: v.optional(toolCategoryValidator),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireCurrentUser(ctx);

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();

    const results = await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get(tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          shortDescription: tool.shortDescription,
          available: tool.available,
          ownerId: tool.ownerId,
          ownerName: owner?.displayName ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
          isOwner: tool.ownerId === currentUser._id,
          createdAt: tool.createdAt,
        };
      })
    );

    return results.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Authenticated query: only listings owned by the signed-in user.
 */
export const listMyListings = query({
  args: {},
  handler: async (ctx) => {
    const currentUser = await requireCurrentUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", currentUser._id))
      .collect();

    return tools.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const createTool = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    shortDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireCurrentUser(ctx);

    const name = args.name.trim();
    const shortDescription = args.shortDescription.trim();
    if (name.length < 2 || name.length > 80) {
      throw new ValidationError("Tool name must be between 2 and 80 characters.");
    }
    if (shortDescription.length < 4 || shortDescription.length > 280) {
      throw new ValidationError(
        "Short description must be between 4 and 280 characters."
      );
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: currentUser._id,
      name,
      category: args.category,
      condition: args.condition,
      shortDescription,
      available: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateTool = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    shortDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ValidationError("Tool not found.");
    }

    assertCanEditTool(
      { id: currentUser._id, role: currentUser.role },
      tool.ownerId
    );

    const name = args.name.trim();
    const shortDescription = args.shortDescription.trim();
    if (name.length < 2 || name.length > 80) {
      throw new ValidationError("Tool name must be between 2 and 80 characters.");
    }
    if (shortDescription.length < 4 || shortDescription.length > 280) {
      throw new ValidationError(
        "Short description must be between 4 and 280 characters."
      );
    }

    await ctx.db.patch(args.toolId, {
      name,
      category: args.category,
      condition: args.condition,
      shortDescription,
      updatedAt: Date.now(),
    });
    return args.toolId;
  },
});

/**
 * RBAC: Owner can delete their own listing; admin can remove any listing.
 */
export const deleteTool = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireCurrentUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ValidationError("Tool not found.");
    }

    assertCanDeleteTool(
      { id: currentUser._id, role: currentUser.role },
      tool.ownerId
    );

    const activeLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();

    const hasApprovedLoan = activeLoans.some((l) => l.status === "approved");
    if (hasApprovedLoan && currentUser.role !== "admin") {
      throw new ValidationError(
        "Cannot delete a tool while it has an active approved loan."
      );
    }

    await ctx.db.delete(args.toolId);
    return { deleted: args.toolId };
  },
});

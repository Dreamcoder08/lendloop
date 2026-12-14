import { makeFunctionReference } from "convex/server";
import type { ToolCategory, ToolCondition } from "./constants";

export interface PublicTool {
  id: string;
  name: string;
  category: ToolCategory;
}

export interface ToolItem {
  _id: string;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  shortDescription: string;
  available: boolean;
  ownerId: string;
  ownerName: string;
  ownerTrusted: boolean;
  isOwner: boolean;
  createdAt: number;
}

export interface MyToolItem {
  _id: string;
  ownerId: string;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  shortDescription: string;
  available: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AutomationActivity {
  _id: string;
  workflow: "request_notification" | "overdue_reminder";
  event: string;
  status: "sent" | "failed" | "mocked";
  summary: string;
  createdAt: number;
}

export interface LoanItem {
  _id: string;
  toolId: string;
  toolName: string;
  toolCategory: ToolCategory;
  lenderId: string;
  lenderName: string;
  lenderTrusted: boolean;
  borrowerId: string;
  borrowerName: string;
  startDate: string;
  endDate: string;
  status: "requested" | "approved" | "declined" | "returned";
  createdAt: number;
  updatedAt: number;
  returnedAt?: number;
  lastReminderSentAt?: number;
  lastReminderStatus?: string;
  recentActivity: AutomationActivity[];
}

export interface UserProfile {
  _id: string;
  clerkId?: string;
  displayName: string;
  role: "user" | "admin";
  trustedLender: boolean;
  createdAt: number;
}

export const convexApi = {
  users: {
    syncCurrentUser: makeFunctionReference<"mutation", Record<string, never>, string>(
      "users:syncCurrentUser"
    ),
    getMe: makeFunctionReference<"query", Record<string, never>, UserProfile | null>(
      "users:getMe"
    ),
    setTrustedLender: makeFunctionReference<
      "mutation",
      { targetUserId: string; trusted: boolean },
      { userId: string; trustedLender: boolean }
    >("users:setTrustedLender"),
    listUsersForAdmin: makeFunctionReference<
      "query",
      Record<string, never>,
      UserProfile[]
    >("users:listUsersForAdmin"),
  },
  tools: {
    listPublicAvailable: makeFunctionReference<
      "query",
      Record<string, never>,
      PublicTool[]
    >("tools:listPublicAvailable"),
    listAllForUsers: makeFunctionReference<
      "query",
      { category?: ToolCategory },
      ToolItem[]
    >("tools:listAllForUsers"),
    listMyListings: makeFunctionReference<
      "query",
      Record<string, never>,
      MyToolItem[]
    >("tools:listMyListings"),
    createTool: makeFunctionReference<
      "mutation",
      {
        name: string;
        category: ToolCategory;
        condition: ToolCondition;
        shortDescription: string;
      },
      string
    >("tools:createTool"),
    updateTool: makeFunctionReference<
      "mutation",
      {
        toolId: string;
        name: string;
        category: ToolCategory;
        condition: ToolCondition;
        shortDescription: string;
      },
      string
    >("tools:updateTool"),
    deleteTool: makeFunctionReference<
      "mutation",
      { toolId: string },
      { deleted: string }
    >("tools:deleteTool"),
  },
  loans: {
    requestBorrow: makeFunctionReference<
      "mutation",
      { toolId: string; startDate: string; endDate: string },
      string
    >("loans:requestBorrow"),
    respondToRequest: makeFunctionReference<
      "mutation",
      { loanId: string; decision: "approved" | "declined" },
      { loanId: string; status: "approved" | "declined" }
    >("loans:respondToRequest"),
    markReturned: makeFunctionReference<
      "mutation",
      { loanId: string },
      { loanId: string; status: "returned" }
    >("loans:markReturned"),
    listMyRequests: makeFunctionReference<
      "query",
      Record<string, never>,
      LoanItem[]
    >("loans:listMyRequests"),
    listIncomingRequests: makeFunctionReference<
      "query",
      Record<string, never>,
      LoanItem[]
    >("loans:listIncomingRequests"),
    listAllLoansForAdmin: makeFunctionReference<
      "query",
      Record<string, never>,
      LoanItem[]
    >("loans:listAllLoansForAdmin"),
  },
} as const;

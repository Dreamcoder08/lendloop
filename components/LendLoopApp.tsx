"use client";

import { useEffect, useState } from "react";
import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  BadgeCheck,
  Bell,
  Calendar,
  Check,
  Pencil,
  Plus,
  Shield,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
  categoryLabel,
  conditionLabel,
  formatRelativeTime,
} from "@/lib/constants";
import {
  type LoanItem,
  type MyToolItem,
  convexApi,
} from "@/lib/convexApi";

type TabKey = "browse" | "my-listings" | "my-requests" | "incoming" | "admin";

export function LendLoopApp() {
  const { isSignedIn, isLoaded } = useAuth();

  if (!isLoaded) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16 text-sm text-stone-500">
        Loading LendLoop...
      </div>
    );
  }

  return isSignedIn ? <AuthenticatedBoard /> : <PublicLanding />;
}

function PublicLanding() {
  const publicTools = useQuery(convexApi.tools.listPublicAvailable, {});

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-teal-700" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">
              LendLoop
            </h1>
          </div>
          <p className="mt-1 text-sm text-stone-600">
            Borrow what you need. Lend what you don&apos;t.
          </p>
        </div>

        <SignInButton mode="modal">
          <button
            type="button"
            className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-teal-800"
          >
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </header>

      <section className="mt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-stone-900">
            Available tools in the neighborhood
          </h2>
          <span className="text-xs text-stone-500">
            Read-only preview · Owner details hidden until sign-in
          </span>
        </div>

        {publicTools === undefined ? (
          <p className="mt-6 text-sm text-stone-500">Loading available tools...</p>
        ) : publicTools.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            No tools listed yet. Sign in to share the first tool in your neighborhood.
          </div>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {publicTools.map((tool) => (
              <li
                key={tool.id}
                className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-4 py-3.5"
              >
                <span className="font-medium text-stone-900">{tool.name}</span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                  {categoryLabel(tool.category)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AuthenticatedBoard() {
  const syncUser = useMutation(convexApi.users.syncCurrentUser);
  const me = useQuery(convexApi.users.getMe, {});

  const [activeTab, setActiveTab] = useState<TabKey>("browse");
  const [categoryFilter, setCategoryFilter] = useState<ToolCategory | "all">("all");
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    void syncUser({}).catch(() => {});
  }, [syncUser]);

  const notify = (kind: "ok" | "err", text: string) => {
    setBanner({ kind, text });
  };

  const isAdmin = me?.role === "admin";

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-teal-700" />
            <h1 className="text-xl font-bold tracking-tight text-stone-900">
              LendLoop
            </h1>
            {isAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                <Shield className="h-3 w-3" /> Admin
              </span>
            )}
            {me?.trustedLender && (
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">
                <BadgeCheck className="h-3 w-3" /> Trusted Lender
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500">
            Borrow what you need. Lend what you don&apos;t.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {me && (
            <span className="text-sm text-stone-600">{me.displayName}</span>
          )}
          <UserButton />
        </div>
      </header>

      <nav className="mt-5 flex flex-wrap gap-2">
        {(
          [
            ["browse", "All Tools"],
            ["my-listings", "My Listings"],
            ["my-requests", "My Requests"],
            ["incoming", "Incoming Requests"],
            ...(isAdmin ? ([["admin", "Admin"]] as const) : []),
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === key
                ? "bg-stone-900 text-white"
                : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {banner && (
        <div
          className={`mt-4 flex items-center justify-between rounded-lg px-4 py-2.5 text-sm ${
            banner.kind === "ok"
              ? "bg-teal-50 text-teal-900 ring-1 ring-teal-200"
              : "bg-red-50 text-red-900 ring-1 ring-red-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
            className="ml-4 text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="mt-6">
        {!me ? (
          <p className="text-sm text-stone-500">Syncing your account...</p>
        ) : activeTab === "browse" ? (
          <BrowseToolsTab
            categoryFilter={categoryFilter}
            onCategoryChange={setCategoryFilter}
            isAdmin={isAdmin}
            onNotify={notify}
          />
        ) : activeTab === "my-listings" ? (
          <MyListingsTab onNotify={notify} />
        ) : activeTab === "my-requests" ? (
          <MyRequestsTab onNotify={notify} />
        ) : activeTab === "incoming" ? (
          <IncomingRequestsTab onNotify={notify} />
        ) : (
          <AdminTab onNotify={notify} />
        )}
      </main>
    </div>
  );
}

function BrowseToolsTab({
  categoryFilter,
  onCategoryChange,
  isAdmin,
  onNotify,
}: {
  categoryFilter: ToolCategory | "all";
  onCategoryChange: (c: ToolCategory | "all") => void;
  isAdmin: boolean;
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const tools = useQuery(
    convexApi.tools.listAllForUsers,
    categoryFilter === "all" ? {} : { category: categoryFilter }
  );
  const requestBorrow = useMutation(convexApi.loans.requestBorrow);
  const deleteTool = useMutation(convexApi.tools.deleteTool);

  const [borrowingId, setBorrowingId] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const handleRequest = async (toolId: string) => {
    try {
      await requestBorrow({ toolId, startDate, endDate });
      setBorrowingId(null);
      onNotify("ok", "Borrow request submitted and notification queued.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Request failed.");
    }
  };

  const handleAdminDelete = async (toolId: string) => {
    try {
      await deleteTool({ toolId });
      onNotify("ok", "Listing removed by admin.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Delete failed.");
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onCategoryChange("all")}
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            categoryFilter === "all"
              ? "bg-teal-700 text-white"
              : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
          }`}
        >
          All Categories
        </button>
        {TOOL_CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => onCategoryChange(c.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              categoryFilter === c.value
                ? "bg-teal-700 text-white"
                : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <p className="mt-6 text-sm text-stone-500">Loading tools...</p>
      ) : tools.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
          No tools found for this category.
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {tools.map((tool) => (
            <div
              key={tool._id}
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-stone-900">{tool.name}</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      tool.available
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {tool.available ? "Available" : "Lent out"}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span>{categoryLabel(tool.category)}</span>
                  <span>·</span>
                  <span>Condition: {conditionLabel(tool.condition)}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    {tool.ownerName}
                    {tool.ownerTrusted && (
                      <BadgeCheck
                        className="h-3.5 w-3.5 text-teal-700"
                        aria-label="Trusted Lender"
                      />
                    )}
                  </span>
                </div>

                <p className="mt-2.5 text-sm text-stone-700">
                  {tool.shortDescription}
                </p>
              </div>

              <div className="mt-4 border-t border-stone-100 pt-3">
                {borrowingId === tool._id ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-stone-600">
                        Start date
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="text-xs text-stone-600">
                        Return date
                        <input
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1 text-xs"
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRequest(tool._id)}
                        className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        Send request
                      </button>
                      <button
                        type="button"
                        onClick={() => setBorrowingId(null)}
                        className="rounded-md bg-stone-100 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-200"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    {!tool.isOwner && tool.available ? (
                      <button
                        type="button"
                        onClick={() => setBorrowingId(tool._id)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        <Calendar className="h-3.5 w-3.5" /> Request to borrow
                      </button>
                    ) : (
                      <span className="text-xs text-stone-400">
                        {tool.isOwner ? "Your listing" : "Currently unavailable"}
                      </span>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleAdminDelete(tool._id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MyListingsTab({
  onNotify,
}: {
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const listings = useQuery(convexApi.tools.listMyListings, {});
  const createTool = useMutation(convexApi.tools.createTool);
  const updateTool = useMutation(convexApi.tools.updateTool);
  const deleteTool = useMutation(convexApi.tools.deleteTool);

  const [editing, setEditing] = useState<MyToolItem | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ToolCategory>("power_tools");
  const [condition, setCondition] = useState<ToolCondition>("good");
  const [shortDescription, setShortDescription] = useState("");

  const resetForm = () => {
    setEditing(null);
    setName("");
    setCategory("power_tools");
    setCondition("good");
    setShortDescription("");
  };

  const startEdit = (tool: MyToolItem) => {
    setEditing(tool);
    setName(tool.name);
    setCategory(tool.category);
    setCondition(tool.condition);
    setShortDescription(tool.shortDescription);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await updateTool({
          toolId: editing._id,
          name,
          category,
          condition,
          shortDescription,
        });
        onNotify("ok", "Tool listing updated.");
      } else {
        await createTool({ name, category, condition, shortDescription });
        onNotify("ok", "Tool listed for your neighbors.");
      }
      resetForm();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not save tool.");
    }
  };

  const handleDelete = async (toolId: string) => {
    try {
      await deleteTool({ toolId });
      onNotify("ok", "Tool deleted.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not delete tool.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-stone-200 bg-white p-5 lg:col-span-1"
      >
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-stone-900">
          <Plus className="h-4 w-4 text-teal-700" />
          {editing ? "Edit listing" : "List a tool"}
        </h2>

        <div className="mt-4 space-y-3">
          <label className="block text-xs font-medium text-stone-700">
            Name
            <input
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Cordless Hammer Drill"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            />
          </label>

          <label className="block text-xs font-medium text-stone-700">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ToolCategory)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            >
              {TOOL_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-stone-700">
            Condition
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as ToolCondition)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            >
              {TOOL_CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-stone-700">
            Short description
            <textarea
              required
              rows={3}
              minLength={4}
              maxLength={280}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Includes charger and 2 batteries."
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            />
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              {editing ? "Save changes" : "Publish tool"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-md bg-stone-100 px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-200"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="space-y-3 lg:col-span-2">
        <h2 className="text-sm font-semibold text-stone-900">Your listed tools</h2>
        {listings === undefined ? (
          <p className="text-sm text-stone-500">Loading your listings...</p>
        ) : listings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            You haven&apos;t listed any tools yet.
          </div>
        ) : (
          listings.map((tool) => (
            <div
              key={tool._id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-stone-900">{tool.name}</span>
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                    {categoryLabel(tool.category)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      tool.available
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {tool.available ? "Available" : "Lent out"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-stone-600">{tool.shortDescription}</p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => startEdit(tool)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tool._id)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-red-700 ring-1 ring-red-200 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function LoanCard({
  loan,
  roleView,
  onApprove,
  onDecline,
  onReturn,
}: {
  loan: LoanItem;
  roleView: "borrower" | "lender" | "admin";
  onApprove?: (id: string) => void;
  onDecline?: (id: string) => void;
  onReturn?: (id: string) => void;
}) {
  const statusStyles: Record<LoanItem["status"], string> = {
    requested: "bg-amber-50 text-amber-800",
    approved: "bg-teal-50 text-teal-800",
    declined: "bg-red-50 text-red-800",
    returned: "bg-stone-100 text-stone-700",
  };

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-medium text-stone-900">{loan.toolName}</h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${statusStyles[loan.status]}`}
            >
              {loan.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            {loan.startDate} → {loan.endDate} ·{" "}
            {roleView === "borrower"
              ? `Lender: ${loan.lenderName}`
              : roleView === "lender"
                ? `Borrower: ${loan.borrowerName}`
                : `${loan.borrowerName} borrowing from ${loan.lenderName}`}
          </p>
        </div>

        <div className="flex gap-2">
          {roleView === "lender" && loan.status === "requested" && (
            <>
              <button
                type="button"
                onClick={() => onApprove?.(loan._id)}
                className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
              >
                <Check className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                type="button"
                onClick={() => onDecline?.(loan._id)}
                className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-200"
              >
                <X className="h-3.5 w-3.5" /> Decline
              </button>
            </>
          )}
          {(roleView === "lender" || roleView === "borrower") &&
            loan.status === "approved" && (
              <button
                type="button"
                onClick={() => onReturn?.(loan._id)}
                className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
              >
                Mark returned
              </button>
            )}
        </div>
      </div>

      {loan.recentActivity.length > 0 && (
        <div className="mt-3 border-t border-stone-100 pt-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-stone-400">
            <Bell className="h-3 w-3" /> Recent automation activity
          </p>
          <ul className="mt-1 space-y-1">
            {loan.recentActivity.map((act) => (
              <li
                key={act._id}
                className="flex items-center justify-between text-xs text-stone-600"
              >
                <span>{act.summary}</span>
                <span className="ml-3 shrink-0 text-[11px] text-stone-400">
                  {formatRelativeTime(act.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function MyRequestsTab({
  onNotify,
}: {
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const requests = useQuery(convexApi.loans.listMyRequests, {});
  const markReturned = useMutation(convexApi.loans.markReturned);

  const handleReturn = async (loanId: string) => {
    try {
      await markReturned({ loanId });
      onNotify("ok", "Loan marked as returned.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Action failed.");
    }
  };

  if (requests === undefined) {
    return <p className="text-sm text-stone-500">Loading your requests...</p>;
  }
  if (requests.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
        You haven&apos;t requested any tools yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((loan) => (
        <LoanCard
          key={loan._id}
          loan={loan}
          roleView="borrower"
          onReturn={handleReturn}
        />
      ))}
    </div>
  );
}

function IncomingRequestsTab({
  onNotify,
}: {
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const incoming = useQuery(convexApi.loans.listIncomingRequests, {});
  const respond = useMutation(convexApi.loans.respondToRequest);
  const markReturned = useMutation(convexApi.loans.markReturned);

  const handleDecision = async (
    loanId: string,
    decision: "approved" | "declined"
  ) => {
    try {
      await respond({ loanId, decision });
      onNotify("ok", `Request ${decision}.`);
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Action failed.");
    }
  };

  const handleReturn = async (loanId: string) => {
    try {
      await markReturned({ loanId });
      onNotify("ok", "Tool marked as returned and available again.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Action failed.");
    }
  };

  if (incoming === undefined) {
    return <p className="text-sm text-stone-500">Loading incoming requests...</p>;
  }
  if (incoming.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
        No incoming borrow requests yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {incoming.map((loan) => (
        <LoanCard
          key={loan._id}
          loan={loan}
          roleView="lender"
          onApprove={(id) => handleDecision(id, "approved")}
          onDecline={(id) => handleDecision(id, "declined")}
          onReturn={handleReturn}
        />
      ))}
    </div>
  );
}

function AdminTab({
  onNotify,
}: {
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const allLoans = useQuery(convexApi.loans.listAllLoansForAdmin, {});
  const users = useQuery(convexApi.users.listUsersForAdmin, {});
  const setTrustedLender = useMutation(convexApi.users.setTrustedLender);

  const toggleTrusted = async (targetUserId: string, nextValue: boolean) => {
    try {
      await setTrustedLender({ targetUserId, trusted: nextValue });
      onNotify("ok", nextValue ? "Marked as Trusted Lender." : "Removed Trusted Lender badge.");
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Update failed.");
    }
  };

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-sm font-semibold text-stone-900">
          Lenders &amp; Trusted Lender status
        </h2>
        {users === undefined ? (
          <p className="mt-3 text-sm text-stone-500">Loading users...</p>
        ) : (
          <div className="mt-3 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {users.map((u) => (
              <div
                key={u._id}
                className="flex items-center justify-between px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-stone-900">
                    {u.displayName}
                  </span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
                    {u.role}
                  </span>
                  {u.trustedLender && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">
                      <BadgeCheck className="h-3 w-3" /> Trusted Lender
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleTrusted(u._id, !u.trustedLender)}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                >
                  {u.trustedLender ? "Revoke Trusted" : "Mark Trusted Lender"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-stone-900">
          All neighborhood loans
        </h2>
        {allLoans === undefined ? (
          <p className="mt-3 text-sm text-stone-500">Loading all loans...</p>
        ) : allLoans.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">No loans recorded yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {allLoans.map((loan) => (
              <LoanCard key={loan._id} loan={loan} roleView="admin" />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

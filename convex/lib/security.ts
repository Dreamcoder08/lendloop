export type UserRole = "user" | "admin";

export type LoanStatus = "requested" | "approved" | "declined" | "returned";

export interface Actor {
  id: string;
  role: UserRole;
}

export interface ToolRecord {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  condition: string;
  shortDescription: string;
  available: boolean;
}

export interface LoanRecord {
  id: string;
  toolId: string;
  lenderId: string;
  borrowerId: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/**
 * Data minimization: public visitors only see tool name and category (no owner details).
 */
export function toPublicTool(tool: ToolRecord): {
  id: string;
  name: string;
  category: string;
} {
  return {
    id: tool.id,
    name: tool.name,
    category: tool.category,
  };
}

/**
 * RBAC: Only the owner may edit a listing.
 */
export function assertCanEditTool(actor: Actor, ownerId: string): void {
  if (actor.id !== ownerId) {
    throw new AuthorizationError("Only the tool owner can edit this listing.");
  }
}

/**
 * RBAC: Owner may delete their own listing; admin may remove any listing.
 */
export function assertCanDeleteTool(actor: Actor, ownerId: string): void {
  if (actor.role === "admin") return;
  if (actor.id !== ownerId) {
    throw new AuthorizationError(
      "Only the tool owner or an admin can delete this listing."
    );
  }
}

/**
 * RBAC: Only admins may perform admin-only actions (view all loans, mark Trusted Lender).
 */
export function assertAdmin(actor: Actor): void {
  if (actor.role !== "admin") {
    throw new AuthorizationError("Admin privileges are required for this action.");
  }
}

/**
 * RBAC + business rule: A user cannot borrow their own tool, and the tool must be available.
 */
export function assertCanBorrowTool(
  actor: Actor,
  tool: Pick<ToolRecord, "ownerId" | "available">
): void {
  if (actor.id === tool.ownerId) {
    throw new ValidationError("You cannot request to borrow your own tool.");
  }
  if (!tool.available) {
    throw new ValidationError("This tool is currently unavailable.");
  }
}

/**
 * RBAC + state rule: Only the tool's lender may approve or decline a pending borrow request.
 */
export function assertCanRespondToLoan(actor: Actor, loan: LoanRecord): void {
  if (actor.id !== loan.lenderId) {
    throw new AuthorizationError(
      "Only the tool owner can approve or decline this request."
    );
  }
  if (loan.status !== "requested") {
    throw new ValidationError(
      `Cannot respond to a loan with status '${loan.status}'.`
    );
  }
}

/**
 * RBAC + state rule: Only the lender or borrower of an approved loan may mark it returned.
 */
export function assertCanMarkReturned(actor: Actor, loan: LoanRecord): void {
  const isParticipant =
    actor.id === loan.lenderId || actor.id === loan.borrowerId;
  if (!isParticipant) {
    throw new AuthorizationError(
      "Only the lender or borrower can mark this loan as returned."
    );
  }
  if (loan.status !== "approved") {
    throw new ValidationError(
      `Only approved loans can be marked returned (current status: '${loan.status}').`
    );
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates YYYY-MM-DD date range for a borrow request.
 */
export function validateLoanDateRange(startDate: string, endDate: string): void {
  if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate)) {
    throw new ValidationError("Dates must be formatted as YYYY-MM-DD.");
  }
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    throw new ValidationError("Invalid calendar date.");
  }
  if (end < start) {
    throw new ValidationError("Return date must be on or after start date.");
  }
}

/**
 * Returns true if an approved loan's endDate is strictly before todayIso (YYYY-MM-DD).
 */
export function isLoanOverdue(
  loan: Pick<LoanRecord, "status" | "endDate">,
  todayIso: string
): boolean {
  return loan.status === "approved" && loan.endDate < todayIso;
}

/**
 * Deterministic idempotency keys so webhook retries never duplicate logs or reminders.
 */
export function buildNotificationIdempotencyKey(
  loanId: string,
  event: string,
  updatedAt: number
): string {
  return `notify:${loanId}:${event}:${updatedAt}`;
}

export function buildReminderIdempotencyKey(
  loanId: string,
  dateIso: string
): string {
  return `overdue:${loanId}:${dateIso}`;
}

/**
 * Data-minimized payload sent to n8n: opaque IDs, tool name, status, and date range only.
 * Never includes emails, addresses, phone numbers, or secrets.
 */
export function toMinimalWebhookPayload(input: {
  event: string;
  loanId: string;
  toolName: string;
  status: LoanStatus;
  startDate: string;
  endDate: string;
  recipientUserId: string;
  idempotencyKey: string;
}) {
  return {
    event: input.event,
    loanId: input.loanId,
    toolName: input.toolName,
    status: input.status,
    startDate: input.startDate,
    endDate: input.endDate,
    recipientUserId: input.recipientUserId,
    idempotencyKey: input.idempotencyKey,
  };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Signs `<timestamp>.<rawBody>` with HMAC-SHA256 using Web Crypto.
 * Compatible with both Convex V8 runtime and Node.js 20+.
 */
export async function signWebhookPayload(
  secret: string,
  timestamp: string,
  rawBody: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${rawBody}`)
  );
  return `sha256=${toHex(new Uint8Array(sig))}`;
}

/**
 * Verifies HMAC-SHA256 signature and enforces a 5-minute replay window.
 */
export async function verifyWebhookSignature(params: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}): Promise<boolean> {
  const {
    secret,
    timestamp,
    signature,
    rawBody,
    nowMs = Date.now(),
    maxSkewSeconds = 300,
  } = params;

  if (!secret || !timestamp || !signature) return false;
  const tsSeconds = Number(timestamp);
  if (!Number.isFinite(tsSeconds)) return false;

  const skew = Math.abs(Math.floor(nowMs / 1000) - tsSeconds);
  if (skew > maxSkewSeconds) return false;

  const expected = await signWebhookPayload(secret, timestamp, rawBody);
  return timingSafeEqualHex(expected, signature);
}

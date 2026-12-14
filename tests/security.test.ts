import { describe, expect, it } from "vitest";
import {
  AuthorizationError,
  ValidationError,
  assertAdmin,
  assertCanBorrowTool,
  assertCanDeleteTool,
  assertCanEditTool,
  assertCanMarkReturned,
  assertCanRespondToLoan,
  buildNotificationIdempotencyKey,
  buildReminderIdempotencyKey,
  isLoanOverdue,
  signWebhookPayload,
  toMinimalWebhookPayload,
  toPublicTool,
  validateLoanDateRange,
  verifyWebhookSignature,
} from "../convex/lib/security";

describe("Data minimization", () => {
  it("strips owner identity and metadata from public tool listings", () => {
    const publicTool = toPublicTool({
      id: "tool_1",
      ownerId: "user_secret_owner",
      name: "Pressure Washer",
      category: "garden",
      condition: "good",
      shortDescription: "2000 PSI electric washer",
      available: true,
    });

    expect(publicTool).toEqual({
      id: "tool_1",
      name: "Pressure Washer",
      category: "garden",
    });
    expect("ownerId" in publicTool).toBe(false);
    expect("shortDescription" in publicTool).toBe(false);
  });

  it("produces minimal webhook payloads without PII", () => {
    const payload = toMinimalWebhookPayload({
      event: "loan.requested",
      loanId: "loan_1",
      toolName: "Drill",
      status: "requested",
      startDate: "2026-12-15",
      endDate: "2026-12-18",
      recipientUserId: "user_lender",
      idempotencyKey: "notify:loan_1:loan.requested:1234",
    });

    expect(Object.keys(payload).sort()).toEqual([
      "endDate",
      "event",
      "idempotencyKey",
      "loanId",
      "recipientUserId",
      "startDate",
      "status",
      "toolName",
    ]);
  });
});

describe("Server-side RBAC guards", () => {
  const owner = { id: "u_owner", role: "user" as const };
  const borrower = { id: "u_borrower", role: "user" as const };
  const outsider = { id: "u_outsider", role: "user" as const };
  const admin = { id: "u_admin", role: "admin" as const };

  const requestedLoan = {
    id: "loan_1",
    toolId: "tool_1",
    lenderId: owner.id,
    borrowerId: borrower.id,
    startDate: "2026-12-15",
    endDate: "2026-12-18",
    status: "requested" as const,
  };

  it("allows only owner to edit a listing", () => {
    expect(() => assertCanEditTool(owner, owner.id)).not.toThrow();
    expect(() => assertCanEditTool(outsider, owner.id)).toThrow(AuthorizationError);
    expect(() => assertCanEditTool(admin, owner.id)).toThrow(AuthorizationError);
  });

  it("allows owner or admin to delete a listing, blocks other users", () => {
    expect(() => assertCanDeleteTool(owner, owner.id)).not.toThrow();
    expect(() => assertCanDeleteTool(admin, owner.id)).not.toThrow();
    expect(() => assertCanDeleteTool(outsider, owner.id)).toThrow(
      AuthorizationError
    );
  });

  it("restricts admin-only actions to admins", () => {
    expect(() => assertAdmin(admin)).not.toThrow();
    expect(() => assertAdmin(owner)).toThrow(AuthorizationError);
  });

  it("prevents borrowing own tool or unavailable tool", () => {
    expect(() =>
      assertCanBorrowTool(borrower, { ownerId: owner.id, available: true })
    ).not.toThrow();
    expect(() =>
      assertCanBorrowTool(owner, { ownerId: owner.id, available: true })
    ).toThrow(ValidationError);
    expect(() =>
      assertCanBorrowTool(borrower, { ownerId: owner.id, available: false })
    ).toThrow(ValidationError);
  });

  it("allows only lender to approve/decline pending requests", () => {
    expect(() => assertCanRespondToLoan(owner, requestedLoan)).not.toThrow();
    expect(() => assertCanRespondToLoan(borrower, requestedLoan)).toThrow(
      AuthorizationError
    );
    expect(() => assertCanRespondToLoan(outsider, requestedLoan)).toThrow(
      AuthorizationError
    );
    expect(() =>
      assertCanRespondToLoan(owner, { ...requestedLoan, status: "approved" })
    ).toThrow(ValidationError);
  });

  it("allows only lender or borrower to mark approved loans returned", () => {
    const approvedLoan = { ...requestedLoan, status: "approved" as const };
    expect(() => assertCanMarkReturned(owner, approvedLoan)).not.toThrow();
    expect(() => assertCanMarkReturned(borrower, approvedLoan)).not.toThrow();
    expect(() => assertCanMarkReturned(outsider, approvedLoan)).toThrow(
      AuthorizationError
    );
    expect(() => assertCanMarkReturned(owner, requestedLoan)).toThrow(
      ValidationError
    );
  });
});

describe("Date validation, overdue detection & idempotency keys", () => {
  it("validates YYYY-MM-DD loan date ranges", () => {
    expect(() => validateLoanDateRange("2026-12-15", "2026-12-20")).not.toThrow();
    expect(() => validateLoanDateRange("2026-12-15", "2026-12-15")).not.toThrow();
    expect(() => validateLoanDateRange("2026-12-20", "2026-12-15")).toThrow(
      ValidationError
    );
    expect(() => validateLoanDateRange("12/15/2026", "2026-12-20")).toThrow(
      ValidationError
    );
  });

  it("detects overdue loans only when approved and past endDate", () => {
    expect(
      isLoanOverdue({ status: "approved", endDate: "2026-12-10" }, "2026-12-14")
    ).toBe(true);
    expect(
      isLoanOverdue({ status: "approved", endDate: "2026-12-14" }, "2026-12-14")
    ).toBe(false);
    expect(
      isLoanOverdue({ status: "returned", endDate: "2026-12-10" }, "2026-12-14")
    ).toBe(false);
  });

  it("produces deterministic idempotency keys", () => {
    expect(buildReminderIdempotencyKey("loan_42", "2026-12-14")).toBe(
      "overdue:loan_42:2026-12-14"
    );
    expect(
      buildNotificationIdempotencyKey("loan_42", "loan.approved", 1734200000)
    ).toBe("notify:loan_42:loan.approved:1734200000");
  });
});

describe("Bidirectional HMAC-SHA256 webhook signing", () => {
  const secret = "test-shared-hmac-secret-32-bytes-minimum";
  const body = JSON.stringify({ loanId: "loan_1", status: "sent" });

  it("verifies a valid signature within the replay window", async () => {
    const nowMs = 1_765_700_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));
    const signature = await signWebhookPayload(secret, timestamp, body);

    const valid = await verifyWebhookSignature({
      secret,
      timestamp,
      signature,
      rawBody: body,
      nowMs,
    });
    expect(valid).toBe(true);
  });

  it("rejects tampered payloads, wrong secrets, and expired timestamps", async () => {
    const nowMs = 1_765_700_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));
    const signature = await signWebhookPayload(secret, timestamp, body);

    expect(
      await verifyWebhookSignature({
        secret,
        timestamp,
        signature,
        rawBody: body + " ",
        nowMs,
      })
    ).toBe(false);

    expect(
      await verifyWebhookSignature({
        secret: "wrong-secret",
        timestamp,
        signature,
        rawBody: body,
        nowMs,
      })
    ).toBe(false);

    expect(
      await verifyWebhookSignature({
        secret,
        timestamp: String(Math.floor(nowMs / 1000) - 600),
        signature,
        rawBody: body,
        nowMs,
      })
    ).toBe(false);
  });
});

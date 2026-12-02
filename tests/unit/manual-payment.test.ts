import { describe, expect, it } from "vitest";
import { normalizeReference, paymentCodeFor, paymentDetailsProblem, paymentDetailsSchema, proofKeyPrefix, submitSchema } from "@/lib/manual-payment";

describe("payment code", () => {
  it("is HW- plus the last six letters or digits of the enrolment id, upper case, and stable", () => {
    expect(paymentCodeFor("cmwpaw407001pf6m0itzyft4i")).toBe("HW-ZYFT4I");
    expect(paymentCodeFor("abc-123_def")).toBe("HW-123DEF");
    expect(paymentCodeFor("abc-123_def")).toBe(paymentCodeFor("abc-123_def"));
    expect(paymentCodeFor("ab")).toBe("HW-AB");
  });
});

describe("reference numbers", () => {
  it("are upper case with spaces and dashes removed, and only 6 to 30 letters and digits are accepted", () => {
    expect(normalizeReference(" 5012 345-678 901 ")).toBe("5012345678901");
    expect(normalizeReference("gc-ab12cd")).toBe("GCAB12CD");
    expect(normalizeReference("12345")).toBeNull();
    expect(normalizeReference("x".repeat(31))).toBeNull();
    expect(normalizeReference("abc#12345")).toBeNull();
    expect(normalizeReference("")).toBeNull();
    expect(normalizeReference(null)).toBeNull();
  });
});

describe("what a buyer must send", () => {
  it("needs a reference number, a screenshot, or both, and a reference must look like one", () => {
    expect(submitSchema.safeParse({}).success).toBe(false);
    expect(submitSchema.safeParse({ reference: "  ", proofKey: "" }).success).toBe(false);
    expect(submitSchema.safeParse({ reference: "5012345678901" }).success).toBe(true);
    expect(submitSchema.safeParse({ proofKey: "manual-payments/e1/2026-12-02/x.png" }).success).toBe(true);
    expect(submitSchema.safeParse({ reference: "5012345678901", proofKey: "manual-payments/e1/x.png" }).success).toBe(true);
    const bad = submitSchema.safeParse({ reference: "12" });
    expect(bad.success).toBe(false);
    // A bad reference is refused even when a screenshot came with it: the buyer is asked to fix it.
    expect(submitSchema.safeParse({ reference: "12", proofKey: "manual-payments/e1/x.png" }).success).toBe(false);
  });

  it("screenshots live under the enrolment's own folder", () => {
    expect(proofKeyPrefix("enr_1")).toBe("manual-payments/enr_1/");
  });
});

describe("payment details", () => {
  it("cannot be switched on with nothing to pay to", () => {
    expect(paymentDetailsProblem({ gcashNumber: "", qrKey: null, bankDetails: "" })).toMatch(/Add a GCash number/);
    expect(paymentDetailsProblem({ gcashNumber: "0917 000 0000", qrKey: null, bankDetails: "" })).toBeNull();
    expect(paymentDetailsProblem({ gcashNumber: "", qrKey: "payment-details/q.png", bankDetails: "" })).toBeNull();
    expect(paymentDetailsProblem({ gcashNumber: "", qrKey: null, bankDetails: "BDO 123" })).toBeNull();
  });

  it("trims text and treats a missing field as empty", () => {
    const d = paymentDetailsSchema.parse({ enabled: "true", gcashNumber: "  0917 000 0000 " });
    expect(d).toMatchObject({ enabled: true, gcashNumber: "0917 000 0000", gcashName: "", bankDetails: "", instructions: "" });
  });
});

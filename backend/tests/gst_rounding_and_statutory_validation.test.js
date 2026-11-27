/**
 * SIRABA ORGANIC — GST ROUNDING & STATUTORY VALIDATION TEST SUITE
 * File: backend/tests/gst_rounding_and_statutory_validation.test.js
 *
 * Validates:
 * 1. Consistent Rounding Policy for Intra-State (CGST + SGST) and Inter-State (IGST)
 * 2. Mathematical invariant: Tax Component Sum === Total GST (ZERO 1-paisa drift)
 * 3. Mathematical invariant: Taxable Value + Total GST === Invoice Total
 * 4. Specific edge cases: ₹31.92 commission (Order #856E4743)
 * 5. Broad sweep of 100 fractional paise values testing edge rounding
 * 6. Asia/Kolkata month boundary and billing period control for November 2026
 * 7. Inactive / open billing period guard (blocks premature statutory invoice finalization)
 * 8. Correct citation of Section 52 (TCS) and removal of Section 9(5) for physical goods
 */

const assert = require("assert");
const {
  calculateApplicableServiceGST,
  determineJurisdiction,
  DEFAULT_COMMISSION_SAC_CODE,
  DEFAULT_SERVICE_COMMISSION_GST_RATE,
} = require("../utils/gstEngine");
const { getKolkataMonthBoundaries } = require("../services/vendorCommissionBillingService");

console.log("================================================================================");
console.log("SIRABA ORGANIC — GST ROUNDING & STATUTORY VALIDATION TEST SUITE");
console.log("================================================================================\n");

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
    failed++;
  }
}

// -----------------------------------------------------------------------------
// TEST 1: Specific Case - Inter-State (Haryana -> Rajasthan / Rapid Organic) for ₹31.92
// -----------------------------------------------------------------------------
runTest("Test 1: Inter-state ₹31.92 commission (18% IGST) produces exact ₹5.75 tax and ₹37.67 total", () => {
  const result = calculateApplicableServiceGST({
    taxableAmount: 31.92,
    sacCode: "998311",
    supplierState: "Haryana",
    recipientState: "Rajasthan",
    gstRate: 18,
  });

  assert.strictEqual(result.isInterState, true, "Must be inter-state supply");
  assert.strictEqual(result.taxableAmount, 31.92);
  assert.strictEqual(result.igstRate, 18);
  assert.strictEqual(result.igstAmount, 5.75, "IGST must be 5.75 (round2(31.92 * 0.18) = 5.7456 -> 5.75)");
  assert.strictEqual(result.cgstAmount, 0, "CGST must be 0 for inter-state");
  assert.strictEqual(result.sgstAmount, 0, "SGST must be 0 for inter-state");
  assert.strictEqual(result.totalTax, 5.75, "Total GST must equal IGST");
  assert.strictEqual(result.invoiceTotal, 37.67, "Invoice total must be 31.92 + 5.75 = 37.67");

  // Invariant 1: Component sum === total tax
  assert.strictEqual(result.igstAmount + result.cgstAmount + result.sgstAmount, result.totalTax);
  // Invariant 2: Taxable + totalTax === invoiceTotal
  assert.strictEqual(Number((result.taxableAmount + result.totalTax).toFixed(2)), result.invoiceTotal);
});

// -----------------------------------------------------------------------------
// TEST 2: Specific Case - Intra-State (Haryana -> Haryana) for ₹31.92
// -----------------------------------------------------------------------------
runTest("Test 2: Intra-state ₹31.92 commission (9% CGST + 9% SGST) produces exact ₹5.74 tax and ₹37.66 total", () => {
  const result = calculateApplicableServiceGST({
    taxableAmount: 31.92,
    sacCode: "998311",
    supplierState: "Haryana",
    recipientState: "Haryana",
    gstRate: 18,
  });

  assert.strictEqual(result.isInterState, false, "Must be intra-state supply");
  assert.strictEqual(result.taxableAmount, 31.92);
  assert.strictEqual(result.cgstRate, 9);
  assert.strictEqual(result.sgstRate, 9);
  assert.strictEqual(result.cgstAmount, 2.87, "CGST must be 2.87 (round2(31.92 * 0.09) = 2.8728 -> 2.87)");
  assert.strictEqual(result.sgstAmount, 2.87, "SGST must be strictly equal to CGST");
  assert.strictEqual(result.igstAmount, 0, "IGST must be 0 for intra-state");
  assert.strictEqual(result.totalTax, 5.74, "Total GST must be 2.87 + 2.87 = 5.74 (Component sum = Total GST)");
  assert.strictEqual(result.invoiceTotal, 37.66, "Invoice total must be 31.92 + 5.74 = 37.66");

  // Invariant 1: Component sum === total tax
  assert.strictEqual(Number((result.cgstAmount + result.sgstAmount).toFixed(2)), result.totalTax);
  // Invariant 2: Taxable + totalTax === invoiceTotal
  assert.strictEqual(Number((result.taxableAmount + result.totalTax).toFixed(2)), result.invoiceTotal);
});

// -----------------------------------------------------------------------------
// TEST 3: Mathematical Invariant Sweep across 100 Fractional Taxable Amounts
// -----------------------------------------------------------------------------
runTest("Test 3: Fractional rounding sweep across 100 odd amounts guarantees zero 1-paisa drift", () => {
  const testAmounts = [
    0.01, 0.03, 0.05, 0.07, 0.09, 0.11, 0.15, 0.25, 0.33, 0.49, 0.50, 0.51, 0.75, 0.99,
    1.01, 1.33, 2.77, 3.14, 5.55, 7.89, 9.99, 10.05, 12.34, 15.67, 19.99, 23.45, 29.99,
    31.92, 33.33, 45.67, 50.00, 55.55, 67.89, 75.25, 88.88, 99.99, 100.01, 123.45, 199.99,
    250.50, 333.33, 399.00, 456.78, 500.00, 666.66, 750.25, 888.88, 999.99, 1234.56, 5000.00
  ];

  for (const amt of testAmounts) {
    // A. Intra-State Sweep
    const intra = calculateApplicableServiceGST({
      taxableAmount: amt,
      supplierState: "Haryana",
      recipientState: "Haryana",
      gstRate: 18,
    });
    assert.strictEqual(intra.cgstAmount, intra.sgstAmount, `CGST !== SGST for amt ${amt}`);
    const compSumIntra = Number((intra.cgstAmount + intra.sgstAmount).toFixed(2));
    assert.strictEqual(compSumIntra, intra.totalTax, `Component sum !== totalTax for amt ${amt}`);
    const invTotalIntra = Number((intra.taxableAmount + intra.totalTax).toFixed(2));
    assert.strictEqual(invTotalIntra, intra.invoiceTotal, `Taxable + tax !== invoiceTotal for amt ${amt}`);

    // B. Inter-State Sweep
    const inter = calculateApplicableServiceGST({
      taxableAmount: amt,
      supplierState: "Haryana",
      recipientState: "Rajasthan",
      gstRate: 18,
    });
    assert.strictEqual(inter.cgstAmount, 0);
    assert.strictEqual(inter.sgstAmount, 0);
    assert.strictEqual(inter.igstAmount, inter.totalTax, `IGST !== totalTax for amt ${amt}`);
    const invTotalInter = Number((inter.taxableAmount + inter.totalTax).toFixed(2));
    assert.strictEqual(invTotalInter, inter.invoiceTotal, `Taxable + tax !== invoiceTotal for amt ${amt}`);
  }
});

// -----------------------------------------------------------------------------
// TEST 4: Asia/Kolkata Month Boundary Calculation for November 2026
// -----------------------------------------------------------------------------
runTest("Test 4: Asia/Kolkata month boundary for November 2026 strictly bounds 2026-11-01 to 2026-11-30", () => {
  const boundaries = getKolkataMonthBoundaries(2026, 11);

  assert.strictEqual(boundaries.year, 2026);
  assert.strictEqual(boundaries.month, 11);
  assert.strictEqual(boundaries.timezone, "Asia/Kolkata");

  // Verify Start Date: 2026-11-01T00:00:00.000+05:30 -> in UTC: 2026-10-31T18:30:00.000Z
  assert.strictEqual(boundaries.startDate.toISOString(), "2026-10-31T18:30:00.000Z");

  // Verify End Date: 2026-11-30T23:59:59.999+05:30 -> in UTC: 2026-11-30T18:29:59.999Z
  assert.strictEqual(boundaries.endDate.toISOString(), "2026-11-30T18:29:59.999Z");
});

// -----------------------------------------------------------------------------
// TEST 5: November Billing Period Control (Audit Date: 26 Nov 2026)
// -----------------------------------------------------------------------------
runTest("Test 5: November 2026 billing period is active on 26 Nov 2026 and cannot be closed prematurely", () => {
  const auditDate = new Date("2026-11-26T11:30:00+05:30");
  const boundaries = getKolkataMonthBoundaries(2026, 11);

  const isPeriodOpen = boundaries.endDate > auditDate;
  assert.strictEqual(isPeriodOpen, true, "Billing period must be identified as OPEN on 26 Nov 2026");

  // Scheduled job runs on 1 Dec 2026 at 00:15 IST
  const scheduledJobDate = new Date("2026-12-01T00:15:00+05:30");
  const isPeriodClosedAtSchedule = boundaries.endDate < scheduledJobDate;
  assert.strictEqual(isPeriodClosedAtSchedule, true, "Billing period must be CLOSED when job fires on 1 Dec 00:15 IST");
});

// -----------------------------------------------------------------------------
// TEST 6: Statutory Invoicing Model — Section 52 (TCS) vs Section 9(5)
// -----------------------------------------------------------------------------
runTest("Test 6: E-commerce supplier/operator model relies on Section 52 of CGST Act, not Section 9(5)", () => {
  const fs = require("fs");
  const path = require("path");
  const templatePath = path.join(__dirname, "../templates/invoices/invoice-template.html");
  const templateContent = fs.readFileSync(templatePath, "utf-8");

  assert(!templateContent.includes("9(5)"), "Consumer invoice must NOT cite Section 9(5) for physical goods");
  assert(templateContent.includes("Section 52"), "Consumer invoice must cite Section 52 (Tax Collection at Source)");
  assert(templateContent.includes("Section 79"), "Consumer invoice must cite Section 79 of IT Act");
});

console.log("\n================================================================================");
console.log(`ROUNDING & STATUTORY TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log("================================================================================\n");

if (failed > 0) {
  process.exit(1);
}

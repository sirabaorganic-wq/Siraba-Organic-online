/**
 * ============================================================================
 * SIRABA ORGANIC — FRONTEND GST & TAX CONFIGURATION ENGINE
 * File: frontend/src/utils/gstEngine.js
 * ============================================================================
 *
 * Implements authoritative client-side GST calculation rules:
 * - Authoritative Customer Product GST Rate: 18%
 * - GST Decimal Ratio: 0.18
 * - Consistent rounding to two decimal places
 * - Tax-exclusive pricing model (matches backend pricing engine)
 */

export const CUSTOMER_PRODUCT_GST_RATE = 18;
export const GST_RATE_DECIMAL = 0.18;

/**
 * Calculate GST for a tax-exclusive taxable amount.
 *
 * @param {number} taxableAmount Taxable subtotal (e.g. ₹399)
 * @param {number} [gstRate=CUSTOMER_PRODUCT_GST_RATE] GST percentage (18)
 * @returns {{ taxableAmount: number, gstRate: number, gstAmount: number, total: number }}
 */
export function calculateExclusiveTax(taxableAmount, gstRate = CUSTOMER_PRODUCT_GST_RATE) {
  const safeTaxable = Math.max(0, Math.round(Number(taxableAmount || 0) * 100) / 100);
  const safeRate = Math.max(0, Number(gstRate || 0));
  const gstAmount = Math.round(safeTaxable * (safeRate / 100) * 100) / 100;
  const total = Math.round((safeTaxable + gstAmount) * 100) / 100;

  return {
    taxableAmount: safeTaxable,
    gstRate: safeRate,
    gstAmount,
    total,
  };
}

/**
 * Calculate GST-inclusive price breakdown for gross values.
 *
 * @param {number} grossAmount Total gross amount including GST
 * @param {number} [gstRate=CUSTOMER_PRODUCT_GST_RATE] GST percentage (18)
 * @returns {{ grossAmount: number, taxableAmount: number, gstAmount: number, gstRate: number }}
 */
export function calculateInclusiveTax(grossAmount, gstRate = CUSTOMER_PRODUCT_GST_RATE) {
  const safeGross = Math.max(0, Math.round(Number(grossAmount || 0) * 100) / 100);
  const rateDecimal = Math.max(0, Number(gstRate || 0)) / 100;
  const taxableAmount = Math.round((safeGross / (1 + rateDecimal)) * 100) / 100;
  const gstAmount = Math.round((safeGross - taxableAmount) * 100) / 100;

  return {
    grossAmount: safeGross,
    taxableAmount,
    gstAmount,
    gstRate,
  };
}


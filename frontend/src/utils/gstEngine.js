/**
 * ============================================================================
 * SIRABA ORGANIC — FRONTEND GST & TAX CONFIGURATION ENGINE (INCLUSIVE MODEL)
 * File: frontend/src/utils/gstEngine.js
 * ============================================================================
 *
 * Implements authoritative client-side GST calculation rules:
 * - Authoritative Customer Product GST Rate: 18% (Default)
 * - GST Decimal Ratio: 0.18
 * - GST-Inclusive Pricing Model:
 *   Product and shipping prices listed in catalog already include applicable GST.
 *   Taxable Value = Gross / (1 + Rate/100)
 *   Embedded GST = Gross - Taxable Value
 * - Zero additional GST added on top of customer listed prices.
 */

export const CUSTOMER_PRODUCT_GST_RATE = 18;
export const GST_RATE_DECIMAL = 0.18;
export const DEFAULT_SHIPPING_GST_RATE = 18;

/**
 * Calculate GST-inclusive price breakdown for gross values.
 *
 * Example:
 * ₹399 @ 18%:
 *   taxableAmount = ₹338.14
 *   gstAmount = ₹60.86
 *
 * @param {number} grossAmount Total gross amount including GST
 * @param {number} [gstRate=CUSTOMER_PRODUCT_GST_RATE] GST percentage (18)
 * @returns {{ grossAmount: number, taxableAmount: number, gstAmount: number, gstRate: number }}
 */
export function calculateInclusiveTax(grossAmount, gstRate = CUSTOMER_PRODUCT_GST_RATE) {
  const safeGross = Math.max(0, Math.round(Number(grossAmount || 0) * 100) / 100);
  const safeRate = Math.max(0, Number(gstRate !== undefined && gstRate !== null ? gstRate : CUSTOMER_PRODUCT_GST_RATE));

  if (safeRate === 0) {
    return {
      grossAmount: safeGross,
      taxableAmount: safeGross,
      gstAmount: 0,
      gstRate: 0,
    };
  }

  const rateDecimal = safeRate / 100;
  const taxableAmount = Math.round((safeGross / (1 + rateDecimal)) * 100) / 100;
  const gstAmount = Math.round((safeGross - taxableAmount) * 100) / 100;

  return {
    grossAmount: safeGross,
    taxableAmount,
    gstAmount,
    gstRate: safeRate,
  };
}

/**
 * Calculate Shipping Inclusive Tax Breakdown.
 * E.g. ₹66 @ 18%: taxable = ₹55.93, embedded GST = ₹10.07. Customer pays ₹66.
 *
 * @param {number} grossShippingAmount
 * @param {number} [shippingTaxRate=DEFAULT_SHIPPING_GST_RATE]
 * @returns {{ grossShippingAmount: number, taxableAmount: number, gstAmount: number, shippingTaxRate: number }}
 */
export function calculateShippingTaxBreakdown(grossShippingAmount = 0, shippingTaxRate = DEFAULT_SHIPPING_GST_RATE) {
  const safeGross = Math.max(0, Math.round(Number(grossShippingAmount || 0) * 100) / 100);
  const safeRate = Math.max(0, Number(shippingTaxRate !== undefined && shippingTaxRate !== null ? shippingTaxRate : DEFAULT_SHIPPING_GST_RATE));

  if (safeGross === 0 || safeRate === 0) {
    return {
      grossShippingAmount: safeGross,
      taxableAmount: safeGross,
      gstAmount: 0,
      shippingTaxRate: safeRate,
    };
  }

  const taxableAmount = Math.round((safeGross / (1 + safeRate / 100)) * 100) / 100;
  const gstAmount = Math.round((safeGross - taxableAmount) * 100) / 100;

  return {
    grossShippingAmount: safeGross,
    taxableAmount,
    gstAmount,
    shippingTaxRate: safeRate,
  };
}

/**
 * Calculate Order Tax Breakdown under GST-Inclusive Pricing.
 *
 * @param {object} params
 * @param {Array<object>} params.items Cart items
 * @param {number} [params.shippingPrice=0] Customer shipping charge
 * @param {number} [params.discountAmount=0] Order discount
 * @param {number} [params.productGstRate=18] Product GST rate
 * @param {number} [params.shippingGstRate=18] Shipping GST rate
 * @returns {object} Full financial and tax breakdown
 */
export function calculateOrderTaxBreakdown({
  items = [],
  shippingPrice = 0,
  discountAmount = 0,
  productGstRate = CUSTOMER_PRODUCT_GST_RATE,
  shippingGstRate = DEFAULT_SHIPPING_GST_RATE,
}) {
  const grossSubtotal = items.reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 1)), 0);
  const safeDiscount = Math.min(grossSubtotal, Math.max(0, Number(discountAmount || 0)));
  const discountedSubtotal = Math.max(0, Math.round((grossSubtotal - safeDiscount) * 100) / 100);

  const productTax = calculateInclusiveTax(discountedSubtotal, productGstRate);
  const shippingTax = calculateShippingTaxBreakdown(shippingPrice, shippingGstRate);

  const totalTax = Math.round((productTax.gstAmount + shippingTax.gstAmount) * 100) / 100;
  const totalTaxable = Math.round((productTax.taxableAmount + shippingTax.taxableAmount) * 100) / 100;

  // CUSTOMER PAYABLE: Exact sum of discounted subtotal and shipping. NO EXTRA TAX ADDED.
  const finalPayable = Math.round((discountedSubtotal + shippingTax.grossShippingAmount) * 100) / 100;

  return {
    grossSubtotal: Math.round(grossSubtotal * 100) / 100,
    discountAmount: safeDiscount,
    discountedSubtotal,
    productTaxableAmount: productTax.taxableAmount,
    productTaxAmount: productTax.gstAmount,
    shippingGross: shippingTax.grossShippingAmount,
    shippingTaxable: shippingTax.taxableAmount,
    shippingTaxAmount: shippingTax.gstAmount,
    totalTaxable,
    totalTax,
    finalPayable,
    totalPrice: finalPayable,
  };
}

/**
 * Legacy tax-exclusive calculation helper preserved for historical comparisons.
 * Do not use for new customer orders.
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

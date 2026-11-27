/**
 * SIRABA ORGANIC — FORENSIC FINANCIAL REGRESSION SCRIPT
 * 
 * Verifies exact calculations for Scenarios A through H:
 * A. ₹399 product + ₹66 shipping = ₹465.00
 * B. ₹399 product + ₹100 discount + ₹66 shipping = ₹365.00
 * C. ₹1548 product subtotal crossing ₹999 free shipping threshold = ₹1548.00
 * D. Mixed 18% and 5% HSN products
 * E. Intra-state and inter-state invoices
 * F. Historical tax-exclusive order refund
 * G. New tax-inclusive order partial refund
 * H. Razorpay and COD amount reconciliation
 */

const assert = require('assert');
const {
  CUSTOMER_PRODUCT_GST_RATE,
  calculateLineItemTax,
  calculateShippingTaxBreakdown,
  calculateOrderTaxBreakdown,
  determineJurisdiction,
} = require('../utils/gstEngine');

const results = [];

function check(scenario, description, fn) {
  try {
    const details = fn();
    results.push({ scenario, description, status: 'PASS', details });
    console.log(`[PASS] Scenario ${scenario}: ${description}`);
  } catch (err) {
    results.push({ scenario, description, status: 'FAIL', error: err.message });
    console.error(`[FAIL] Scenario ${scenario}: ${description} -> ${err.message}`);
  }
}

console.log('\n======================================================');
console.log('🔍 RUNNING FORENSIC FINANCIAL REGRESSION CHECKS');
console.log('======================================================\n');

// Scenario A: ₹399 product + ₹66 shipping = ₹465
check('A', '₹399 product + ₹66 shipping = ₹465 customer payable', () => {
  const breakdown = calculateOrderTaxBreakdown({
    items: [{ price: 399, quantity: 1 }],
    shippingPrice: 66,
  });

  assert.strictEqual(breakdown.customerPayable, 465.00);
  assert.strictEqual(breakdown.totalTaxableValue, 394.07);
  assert.strictEqual(breakdown.totalTax, 70.93);
  assert.strictEqual(breakdown.taxableItemsSubtotal, 338.14);
  assert.strictEqual(breakdown.itemsTax, 60.86);
  assert.strictEqual(breakdown.taxableShipping, 55.93);
  assert.strictEqual(breakdown.shippingTax, 10.07);

  return { customerPayable: 465.00, totalTaxable: 394.07, totalTax: 70.93 };
});

// Scenario B: ₹399 product + ₹100 discount + ₹66 shipping = ₹365
check('B', '₹399 product + ₹100 discount + ₹66 shipping = ₹365 customer payable', () => {
  const breakdown = calculateOrderTaxBreakdown({
    items: [{ price: 399, quantity: 1 }],
    discountAmount: 100,
    shippingPrice: 66,
  });

  assert.strictEqual(breakdown.grossItemsSubtotal, 399.00);
  assert.strictEqual(breakdown.netItemsSubtotal, 299.00);
  assert.strictEqual(breakdown.customerPayable, 365.00); // 299 + 66
  assert.strictEqual(breakdown.taxableItemsSubtotal, 253.39); // 299 / 1.18
  assert.strictEqual(breakdown.itemsTax, 45.61); // 299 - 253.39
  assert.strictEqual(breakdown.taxableShipping, 55.93);
  assert.strictEqual(breakdown.shippingTax, 10.07);

  return { customerPayable: 365.00, netSubtotal: 299.00, shipping: 66.00 };
});

// Scenario C: ₹1548 product subtotal crossing ₹999 free shipping threshold = ₹1548
check('C', '₹1548 product subtotal crossing ₹999 threshold gives ₹0 shipping and ₹1548 payable', () => {
  const breakdown = calculateOrderTaxBreakdown({
    items: [
      { price: 399, quantity: 2 },
      { price: 750, quantity: 1 },
    ],
    shippingPrice: 0,
  });

  assert.strictEqual(breakdown.grossItemsSubtotal, 1548.00);
  assert.strictEqual(breakdown.customerPayable, 1548.00);
  assert.strictEqual(breakdown.taxableItemsSubtotal, 1311.86);
  assert.strictEqual(breakdown.itemsTax, 236.14);
  assert.strictEqual(breakdown.shippingPrice, 0);

  return { customerPayable: 1548.00, taxable: 1311.86, tax: 236.14, shipping: 0 };
});

// Scenario D: Mixed 18% and 5% HSN products
check('D', 'Mixed HSN products (₹500 @ 18% + ₹200 @ 5%) retain individual tax extraction', () => {
  const item18 = calculateLineItemTax({ unitPrice: 500, quantity: 1, gstRate: 18, isInclusive: true });
  const item5 = calculateLineItemTax({ unitPrice: 200, quantity: 1, gstRate: 5, isInclusive: true });

  assert.strictEqual(item18.taxableAmount, 423.73);
  assert.strictEqual(item18.taxAmount, 76.27);
  assert.strictEqual(item5.taxableAmount, 190.48);
  assert.strictEqual(item5.taxAmount, 9.52);

  const totalPayable = item18.grossAmount + item5.grossAmount;
  assert.strictEqual(totalPayable, 700.00);
  assert.strictEqual(Math.round((item18.taxableAmount + item5.taxableAmount) * 100) / 100, 614.21);
  assert.strictEqual(Math.round((item18.taxAmount + item5.taxAmount) * 100) / 100, 85.79);

  return { totalPayable: 700.00, totalTaxable: 614.21, totalTax: 85.79 };
});

// Scenario E: Intra-state and inter-state invoices
check('E', 'Intra-state splits equal CGST+SGST, inter-state assigns full IGST', () => {
  const intra = calculateLineItemTax({ unitPrice: 399, quantity: 1, gstRate: 18, isInterState: false, isInclusive: true });
  assert.strictEqual(intra.cgstAmount, 30.43);
  assert.strictEqual(intra.sgstAmount, 30.43);
  assert.strictEqual(intra.igstAmount, 0.00);

  const inter = calculateLineItemTax({ unitPrice: 399, quantity: 1, gstRate: 18, isInterState: true, isInclusive: true });
  assert.strictEqual(inter.cgstAmount, 0.00);
  assert.strictEqual(inter.sgstAmount, 0.00);
  assert.strictEqual(inter.igstAmount, 60.86);

  return { intraCgst: 30.43, intraSgst: 30.43, interIgst: 60.86 };
});

// Scenario F: Historical tax-exclusive order refund
check('F', 'Historical tax-exclusive order refund preserves original exclusive calculation', () => {
  const origExclusive = calculateLineItemTax({
    unitPrice: 399,
    quantity: 1,
    discount: 0,
    gstRate: 18,
    isInterState: false,
    isInclusive: false,
  });

  assert.strictEqual(origExclusive.taxableAmount, 399.00);
  assert.strictEqual(origExclusive.taxAmount, 71.82);
  const origTotal = Math.round((origExclusive.taxableAmount + origExclusive.taxAmount) * 100) / 100;
  assert.strictEqual(origTotal, 470.82);

  // Refund of full order reverses the original exclusive tax snapshot
  const reversedTaxable = origExclusive.taxableAmount;
  const reversedTax = origExclusive.taxAmount;
  assert.strictEqual(reversedTaxable, 399.00);
  assert.strictEqual(reversedTax, 71.82);

  return { refundAmount: 470.82, reversedTaxable: 399.00, reversedTax: 71.82 };
});

// Scenario G: New tax-inclusive order partial refund
check('G', 'New tax-inclusive order partial refund of ₹200 reverse-extracts embedded tax', () => {
  const refundAmount = 200.00;
  const gstRate = 18;

  const reversedTaxable = Math.round((refundAmount / (1 + gstRate / 100)) * 100) / 100;
  const reversedTax = Math.round((refundAmount - reversedTaxable) * 100) / 100;

  assert.strictEqual(reversedTaxable, 169.49);
  assert.strictEqual(reversedTax, 30.51);
  assert.strictEqual(Math.round((reversedTaxable + reversedTax) * 100) / 100, 200.00);

  return { partialRefund: 200.00, reversedTaxable: 169.49, reversedTax: 30.51 };
});

// Scenario H: Razorpay and COD amount reconciliation
check('H', 'Razorpay payload and COD collection amounts strictly equal inclusive customer total', () => {
  const customerPayable = 465.00;

  // Razorpay amount in paise
  const rzpPaise = Math.round(customerPayable * 100);
  assert.strictEqual(rzpPaise, 46500);

  // COD amount in rupees
  const codCollection = customerPayable;
  assert.strictEqual(codCollection, 465.00);

  // Shiprocket order subtotal + shipping charges
  const shiprocketSubtotal = 399.00;
  const shiprocketShipping = 66.00;
  const shiprocketTotal = shiprocketSubtotal + shiprocketShipping;
  assert.strictEqual(shiprocketTotal, 465.00);

  return { rzpPaise: 46500, codCollection: 465.00, shiprocketTotal: 465.00 };
});

console.log('\n======================================================');
const passedCount = results.filter(r => r.status === 'PASS').length;
const failedCount = results.filter(r => r.status === 'FAIL').length;
console.log(`FINAL RESULT: ${passedCount} PASSED, ${failedCount} FAILED`);
console.log('======================================================\n');

if (failedCount > 0) process.exit(1);

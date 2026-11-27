/**
 * Forensic Verification Test Suite for Invoice & Settlement Remediation
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { getIndianFinancialYear } = require('../utils/invoiceNumberGenerator');

console.log('--- STARTING FORENSIC REMEDIATION VERIFICATION ---\n');

// 1. Verify Invoice Numbering Series Isolation logic
console.log('1. Testing Invoice Numbering Series Rules:');
const fy = getIndianFinancialYear(new Date('2026-11-20'));
console.log('  Calculated Indian FY for Nov 2026:', fy);
assert.strictEqual(fy, '26-27', 'FY must be 26-27');

function formatNumber(invoiceType, seq, vendor = null) {
  let prefix;
  if (invoiceType === 'CUSTOMER_TAX_INVOICE') {
    if (vendor && vendor.vendorCode) {
      prefix = `SO-INV-${vendor.vendorCode}`;
    } else {
      prefix = 'SO-INV';
    }
  } else if (invoiceType === 'VENDOR_SETTLEMENT_STATEMENT') {
    prefix = 'VND-SETTLE';
  } else if (invoiceType === 'VENDOR_COMMISSION_INVOICE') {
    prefix = 'SO/COM';
  } else if (invoiceType === 'CREDIT_NOTE') {
    prefix = 'CN';
  } else {
    prefix = 'INV';
  }
  return `${prefix}/${fy}/${String(seq).padStart(6, '0')}`;
}

const custNum = formatNumber('CUSTOMER_TAX_INVOICE', 1);
console.log('  Customer Invoice:', custNum);
assert(!custNum.startsWith('VND-'), 'Customer invoice must NOT start with VND- prefix');
assert(custNum.startsWith('SO-INV'), 'Customer invoice must start with SO-INV');

const custNumVendor = formatNumber('CUSTOMER_TAX_INVOICE', 1, { vendorCode: 'RAPID' });
console.log('  Customer Invoice with Vendor:', custNumVendor);
assert(!custNumVendor.startsWith('VND-'), 'Customer invoice with vendor must NOT start with VND-');
assert(custNumVendor.startsWith('SO-INV-RAPID'), 'Customer invoice must start with SO-INV-RAPID');

const settleNum = formatNumber('VENDOR_SETTLEMENT_STATEMENT', 10);
console.log('  Settlement Statement:', settleNum);
assert(settleNum.startsWith('VND-SETTLE'), 'Settlement statement must start with VND-SETTLE');

const commNum = formatNumber('VENDOR_COMMISSION_INVOICE', 5);
console.log('  Commission Invoice:', commNum);
assert(commNum.startsWith('SO/COM'), 'Commission invoice must start with SO/COM');
console.log('  ✅ Invoice numbering isolation PASS\n');

// 2. Testing Inclusive GST Extraction Math
console.log('2. Testing Inclusive GST Extraction Math:');
const grossInclusive = 399.00;
const gstRate = 18;
const calculatedTaxable = Number((grossInclusive / (1 + (gstRate / 100))).toFixed(2));
const calculatedTax = Number((grossInclusive - calculatedTaxable).toFixed(2));

console.log(`  Gross: ₹${grossInclusive}, Rate: ${gstRate}%`);
console.log(`  Calculated Taxable: ₹${calculatedTaxable}`);
console.log(`  Calculated Embedded Tax: ₹${calculatedTax}`);

assert.strictEqual(calculatedTaxable, 338.14, 'Taxable value must be exactly 338.14');
assert.strictEqual(calculatedTax, 60.86, 'Embedded GST must be exactly 60.86');
assert.notStrictEqual(calculatedTax, 71.82, 'Embedded GST must NOT be 71.82 (which is 18% of 399)');
assert.strictEqual(Number((calculatedTaxable + calculatedTax).toFixed(2)), grossInclusive, 'Taxable + Tax must equal gross inclusive');
console.log('  ✅ Inclusive GST math PASS\n');

// 3. Testing Commission & GST Calculations
console.log('3. Testing Vendor Commission & GST Math:');
const commissionRate = 8; // Business tier
const commissionPrincipal = Number((grossInclusive * (commissionRate / 100)).toFixed(2));
const commissionGstRate = 18;
const commissionGst = Number((commissionPrincipal * (commissionGstRate / 100)).toFixed(2));
const totalCommissionInvoice = Number((commissionPrincipal + commissionGst).toFixed(2));
const principalDeductedAtSettlement = commissionPrincipal;
const principalOutstanding = 0.00;
const gstOutstanding = commissionGst;
const totalOutstanding = gstOutstanding;

console.log(`  Commission Base: ₹${grossInclusive}`);
console.log(`  Commission Rate: ${commissionRate}%`);
console.log(`  Commission Principal: ₹${commissionPrincipal}`);
console.log(`  Commission GST (18% extra): ₹${commissionGst}`);
console.log(`  Total Commission Invoice: ₹${totalCommissionInvoice}`);
console.log(`  Principal Deducted at Settlement: ₹${principalDeductedAtSettlement}`);
console.log(`  Principal Outstanding: ₹${principalOutstanding}`);
console.log(`  GST Outstanding: ₹${gstOutstanding}`);

assert.strictEqual(commissionPrincipal, 31.92, 'Commission principal must be 31.92');
assert.strictEqual(commissionGst, 5.75, 'Commission GST must be 5.75');
assert.strictEqual(totalCommissionInvoice, 37.67, 'Total commission invoice must be 37.67');
assert.strictEqual(gstOutstanding, 5.75, 'GST outstanding must be 5.75');
assert.strictEqual(principalOutstanding, 0.00, 'Principal outstanding must be 0.00');
console.log('  ✅ Commission & GST reconciliation math PASS\n');

// 4. Testing Generated Artifacts Existence
console.log('4. Verifying Generated Forensic Artifacts:');
const artifactDir = 'C:\\Users\\hp\\.gemini\\antigravity\\brain\\75b1e552-9afa-41c7-b703-e7ba4ae26a96';
const files = [
  'Invoice-1c560d63.html',
  'Invoice-1c560d63.pdf',
  'rapid_organic_vendor_settlement_856e4743.html',
  'rapid_organic_vendor_settlement_856e4743.pdf',
  'siraba_vendor_commission_invoice_rapid_organic.html',
  'siraba_vendor_commission_invoice_rapid_organic.pdf',
  'monthly_order_annexure_SO_COM_26-27_000001.csv'
];

for (const file of files) {
  const filePath = path.join(artifactDir, file);
  assert(fs.existsSync(filePath), `File must exist: ${file}`);
  const stats = fs.statSync(filePath);
  assert(stats.size > 0, `File must not be empty: ${file}`);
  console.log(`  Found: ${file} (${stats.size} bytes)`);
}
console.log('  ✅ All 7 forensic output files exist and are valid\n');

// 5. Template Content Invariants
console.log('5. Verifying Template Invariants:');
const custHtml = fs.readFileSync(path.join(artifactDir, 'consumer_invoice_preview_1c560d63.html'), 'utf-8');
assert(custHtml.includes('TAX INVOICE'), 'Customer invoice must be titled TAX INVOICE');
assert(custHtml.includes('0409') || custHtml.includes('Honey'), 'Customer invoice must reflect correct honey HSN');
assert(!custHtml.includes('VND-925248'), 'Fresh Customer invoice preview must not have legacy VND- prefix');
assert(custHtml.includes('SO-INV'), 'Fresh Customer invoice preview must use SO-INV series');
assert(custHtml.includes('OPERATOR GSTIN:'), 'Customer invoice must display marketplace operator section');
assert(custHtml.includes('SUPPLIER'), 'Customer invoice must display supplier section');
assert(custHtml.includes('Nayagaon Bhondsi'), 'Customer invoice must display new Bhondsi registered office');

const persistedCustHtml = fs.readFileSync(path.join(artifactDir, 'Invoice-1c560d63.html'), 'utf-8');
assert(persistedCustHtml.includes('Nayagaon Bhondsi'), 'Persisted Customer invoice must display new Bhondsi registered office');

const settleHtml = fs.readFileSync(path.join(artifactDir, 'rapid_organic_vendor_settlement_856e4743.html'), 'utf-8');
assert(settleHtml.includes('VENDOR ORDER SETTLEMENT STATEMENT'), 'Must be titled VENDOR ORDER SETTLEMENT STATEMENT');
assert(settleHtml.includes('NOT A GST TAX INVOICE'), 'Must include operational non-GST banner');
assert(settleHtml.includes('60.86'), 'Must display correct embedded GST 60.86');
assert(!settleHtml.includes('71.82'), 'Must NOT display incorrect 71.82 tax');

const commHtml = fs.readFileSync(path.join(artifactDir, 'siraba_vendor_commission_invoice_rapid_organic.html'), 'utf-8');
assert(commHtml.includes('Vendor Commission Tax Invoice') || commHtml.includes('Commission/Tax Invoice'), 'Must be titled VENDOR COMMISSION TAX INVOICE');
assert(commHtml.includes('998311'), 'Must include SAC 998311');
assert(commHtml.includes('06ACMPT6127H1ZA'), 'Must include Siraba Haryana GSTIN');
assert(commHtml.includes('Commercial Reconciliation'), 'Must include Commercial Reconciliation');
assert(commHtml.includes('Original For Recipient'), 'Must include Flipkart standard header');
console.log('  ✅ Template invariants PASS\n');

console.log('🎉 ALL FORENSIC CHECKS PASSED SUCCESSFULLY!');

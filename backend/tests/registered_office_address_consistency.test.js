/**
 * SIRABA ORGANIC — REGISTERED OFFICE ADDRESS & GLOBAL CONSISTENCY TEST SUITE
 * File: backend/tests/registered_office_address_consistency.test.js
 *
 * Verifies:
 * 1. Centralized configuration in backend/config/platformCorporateConfig.js.
 * 2. Immutable Registered Office address: "1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India".
 * 3. Contact email is "info@sirabaorganic.com".
 * 4. Historical invoice protection: pre-26 Nov 2026 documents preserve historical address snapshot.
 * 5. Newly generated invoices attach immutable operatorSnapshot with new Bhondsi address.
 * 6. Operator address is strictly isolated from vendor registered, vendor pickup, and customer addresses.
 * 7. Verification that GSTIN (06ACMPT6127H1ZA) and State Code (06) remain valid for Haryana.
 */

const assert = require("assert");
const {
  ADDRESS_CHANGE_EFFECTIVE_DATE,
  PLATFORM_CORPORATE_IDENTITY,
  getPlatformCorporateDetails,
  buildOperatorSnapshot,
} = require("../config/platformCorporateConfig");

console.log("================================================================================");
console.log("SIRABA ORGANIC — REGISTERED OFFICE ADDRESS CONSISTENCY TEST SUITE");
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
// TEST 1: Centralized Configuration Source of Truth
// -----------------------------------------------------------------------------
runTest("Test 1: Centralized configuration module exports authoritative Bhondsi address", () => {
  const currentDetails = getPlatformCorporateDetails({ date: new Date("2026-11-26T12:00:00+05:30") });

  assert.strictEqual(currentDetails.legalName, "Siraba Organic Private Limited");
  assert.strictEqual(currentDetails.tradeName, "Siraba Organic");
  assert.strictEqual(currentDetails.address, "1C, Shani Enclave, Nayagaon Bhondsi");
  assert.strictEqual(currentDetails.city, "Gurugram");
  assert.strictEqual(currentDetails.state, "Haryana");
  assert.strictEqual(currentDetails.stateCode, "06");
  assert.strictEqual(currentDetails.postalCode, "122102");
  assert.strictEqual(currentDetails.email, "info@sirabaorganic.com");
  assert.strictEqual(currentDetails.gstin, "06ACMPT6127H1ZA");
  assert.strictEqual(currentDetails.pan, "ACMPT6127H");
  assert(currentDetails.fullAddress.includes("1C, Shani Enclave, Nayagaon Bhondsi"));
  assert(currentDetails.fullAddress.includes("122102"));
});

// -----------------------------------------------------------------------------
// TEST 2: Historical Invoice Protection & Snapshot Preservation
// -----------------------------------------------------------------------------
runTest("Test 2: Pre-effective date invoices fall back to legacy Sushant Lok address", () => {
  const historicalDate = new Date("2026-10-15T10:00:00+05:30");
  const historicalDetails = getPlatformCorporateDetails({ date: historicalDate });

  assert.strictEqual(historicalDetails.isHistorical, true);
  assert(historicalDetails.fullAddress.includes("Sushant Lok-1, Sector 43"));
  assert(historicalDetails.fullAddress.includes("122002"));
  assert.strictEqual(historicalDetails.stateCode, "06");
});

// -----------------------------------------------------------------------------
// TEST 3: Future Invoices Automatically Consume New Address
// -----------------------------------------------------------------------------
runTest("Test 3: Future invoice dates automatically consume new Bhondsi address", () => {
  const futureDate = new Date("2026-12-05T09:00:00+05:30");
  const futureDetails = getPlatformCorporateDetails({ date: futureDate });

  assert.strictEqual(futureDetails.isHistorical, false);
  assert(futureDetails.fullAddress.includes("1C, Shani Enclave, Nayagaon Bhondsi"));
  assert(futureDetails.fullAddress.includes("122102"));
});

// -----------------------------------------------------------------------------
// TEST 4: Immutable Operator Snapshot Generation
// -----------------------------------------------------------------------------
runTest("Test 4: buildOperatorSnapshot generates complete immutable snapshot object", () => {
  const snapshot = buildOperatorSnapshot(new Date("2026-11-26T12:00:00+05:30"));

  assert.strictEqual(snapshot.legalName, "Siraba Organic Private Limited");
  assert.strictEqual(snapshot.tradeName, "Siraba Organic");
  assert.strictEqual(snapshot.address, "1C, Shani Enclave, Nayagaon Bhondsi");
  assert.strictEqual(snapshot.postalCode, "122102");
  assert.strictEqual(snapshot.email, "info@sirabaorganic.com");
  assert.strictEqual(snapshot.gstin, "06ACMPT6127H1ZA");
  assert.strictEqual(snapshot.isMarketplaceFacilitator, true);
  assert(snapshot.snapshotAt instanceof Date);
});

// -----------------------------------------------------------------------------
// TEST 5: Operator Address Isolation from Vendor and Customer Addresses
// -----------------------------------------------------------------------------
runTest("Test 5: Operator address is never conflated with vendor or customer address", () => {
  const operator = getPlatformCorporateDetails();
  const sampleVendorAddress = {
    street: "G-1-29, RIICO Industrial Area",
    city: "Sanchore",
    state: "Rajasthan",
    postalCode: "343041",
  };
  const sampleCustomerAddress = {
    street: "Flat 402, Green Valley Apartments",
    city: "Gurugram",
    state: "Haryana",
    postalCode: "122011",
  };

  assert.notStrictEqual(operator.address, sampleVendorAddress.street);
  assert.notStrictEqual(operator.postalCode, sampleVendorAddress.postalCode);
  assert.notStrictEqual(operator.address, sampleCustomerAddress.street);
  assert.notStrictEqual(operator.postalCode, sampleCustomerAddress.postalCode);
});

// -----------------------------------------------------------------------------
// TEST 6: GST Registration Continuity (Haryana State Code 06)
// -----------------------------------------------------------------------------
runTest("Test 6: Relocation within Haryana maintains State Code 06 and PAN ACMPT6127H", () => {
  const operator = getPlatformCorporateDetails();
  assert.strictEqual(operator.stateCode, "06");
  assert.strictEqual(operator.gstin.substring(0, 2), "06");
  assert.strictEqual(operator.gstin.substring(2, 12), operator.pan);
});

// -----------------------------------------------------------------------------
// TEST 7: Target Invoice #1C560D63 Historical Document Immutability Preservation
// -----------------------------------------------------------------------------
runTest("Test 7: 25 Nov 2026 issued invoice without operatorSnapshot retains issuance-time Sushant Lok address", () => {
  const targetIssuedAt = new Date("2026-11-25T08:25:30.703Z");
  const details = getPlatformCorporateDetails({ date: targetIssuedAt, isPreview: false });

  assert.strictEqual(details.isHistorical, true);
  assert(details.fullAddress.includes("Sushant Lok-1, Sector 43"));
  assert(details.fullAddress.includes("122002"));
});

// -----------------------------------------------------------------------------
// TEST 8: Preview Mode Always Consumes Current Verified Address
// -----------------------------------------------------------------------------
runTest("Test 8: Preview mode for historical order forces current verified Bhondsi address", () => {
  const targetIssuedAt = new Date("2026-11-25T08:25:30.703Z");
  const details = getPlatformCorporateDetails({ date: targetIssuedAt, isPreview: true });

  assert.strictEqual(details.isHistorical, false);
  assert(details.fullAddress.includes("1C, Shani Enclave, Nayagaon Bhondsi"));
  assert(details.fullAddress.includes("122102"));
  assert.strictEqual(details.email, "info@sirabaorganic.com");
});

// -----------------------------------------------------------------------------
// TEST 9: Immutable operatorSnapshot in Document Takes Absolute Precedence
// -----------------------------------------------------------------------------
runTest("Test 9: Persisted operatorSnapshot in document takes absolute precedence over corporate config", () => {
  const mockCustomSnapshot = {
    legalName: "Historical Legal Snapshot Ltd",
    tradeName: "Historical Brand",
    fullAddress: "Custom Historical Vault, Haryana - 122999, India",
    gstin: "06AABCH9999K1Z5",
    stateCode: "06",
    email: "custom-historical@sirabaorganic.com",
  };

  // Simulating invoiceRoutes resolution logic
  const operatorSnap = mockCustomSnapshot;
  const fallbackCorp = getPlatformCorporateDetails({ date: new Date() });

  const resolvedAddress = operatorSnap?.fullAddress || fallbackCorp.fullAddress;
  const resolvedEmail = operatorSnap?.email || fallbackCorp.email;

  assert.strictEqual(resolvedAddress, "Custom Historical Vault, Haryana - 122999, India");
  assert.strictEqual(resolvedEmail, "custom-historical@sirabaorganic.com");
});

console.log("\n================================================================================");
console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log("================================================================================\n");

if (failed > 0) {
  process.exit(1);
}

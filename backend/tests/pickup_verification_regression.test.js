/**
 * ============================================================================
 * SIRABA ORGANIC — PICKUP ADDRESS VERIFICATION REGRESSION TESTS
 * File: backend/tests/pickup_verification_regression.test.js
 * Run : node backend/tests/pickup_verification_regression.test.js
 * ============================================================================
 *
 * Tests the complete fix for the "Complete in dashboard / Unverified in Shiprocket"
 * bug where Shiprocket's phone_verified=0 caused orders to display as "Unverified".
 *
 * Validates:
 *  1.  Fully verified location (phone_verified=1, status=2) → "registered"
 *  2.  Registered but phone unverified (phone_verified=0, status=1) → "pending_phone"
 *      and isPendingPhone=true in verifyPickupLocation result
 *  3.  Location not in Shiprocket at all → verified=false
 *  4.  createShipment does NOT block when isPendingPhone (only warns)
 *  5.  createShipment DOES block when location is not registered at all
 *  6.  Vendor A pickup code does not leak into Vendor B shipment
 *  7.  shiprocket_pickup_code takes priority over pickupAddress.shiprocketLocationName
 */

'use strict';

const Module = require('module');
const assert = require('assert');

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

const PASS = `${GREEN}${BOLD}[ PASS ]${RESET}`;
const FAIL = `${RED}${BOLD}[ FAIL ]${RESET}`;
const INFO = `${CYAN}[ INFO ]${RESET}`;

let passed = 0;
let failed = 0;
const failures = [];

function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  ${PASS}  ${label}`);
    passed++;
  } else {
    console.log(`  ${FAIL}  ${label}`);
    if (detail) console.log(`         ↳ ${RED}${detail}${RESET}`);
    failed++;
    failures.push({ label, detail });
  }
}

// ─── MOCK LAYER ──────────────────────────────────────────────────────────────
const capturedRequests = [];

/**
 * Simulates the full Shiprocket /settings/company/pickup response
 * including status and phone_verified fields (the ones the bug ignored).
 */
function buildMockAxios(pickupLocations) {
  return {
    create: () => ({
      post: async (url, data, config) => {
        capturedRequests.push({ method: 'POST', url, data, headers: config?.headers });
        if (url.includes('/auth/login')) return { data: { token: 'mock_token' } };
        if (url.includes('/orders/create/adhoc')) {
          return { data: { order_id: 9991, shipment_id: 8881, awb_code: 'AWB_TEST_001', courier_name: 'MockCourier', courier_company_id: 10 } };
        }
        if (url.includes('/courier/assign/awb')) {
          return { data: { awb_code: 'AWB_TEST_001', courier_company_id: 10, courier_name: 'MockCourier' } };
        }
        if (url.includes('/courier/generate/pickup')) {
          return { data: { pickup_status: 1, response: { pickup_token_number: 'PKP_TEST_001', pickup_scheduled_date: '2026-10-10' } } };
        }
        throw new Error(`No mock for POST ${url}`);
      },
      get: async (url, config) => {
        capturedRequests.push({ method: 'GET', url, headers: config?.headers });
        if (url.includes('/settings/company/pickup')) {
          return { data: { data: { shipping_address: pickupLocations, recent_addresses: [] } } };
        }
        throw new Error(`No mock for GET ${url}`);
      },
      interceptors: {
        response: { use: () => {} },
      },
    }),
  };
}

class MockRedis {
  constructor() { this._store = {}; this.status = 'ready'; }
  async get(k) { return this._store[k] ?? null; }
  async set(k, v) { this._store[k] = v; }
  async del(k) { delete this._store[k]; }
  on() {}
}

// ─── FIXTURES ────────────────────────────────────────────────────────────────

/** Location that is fully verified (phone_verified=1, status=2) */
const FULLY_VERIFIED_LOCATION = {
  id: 92331744,
  pickup_location: 'Home',
  status: 2,
  phone_verified: 1,
  address: '206, Tower-A, Spaze i-Tech Park',
  city: 'Gurgaon', state: 'Haryana', pin_code: '122102',
};

/** Location registered but phone not yet OTP-verified (phone_verified=0, status=1) */
const PHONE_UNVERIFIED_LOCATION = {
  id: 120369012,
  pickup_location: 'OW_Gurugram_Wh',
  status: 1,
  phone_verified: 0,
  address: 'A-197A, SUSHANT LOK-1',
  city: 'Gurugram', state: 'Haryana', pin_code: '122009',
};

const VENDOR_OW = {
  _id: 'vendor_ow_001',
  businessName: 'Organic Wellness Products Pvt Ltd',
  shiprocket_pickup_code: 'OW_Gurugram_Wh',
  phone: '7317707707',
  email: 'ow@organicwellness.com',
  pickupAddress: {
    facilityName: 'Organic Wellness Products Private Limited',
    shiprocketLocationName: 'OW_Gurugram_Wh',
    addressLine1: 'A-197A, SUSHANT LOK-1',
    city: 'Gurugram', state: 'Haryana', pincode: '122009', country: 'India',
  },
};

const VENDOR_HOME = {
  _id: 'vendor_platform',
  businessName: 'SIRABA Organic Direct',
  shiprocket_pickup_code: 'Home',
  phone: '8586836660',
  email: 'sirabaorganic@gmail.com',
  pickupAddress: {
    shiprocketLocationName: 'Home',
    addressLine1: '206, Tower-A, Spaze i-Tech Park',
    city: 'Gurgaon', state: 'Haryana', pincode: '122102', country: 'India',
  },
};

const VENDOR_UNREGISTERED = {
  _id: 'vendor_unreg_999',
  businessName: 'Ghost Vendor',
  shiprocket_pickup_code: 'GHOST_LOCATION_XYZ',
  phone: '9999999999',
  email: 'ghost@example.com',
  pickupAddress: {
    shiprocketLocationName: 'GHOST_LOCATION_XYZ',
    addressLine1: 'Nowhere Street',
    city: 'Someplace', state: 'Haryana', pincode: '122000', country: 'India',
  },
};

const VENDOR_NO_CODE = {
  _id: 'vendor_nocode',
  businessName: 'No Code Vendor',
  // deliberately no shiprocket_pickup_code
  pickupAddress: { addressLine1: 'Some Street', city: 'Delhi', state: 'Delhi', pincode: '110001' },
};

const MOCK_ORDER = {
  _id: 'order_001',
  isPaid: true,
  paymentStatus: 'captured',
  shippingAddress: { name: 'Test Customer', address: 'Flat 1', city: 'Bangalore', state: 'Karnataka', postalCode: '560001', phone: '9876543210' },
};

const MOCK_VENDOR_ORDER = {
  _id: 'vo_001',
  order: 'order_001',
  vendor: VENDOR_OW._id,
  subtotal: 999,
  shippingAddress: { name: 'Test Customer', address: 'Flat 1', city: 'Bangalore', state: 'Karnataka', postalCode: '560001', phone: '9876543210' },
  items: [{ name: 'Organic Oil', sku: 'OO-1', quantity: 1, price: 999, hsnCode: '151491', taxRate: 18, weight: 0.5 }],
};

// ─── LOAD SERVICE WITH MOCKS ──────────────────────────────────────────────────
function loadService(pickupLocations) {
  const mockAxios = buildMockAxios(pickupLocations);
  const mockRedis = new MockRedis();
  const _orig = Module.prototype.require;

  Module.prototype.require = function patchedRequire(id) {
    if (id === 'axios') return mockAxios;
    if (id === 'ioredis') return class { constructor() { return mockRedis; } };
    return _orig.apply(this, arguments);
  };

  let service;
  try {
    const p = require.resolve('../services/shiprocketService');
    delete require.cache[p];
    service = require('../services/shiprocketService');
  } finally {
    Module.prototype.require = _orig;
  }
  return service;
}

// ─── TESTS ────────────────────────────────────────────────────────────────────
async function run() {
  console.log(`\n${BOLD}${CYAN}╔══════════════════════════════════════════════════════════════════════╗${RESET}`);
  console.log(`${BOLD}${CYAN}║  PICKUP ADDRESS VERIFICATION REGRESSION TESTS                        ║${RESET}`);
  console.log(`${BOLD}${CYAN}╚══════════════════════════════════════════════════════════════════════╝${RESET}\n`);

  // ─── TEST 1: Fully verified location ─────────────────────────────────────
  console.log(`${BOLD}━━ Test 1: Fully verified pickup (phone_verified=1, status=2) ━━━━━━━━━━━━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    const result = await svc.verifyPickupLocation('Home');
    check('verified=true', result.verified === true, JSON.stringify(result));
    check('locationName is canonical (Home)', result.locationName === 'Home', `got: ${result.locationName}`);
    check('phoneVerified=1', result.phoneVerified === 1, `got: ${result.phoneVerified}`);
    check('shiprocketStatus=2', result.shiprocketStatus === 2, `got: ${result.shiprocketStatus}`);
    check('isPendingPhone=false', result.isPendingPhone === false, `got: ${result.isPendingPhone}`);
  }
  console.log();

  // ─── TEST 2: Registered but phone unverified (the actual bug scenario) ───
  console.log(`${BOLD}━━ Test 2: Phone-unverified pickup (phone_verified=0, status=1) ━━━━━━━━━━${RESET}`);
  console.log(`${INFO}  This is OW_Gurugram_Wh — the exact location from the bug report.`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    const result = await svc.verifyPickupLocation('OW_Gurugram_Wh');
    check('verified=true (location IS registered)', result.verified === true, JSON.stringify(result));
    check('locationName is canonical (OW_Gurugram_Wh)', result.locationName === 'OW_Gurugram_Wh', `got: ${result.locationName}`);
    check('phoneVerified=0 is captured', result.phoneVerified === 0, `got: ${result.phoneVerified}`);
    check('shiprocketStatus=1 is captured', result.shiprocketStatus === 1, `got: ${result.shiprocketStatus}`);
    check('isPendingPhone=true is set', result.isPendingPhone === true, `got: ${result.isPendingPhone}`);
    check('locationId=120369012 captured', result.locationId === 120369012, `got: ${result.locationId}`);
  }
  console.log();

  // ─── TEST 3: Location not registered at all ───────────────────────────────
  console.log(`${BOLD}━━ Test 3: Location not in Shiprocket → verified=false ━━━━━━━━━━━━━━━━━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    const result = await svc.verifyPickupLocation('GHOST_LOCATION_XYZ');
    check('verified=false', result.verified === false, JSON.stringify(result));
    check('reason=PICKUP_LOCATION_NOT_REGISTERED', result.reason === 'PICKUP_LOCATION_NOT_REGISTERED', `got: ${result.reason}`);
  }
  console.log();

  // ─── TEST 4: createShipment warns but does NOT block for isPendingPhone ───
  console.log(`${BOLD}━━ Test 4: createShipment proceeds (with warn) when phone is unverified ━━${RESET}`);
  console.log(`${INFO}  Shiprocket will show "Unverified" on the order but the order IS created.`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    capturedRequests.length = 0;
    let threw = false;
    let result;
    try {
      result = await svc.createShipment(MOCK_VENDOR_ORDER, MOCK_ORDER, VENDOR_OW);
    } catch (err) {
      threw = true;
    }
    check('createShipment does NOT throw for phone-unverified pickup', !threw);
    const adhoc = capturedRequests.find(r => r.method === 'POST' && r.url.includes('/orders/create/adhoc'));
    check('/orders/create/adhoc was called', Boolean(adhoc));
    check('pickup_location in payload = OW_Gurugram_Wh', adhoc?.data?.pickup_location === 'OW_Gurugram_Wh', `got: ${adhoc?.data?.pickup_location}`);
    check('shipmentId returned', Boolean(result?.shipmentId));
  }
  console.log();

  // ─── TEST 5: createShipment BLOCKS when location not registered at all ────
  console.log(`${BOLD}━━ Test 5: createShipment throws PICKUP_LOCATION_NOT_REGISTERED ━━━━━━━━━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    let caughtCode;
    try {
      await svc.createShipment({ ...MOCK_VENDOR_ORDER, _id: 'vo_ghost' }, MOCK_ORDER, VENDOR_UNREGISTERED);
    } catch (err) {
      caughtCode = err.code;
    }
    check('createShipment throws when pickup not registered', caughtCode === 'PICKUP_LOCATION_NOT_REGISTERED', `got code: ${caughtCode}`);
  }
  console.log();

  // ─── TEST 6: createShipment blocks when no pickup code at all ────────────
  console.log(`${BOLD}━━ Test 6: createShipment throws when vendor has no pickup code ━━━━━━━━━━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    let caughtCode;
    try {
      await svc.createShipment({ ...MOCK_VENDOR_ORDER, _id: 'vo_nocode' }, MOCK_ORDER, VENDOR_NO_CODE);
    } catch (err) {
      caughtCode = err.code;
    }
    check('createShipment throws PICKUP_LOCATION_NOT_REGISTERED when no code', caughtCode === 'PICKUP_LOCATION_NOT_REGISTERED', `got: ${caughtCode}`);
  }
  console.log();

  // ─── TEST 7: shiprocket_pickup_code takes priority ────────────────────────
  console.log(`${BOLD}━━ Test 7: shiprocket_pickup_code prioritised over shiprocketLocationName ━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    capturedRequests.length = 0;
    const vendorWithMismatch = {
      ...VENDOR_OW,
      // Stale shiprocketLocationName that doesn't match — shiprocket_pickup_code should win
      pickupAddress: { ...VENDOR_OW.pickupAddress, shiprocketLocationName: 'STALE_OLD_NAME' },
      shiprocket_pickup_code: 'OW_Gurugram_Wh', // correct one
    };
    let threw = false;
    try {
      await svc.createShipment(MOCK_VENDOR_ORDER, MOCK_ORDER, vendorWithMismatch);
    } catch (err) {
      threw = true;
    }
    const adhoc = capturedRequests.find(r => r.method === 'POST' && r.url.includes('/orders/create/adhoc'));
    check('createShipment does not throw when shiprocket_pickup_code wins', !threw);
    check('payload uses shiprocket_pickup_code (OW_Gurugram_Wh), not stale name', adhoc?.data?.pickup_location === 'OW_Gurugram_Wh', `got: ${adhoc?.data?.pickup_location}`);
  }
  console.log();

  // ─── TEST 8: Vendor isolation ─────────────────────────────────────────────
  console.log(`${BOLD}━━ Test 8: Vendor isolation — OW location not used for Home vendor ━━━━━━━━${RESET}`);
  {
    const svc = loadService([FULLY_VERIFIED_LOCATION, PHONE_UNVERIFIED_LOCATION]);
    capturedRequests.length = 0;
    await svc.createShipment({ ...MOCK_VENDOR_ORDER, _id: 'vo_home', vendor: VENDOR_HOME._id }, MOCK_ORDER, VENDOR_HOME);
    const adhoc = capturedRequests.find(r => r.method === 'POST' && r.url.includes('/orders/create/adhoc'));
    check('Home vendor uses pickup_location=Home', adhoc?.data?.pickup_location === 'Home', `got: ${adhoc?.data?.pickup_location}`);
    check('Home vendor does not use OW_Gurugram_Wh', adhoc?.data?.pickup_location !== 'OW_Gurugram_Wh');
  }
  console.log();

  // ─── Summary ──────────────────────────────────────────────────────────────
  const total = passed + failed;
  console.log('═'.repeat(72));
  if (failed === 0) {
    console.log(`${GREEN}${BOLD}  ALL ${total} TESTS PASSED${RESET}`);
  } else {
    console.log(`${RED}${BOLD}  ${failed}/${total} TESTS FAILED${RESET}`);
    failures.forEach(f => console.log(`  ${RED}✗${RESET} ${f.label}${f.detail ? `: ${f.detail}` : ''}`));
  }
  console.log('═'.repeat(72) + '\n');

  process.exit(failed === 0 ? 0 : 1);
}

run().catch(err => {
  console.error('Test runner crashed:', err);
  process.exit(1);
});

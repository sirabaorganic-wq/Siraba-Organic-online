/**
 * ============================================================================
 * SIRABA ORGANIC — CUSTOMER-CONTROLLED COURIER SELECTION & SHIPROCKET INTEGRATION
 * Test Suite: backend/tests/courier_selection_integration.test.js
 * Run: node backend/tests/courier_selection_integration.test.js
 * ============================================================================
 */

'use strict';

const assert = require('assert');
const path = require('path');
const Module = require('module');

const {
  calculateShipping,
  getAvailableCouriersForCart,
  generateCourierQuote,
  verifyCourierQuote,
  getShippingConfig,
} = require('../routes/shippingRoutes');

const shiprocketService = require('../services/shiprocketService');

// Terminal colors
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

let passed = 0;
let failed = 0;

function it(description, fn) {
  try {
    fn();
    console.log(`  ${GREEN}✓ PASS:${RESET} ${description}`);
    passed++;
  } catch (err) {
    console.error(`  ${RED}✗ FAIL:${RESET} ${description}`);
    console.error(`    ${RED}Error:${RESET} ${err.message}`);
    failed++;
  }
}

async function itAsync(description, fn) {
  try {
    await fn();
    console.log(`  ${GREEN}✓ PASS:${RESET} ${description}`);
    passed++;
  } catch (err) {
    console.error(`  ${RED}✗ FAIL:${RESET} ${description}`);
    console.error(`    ${RED}Error:${RESET} ${err.message}`);
    failed++;
  }
}

async function runAllTests() {
  console.log(`\n${BOLD}${CYAN}============================================================${RESET}`);
  console.log(`${BOLD}${CYAN}📦 SIRABA ORGANIC — COURIER SELECTION & INTEGRATION SUITE${RESET}`);
  console.log(`${BOLD}${CYAN}============================================================${RESET}\n`);

  // ==========================================================================
  // SECTION 1: SHIPROCKET SERVICEABILITY & COURIER NORMALIZATION
  // ==========================================================================
  console.log(`${BOLD}━━ 1. Courier Serviceability & Normalization ━━━━━━━━━━━━━${RESET}`);

  // Mock raw Shiprocket API response with multiple couriers
  const mockShiprocketCompanies = [
    {
      courier_company_id: 101,
      courier_name: 'Delhivery Surface',
      rate: 65,
      etd: '3-4 days',
      estimated_delivery_days: '3',
      etd_hours: 72,
      rating: 4.6,
      is_surface: true,
      mode: 0,
      cod: 1,
    },
    {
      courier_company_id: 102,
      courier_name: 'Blue Dart Air Express',
      rate: 110,
      etd: '1-2 days',
      estimated_delivery_days: '2',
      etd_hours: 36,
      rating: 4.8,
      is_surface: false,
      mode: 1,
      cod: 1,
    },
    {
      courier_company_id: 103,
      courier_name: 'Amazon Shipping',
      rate: 70,
      etd: '2-3 days',
      estimated_delivery_days: '2',
      etd_hours: 48,
      rating: 4.5,
      is_surface: true,
      mode: 0,
      cod: 1,
    },
    {
      courier_company_id: 104,
      courier_name: 'Ekart Logistics',
      rate: 60,
      etd: '4-5 days',
      estimated_delivery_days: '4',
      etd_hours: 96,
      rating: 4.1,
      is_surface: true,
      mode: 0,
      cod: 0, // COD not available on this courier
    },
  ];

  // Intercept shiprocketService.client.get for testing
  const originalGet = shiprocketService.client.get;
  const originalLogin = shiprocketService.login;
  shiprocketService.login = async () => 'mock_test_jwt_token';

  shiprocketService.client.get = async (url, config) => {
    if (url.includes('/courier/serviceability/')) {
      const { pickup_postcode, delivery_postcode, cod } = config.params;
      if (!pickup_postcode || !delivery_postcode) {
        throw new Error('Invalid pincode parameters');
      }
      if (delivery_postcode === '999999') {
        // Non-serviceable pincode test
        return { data: { status: 200, data: { available_courier_companies: [] } } };
      }
      // If COD requested, filter out couriers that don't support COD
      const filtered = cod ? mockShiprocketCompanies.filter(c => c.cod === 1) : mockShiprocketCompanies;
      return {
        data: {
          status: 200,
          data: { available_courier_companies: filtered },
        },
      };
    }
    return { data: {} };
  };

  await itAsync('getAvailableCouriers returns all eligible carriers without hardcoding', async () => {
    const couriers = await shiprocketService.getAvailableCouriers({
      pickup_postcode: '343041',
      delivery_postcode: '122001',
      weight: 0.5,
      cod: false,
    });

    assert.strictEqual(couriers.length, 4, `Expected 4 couriers, got ${couriers.length}`);
    const names = couriers.map(c => c.courierName);
    assert.ok(names.includes('Delhivery Surface'));
    assert.ok(names.includes('Blue Dart Air Express'));
    assert.ok(names.includes('Amazon Shipping'));
    assert.ok(names.includes('Ekart Logistics'));
  });

  await itAsync('Separates COD vs Prepaid serviceability correctly', async () => {
    const codCouriers = await shiprocketService.getAvailableCouriers({
      pickup_postcode: '343041',
      delivery_postcode: '122001',
      weight: 0.5,
      cod: true,
    });

    // Ekart does not support COD in mock data
    assert.strictEqual(codCouriers.length, 3, 'Expected 3 COD eligible couriers');
    assert.ok(!codCouriers.some(c => c.courierName === 'Ekart Logistics'));
    assert.ok(codCouriers.every(c => c.codAvailable === true));
  });

  await itAsync('Determines recommended delivery partner based on rating and transit time', async () => {
    const couriers = await shiprocketService.getAvailableCouriers({
      pickup_postcode: '343041',
      delivery_postcode: '122001',
      weight: 0.5,
      cod: false,
    });

    const recommended = couriers.filter(c => c.isRecommended);
    assert.strictEqual(recommended.length, 1, 'Exactly one courier must be marked recommended');
    assert.strictEqual(couriers[0].isRecommended, true, 'Recommended courier must be sorted first');
  });

  await itAsync('Returns empty list gracefully when no couriers are serviceable', async () => {
    const couriers = await shiprocketService.getAvailableCouriers({
      pickup_postcode: '343041',
      delivery_postcode: '999999',
      weight: 0.5,
      cod: false,
    });
    assert.strictEqual(couriers.length, 0, 'Must return empty array for non-serviceable pincode');
  });

  await itAsync('checkServiceability maintains 100% backward compatibility returning top courier', async () => {
    const topCourier = await shiprocketService.checkServiceability({
      pickup_postcode: '343041',
      delivery_postcode: '122001',
      weight: 0.5,
      cod: false,
    });
    assert.ok(topCourier && topCourier.courierCompanyId, 'Top courier returned');
    assert.ok(topCourier.freightCharge > 0);
  });

  // ==========================================================================
  // SECTION 2: CRYPTOGRAPHIC QUOTE SIGNATURE & ANTI-TAMPERING INTEGRITY
  // ==========================================================================
  console.log(`\n${BOLD}━━ 2. Cryptographic Quote Signature & Anti-Tampering ━━━━━${RESET}`);

  const testVendorId = 'vendor_rapid_organic_123';
  const testCourierId = 101;
  const testCharge = 93;
  const testPincode = '122001';
  const validExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const validQuoteRef = generateCourierQuote({
    vendorId: testVendorId,
    courierCompanyId: testCourierId,
    customerShippingCharge: testCharge,
    deliveryPincode: testPincode,
    expiresAt: validExpiresAt,
  });

  it('Generates deterministic SHA256 HMAC quote reference', () => {
    assert.strictEqual(typeof validQuoteRef, 'string');
    assert.strictEqual(validQuoteRef.length, 64, 'SHA256 hex string must be 64 characters');
  });

  it('Verifies legitimate untampered quote successfully', () => {
    const check = verifyCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: testCourierId,
      customerShippingCharge: testCharge,
      deliveryPincode: testPincode,
      quoteRef: validQuoteRef,
      quoteExpiresAt: validExpiresAt,
    });
    assert.strictEqual(check.valid, true);
  });

  it('Rejects quote if customerShippingCharge is tampered by client (e.g. ₹93 -> ₹0)', () => {
    const tamperedCheck = verifyCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: testCourierId,
      customerShippingCharge: 0, // Tampered!
      deliveryPincode: testPincode,
      quoteRef: validQuoteRef,
      quoteExpiresAt: validExpiresAt,
    });
    assert.strictEqual(tamperedCheck.valid, false);
    assert.strictEqual(tamperedCheck.reason, 'QUOTE_TAMPERED');
  });

  it('Rejects quote if courierCompanyId is tampered', () => {
    const tamperedCheck = verifyCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: 999, // Tampered!
      customerShippingCharge: testCharge,
      deliveryPincode: testPincode,
      quoteRef: validQuoteRef,
      quoteExpiresAt: validExpiresAt,
    });
    assert.strictEqual(tamperedCheck.valid, false);
    assert.strictEqual(tamperedCheck.reason, 'QUOTE_TAMPERED');
  });

  it('Rejects expired quotes', () => {
    const expiredTimestamp = new Date(Date.now() - 1000).toISOString(); // 1 sec in past
    const expiredQuoteRef = generateCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: testCourierId,
      customerShippingCharge: testCharge,
      deliveryPincode: testPincode,
      expiresAt: expiredTimestamp,
    });
    const check = verifyCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: testCourierId,
      customerShippingCharge: testCharge,
      deliveryPincode: testPincode,
      quoteRef: expiredQuoteRef,
      quoteExpiresAt: expiredTimestamp,
    });
    assert.strictEqual(check.valid, false);
    assert.strictEqual(check.reason, 'QUOTE_EXPIRED');
  });

  it('Rejects quotes with missing reference credentials', () => {
    const check = verifyCourierQuote({
      vendorId: testVendorId,
      courierCompanyId: testCourierId,
      customerShippingCharge: testCharge,
      deliveryPincode: testPincode,
      quoteRef: null,
      quoteExpiresAt: validExpiresAt,
    });
    assert.strictEqual(check.valid, false);
    assert.strictEqual(check.reason, 'MISSING_QUOTE_REFERENCE');
  });

  // ==========================================================================
  // SECTION 3: CHECKOUT SHIPPING CALCULATION WITH SELECTED COURIERS
  // ==========================================================================
  console.log(`\n${BOLD}━━ 3. Checkout Shipping Engine with Selected Couriers ━━━━${RESET}`);

  const SiteSettings = require('../models/SiteSettings');
  const origSiteSettingsFindOne = SiteSettings.findOne;
  SiteSettings.findOne = () => ({
    lean: () => Promise.resolve({
      type: 'home',
      shippingConfig: {
        freeShippingThreshold: 999,
        platformHandlingFeeFlat: 25,
        platformHandlingFeePercent: 5,
        codSurcharge: 40,
        flatRateFallback: 66,
        weightPerItem: 0.5,
        isEnabled: true,
      },
    }),
  });

  const mockCartItems = [
    { product: 'prod_moringa', price: 399, quantity: 1 },
  ];

  // Mock DB models for calculateShipping
  const mockProduct = {
    _id: 'prod_moringa',
    name: 'Organic Moringa Powder 150g',
    price: 399,
    isVendorProduct: true,
    vendor: {
      _id: testVendorId,
      businessName: 'Rapid Organic',
      pickupAddress: { pincode: '343041' },
    },
  };

  const Product = require('../models/Product');
  const originalProductFind = Product.find;
  Product.find = () => ({
    populate: () => Promise.resolve([mockProduct]),
    lean: () => Promise.resolve([mockProduct]),
    then: resolve => resolve([mockProduct]),
  });

  await itAsync('Uses customer-selected courier when valid quote is provided', async () => {
    const selectedCouriers = {
      [testVendorId]: {
        courierCompanyId: 102, // Blue Dart Air Express
        courierName: 'Blue Dart Air Express',
        freightCharge: 110,
        customerShippingCharge: 141, // 110 + 31 handling fee
        serviceMode: 'Air',
        quoteRef: generateCourierQuote({
          vendorId: testVendorId,
          courierCompanyId: 102,
          customerShippingCharge: 141,
          deliveryPincode: testPincode,
          expiresAt: validExpiresAt,
        }),
        quoteExpiresAt: validExpiresAt,
      },
    };

    const res = await calculateShipping(mockCartItems, testPincode, 'Online', selectedCouriers);
    assert.strictEqual(res.totalShipping, 141, `Expected ₹141 for selected Blue Dart Air, got ${res.totalShipping}`);
    assert.strictEqual(res.vendorBreakdown[0].courierName, 'Blue Dart Air Express');
    assert.strictEqual(res.vendorBreakdown[0].selectedCourierCompanyId, 102);
    assert.strictEqual(res.vendorBreakdown[0].selectedCourierServiceMode, 'Air');
  });

  await itAsync('Falls back safely to verified default if selected courier quote is tampered', async () => {
    const tamperedCouriers = {
      [testVendorId]: {
        courierCompanyId: 102,
        courierName: 'Blue Dart Air Express',
        freightCharge: 110,
        customerShippingCharge: 0, // Tampered ₹0!
        serviceMode: 'Air',
        quoteRef: 'fake_tampered_quote_ref',
        quoteExpiresAt: validExpiresAt,
      },
    };

    const res = await calculateShipping(mockCartItems, testPincode, 'Online', tamperedCouriers);
    // Platform protects itself: does NOT grant ₹0 shipping on under ₹999 order with invalid quote
    assert.ok(res.totalShipping > 0, 'Tampered quote must NOT result in ₹0 shipping');
    assert.strictEqual(res.vendorBreakdown[0].courierQuoteReference, null, 'Tampered quote reference discarded');
  });

  await itAsync('Applies free-shipping policy correctly for orders >= ₹999', async () => {
    const freeShippingCart = [
      { product: 'prod_moringa', price: 999, quantity: 1 },
    ];
    Product.find = () => ({
      populate: () => Promise.resolve([{ ...mockProduct, price: 999 }]),
      lean: () => Promise.resolve([{ ...mockProduct, price: 999 }]),
      then: resolve => resolve([{ ...mockProduct, price: 999 }]),
    });

    const res = await calculateShipping(freeShippingCart, testPincode, 'Online');
    assert.strictEqual(res.isFreeShipping, true);
    assert.strictEqual(res.totalShipping, 0, 'Customer pays ₹0 shipping on orders >= ₹999');
    assert.strictEqual(res.vendorBreakdown[0].shippingSubsidy, 66, 'Platform subsidizes shipping');
  });

  // ==========================================================================
  // SECTION 4: SHIPROCKET SHIPMENT CREATION & AWB ASSIGNMENT WITH COURIER ID
  // ==========================================================================
  console.log(`\n${BOLD}━━ 4. Shiprocket Shipment Creation & Explicit Courier ID ━${RESET}`);

  let lastAwbPayload = null;
  shiprocketService.client.post = async (url, data, config) => {
    if (url.includes('/courier/assign/awb')) {
      lastAwbPayload = data;
      if (data.courier_id === '9999') {
        // Mock carrier assignment failure
        return {
          data: {
            response: {
              data: {
                awb_assign_error: 'Selected carrier has zero serviceability quota currently',
              },
            },
          },
        };
      }
      return {
        data: {
          response: {
            data: {
              awb_code: 'TEST_AWB_987654321',
              courier_name: 'Blue Dart Air Express',
              courier_company_id: data.courier_id || '101',
            },
          },
        },
      };
    }
    if (url.includes('/orders/create/adhoc')) {
      return {
        data: {
          order_id: 'SR_ORD_12345',
          shipment_id: 'SR_SHP_67890',
        },
      };
    }
    if (url.includes('/courier/generate/pickup')) {
      return {
        data: {
          pickup_status: 1,
          response: {
            pickup_token_number: 'PK_TKN_555',
            pickup_scheduled_date: '2026-11-26',
          },
        },
      };
    }
    return { data: {} };
  };

  // Mock pickup verification
  shiprocketService.verifyPickupLocation = async () => ({
    verified: true,
    locationName: 'Rapid_Organic_Sanchore',
    isPendingPhone: false,
  });

  await itAsync('Explicitly passes selected courier_id to Shiprocket /courier/assign/awb', async () => {
    const mockVendorOrder = {
      _id: 'vo_order_123',
      selectedCourierCompanyId: 102, // Blue Dart Air
      selectedCourierName: 'Blue Dart Air Express',
      subtotal: 399,
      customerShippingCharge: 141,
      items: [{ name: 'Moringa Powder', quantity: 1, price: 399, weight: 0.5 }],
      shippingAddress: {
        name: 'Rajesh Thakur',
        postalCode: '122001',
        city: 'Gurugram',
        state: 'Haryana',
        address: 'Sector 43',
        phone: '9876543210',
      },
      save: async () => {},
    };

    const mockOrder = {
      _id: 'ord_main_123',
      isPaid: true,
      shippingAddress: mockVendorOrder.shippingAddress,
    };

    const mockVendor = {
      _id: testVendorId,
      businessName: 'Rapid Organic',
      shiprocket_pickup_code: 'Rapid_Organic_Sanchore',
    };

    const result = await shiprocketService.createShipment(mockVendorOrder, mockOrder, mockVendor);

    assert.ok(lastAwbPayload, 'AWB assignment payload was dispatched');
    assert.strictEqual(lastAwbPayload.shipment_id, 'SR_SHP_67890');
    assert.strictEqual(lastAwbPayload.courier_id, '102', 'Explicit customer courier_id must be sent to Shiprocket');
    assert.strictEqual(result.awbCode, 'TEST_AWB_987654321');
  });

  await itAsync('Records failure and prevents silent carrier substitution if selected courier fails', async () => {
    const mockFailingVendorOrder = {
      _id: 'vo_order_fail',
      selectedCourierCompanyId: 9999, // Triggers error in our mock
      selectedCourierName: 'Unavailable Partner',
      subtotal: 399,
      customerShippingCharge: 100,
      items: [{ name: 'Moringa Powder', quantity: 1, price: 399, weight: 0.5 }],
      shippingAddress: {
        name: 'Rajesh Thakur',
        postalCode: '122001',
        city: 'Gurugram',
        state: 'Haryana',
        address: 'Sector 43',
        phone: '9876543210',
      },
      courierAssignmentStatus: 'pending',
      courierAssignmentFailureReason: null,
      save: async function() { this.saved = true; },
    };

    const mockOrder = {
      _id: 'ord_main_fail',
      isPaid: true,
      shippingAddress: mockFailingVendorOrder.shippingAddress,
    };

    const mockVendor = {
      _id: testVendorId,
      businessName: 'Rapid Organic',
      shiprocket_pickup_code: 'Rapid_Organic_Sanchore',
    };

    let threw = false;
    try {
      await shiprocketService.createShipment(mockFailingVendorOrder, mockOrder, mockVendor);
    } catch (e) {
      threw = true;
    }

    assert.strictEqual(threw, true, 'Must throw when selected courier assignment fails');
    assert.strictEqual(mockFailingVendorOrder.courierAssignmentStatus, 'failed');
    assert.ok(mockFailingVendorOrder.courierAssignmentFailureReason.includes('zero serviceability quota'));
    assert.strictEqual(mockFailingVendorOrder.saved, true, 'VendorOrder failure state persisted');
  });

  // Restore mocks
  shiprocketService.client.get = originalGet;
  Product.find = originalProductFind;

  // ==========================================================================
  // FINAL SUMMARY
  // ==========================================================================
  console.log(`\n${BOLD}============================================================${RESET}`);
  console.log(`${BOLD}TEST RUN COMPLETE: ${GREEN}${passed} Passed${RESET}, ${failed > 0 ? RED : GREEN}${failed} Failed${RESET}`);
  console.log(`${BOLD}============================================================${RESET}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

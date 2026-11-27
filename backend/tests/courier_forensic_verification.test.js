const assert = require('assert');
const shiprocketService = require('../services/shiprocketService');

async function runForensicTestSuite() {
  console.log('\n============================================================');
  console.log('🔍 SHIPROCKET COURIER FORENSIC VERIFICATION SUITE');
  console.log('============================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✓ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ FAIL: ${name}`);
      console.error(`    -> ${err.message}`);
      failed++;
    }
  }

  // 1. Recommendation engine test
  await test('Recommendation engine marks exactly 1 courier and preserves all others', async () => {
    const origLogin = shiprocketService.login;
    const origGet = shiprocketService.client.get;
    shiprocketService.login = async () => 'mock_token_123';
    shiprocketService.client.get = async () => ({
      data: {
        status: 200,
        data: {
          available_courier_companies: [
            { courier_company_id: 10, courier_name: 'Delhivery Air', rate: 79.72, rating: 3.67, etd: 'Nov 27, 2026', estimated_delivery_days: 2, is_surface: false },
            { courier_company_id: 43, courier_name: 'Delhivery Surface', rate: 79.72, rating: 3.67, etd: 'Nov 27, 2026', estimated_delivery_days: 2, is_surface: true },
            { courier_company_id: 142, courier_name: 'Amazon Prepaid Surface 500g', rate: 79.72, rating: 2.67, etd: 'Nov 27, 2026', estimated_delivery_days: 2, is_surface: true },
            { courier_company_id: 15061, courier_name: 'Rocket Xpress', rate: 100.12, rating: 4.5, etd: 'Nov 28, 2026', estimated_delivery_days: 3, is_surface: true },
          ]
        }
      }
    });

    try {
      const couriers = await shiprocketService.getAvailableCouriers({
        pickup_postcode: '122009',
        delivery_postcode: '122001',
        weight: 0.5,
        cod: false,
      });

      assert.strictEqual(couriers.length, 4, 'Should preserve all 4 couriers returned by Shiprocket');
      const recommended = couriers.filter(c => c.isRecommended);
      assert.strictEqual(recommended.length, 1, 'Exactly one courier must be recommended');
      assert.strictEqual(couriers[0].isRecommended, true, 'Recommended courier must be first in list');
    } finally {
      shiprocketService.login = origLogin;
      shiprocketService.client.get = origGet;
    }
  });

  // 2. Single-carrier lane test
  await test('Single-carrier lane (e.g. PIN 122102) returns 1 courier with recommended badge without failing', async () => {
    const origLogin = shiprocketService.login;
    const origGet = shiprocketService.client.get;
    shiprocketService.login = async () => 'mock_token_123';
    shiprocketService.client.get = async () => ({
      data: {
        status: 200,
        data: {
          available_courier_companies: [
            { courier_company_id: 142, courier_name: 'Amazon Prepaid Surface 500g', rate: 79.72, rating: 2.83, etd: 'Nov 27, 2026', estimated_delivery_days: 2, is_surface: true },
          ]
        }
      }
    });

    try {
      const couriers = await shiprocketService.getAvailableCouriers({
        pickup_postcode: '122009',
        delivery_postcode: '122102',
        weight: 0.5,
        cod: false,
      });

      assert.strictEqual(couriers.length, 1, 'Must return exactly 1 courier when Shiprocket provides 1');
      assert.strictEqual(couriers[0].courierCompanyId, 142);
      assert.strictEqual(couriers[0].courierName, 'Amazon Prepaid Surface 500g');
      assert.strictEqual(couriers[0].isRecommended, true, 'Sole carrier must be flagged as recommended');
    } finally {
      shiprocketService.login = origLogin;
      shiprocketService.client.get = origGet;
    }
  });

  // 3. Pricing and fee calculation test
  await test('Handling fee math (Base 79.72 + Flat 25 + 5% = 109) matches staging observation', async () => {
    const freightCharge = 79.72;
    const platformHandlingFeeFlat = 25;
    const platformHandlingFeePercent = 5;

    const handlingFee = Math.round(platformHandlingFeeFlat + (freightCharge * platformHandlingFeePercent / 100));
    const customerShippingCharge = Math.round(freightCharge + handlingFee);

    assert.strictEqual(handlingFee, 29, 'Handling fee must be 29');
    assert.strictEqual(customerShippingCharge, 109, 'Customer shipping charge must be exactly 109');
  });

  console.log('\n============================================================');
  console.log(`TEST RUN COMPLETE: ${passed} Passed, ${failed} Failed`);
  console.log('============================================================\n');

  if (failed > 0) process.exit(1);
}

runForensicTestSuite().catch(console.error);

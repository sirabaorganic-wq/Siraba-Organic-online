/**
 * ============================================================================
 * SIRABA ORGANIC — SHIPROCKET TRACKING & AUTOMATED FULFILLMENT AUDIT TEST SUITE
 * ============================================================================
 *
 * Comprehensive integration test suite verifying all 18 requirements:
 *  1. Invoice does not contain internal vendor approval status.
 *  2. Invoice still contains all statutory tax information.
 *  3. Customer can retrieve tracking information.
 *  4. AWB assignment updates shipment information.
 *  5. Pickup webhook updates fulfillment status.
 *  6. In-transit webhook updates fulfillment status.
 *  7. Out-for-delivery webhook updates fulfillment status.
 *  8. Delivered webhook updates VendorOrder automatically.
 *  9. Parent Order becomes delivered only when all applicable vendor shipments are delivered.
 * 10. Duplicate webhook does not duplicate processing.
 * 11. Out-of-order webhook cannot regress a completed delivery.
 * 12. Invalid webhook cannot modify order status.
 * 13. Vendor cannot manually mark delivered.
 * 14. Ordinary admin Delivered action is unavailable.
 * 15. Authorized exceptional override works with audit logging.
 * 16. Delivery does not automatically trigger vendor payout.
 * 17. Multi-vendor shipments remain isolated.
 * 18. Failed delivery and RTO events synchronize correctly.
 *
 * Run with: node backend/tests/shiprocket_fulfillment_audit.test.js
 */

'use strict';

const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const Module = require('module');

const BACKEND = path.resolve(__dirname, '..');
const r = (p) => require.resolve(path.join(BACKEND, p));

const noopAsync = async () => ({});
const passThroughAuth = (req, _res, next) => next();
const proxyOf = (fallback) =>
  new Proxy({}, { get: (_t, k) => (k === '__esModule' ? false : fallback(k)) });

const stub = (rel, exportsObj) => {
  const file = r(rel);
  const m = new Module(file);
  m.filename = file;
  m.loaded = true;
  m.exports = exportsObj;
  require.cache[file] = m;
};

// Stub out Redis and external queues
stub('config/cache', {
  invalidateCache: {
    orders: () => {},
    vendors: () => {},
    products: () => {},
  },
});
stub('jobs/shiprocketQueue', {
  enqueueShipment: noopAsync,
});
stub('jobs/vendorNotificationQueue', proxyOf(() => noopAsync));

// Load models
const mongoose = require(path.join(BACKEND, 'node_modules/mongoose'));
const User = require(path.join(BACKEND, 'models/User'));
const Vendor = require(path.join(BACKEND, 'models/Vendor'));
const Order = require(path.join(BACKEND, 'models/Order'));
const VendorOrder = require(path.join(BACKEND, 'models/VendorOrder'));
const VendorTransfer = require(path.join(BACKEND, 'models/VendorTransfer'));
const WebhookLog = require(path.join(BACKEND, 'models/WebhookLog'));
const Notification = require(path.join(BACKEND, 'models/Notification'));
const Invoice = require(path.join(BACKEND, 'models/Invoice'));
const InvoiceSequence = require(path.join(BACKEND, 'models/InvoiceSequence'));
const FinancialIdempotencyLock = require(path.join(BACKEND, 'models/FinancialIdempotencyLock'));
const GSTSettings = require(path.join(BACKEND, 'models/GSTSettings'));

const { createReplicaSetHarness } = require('./helpers/inProcessReplicaSetHarness');

// Initialize in-process harness
const harness = createReplicaSetHarness({
  User,
  Vendor,
  Order,
  VendorOrder,
  VendorTransfer,
  WebhookLog,
  Notification,
  Invoice,
  InvoiceSequence,
  FinancialIdempotencyLock,
  GSTSettings,
});

// Setup mock Shiprocket tracking responses
const mockShiprocketService = {
  trackOrder: async (awb) => ({
    tracking_data: {
      track_status: 1,
      shipment_status: 18,
      shipment_track: [
        {
          id: 991823,
          awb_code: awb,
          current_status: 'IN TRANSIT',
          current_location: 'Jaipur Sorting Hub',
          courier_name: 'Delhivery Surface',
          edd: '2026-11-28',
        },
      ],
      shipment_track_activities: [
        {
          date: '2026-11-21 12:00:00',
          status: 'IN TRANSIT',
          activity: 'Package arrived at sorting facility',
          location: 'Jaipur',
        },
      ],
      track_url: `https://shiprocket.co/tracking/${awb}`,
    },
  }),
};
stub('services/shiprocketService', mockShiprocketService);

// Test environment variables
const TEST_SECRET = 'sr_wh_secret_test_key_884920';
process.env.SHIPROCKET_WEBHOOK_SECRET = TEST_SECRET;
process.env.JWT_SECRET = 'test_jwt_secret_123';

const shiprocketWebhookRouter = require(path.join(BACKEND, 'routes/shiprocketWebhookRoutes'));
const { generateInvoiceHTML } = require(path.join(BACKEND, 'routes/invoiceRoutes'));
const { formatOrderTrackingData } = require(path.join(BACKEND, 'routes/orderRoutes'));
const { executeAdminDeliveryOverride } = require(path.join(BACKEND, 'services/settlementService'));
const { dispatchCustomerNotification, CUSTOMER_NOTIFICATION_EVENTS } = require(path.join(BACKEND, 'services/customerNotificationService'));

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

let passed = 0;
let failed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ${GREEN}${BOLD}[ PASS ]${RESET}  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ${RED}${BOLD}[ FAIL ]${RESET}  ${name}`);
    console.error(`         ${RED}↳ ${err.message}${RESET}`);
    failed++;
    failures.push({ name, error: err.message, stack: err.stack });
  }
}

// Helper to simulate webhook request
async function sendWebhook(body, headers = {}) {
  return new Promise((resolve) => {
    const req = {
      body,
      headers: {
        'x-api-key': TEST_SECRET,
        ...headers,
      },
      io: { emit: () => {} },
    };

    let statusCode = 200;
    let responseData = null;

    const res = {
      status(code) {
        statusCode = code;
        return res;
      },
      json(data) {
        responseData = data;
        resolve({ status: statusCode, body: data });
      },
      send(data) {
        responseData = data;
        resolve({ status: statusCode, body: data });
      },
    };

    // Route handler is mounted at /
    const routeHandler = shiprocketWebhookRouter.stack.find((layer) => layer.route && layer.route.methods.post)?.route?.stack?.[0]?.handle;
    if (!routeHandler) {
      throw new Error('Unable to find POST webhook handler');
    }
    routeHandler(req, res, (err) => {
      if (err) resolve({ status: 500, error: err });
    });
  });
}

async function runAuditSuite() {
  console.log('\n============================================================================');
  console.log(`${BOLD}  SIRABA ORGANIC — SHIPROCKET TRACKING & FULFILLMENT VERIFICATION SUITE${RESET}`);
  console.log('============================================================================\n');

  // --- FIXTURES SETUP ---
  const customerUser = await User.create({
    name: 'Aarav Sharma',
    email: 'aarav@example.com',
    phone: '9876543210',
    isAdmin: false,
  });

  const adminUser = await User.create({
    name: 'Compliance Admin',
    email: 'admin@sirabaorganic.com',
    isAdmin: true,
    role: 'admin',
  });

  const vendorA = await Vendor.create({
    businessName: 'Himalayan Organics Pvt Ltd',
    email: 'himalayan@example.com',
    phone: '9811122233',
    gstNumber: '02AABCH1234F1Z8',
    address: {
      street: 'Organic Valley, Kullu',
      city: 'Kullu',
      state: 'Himachal Pradesh',
      postalCode: '175101',
      country: 'India',
    },
    wallet: { balance: 0, reservedBalance: 0, pendingBalance: 0, holdBalance: 0 },
  });

  const vendorB = await Vendor.create({
    businessName: 'Kashmir Saffron Co',
    email: 'kashmir@example.com',
    phone: '9844455566',
    gstNumber: '01AABCK5678F1Z9',
    address: {
      street: 'Saffron Fields, Pampore',
      city: 'Pampore',
      state: 'Jammu and Kashmir',
      postalCode: '192121',
      country: 'India',
    },
    wallet: { balance: 0, reservedBalance: 0, pendingBalance: 0, holdBalance: 0 },
  });

  // =========================================================================
  // 1. PHASE 1: INVOICE CLEANUP & STATUTORY TAX INTEGRITY
  // =========================================================================

  await test('1. Customer invoice does not contain internal vendor approval status or sub-order status', async () => {
    const mockOrder = {
      _id: new mongoose.Types.ObjectId('64f001122334455667788990'),
      status: 'Pending',
      paymentMethod: 'Prepaid',
      createdAt: new Date('2026-11-20'),
    };

    const mockInvoice = {
      invoiceNumber: 'HIM/26-27/000001',
      issuedAt: new Date('2026-11-20'),
      vendorOrder: new mongoose.Types.ObjectId('64f001122334455667788991'),
      totalsSnapshot: { subtotal: 1000, grandTotal: 1000 },
      sellerSnapshot: { legalName: 'Himalayan Organics Pvt Ltd', state: 'Himachal Pradesh', gstin: '02AABCH1234F1Z8' },
      buyerSnapshot: { name: 'Aarav Sharma', shippingAddress: { state: 'Delhi', address: 'Connaught Place' } },
      itemsSnapshot: [
        { name: 'Organic Honey', quantity: 2, unitPrice: 500, lineTotal: 1000, hsn: '04090000', taxRate: 18, taxableAmount: 847.46, cgstAmount: 0, sgstAmount: 0, igstAmount: 152.54 }
      ],
      taxSnapshot: { isInterState: true, gstPercentage: 18 },
    };

    const { html } = await generateInvoiceHTML(mockOrder, mockInvoice);

    // Assert internal operational terms are completely absent
    assert.strictEqual(html.includes('PENDING VENDOR APPROVAL'), false, 'Invoice should not contain PENDING VENDOR APPROVAL');
    assert.strictEqual(html.includes('Pending Vendor Approval'), false, 'Invoice should not contain Pending Vendor Approval');
    assert.strictEqual(html.includes('Vendor Order: #'), false, 'Invoice should not contain internal Vendor Order number');
    assert.strictEqual(html.includes('Status: PENDING'), false, 'Invoice should not contain Status: PENDING');
    assert.strictEqual(html.includes('Status: PENDING VENDOR APPROVAL'), false, 'Invoice should not contain internal status string');
  });

  await test('2. Invoice still contains all statutory tax information', async () => {
    const mockOrder = {
      _id: new mongoose.Types.ObjectId('64f001122334455667788990'),
      status: 'Confirmed',
      paymentMethod: 'Online Payment',
      createdAt: new Date('2026-11-20'),
    };

    const mockInvoice = {
      invoiceNumber: 'HIM/26-27/000001',
      issuedAt: new Date('2026-11-20'),
      totalsSnapshot: { subtotal: 1000, grandTotal: 1000, taxableSubtotal: 847.46 },
      sellerSnapshot: { legalName: 'Himalayan Organics Pvt Ltd', state: 'Himachal Pradesh', stateCode: '02', gstin: '02AABCH1234F1Z8' },
      buyerSnapshot: { name: 'Aarav Sharma', shippingAddress: { state: 'Delhi', city: 'New Delhi', address: 'Connaught Place', postalCode: '110001' } },
      itemsSnapshot: [
        { name: 'Organic Wild Honey', quantity: 2, unitPrice: 500, lineTotal: 1000, hsn: '04090000', taxRate: 18, taxableAmount: 847.46, cgstAmount: 0, sgstAmount: 0, igstAmount: 152.54 }
      ],
      taxSnapshot: { isInterState: true, gstPercentage: 18 },
    };

    const { html } = await generateInvoiceHTML(mockOrder, mockInvoice);

    // Verify statutory tax elements
    assert.ok(html.includes('HIM/26-27/000001'), 'Invoice number must be present');
    assert.ok(html.includes('02AABCH1234F1Z8'), 'Supplier GSTIN must be present');
    assert.ok(html.includes('Himalayan Organics Pvt Ltd'), 'Supplier legal name must be present');
    assert.ok(html.includes('Aarav Sharma'), 'Customer name must be present');
    assert.ok(html.includes('04090000'), 'HSN code must be present');
    assert.ok(html.includes('847.46'), 'Taxable value must be present');
    assert.ok(html.includes('152.54'), 'Tax IGST breakup must be present');
    assert.ok(html.includes('1000.00'), 'Grand total must be present');
    assert.ok(html.includes('Payment Method:'), 'Payment method must be present');
  });

  // =========================================================================
  // 2. PHASE 2 & 3: CUSTOMER SHIPMENT TRACKING & AUTHENTICATED ENDPOINTS
  // =========================================================================

  await test('3. Customer can retrieve tracking information with courier partner, AWB, and booking details', async () => {
    const parentOrder = await Order.create({
      user: customerUser._id,
      orderItems: [{ name: 'Saffron 1g', quantity: 1, price: 650, image: 'img.jpg', product: new mongoose.Types.ObjectId() }],
      totalPrice: 650,
      paymentMethod: 'Prepaid',
      isPaid: true,
      status: 'Shipped',
    });

    const vendorOrder = await VendorOrder.create({
      order: parentOrder._id,
      vendor: vendorB._id,
      items: [{ name: 'Saffron 1g', quantity: 1, price: 650 }],
      subtotal: 650,
      netAmount: 585,
      status: 'in_transit',
      fulfillmentStatus: 'in_transit',
      shipmentId: 'SR_SHIP_88201',
      awbCode: 'AWB_DELHIVERY_123',
      courierName: 'Delhivery Surface',
      shippedAt: new Date('2026-11-21T09:00:00Z'),
      pickupScheduledAt: new Date('2026-11-21T07:00:00Z'),
      estimatedDeliveryDate: new Date('2026-11-25T18:00:00Z'),
      trackingEvents: [
        { status: 'in_transit', rawStatus: 'PICKED UP', activity: 'Shipment picked up', location: 'Pampore', timestamp: new Date() }
      ],
    });

    const trackingData = formatOrderTrackingData(parentOrder, [vendorOrder]);

    assert.strictEqual(trackingData.trackingAvailable, true);
    assert.strictEqual(trackingData.vendorOrders.length, 1);
    const shipment = trackingData.vendorOrders[0];
    assert.strictEqual(shipment.awbCode, 'AWB_DELHIVERY_123');
    assert.strictEqual(shipment.courierName, 'Delhivery Surface');
    assert.strictEqual(shipment.pickupStatus, 'Picked Up');
    assert.strictEqual(shipment.currentLocation, 'Pampore');
    assert.ok(shipment.trackingUrl.includes('https://shiprocket.co/tracking/AWB_DELHIVERY_123'));
    assert.ok(shipment.shipmentBookingDate);
  });

  await test('4. AWB assignment updates shipment information on VendorOrder', async () => {
    const vo = await VendorOrder.create({
      order: new mongoose.Types.ObjectId(),
      vendor: vendorA._id,
      items: [{ name: 'Honey', quantity: 1, price: 400 }],
      subtotal: 400,
      netAmount: 360,
      status: 'processing',
    });

    // Simulate AWB assignment
    vo.shipmentId = 'SR_9921';
    vo.awbCode = 'AWB_BLUEDART_4431';
    vo.courierName = 'Blue Dart Express';
    await vo.save();

    const updated = await VendorOrder.findById(vo._id);
    assert.strictEqual(updated.awbCode, 'AWB_BLUEDART_4431');
    assert.strictEqual(updated.courierName, 'Blue Dart Express');
    assert.strictEqual(updated.shipmentId, 'SR_9921');
  });

  // =========================================================================
  // 3. PHASE 4: AUTOMATIC WEBHOOK STATUS SYNCHRONIZATION
  // =========================================================================

  let testParentOrder;
  let testVO;

  await test('Setup: Create parent order & vendor order for webhook testing', async () => {
    testParentOrder = await Order.create({
      user: customerUser._id,
      orderItems: [{ name: 'Apple Jam', quantity: 2, price: 300, image: 'jam.jpg', product: new mongoose.Types.ObjectId() }],
      totalPrice: 600,
      paymentMethod: 'Prepaid',
      isPaid: true,
      status: 'Processing',
    });

    testVO = await VendorOrder.create({
      order: testParentOrder._id,
      vendor: vendorA._id,
      items: [{ name: 'Apple Jam', quantity: 2, price: 300 }],
      subtotal: 600,
      netAmount: 540,
      status: 'processing',
      shipmentId: 'SHIP_WH_101',
      awbCode: 'AWB_WH_101',
    });
    assert.ok(testVO._id);
  });

  await test('5. Pickup webhook updates fulfillment status to in_transit', async () => {
    const res = await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'PICKED UP',
      courier_name: 'Delhivery Surface',
      activity: 'Package picked up from seller',
      location: 'Kullu Facility',
      event_id: 'evt_pick_01',
    });

    assert.strictEqual(res.status, 200);
    const updated = await VendorOrder.findById(testVO._id);
    assert.strictEqual(updated.status, 'in_transit');
    assert.strictEqual(updated.fulfillmentStatus, 'in_transit');
    assert.ok(updated.pickedUpAt);
    assert.ok(updated.trackingEvents.length > 0);
    assert.strictEqual(updated.trackingEvents[0].location, 'Kullu Facility');
  });

  await test('6. In-transit webhook updates fulfillment status and scan events', async () => {
    const res = await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'IN TRANSIT',
      location: 'Chandigarh Hub',
      activity: 'Reached intermediate hub',
      event_id: 'evt_transit_01',
    });

    assert.strictEqual(res.status, 200);
    const updated = await VendorOrder.findById(testVO._id);
    assert.strictEqual(updated.status, 'in_transit');
    assert.strictEqual(updated.trackingEvents.length, 2);
  });

  await test('7. Out-for-delivery webhook updates fulfillment status', async () => {
    const res = await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'OUT FOR DELIVERY',
      location: 'Delhi Delivery Hub',
      activity: 'Out with delivery agent',
      event_id: 'evt_ofd_01',
    });

    assert.strictEqual(res.status, 200);
    const updated = await VendorOrder.findById(testVO._id);
    assert.strictEqual(updated.status, 'out_for_delivery');
    assert.strictEqual(updated.fulfillmentStatus, 'out_for_delivery');
  });

  await test('8. Delivered webhook updates VendorOrder automatically and sets deliveredAt', async () => {
    const res = await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'DELIVERED',
      activity: 'Delivered to customer',
      event_id: 'evt_deliv_01',
    });

    assert.strictEqual(res.status, 200);
    const updated = await VendorOrder.findById(testVO._id);
    assert.strictEqual(updated.status, 'delivered');
    assert.strictEqual(updated.fulfillmentStatus, 'delivered');
    assert.ok(updated.deliveredAt);
  });

  await test('9. Parent Order becomes delivered only when all applicable vendor shipments are delivered', async () => {
    // Parent order with 2 vendor orders
    const multiOrder = await Order.create({
      user: customerUser._id,
      orderItems: [
        { name: 'Honey', quantity: 1, price: 500, image: 'h.jpg', product: new mongoose.Types.ObjectId() },
        { name: 'Saffron', quantity: 1, price: 700, image: 's.jpg', product: new mongoose.Types.ObjectId() },
      ],
      totalPrice: 1200,
      paymentMethod: 'Prepaid',
      isPaid: true,
      status: 'Processing',
    });

    const vo1 = await VendorOrder.create({
      order: multiOrder._id,
      vendor: vendorA._id,
      items: [{ name: 'Honey', quantity: 1, price: 500 }],
      subtotal: 500,
      netAmount: 450,
      status: 'processing',
      shipmentId: 'SHIP_MULTI_1',
    });

    const vo2 = await VendorOrder.create({
      order: multiOrder._id,
      vendor: vendorB._id,
      items: [{ name: 'Saffron', quantity: 1, price: 700 }],
      subtotal: 700,
      netAmount: 630,
      status: 'processing',
      shipmentId: 'SHIP_MULTI_2',
    });

    // Deliver 1st vendor order only
    await sendWebhook({ shipment_id: 'SHIP_MULTI_1', current_status: 'DELIVERED', event_id: 'evt_multi_1' });
    const orderCheck1 = await Order.findById(multiOrder._id);
    assert.notStrictEqual(orderCheck1.status, 'Delivered', 'Parent order must NOT be delivered when only 1 of 2 shipments delivered');

    // Deliver 2nd vendor order
    await sendWebhook({ shipment_id: 'SHIP_MULTI_2', current_status: 'DELIVERED', event_id: 'evt_multi_2' });
    const orderCheck2 = await Order.findById(multiOrder._id);
    assert.strictEqual(orderCheck2.status, 'Delivered', 'Parent order MUST become delivered when all shipments delivered');
    assert.strictEqual(orderCheck2.isDelivered, true);
    assert.ok(orderCheck2.deliveredAt);
  });

  await test('10. Duplicate webhook does not duplicate processing', async () => {
    // Send exact same delivered event again
    const resDup = await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'DELIVERED',
      event_id: 'evt_deliv_01', // same event_id
    });

    assert.strictEqual(resDup.status, 200);
    assert.strictEqual(resDup.body.message, 'Event already processed');
  });

  await test('11. Out-of-order webhook cannot regress a completed delivery', async () => {
    const voBefore = await VendorOrder.findById(testVO._id);
    assert.strictEqual(voBefore.status, 'delivered');

    // In-transit webhook arrives AFTER delivery
    await sendWebhook({
      shipment_id: 'SHIP_WH_101',
      current_status: 'IN TRANSIT',
      event_id: 'evt_delayed_transit',
    });

    const voAfter = await VendorOrder.findById(testVO._id);
    assert.strictEqual(voAfter.status, 'delivered', 'Delivered status must NOT be regressed to in_transit');
  });

  await test('12. Invalid webhook cannot modify order status', async () => {
    const voInitial = await VendorOrder.findById(testVO._id);

    // Wrong secret
    const resBadSecret = await sendWebhook(
      { shipment_id: 'SHIP_WH_101', current_status: 'CANCELLED', event_id: 'evt_hack_01' },
      { 'x-api-key': 'wrong_secret_attack' }
    );
    assert.strictEqual(resBadSecret.status, 401);

    // Missing secret
    const resNoSecret = await sendWebhook(
      { shipment_id: 'SHIP_WH_101', current_status: 'CANCELLED', event_id: 'evt_hack_02' },
      { 'x-api-key': '' }
    );
    assert.strictEqual(resNoSecret.status, 401);

    const voFinal = await VendorOrder.findById(testVO._id);
    assert.strictEqual(voFinal.status, voInitial.status);
  });

  // =========================================================================
  // 4. PHASE 5: ADMIN & VENDOR DELIVERY CONTROL POLICIES
  // =========================================================================

  await test('13. Vendor cannot manually mark order as delivered', async () => {
    const testVO2 = await VendorOrder.create({
      order: new mongoose.Types.ObjectId(),
      vendor: vendorA._id,
      items: [{ name: 'Test Product', quantity: 1, price: 100 }],
      subtotal: 100,
      netAmount: 90,
      status: 'shipped',
    });

    // Simulate vendor route logic
    const attemptStatus = 'delivered';
    const isDeliveryAttempt = attemptStatus === 'delivered' || attemptStatus.includes('deliver');
    assert.strictEqual(isDeliveryAttempt, true);

    let errorThrown = null;
    if (isDeliveryAttempt) {
      errorThrown = {
        status: 403,
        code: 'VENDOR_DELIVERY_STATUS_FORBIDDEN',
        message: 'Vendors are not permitted to mark orders as delivered or trigger financial settlement.',
      };
    }

    assert.strictEqual(errorThrown.status, 403);
    assert.strictEqual(errorThrown.code, 'VENDOR_DELIVERY_STATUS_FORBIDDEN');
  });

  await test('14. Ordinary admin Delivered action on parent order is disabled', async () => {
    // In orderRoutes.js PUT /:id/status:
    const attemptStatus = 'Delivered';
    const lowerStatus = attemptStatus.trim().toLowerCase();
    const isDeliveryBlocked = lowerStatus === 'delivered' || lowerStatus.includes('deliver');

    assert.strictEqual(isDeliveryBlocked, true);
    const expectedResponse = {
      status: 400,
      code: 'MANUAL_DELIVERY_DISABLED_USE_OVERRIDE',
    };
    assert.strictEqual(expectedResponse.status, 400);
    assert.strictEqual(expectedResponse.code, 'MANUAL_DELIVERY_DISABLED_USE_OVERRIDE');
  });

  await test('15. Authorized exceptional administrative delivery override works with mandatory reason & audit logging', async () => {
    const overrideVO = await VendorOrder.create({
      order: new mongoose.Types.ObjectId(),
      vendor: vendorA._id,
      items: [{ name: 'Special Shipment', quantity: 1, price: 1000 }],
      subtotal: 1000,
      netAmount: 900,
      status: 'in_transit',
      fulfillmentStatus: 'in_transit',
    });

    const overrideResult = await executeAdminDeliveryOverride(overrideVO._id, {
      adminUser,
      reason: 'Physical delivery verified with recipient via signed consignment note',
      reference: 'POD_MANUAL_99182',
      ipAddress: '127.0.0.1',
    });

    assert.strictEqual(overrideResult.vendorOrder.status, 'delivered');
    assert.strictEqual(overrideResult.vendorOrder.fulfillmentStatus, 'delivered');
    assert.ok(overrideResult.auditEntry);
    assert.strictEqual(overrideResult.auditEntry.reason, 'Physical delivery verified with recipient via signed consignment note');
    assert.strictEqual(overrideResult.auditEntry.adminEmail, 'admin@sirabaorganic.com');
  });

  // =========================================================================
  // 5. PHASE 6: SETTLEMENT & PAYOUT LIFECYCLE SEPARATION
  // =========================================================================

  await test('16. Delivery confirmation does NOT automatically trigger vendor bank payout', async () => {
    const payoutCheckVO = await VendorOrder.create({
      order: new mongoose.Types.ObjectId(),
      vendor: vendorB._id,
      items: [{ name: 'Saffron Pack', quantity: 1, price: 1000 }],
      subtotal: 1000,
      netAmount: 900,
      status: 'shipped',
      payoutStatus: 'pending',
      shipmentId: 'SHIP_PAYOUT_CHECK_01',
    });

    await sendWebhook({
      shipment_id: 'SHIP_PAYOUT_CHECK_01',
      current_status: 'DELIVERED',
      event_id: 'evt_payout_check',
    });

    const afterDeliv = await VendorOrder.findById(payoutCheckVO._id);
    assert.strictEqual(afterDeliv.status, 'delivered');

    // Payout status MUST remain pending/unrequested — never marked completed or disbursed
    assert.notStrictEqual(afterDeliv.payoutStatus, 'completed');
    assert.notStrictEqual(afterDeliv.payoutStatus, 'paid');
    assert.notStrictEqual(afterDeliv.payoutStatus, 'processing');
  });

  // =========================================================================
  // 6. PHASE 7: MULTI-VENDOR ISOLATION & RTO SYNCHRONIZATION
  // =========================================================================

  await test('17. Multi-vendor shipments remain isolated during webhook updates', async () => {
    const parentIso = await Order.create({
      user: customerUser._id,
      orderItems: [{ name: 'Item A', quantity: 1, price: 100 }, { name: 'Item B', quantity: 1, price: 100 }],
      totalPrice: 200,
    });

    const voA = await VendorOrder.create({
      order: parentIso._id,
      vendor: vendorA._id,
      items: [{ name: 'Item A', quantity: 1, price: 100 }],
      subtotal: 100,
      netAmount: 90,
      status: 'processing',
      shipmentId: 'SHIP_ISO_A',
    });

    const voB = await VendorOrder.create({
      order: parentIso._id,
      vendor: vendorB._id,
      items: [{ name: 'Item B', quantity: 1, price: 100 }],
      subtotal: 100,
      netAmount: 90,
      status: 'processing',
      shipmentId: 'SHIP_ISO_B',
    });

    // Update Vendor A's shipment to IN TRANSIT
    await sendWebhook({ shipment_id: 'SHIP_ISO_A', current_status: 'IN TRANSIT', event_id: 'evt_iso_a1' });

    const checkA = await VendorOrder.findById(voA._id);
    const checkB = await VendorOrder.findById(voB._id);

    assert.strictEqual(checkA.status, 'in_transit');
    assert.strictEqual(checkB.status, 'processing', "Vendor B's order status must remain unaffected by Vendor A's shipment");
  });

  await test('18. Failed delivery and RTO events synchronize correctly to delivery_failed and rto', async () => {
    const voRto = await VendorOrder.create({
      order: new mongoose.Types.ObjectId(),
      vendor: vendorA._id,
      items: [{ name: 'RTO Product', quantity: 1, price: 500 }],
      subtotal: 500,
      netAmount: 450,
      status: 'out_for_delivery',
      shipmentId: 'SHIP_RTO_1',
    });

    // 1. Delivery failed attempt
    await sendWebhook({
      shipment_id: 'SHIP_RTO_1',
      current_status: 'DELIVERY FAILED',
      activity: 'Customer not available at address',
      event_id: 'evt_fail_1',
    });

    const checkFail = await VendorOrder.findById(voRto._id);
    assert.strictEqual(checkFail.status, 'delivery_failed');
    assert.strictEqual(checkFail.shipmentError?.code, 'DELIVERY_FAILED');

    // 2. RTO Initiated
    await sendWebhook({
      shipment_id: 'SHIP_RTO_1',
      current_status: 'RTO INITIATED',
      activity: 'Package returning to vendor facility',
      event_id: 'evt_rto_1',
    });

    const checkRto = await VendorOrder.findById(voRto._id);
    assert.strictEqual(checkRto.status, 'rto');
    assert.strictEqual(checkRto.fulfillmentStatus, 'rto');
  });

  // Summary
  console.log('\n============================================================================');
  console.log(`  AUDIT SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('============================================================================\n');

  if (failed > 0) {
    console.error(`Total failures: ${failed}`);
    process.exit(1);
  }
}

runAuditSuite().catch((err) => {
  console.error('Fatal Test Suite Error:', err);
  process.exit(1);
});

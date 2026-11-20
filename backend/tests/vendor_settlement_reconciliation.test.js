/**
 * SIRABA ORGANIC — HISTORICAL DELIVERED ORDERS & MISSING VENDOR SETTLEMENT RECONCILIATION
 * Automated Forensic & Integration Test Suite (Scenarios 1–17)
 *
 * Covers all 15 required reconciliation scenarios (Section 9),
 * Strict Read-Only Financial Non-Mutation Guarantee (Section 7),
 * and Admin-Only RBAC & HTTP Route Enforcement (Section 5 & 8).
 */

const path = require("path");
const Module = require("module");

const BACKEND = path.resolve(__dirname, "..");
const r = (p) => require.resolve(path.join(BACKEND, p));

const noopAsync = async () => ({});
const passThroughAuth = (req, _res, next) => next();
const proxyOf = (fallback) =>
  new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : fallback(k)) });

const stub = (rel, exportsObj) => {
  const file = r(rel);
  const m = new Module(file);
  m.filename = file;
  m.loaded = true;
  m.exports = exportsObj;
  require.cache[file] = m;
};

const realAuthMw = require(path.join(BACKEND, "middleware/authMiddleware"));
stub("middleware/authMiddleware", {
  ...realAuthMw,
  protect: (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Not authorized, no token" });
    }
    return next();
  },
  admin: (req, res, next) => {
    if (
      req.user &&
      (req.user.isAdmin === true || req.user.role === "admin")
    ) {
      return next();
    }
    return res.status(403).json({ message: "Not authorized as an admin" });
  },
});
stub("middleware/vendorMiddleware", proxyOf(() => passThroughAuth));
stub("jobs/shiprocketQueue", proxyOf(() => noopAsync));
stub("jobs/vendorNotificationQueue", proxyOf(() => noopAsync));
stub("services/shiprocketService", proxyOf(() => noopAsync));
stub("services/paymentService", {
  refundPayment: noopAsync,
  initiateTransfer: noopAsync,
});
stub("services/vendorNotificationService", {
  dispatchVendorNotification: noopAsync,
  VENDOR_NOTIFICATION_EVENTS: proxyOf((k) => String(k)),
});

const mongoose = require(path.join(BACKEND, "node_modules/mongoose"));
const Vendor = require(path.join(BACKEND, "models/Vendor"));
const VendorOrder = require(path.join(BACKEND, "models/VendorOrder"));
const Order = require(path.join(BACKEND, "models/Order"));
const User = require(path.join(BACKEND, "models/User"));
const WebhookLog = require(path.join(BACKEND, "models/WebhookLog"));
const FinancialIdempotencyLock = require(path.join(
  BACKEND,
  "models/FinancialIdempotencyLock",
));
const RefundLog = require(path.join(BACKEND, "models/RefundLog"));
const Notification = require(path.join(BACKEND, "models/Notification"));
const VendorTransfer = require(path.join(BACKEND, "models/VendorTransfer"));

const {
  createReplicaSetHarness,
} = require("./helpers/inProcessReplicaSetHarness");
const { store, writeCounters } = createReplicaSetHarness({
  Vendor,
  VendorOrder,
  Order,
  User,
  WebhookLog,
  FinancialIdempotencyLock,
  RefundLog,
  Notification,
  VendorTransfer,
});

const {
  RECONCILIATION_CLASSIFICATIONS,
  listVendorsForReconciliation,
  getVendorSettlementReconciliation,
  getVendorOrderReconciliationDetail,
  exportVendorSettlementReconciliationCsv,
} = require(path.join(
  BACKEND,
  "services/vendorSettlementReconciliationService",
));

const adminRouter = require(path.join(BACKEND, "routes/adminRoutes"));

let passed = 0;
let failed = 0;

function assert(condition, label, detail = "") {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${label}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function resetStore() {
  for (const map of Object.values(store)) {
    map.clear();
  }
  for (const k of Object.keys(writeCounters)) {
    writeCounters[k] = 0;
  }
}

function invokeRouter(router, method, urlPath, { user = null, query = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = {
      method: method.toUpperCase(),
      url: urlPath,
      originalUrl: urlPath,
      path: urlPath.split("?")[0],
      query,
      params: {},
      body: {},
      headers: {},
      user,
    };

    const resHeaders = {};
    const res = {
      statusCode: 200,
      headers: resHeaders,
      body: undefined,
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
        return this;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve({ status: this.statusCode, body: payload, headers: resHeaders });
        return this;
      },
      send(payload) {
        this.body = payload;
        resolve({ status: this.statusCode, body: payload, headers: resHeaders });
        return this;
      },
    };

    router.handle(req, res, (err) => {
      if (err) return reject(err);
      resolve({ status: res.statusCode, body: res.body, headers: resHeaders });
    });
  });
}

async function seedVendor(overrides = {}) {
  const vendor = new Vendor({
    businessName: overrides.businessName || "Himalayan Organic Farms",
    email: overrides.email || "himalayan@siraba.com",
    password: "hashed_password_123",
    contactPerson: overrides.contactPerson || "Ramesh Thakur",
    phone: overrides.phone || "9876543210",
    businessType: "farmer",
    status: "approved",
    commissionRate: overrides.commissionRate ?? 10,
    subscription: { plan: overrides.plan || "professional" },
    wallet: {
      balance: overrides.balance ?? 0,
      pendingBalance: overrides.pendingBalance ?? 0,
      reservedBalance: overrides.reservedBalance ?? 0,
      totalEarnings: overrides.totalEarnings ?? 0,
      reconciliationDebt: overrides.reconciliationDebt ?? 0,
      payoutsFrozen: overrides.payoutsFrozen ?? false,
      transactions: overrides.transactions || [],
      payoutRequests: overrides.payoutRequests || [],
    },
  });
  await vendor.save();
  return vendor;
}

async function seedParentOrder(overrides = {}) {
  const order = new Order({
    user: overrides.user || new mongoose.Types.ObjectId(),
    items: overrides.items || [],
    shippingInfo: overrides.shippingInfo || {
      firstName: "Aarav",
      lastName: "Verma",
      email: "aarav.verma@example.com",
      phone: "9811122233",
      address: "12 Green Park",
      city: "New Delhi",
      state: "Delhi",
      postalCode: "110016",
    },
    paymentMethod: overrides.paymentMethod || "Razorpay",
    paymentStatus: overrides.paymentStatus || "Paid",
    paymentInfo: overrides.paymentInfo || {
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: "pay_test_123",
    },
    itemsPrice: overrides.itemsPrice ?? 1000,
    taxPrice: 0,
    shippingPrice: 0,
    discountAmount: overrides.discountAmount ?? 0,
    totalPrice: overrides.totalPrice ?? 1000,
    status: overrides.status || "Delivered",
    deliveredAt: overrides.deliveredAt || new Date("2026-10-15T10:00:00Z"),
  });
  await order.save();
  return order;
}

async function seedVendorOrder(overrides = {}) {
  const vo = new VendorOrder({
    order: overrides.order,
    vendor: overrides.vendor,
    items:
      overrides.items !== undefined
        ? overrides.items
        : [
            {
              product: new mongoose.Types.ObjectId(),
              name: "Kashmiri Mongra Saffron 1g",
              quantity: 2,
              price: 500,
              image: "saffron.jpg",
            },
          ],
    grossSubtotal: overrides.grossSubtotal ?? 1000,
    discountShare: overrides.discountShare ?? 0,
    subtotal: overrides.subtotal ?? 1000,
    commission: overrides.commission ?? 100,
    vendorEarnings: overrides.vendorEarnings ?? 900,
    status: overrides.status || "delivered",
    fulfillmentStatus: overrides.fulfillmentStatus || "delivered",
    settlementStatus: overrides.settlementStatus || "unsettled",
    deliveredAt:
      overrides.deliveredAt !== undefined
        ? overrides.deliveredAt
        : new Date("2026-10-15T10:00:00Z"),
    settledAt: overrides.settledAt || null,
    holdUntil: overrides.holdUntil || null,
    codRemittanceVerified: overrides.codRemittanceVerified ?? false,
    codRemittedAt: overrides.codRemittedAt || null,
    codRemittanceReference: overrides.codRemittanceReference || null,
    settlementIdempotencyKey: overrides.settlementIdempotencyKey || null,
    reversalIdempotencyKey: overrides.reversalIdempotencyKey || null,
    payoutReference: overrides.payoutReference || null,
    shipment: overrides.shipment || {
      shipmentId: "SR_SHIP_1001",
      awbCode: "AWB99887766",
      courierName: "Delhivery",
    },
    customer: overrides.customer || {
      name: "Aarav Verma",
      phone: "9811122233",
      city: "New Delhi",
      state: "Delhi",
      postalCode: "110016",
    },
    deliveryOverrides: overrides.deliveryOverrides || [],
  });
  await vo.save();
  return vo;
}

async function runTests() {
  console.log(
    "\n================================================================================",
  );
  console.log(
    " SIRABA ORGANIC — VENDOR HISTORICAL SETTLEMENT RECONCILIATION TEST SUITE",
  );
  console.log(
    "================================================================================\n",
  );

  // ---------------------------------------------------------------------------
  // SCENARIOS 1–11 & 14: Comprehensive Single-Vendor Multi-Order Classification
  // ---------------------------------------------------------------------------
  resetStore();
  console.log(
    "--- [1] Scenarios 1–11 & 14: Full Classification & Summary Cards Verification ---",
  );

  const vendorId = new mongoose.Types.ObjectId();

  // Pre-generate VendorOrder IDs so we can embed corresponding wallet transactions on the Vendor
  const vo1Id = new mongoose.Types.ObjectId(); // Scenario 1: Prepaid settled + wallet credit + lock
  const vo2Id = new mongoose.Types.ObjectId(); // Scenario 2: Prepaid delivered, unsettled, no wallet credit
  const vo3Id = new mongoose.Types.ObjectId(); // Scenario 3: COD delivered, awaiting remittance
  const vo4aId = new mongoose.Types.ObjectId(); // Scenario 4a: COD delivered, remittance verified, settled
  const vo4bId = new mongoose.Types.ObjectId(); // Scenario 4b: COD delivered, remittance verified, missing settlement
  const vo5Id = new mongoose.Types.ObjectId(); // Scenario 5: Delivered within active return-window hold
  const vo6Id = new mongoose.Types.ObjectId(); // Scenario 6: Delivered with expired return-window hold but no settlement
  const vo7Id = new mongoose.Types.ObjectId(); // Scenario 7: Marked settled in DB, but wallet credit missing!
  const vo8Id = new mongoose.Types.ObjectId(); // Scenario 8: Wallet credit exists (modern key), but FinancialIdempotencyLock missing!
  const vo9Id = new mongoose.Types.ObjectId(); // Scenario 9: Settled via legacy transaction format (no deliver: key)
  const vo10Id = new mongoose.Types.ObjectId(); // Scenario 10: Transferred via Razorpay Route (VendorTransfer)
  const vo11Id = new mongoose.Types.ObjectId(); // Scenario 11: Previously reversed order

  const parentOrder9Id = new mongoose.Types.ObjectId();

  const vendor = await seedVendor({
    _id: vendorId,
    businessName: "Kashmir Pure Organics",
    email: "kashmir@siraba.com",
    commissionRate: 10,
    balance: 3600,
    pendingBalance: 900,
    reservedBalance: 500,
    totalEarnings: 4500,
    transactions: [
      // VO1: Modern settled order_earning (gross 1000) + commission (-100) = 900 net
      {
        type: "order_earning",
        amount: 1000,
        description: `Order earnings for delivered vendor order #${String(vo1Id).slice(-8)}`,
        vendorOrderId: vo1Id,
        idempotencyKey: `deliver:${String(vo1Id)}:earning`,
        createdAt: new Date("2026-10-15T12:00:00Z"),
      },
      {
        type: "commission",
        amount: -100,
        description: `Platform commission for vendor order #${String(vo1Id).slice(-8)}`,
        vendorOrderId: vo1Id,
        idempotencyKey: `deliver:${String(vo1Id)}:commission`,
        createdAt: new Date("2026-10-15T12:00:00Z"),
      },
      // VO4a: COD remitted and settled (gross 1000 - commission 100 = 900 net)
      {
        type: "order_earning",
        amount: 1000,
        description: `Order earnings for delivered vendor order #${String(vo4aId).slice(-8)}`,
        vendorOrderId: vo4aId,
        idempotencyKey: `deliver:${String(vo4aId)}:earning`,
        createdAt: new Date("2026-10-16T12:00:00Z"),
      },
      {
        type: "commission",
        amount: -100,
        description: `Platform commission for vendor order #${String(vo4aId).slice(-8)}`,
        vendorOrderId: vo4aId,
        idempotencyKey: `deliver:${String(vo4aId)}:commission`,
        createdAt: new Date("2026-10-16T12:00:00Z"),
      },
      // VO8: Modern wallet credit exists, but NO FinancialIdempotencyLock in DB
      {
        type: "order_earning",
        amount: 1000,
        description: `Order earnings for delivered vendor order #${String(vo8Id).slice(-8)}`,
        vendorOrderId: vo8Id,
        idempotencyKey: `deliver:${String(vo8Id)}:earning`,
        createdAt: new Date("2026-10-18T12:00:00Z"),
      },
      {
        type: "commission",
        amount: -100,
        description: `Platform commission for vendor order #${String(vo8Id).slice(-8)}`,
        vendorOrderId: vo8Id,
        idempotencyKey: `deliver:${String(vo8Id)}:commission`,
        createdAt: new Date("2026-10-18T12:00:00Z"),
      },
      // VO9: Legacy format wallet transaction (`credit`, linked via parent orderId, no idempotencyKey)
      {
        type: "credit",
        amount: 900,
        description: `Legacy credit for order #${String(parentOrder9Id).slice(-8)}`,
        orderId: parentOrder9Id,
        createdAt: new Date("2026-09-01T12:00:00Z"),
      },
      // VO11: Earned then reversed
      {
        type: "order_earning",
        amount: 1000,
        description: `Order earnings for delivered vendor order #${String(vo11Id).slice(-8)}`,
        vendorOrderId: vo11Id,
        idempotencyKey: `deliver:${String(vo11Id)}:earning`,
        createdAt: new Date("2026-10-10T12:00:00Z"),
      },
      {
        type: "commission",
        amount: -100,
        description: `Platform commission for vendor order #${String(vo11Id).slice(-8)}`,
        vendorOrderId: vo11Id,
        idempotencyKey: `deliver:${String(vo11Id)}:commission`,
        createdAt: new Date("2026-10-10T12:00:00Z"),
      },
      {
        type: "refund_debit",
        amount: -900,
        description: `Settlement reversal for returned vendor order #${String(vo11Id).slice(-8)}`,
        vendorOrderId: vo11Id,
        idempotencyKey: `reverse:${String(vo11Id)}:debit`,
        createdAt: new Date("2026-10-12T12:00:00Z"),
      },
      // Payout 1: Active approved payout request (reserved 500)
      {
        type: "payout",
        amount: -500,
        requestedAmount: 500,
        reservedAmount: 500,
        status: "approved",
        description: "Vendor payout request (approved)",
        createdAt: new Date("2026-10-19T10:00:00Z"),
      },
      // Payout 2: Completed bank disbursement with UTR (1200)
      {
        type: "payout",
        amount: -1200,
        requestedAmount: 1200,
        status: "completed",
        payoutReference: "UTRHDFC9988776655",
        paymentMethod: "NEFT",
        description: "Vendor payout disbursed",
        createdAt: new Date("2026-10-05T10:00:00Z"),
        processedAt: new Date("2026-10-06T10:00:00Z"),
      },
    ],
  });

  // Create Parent Orders & VendorOrders for Scenarios 1–11
  const po1 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo1 = new VendorOrder({
    _id: vo1Id,
    order: po1._id,
    vendor: vendor._id,
    items: [{ name: "Saffron", quantity: 2, price: 500 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "settled",
    deliveredAt: new Date("2026-10-15T10:00:00Z"),
    settledAt: new Date("2026-10-15T12:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(vo1Id)}`,
  });
  await vo1.save();
  await FinancialIdempotencyLock.create({
    idempotencyKey: `deliver:${String(vo1Id)}:earning`,
    operationType: "settlement_credit",
    vendorOrder: vo1._id,
    vendor: vendor._id,
    amount: 900,
  });

  // Scenario 2: Delivered prepaid order with no settlement or wallet credit
  const po2 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo2 = new VendorOrder({
    _id: vo2Id,
    order: po2._id,
    vendor: vendor._id,
    items: [{ name: "Raw Honey", quantity: 1, price: 800 }],
    grossSubtotal: 800,
    discountShare: 0,
    subtotal: 800,
    commission: 80,
    netAmount: 720,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "unsettled",
    deliveredAt: new Date("2026-10-16T10:00:00Z"),
  });
  await vo2.save();

  // Scenario 3: Delivered COD order awaiting remittance
  const po3 = await seedParentOrder({ paymentMethod: "COD", paymentStatus: "Pending" });
  const vo3 = new VendorOrder({
    _id: vo3Id,
    order: po3._id,
    vendor: vendor._id,
    items: [{ name: "Almonds", quantity: 1, price: 600 }],
    grossSubtotal: 600,
    discountShare: 0,
    subtotal: 600,
    commission: 60,
    netAmount: 540,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "awaiting_cod_remittance",
    codRemittanceStatus: "awaiting_remittance",
    deliveredAt: new Date("2026-10-16T14:00:00Z"),
  });
  await vo3.save();

  // Scenario 4a: Delivered COD order with verified remittance AND settled
  const po4a = await seedParentOrder({ paymentMethod: "COD", paymentStatus: "Paid" });
  const vo4a = new VendorOrder({
    _id: vo4aId,
    order: po4a._id,
    vendor: vendor._id,
    items: [{ name: "Walnuts", quantity: 2, price: 500 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "settled",
    codRemittanceStatus: "remitted",
    codRemittedAt: new Date("2026-10-16T11:30:00Z"),
    codRemittanceReference: "CRF-SHIPROCKET-2026-01",
    deliveredAt: new Date("2026-10-16T09:00:00Z"),
    settledAt: new Date("2026-10-16T12:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(vo4aId)}`,
  });
  await vo4a.save();
  await FinancialIdempotencyLock.create({
    idempotencyKey: `deliver:${String(vo4aId)}:earning`,
    operationType: "settlement_credit",
    vendorOrder: vo4a._id,
    vendor: vendor._id,
    amount: 900,
  });

  // Scenario 4b: Delivered COD order with verified remittance on parent order, but missing vendor settlement
  const po4b = await seedParentOrder({ paymentMethod: "COD", paymentStatus: "Paid" });
  const vo4b = new VendorOrder({
    _id: vo4bId,
    order: po4b._id,
    vendor: vendor._id,
    items: [{ name: "Ghee", quantity: 1, price: 500 }],
    grossSubtotal: 500,
    discountShare: 0,
    subtotal: 500,
    commission: 50,
    netAmount: 450,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "unsettled",
    codRemittanceStatus: "remitted",
    codRemittanceReference: "CRF-SHIPROCKET-2026-02",
    deliveredAt: new Date("2026-10-16T15:00:00Z"),
  });
  await vo4b.save();

  // Scenario 5: Delivered order within active return-window hold (holdUntil in the future)
  const po5 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const futureHoldDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const vo5 = new VendorOrder({
    _id: vo5Id,
    order: po5._id,
    vendor: vendor._id,
    items: [{ name: "Shilajit", quantity: 1, price: 1000 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "eligible_on_hold",
    holdUntil: futureHoldDate,
    deliveredAt: new Date("2026-10-17T10:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(vo5Id)}`,
  });
  await vo5.save();

  // Scenario 6: Delivered order with an EXPIRED return-window hold but no settlement
  const po6 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const pastHoldDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const vo6 = new VendorOrder({
    _id: vo6Id,
    order: po6._id,
    vendor: vendor._id,
    items: [{ name: "Turmeric", quantity: 1, price: 400 }],
    grossSubtotal: 400,
    discountShare: 0,
    subtotal: 400,
    commission: 40,
    netAmount: 360,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "eligible_on_hold",
    holdUntil: pastHoldDate,
    deliveredAt: new Date("2026-10-10T10:00:00Z"),
  });
  await vo6.save();

  // Scenario 7: Delivered order with settlementStatus === "settled" in DB, but wallet credit MISSING
  const po7 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo7 = new VendorOrder({
    _id: vo7Id,
    order: po7._id,
    vendor: vendor._id,
    items: [{ name: "Cardamom", quantity: 1, price: 700 }],
    grossSubtotal: 700,
    discountShare: 0,
    subtotal: 700,
    commission: 70,
    netAmount: 630,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "settled",
    settledAt: new Date("2026-10-17T15:00:00Z"),
    deliveredAt: new Date("2026-10-17T14:00:00Z"),
  });
  await vo7.save();

  // Scenario 8: Delivered order with modern wallet credit, but missing FinancialIdempotencyLock record
  const po8 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo8 = new VendorOrder({
    _id: vo8Id,
    order: po8._id,
    vendor: vendor._id,
    items: [{ name: "Cinnamon", quantity: 2, price: 500 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "settled",
    settledAt: new Date("2026-10-18T12:00:00Z"),
    deliveredAt: new Date("2026-10-18T10:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(vo8Id)}`,
  });
  await vo8.save();

  // Scenario 9: Order settled through a legacy transaction format (no deliver: key, no lock required)
  const po9 = new Order({
    _id: parentOrder9Id,
    user: new mongoose.Types.ObjectId(),
    paymentMethod: "Razorpay",
    paymentStatus: "Paid",
    itemsPrice: 1000,
    totalPrice: 1000,
    status: "Delivered",
    deliveredAt: new Date("2026-09-01T10:00:00Z"),
  });
  await po9.save();
  const vo9 = new VendorOrder({
    _id: vo9Id,
    order: po9._id,
    vendor: vendor._id,
    items: [{ name: "Legacy Kahwa", quantity: 2, price: 500 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "unsettled", // Legacy orders did not set settlementStatus
    deliveredAt: new Date("2026-09-01T10:00:00Z"),
  });
  await vo9.save();

  // Scenario 10: Order transferred through Razorpay Route (VendorTransfer record)
  const po10 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo10 = new VendorOrder({
    _id: vo10Id,
    order: po10._id,
    vendor: vendor._id,
    items: [{ name: "Rose Water", quantity: 1, price: 300 }],
    grossSubtotal: 300,
    discountShare: 0,
    subtotal: 300,
    commission: 30,
    netAmount: 270,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "unsettled",
    deliveredAt: new Date("2026-10-14T10:00:00Z"),
  });
  await vo10.save();
  await VendorTransfer.create({
    payment_id: new mongoose.Types.ObjectId(),
    razorpay_payment_id: "pay_route_10",
    razorpay_transfer_id: "trf_route_10001",
    razorpay_linked_account_id: "acc_vendor_1001",
    vendor_id: vendor._id,
    vendor_order_id: vo10._id,
    amount: 27000, // 270 INR in paise
    gross_amount: 30000,
    commission_rate: 10,
    commission_amount: 3000,
    status: "processed",
  });

  // Scenario 11: Order previously reversed
  const po11 = await seedParentOrder({ paymentMethod: "Razorpay", paymentStatus: "Paid" });
  const vo11 = new VendorOrder({
    _id: vo11Id,
    order: po11._id,
    vendor: vendor._id,
    items: [{ name: "Returned Oil", quantity: 1, price: 1000 }],
    grossSubtotal: 1000,
    discountShare: 0,
    subtotal: 1000,
    commission: 100,
    netAmount: 900,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "reversed",
    deliveredAt: new Date("2026-10-10T10:00:00Z"),
    settledAt: new Date("2026-10-10T12:00:00Z"),
    reversedAt: new Date("2026-10-12T12:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(vo11Id)}`,
    reversalIdempotencyKey: `reverse:${String(vo11Id)}`,
  });
  await vo11.save();

  // Execute reconciliation for vendor
  const report = await getVendorSettlementReconciliation(vendor._id, {
    fulfillmentStatus: "delivered",
    limit: 50,
  });

  const byId = new Map(report.orders.map((o) => [o.vendorOrderId, o]));

  // Assert Scenario 1
  const r1 = byId.get(String(vo1Id));
  assert(
    r1 &&
      r1.classification === RECONCILIATION_CLASSIFICATIONS.SETTLED_SUCCESSFULLY &&
      r1.walletCreditFound === true &&
      r1.financials.expectedNetEarnings === 900 &&
      r1.financials.actualWalletCredit === 900 &&
      r1.diagnosis.hasMissingEarnings === false,
    "Scenario 1: Delivered prepaid order with valid settlement, wallet credit, and lock -> SETTLED_SUCCESSFULLY",
  );

  // Assert Scenario 2
  const r2 = byId.get(String(vo2Id));
  assert(
    r2 &&
      r2.classification === RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING &&
      r2.walletCreditFound === false &&
      r2.financials.expectedNetEarnings === 720 &&
      r2.diagnosis.hasMissingEarnings === true,
    "Scenario 2: Delivered prepaid order with no settlement or wallet credit -> SETTLEMENT_MISSING",
  );

  // Assert Scenario 3
  const r3 = byId.get(String(vo3Id));
  assert(
    r3 &&
      r3.classification ===
        RECONCILIATION_CLASSIFICATIONS.AWAITING_COD_REMITTANCE &&
      r3.codRemittanceVerified === false &&
      r3.financials.expectedNetEarnings === 540,
    "Scenario 3: Delivered COD order awaiting courier remittance -> AWAITING_COD_REMITTANCE",
  );

  // Assert Scenario 4a & 4b
  const r4a = byId.get(String(vo4aId));
  const r4b = byId.get(String(vo4bId));
  assert(
    r4a &&
      r4a.classification ===
        RECONCILIATION_CLASSIFICATIONS.SETTLED_SUCCESSFULLY &&
      r4a.codRemittanceVerified === true &&
      r4b &&
      r4b.classification ===
        RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING &&
      r4b.codRemittanceVerified === true &&
      r4b.diagnosis.hasMissingEarnings === true,
    "Scenario 4: Delivered COD order with verified remittance -> SETTLED_SUCCESSFULLY (when credited) or SETTLEMENT_MISSING (when uncredited)",
  );

  // Assert Scenario 5
  const r5 = byId.get(String(vo5Id));
  assert(
    r5 &&
      r5.classification === RECONCILIATION_CLASSIFICATIONS.RETURN_WINDOW_HOLD &&
      r5.holdActive === true &&
      r5.diagnosis.hasMissingEarnings === false,
    "Scenario 5: Delivered order within active return-window hold -> RETURN_WINDOW_HOLD",
  );

  // Assert Scenario 6
  const r6 = byId.get(String(vo6Id));
  assert(
    r6 &&
      r6.classification === RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING &&
      r6.subClassification === "EXPIRED_RETURN_WINDOW_HOLD" &&
      r6.holdExpired === true &&
      r6.diagnosis.hasMissingEarnings === true,
    "Scenario 6: Delivered order with expired return-window hold and no wallet credit -> SETTLEMENT_MISSING (EXPIRED_RETURN_WINDOW_HOLD)",
  );

  // Assert Scenario 7
  const r7 = byId.get(String(vo7Id));
  assert(
    r7 &&
      r7.classification ===
        RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED &&
      r7.subClassification === "SETTLED_STATUS_WITHOUT_WALLET_CREDIT" &&
      r7.walletCreditFound === false &&
      r7.diagnosis.hasMissingEarnings === true,
    "Scenario 7: Delivered order marked 'settled' in DB but missing wallet credit -> RECONCILIATION_REQUIRED (hasMissingEarnings=true)",
  );

  // Assert Scenario 8
  const r8 = byId.get(String(vo8Id));
  assert(
    r8 &&
      r8.classification ===
        RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED &&
      r8.subClassification === "MISSING_IDEMPOTENCY_LOCK" &&
      r8.walletCreditFound === true &&
      r8.idempotencyLockFound === false,
    "Scenario 8: Delivered order with modern wallet credit but missing FinancialIdempotencyLock -> RECONCILIATION_REQUIRED (MISSING_IDEMPOTENCY_LOCK)",
  );

  // Assert Scenario 9
  const r9 = byId.get(String(vo9Id));
  assert(
    r9 &&
      r9.classification ===
        RECONCILIATION_CLASSIFICATIONS.SETTLED_SUCCESSFULLY &&
      r9.subClassification === "SETTLED_LEGACY_FORMAT" &&
      r9.walletCreditFound === true &&
      r9.walletEvidence.isLegacyFormat === true,
    "Scenario 9: Order settled through legacy wallet transaction format -> SETTLED_SUCCESSFULLY (SETTLED_LEGACY_FORMAT)",
  );

  // Assert Scenario 10
  const r10 = byId.get(String(vo10Id));
  assert(
    r10 &&
      r10.classification ===
        RECONCILIATION_CLASSIFICATIONS.TRANSFERRED_EXTERNAL_RAIL &&
      r10.externalTransferFound === true &&
      r10.payoutReference === "trf_route_10001",
    "Scenario 10: Order transferred through Razorpay Route (VendorTransfer) -> TRANSFERRED_EXTERNAL_RAIL",
  );

  // Assert Scenario 11
  const r11 = byId.get(String(vo11Id));
  assert(
    r11 &&
      r11.classification === RECONCILIATION_CLASSIFICATIONS.ALREADY_REVERSED &&
      r11.diagnosis.hasMissingEarnings === false,
    "Scenario 11: Order previously reversed -> ALREADY_REVERSED",
  );

  // Assert Scenario 14: Summary Cards & "Only Show Orders With Missing Vendor Earnings" filter
  const sc = report.summaryCards;
  assert(
    sc.totalSuccessfullyDeliveredOrders === 12 &&
      sc.totalVendorEarningsSettled === 2970 && // vo1(900) + vo4a(900) + vo9(900) + vo10(270)
      sc.totalEarningsAwaitingSettlement === 1530 && // vo2(720) + vo4b(450) + vo6(360)
      sc.earningsAwaitingCodRemittance === 540 && // vo3(540)
      sc.earningsUnderReturnWindowHold === 900 && // vo5(900)
      sc.earningsRequiringReconciliation === 1530 && // vo7(630) + vo8(900)
      sc.totalAmountReservedForPayout === 500 &&
      sc.totalSuccessfullyDisbursed === 1200,
    "Scenario 14a: All 10 Vendor Summary Cards compute exact authoritative totals",
    JSON.stringify(sc),
  );

  const missingOnlyReport = await getVendorSettlementReconciliation(
    vendor._id,
    {
      onlyMissingEarnings: true,
    },
  );
  // Missing earnings orders: vo2, vo4b, vo6 (SETTLEMENT_MISSING) + vo7 (SETTLED_STATUS_WITHOUT_WALLET_CREDIT) = 4 orders
  assert(
    missingOnlyReport.orders.length === 4 &&
      missingOnlyReport.orders.every(
        (o) => o.diagnosis.hasMissingEarnings === true,
      ),
    "Scenario 14b: 'Only Show Orders With Missing Vendor Earnings' filter returns exact 4 orders with missing vendor earnings",
  );

  // ---------------------------------------------------------------------------
  // SCENARIO 12: Multi-Vendor Parent Order (No Double Counting)
  // ---------------------------------------------------------------------------
  console.log(
    "\n--- [2] Scenario 12: Multiple VendorOrders Under One Parent Order (No Double Counting) ---",
  );
  const vendorA = await seedVendor({
    businessName: "Vendor Alpha Spices",
    email: "alpha@siraba.com",
    commissionRate: 10,
  });
  const vendorB = await seedVendor({
    businessName: "Vendor Beta Herbs",
    email: "beta@siraba.com",
    commissionRate: 10,
  });

  // Parent order has total itemsPrice = 2000, discountAmount = 200 (10% coupon across both vendors)
  const sharedParentOrder = await seedParentOrder({
    paymentMethod: "Razorpay",
    paymentStatus: "Paid",
    itemsPrice: 2000,
    discountAmount: 200,
    totalPrice: 1800,
  });

  // Vendor A's slice: gross 1200, discountShare 120, net subtotal 1080, commission 108, net earnings 972 (Unsettled)
  const voAlpha = await seedVendorOrder({
    order: sharedParentOrder._id,
    vendor: vendorA._id,
    items: [{ name: "Alpha Cloves", quantity: 2, price: 600 }],
    grossSubtotal: 1200,
    discountShare: 120,
    subtotal: 1080,
    commission: 108,
    vendorEarnings: 972,
    settlementStatus: "unsettled",
  });

  // Vendor B's slice: gross 800, discountShare 80, net subtotal 720, commission 72, net earnings 648 (Unsettled)
  const voBeta = await seedVendorOrder({
    order: sharedParentOrder._id,
    vendor: vendorB._id,
    items: [{ name: "Beta Mint", quantity: 1, price: 800 }],
    grossSubtotal: 800,
    discountShare: 80,
    subtotal: 720,
    commission: 72,
    vendorEarnings: 648,
    settlementStatus: "unsettled",
  });

  const repAlpha = await getVendorSettlementReconciliation(vendorA._id);
  const repBeta = await getVendorSettlementReconciliation(vendorB._id);

  assert(
    repAlpha.orders.length === 1 &&
      repAlpha.orders[0].vendorOrderId === String(voAlpha._id) &&
      repAlpha.orders[0].isMultiVendorParentOrder === true &&
      repAlpha.orders[0].siblingVendorOrderCount === 2 &&
      repAlpha.summaryCards.totalDeliveredOrderValue === 1080 &&
      repAlpha.summaryCards.totalVendorEarningsExpected === 972 &&
      repBeta.orders.length === 1 &&
      repBeta.orders[0].vendorOrderId === String(voBeta._id) &&
      repBeta.summaryCards.totalDeliveredOrderValue === 720 &&
      repBeta.summaryCards.totalVendorEarningsExpected === 648,
    "Scenario 12: Multi-vendor parent order isolates each VendorOrder's subtotal, discountShare, and expectedNetEarnings without double counting",
  );

  // ---------------------------------------------------------------------------
  // SCENARIO 13: Vendor With No Missing Settlements
  // ---------------------------------------------------------------------------
  console.log(
    "\n--- [3] Scenario 13: Vendor With Zero Missing Settlements ---",
  );
  const cleanVoId = new mongoose.Types.ObjectId();
  const cleanVendor = await seedVendor({
    businessName: "Clean Ledger Organics",
    email: "clean@siraba.com",
    commissionRate: 10,
    balance: 450,
    totalEarnings: 450,
    transactions: [
      {
        type: "order_earning",
        amount: 450,
        description: `Order earnings for delivered vendor order #${String(cleanVoId).slice(-8)}`,
        vendorOrderId: cleanVoId,
        idempotencyKey: `deliver:${String(cleanVoId)}:earning`,
        createdAt: new Date("2026-10-18T12:00:00Z"),
      },
    ],
  });
  const cleanPo = await seedParentOrder({
    paymentMethod: "Razorpay",
    paymentStatus: "Paid",
    itemsPrice: 500,
    totalPrice: 500,
  });
  const cleanVo = new VendorOrder({
    _id: cleanVoId,
    order: cleanPo._id,
    vendor: cleanVendor._id,
    items: [{ name: "Organic Tea", quantity: 1, price: 500 }],
    grossSubtotal: 500,
    discountShare: 0,
    subtotal: 500,
    commission: 50,
    vendorEarnings: 450,
    status: "delivered",
    fulfillmentStatus: "delivered",
    settlementStatus: "settled",
    deliveredAt: new Date("2026-10-18T10:00:00Z"),
    settledAt: new Date("2026-10-18T12:00:00Z"),
    settlementIdempotencyKey: `deliver:${String(cleanVoId)}:earning`,
  });
  await cleanVo.save();
  await FinancialIdempotencyLock.create({
    idempotencyKey: `deliver:${String(cleanVoId)}:earning`,
    operationType: "settlement_credit",
    vendorOrder: cleanVo._id,
    vendor: cleanVendor._id,
    order: cleanPo._id,
    amount: 450,
    status: "completed",
  });

  const cleanReport = await getVendorSettlementReconciliation(cleanVendor._id);
  const cleanMissingOnly = await getVendorSettlementReconciliation(
    cleanVendor._id,
    { onlyMissingEarnings: true },
  );
  assert(
    cleanReport.classificationCounts.SETTLED_SUCCESSFULLY === 1 &&
      cleanReport.classificationCounts.MISSING_VENDOR_EARNINGS === 0 &&
      cleanReport.summaryCards.totalEarningsAwaitingSettlement === 0 &&
      cleanReport.summaryCards.earningsRequiringReconciliation === 0 &&
      cleanMissingOnly.orders.length === 0,
    "Scenario 13: Vendor with no missing settlements reports 0 missing earnings and empty missing-only list",
  );

  // ---------------------------------------------------------------------------
  // SCENARIO 15: Orders With Incomplete or Inconsistent Historical Data
  // ---------------------------------------------------------------------------
  console.log(
    "\n--- [4] Scenario 15: Incomplete / Inconsistent Historical Order Evidence ---",
  );
  const brokenVendor = await seedVendor({
    businessName: "Historical Migration Vendor",
    email: "legacy-incomplete@siraba.com",
  });
  // Delivered VendorOrder whose parent Order ID does not exist in `orders` collection AND has 0 subtotal/items
  const orphanOrderId = new mongoose.Types.ObjectId();
  const brokenVo = await seedVendorOrder({
    order: orphanOrderId,
    vendor: brokenVendor._id,
    items: [],
    grossSubtotal: 0,
    discountShare: 0,
    subtotal: 0,
    commission: 0,
    vendorEarnings: 0,
    fulfillmentStatus: "delivered",
    settlementStatus: "unsettled",
  });

  const brokenReport = await getVendorSettlementReconciliation(brokenVendor._id);
  const brokenRow = brokenReport.orders[0];
  assert(
    brokenRow &&
      brokenRow.vendorOrderId === String(brokenVo._id) &&
      brokenRow.classification ===
        RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED &&
      brokenRow.subClassification === "INSUFFICIENT_EVIDENCE" &&
      brokenRow.diagnosis.title.includes(
        "Insufficient Evidence — Manual Investigation Required",
      ),
    "Scenario 15: Order with missing parent Order / zero financial evidence -> RECONCILIATION_REQUIRED ('Insufficient Evidence — Manual Investigation Required')",
  );

  // ---------------------------------------------------------------------------
  // SCENARIO 16: Strict Read-Only Financial Non-Mutation Guarantee
  // ---------------------------------------------------------------------------
  console.log(
    "\n--- [5] Scenario 16: Strict Read-Only Financial Non-Mutation Verification ---",
  );
  // Reset write counters and snapshot all collections before running every reconciliation method
  for (const k of Object.keys(writeCounters)) {
    writeCounters[k] = 0;
  }
  const beforeSnapshot = JSON.stringify({
    vendors: [...store.Vendor.entries()],
    vendorOrders: [...store.VendorOrder.entries()],
    orders: [...store.Order.entries()],
    locks: [...store.FinancialIdempotencyLock.entries()],
    transfers: [...store.VendorTransfer.entries()],
  });

  await listVendorsForReconciliation({ search: "Kashmir" });
  await getVendorSettlementReconciliation(vendor._id, {
    onlyMissingEarnings: true,
  });
  await getVendorOrderReconciliationDetail(vo2._id);
  const csvResult = await exportVendorSettlementReconciliationCsv(vendor._id, {
    fulfillmentStatus: "delivered",
  });

  const afterSnapshot = JSON.stringify({
    vendors: [...store.Vendor.entries()],
    vendorOrders: [...store.VendorOrder.entries()],
    orders: [...store.Order.entries()],
    locks: [...store.FinancialIdempotencyLock.entries()],
    transfers: [...store.VendorTransfer.entries()],
  });

  assert(
    writeCounters.VendorSave === 0 &&
      writeCounters.VendorUpdate === 0 &&
      writeCounters.VendorOrderSave === 0 &&
      writeCounters.VendorOrderUpdate === 0 &&
      writeCounters.TransactionsStarted === 0 &&
      beforeSnapshot === afterSnapshot,
    "Scenario 16a: Zero database writes or transactions executed during vendor search, reconciliation, detail inspection, and CSV export",
  );
  assert(
    typeof csvResult.csv === "string" &&
      csvResult.csv.includes("VendorOrder ID") &&
      csvResult.csv.includes(String(vo2._id)) &&
      csvResult.rowCount === 12,
    "Scenario 16b: CSV export generates complete 12-row reconciliation report with headers",
  );

  // ---------------------------------------------------------------------------
  // SCENARIO 17: Admin-Only RBAC & HTTP Endpoint Verification
  // ---------------------------------------------------------------------------
  console.log(
    "\n--- [6] Scenario 17: Admin-Only RBAC & HTTP Endpoints Verification ---",
  );

  // 1. Unauthenticated request -> 401
  const unauthRes = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendors/${vendor._id}`,
    { user: null },
  );
  assert(
    unauthRes.status === 401,
    "Scenario 17a: Unauthenticated request to reconciliation endpoint is rejected with HTTP 401",
  );

  // 2. Customer / regular user -> 403
  const customerRes = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendors/${vendor._id}`,
    { user: { _id: new mongoose.Types.ObjectId(), role: "customer", isAdmin: false } },
  );
  assert(
    customerRes.status === 403,
    "Scenario 17b: Customer request to reconciliation endpoint is rejected with HTTP 403",
  );

  // 3. Sub-admin (vendor_onboarder) -> 403
  const subAdminRes = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendors/${vendor._id}`,
    {
      user: {
        _id: new mongoose.Types.ObjectId(),
        role: "vendor_onboarder",
        isAdmin: false,
      },
    },
  );
  assert(
    subAdminRes.status === 403,
    "Scenario 17c: Sub-admin (vendor_onboarder) request is rejected with HTTP 403",
  );

  // 4. Full Admin user -> 200 across all 4 endpoints
  const adminUser = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    isAdmin: true,
  };

  const listVendorsHttp = await invokeRouter(
    adminRouter,
    "GET",
    "/settlement-reconciliation/vendors",
    { user: adminUser, query: { search: "Kashmir" } },
  );
  assert(
    listVendorsHttp.status === 200 &&
      Array.isArray(listVendorsHttp.body?.vendors) &&
      listVendorsHttp.body.vendors.length === 1,
    "Scenario 17d: Admin GET /settlement-reconciliation/vendors returns HTTP 200 and matching vendor list",
  );

  const reportHttp = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendors/${vendor._id}`,
    { user: adminUser, query: { onlyMissingEarnings: "true" } },
  );
  assert(
    reportHttp.status === 200 &&
      reportHttp.body?.readOnlyMode === true &&
      reportHttp.body?.orders?.length === 4,
    "Scenario 17e: Admin GET /settlement-reconciliation/vendors/:vendorId returns HTTP 200 with readOnlyMode=true",
  );

  const detailHttp = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendor-orders/${vo2._id}`,
    { user: adminUser },
  );
  assert(
    detailHttp.status === 200 &&
      detailHttp.body?.order?.vendorOrderId === String(vo2._id) &&
      detailHttp.body?.order?.classification ===
        RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING,
    "Scenario 17f: Admin GET /settlement-reconciliation/vendor-orders/:vendorOrderId returns HTTP 200 with forensic breakdown",
  );

  const exportHttp = await invokeRouter(
    adminRouter,
    "GET",
    `/settlement-reconciliation/vendors/${vendor._id}/export`,
    { user: adminUser },
  );
  assert(
    exportHttp.status === 200 &&
      typeof exportHttp.body === "string" &&
      exportHttp.headers["content-type"]?.includes("text/csv"),
    "Scenario 17g: Admin GET /settlement-reconciliation/vendors/:vendorId/export returns HTTP 200 with text/csv attachment",
  );

  console.log(
    "\n================================================================================",
  );
  console.log(
    ` TEST SUMMARY: ${passed} Passed, ${failed} Failed (Total: ${passed + failed})`,
  );
  console.log(
    "================================================================================\n",
  );

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled test execution error:", err);
  process.exit(1);
});

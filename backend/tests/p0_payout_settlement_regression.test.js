/**
 * SIRABA ORGANIC — P0 PAYOUT, SETTLEMENT & ADMIN DELIVERY CONTROL REGRESSION SUITE
 *
 * Uses the in-process MVCC Replica-Set Transactional Harness (`mongoose.connection.readyState === 1`).
 * Exercises the real route handlers, middleware, settlementService, and reconciliation logic.
 */

const fs = require("fs");
const path = require("path");
const Module = require("module");

const BACKEND = path.resolve(__dirname, "..");
const r = (p) => require.resolve(path.join(BACKEND, p));

// 1. Stub side-effecting queue/external modules before requiring routes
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

// Keep real requireDeliveryOverridePermission from authMiddleware while stubbing JWT protect
const realAuthMw = require(path.join(BACKEND, "middleware/authMiddleware"));
stub("middleware/authMiddleware", {
  ...realAuthMw,
  protect: passThroughAuth,
  admin: (req, res, next) => {
    if (req.user && req.user.isAdmin === false) {
      return res.status(403).json({ message: "Not authorized as an admin" });
    }
    return next();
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
  "models/FinancialIdempotencyLock"
));
const RefundLog = require(path.join(BACKEND, "models/RefundLog"));
const Notification = require(path.join(BACKEND, "models/Notification"));
const VendorTransfer = require(path.join(BACKEND, "models/VendorTransfer"));

const { createReplicaSetHarness } = require("./helpers/inProcessReplicaSetHarness");
const { store, writeCounters, hooks } = createReplicaSetHarness({
  Vendor,
  VendorOrder,
  Order,
  User,
  WebhookLog,
  FinancialIdempotencyLock,
  VendorTransfer,
  RefundLog,
  Notification,
});

// 3. Load Real Route Modules & Services
const settlementService = require(path.join(BACKEND, "services/settlementService"));
const webhookRouter = require(path.join(BACKEND, "routes/shiprocketWebhookRoutes"));
const orderRouter = require(path.join(BACKEND, "routes/orderRoutes"));
const vendorRouter = require(path.join(BACKEND, "routes/vendorRoutes"));
const adminRouter = require(path.join(BACKEND, "routes/adminRoutes"));
const { runReconciliation } = require(path.join(
  BACKEND,
  "scripts/reconcile_and_backfill_vendor_settlements"
));

// For baseline P0 immediate-settlement regression checks, configure returnWindowHoldDays=0
// (Return-window hold & COD remittance hold are tested both here and in p0_remediation_replica_set_integration.test.js)
settlementService.setSettlementPolicyConfig({
  returnWindowHoldDays: 0,
  requireCodRemittanceVerification: false,
});

const invoke = async (router, method, routePath, req) => {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === routePath && l.route.methods[method]
  );
  if (!layer) throw new Error(`Route not found: ${method.toUpperCase()} ${routePath}`);
  const res = {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
  const handlers = layer.route.stack.map((s) => s.handle);
  let idx = 0;
  const next = async () => {
    const h = handlers[idx++];
    if (h) await h(req, res, next);
  };
  await next();
  return res;
};

process.env.SHIPROCKET_WEBHOOK_SECRET = "p0_test_secret";
const oid = () => new mongoose.Types.ObjectId();

function seedScenario({
  voStatus = "in_transit",
  parentStatus = "Shipped",
  paymentMethod = "COD",
  isPaid = false,
  paymentStatus = "not_applicable",
  balance = 0,
  pending = 900,
  totalPayouts = 0,
  returnStatus = "None",
  codRemittanceStatus = "not_applicable",
} = {}) {
  const vendorId = oid();
  const orderId = oid();
  const voId = oid();
  const userId = oid();

  store.User.set(
    String(userId),
    new User({
      _id: userId,
      name: "Test Customer",
      email: `cust_${userId}@siraba.test`,
      password: "hashed",
      walletBalance: 0,
      walletTransactions: [],
    }).toObject()
  );

  store.Vendor.set(
    String(vendorId),
    new Vendor({
      _id: vendorId,
      businessName: "Kashmir Organic Vendor",
      email: `v_${vendorId}@siraba.test`,
      password: "hashed",
      contactPerson: "Vendor Owner",
      phone: "9876543210",
      status: "approved",
      bankDetails: {
        accountHolderName: "Kashmir Organic Pvt Ltd",
        bankName: "HDFC Bank",
        accountNumber: "123456789012",
        ifscCode: "HDFC0001234",
      },
      wallet: {
        balance,
        reservedBalance: 0,
        pendingBalance: pending,
        holdBalance: 0,
        awaitingCodRemittanceBalance: 0,
        reconciliationDebt: 0,
        payoutsFrozen: false,
        totalEarnings: 0,
        totalCommissionPaid: 0,
        totalPayouts,
        transactions: [],
      },
    }).toObject()
  );

  store.Order.set(
    String(orderId),
    new Order({
      _id: orderId,
      user: userId,
      orderItems: [
        {
          name: "Kashmiri Saffron",
          quantity: 1,
          image: "saffron.jpg",
          price: 1000,
          product: oid(),
        },
      ],
      itemsPrice: 1000,
      taxPrice: 0,
      shippingPrice: 0,
      totalPrice: 1000,
      status: parentStatus,
      paymentMethod,
      isPaid,
      paymentStatus,
    }).toObject()
  );

  const shipmentId = `SR_${String(voId).slice(-8)}`;
  store.VendorOrder.set(
    String(voId),
    new VendorOrder({
      _id: voId,
      order: orderId,
      vendor: vendorId,
      items: [{ name: "Kashmiri Saffron", quantity: 1, price: 1000 }],
      subtotal: 1000,
      commission: 100,
      netAmount: 900,
      status: voStatus,
      fulfillmentStatus: voStatus,
      settlementStatus: "pending",
      payoutStatus: "pending",
      returnStatus,
      codRemittanceStatus,
      shipmentId,
    }).toObject()
  );

  return { vendorId, orderId, voId, userId, shipmentId };
}

const getWallet = (vId) => store.Vendor.get(String(vId)).wallet;
const getVO = (voId) => store.VendorOrder.get(String(voId));
const getOrder = (oId) => store.Order.get(String(oId));
const postWebhook = (body) =>
  invoke(webhookRouter, "post", "/", {
    headers: { "x-api-key": "p0_test_secret" },
    body,
  });

let passed = 0;
let failed = 0;
function assert(title, condition, detail = "") {
  if (condition) {
    passed++;
    console.log(`PASS | ${title}${detail ? " -> " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL | ${title}${detail ? " -> " + detail : ""}`);
  }
}

(async () => {
  console.log("\n==================================================================");
  console.log("  SIRABA P0 PAYOUT, SETTLEMENT & OVERRIDE REGRESSION TEST SUITE");
  console.log("==================================================================\n");

  // ── TEST 1: Normal Shiprocket DELIVERED webhook settles wallet & separates statuses ──
  console.log("--- TEST 1: Shiprocket DELIVERED Webhook Automatic Settlement ---");
  let s = seedScenario();
  let res = await postWebhook({
    shipment_id: s.shipmentId,
    current_status: "DELIVERED",
    event_id: "evt_t1_deliv",
  });
  assert("Webhook returns HTTP 200", res.statusCode === 200);
  assert(
    "Fulfillment status updated to 'delivered'",
    getVO(s.voId).status === "delivered" &&
      getVO(s.voId).fulfillmentStatus === "delivered"
  );
  assert(
    "Settlement status updated to 'settled'",
    getVO(s.voId).settlementStatus === "settled" &&
      getVO(s.voId).settlementSource === "shiprocket_webhook"
  );
  assert(
    "Payout status remains 'pending' (separated from wallet settlement)",
    getVO(s.voId).payoutStatus === "pending"
  );
  assert(
    "Vendor wallet.balance credited with netAmount (+900) and pendingBalance reduced to 0",
    getWallet(s.vendorId).balance === 900 &&
      getWallet(s.vendorId).pendingBalance === 0,
    `balance=${getWallet(s.vendorId).balance}, pending=${getWallet(s.vendorId).pendingBalance}`
  );
  assert(
    "Wallet transactions contain order_earning (+1000) and commission (-100)",
    getWallet(s.vendorId).transactions.length === 2 &&
      getWallet(s.vendorId).transactions[0].amount === 1000 &&
      getWallet(s.vendorId).transactions[1].amount === -100
  );

  // ── TEST 2: Ordinary Mark as Delivered Removed from Admin UI & Blocked in API ──
  console.log("\n--- TEST 2: Ordinary Admin Mark as Delivered Disabled ---");
  const dashboardSrc = fs.readFileSync(
    path.join(BACKEND, "../frontend/src/pages/admin/Dashboard.jsx"),
    "utf8"
  );
  const hasUnconditionalSelectableDelivered =
    dashboardSrc.includes(
      `<option value="Delivered">Delivered (Shiprocket Webhook Sync)</option>`
    );
  assert(
    "Admin Dashboard.jsx removes selectable ordinary 'Delivered' option",
    !hasUnconditionalSelectableDelivered
  );

  let s2 = seedScenario();
  res = await invoke(orderRouter, "put", "/:id/status", {
    user: { _id: oid(), isAdmin: true, role: "admin" },
    params: { id: String(s2.orderId) },
    body: { status: "Delivered" },
  });
  assert(
    "PUT /api/orders/:id/status with 'Delivered' rejected with HTTP 400",
    res.statusCode === 400 &&
      res.body?.code === "MANUAL_DELIVERY_DISABLED_USE_OVERRIDE",
    res.body?.message
  );
  res = await invoke(orderRouter, "put", "/:id/status", {
    user: { _id: oid(), isAdmin: true, role: "admin" },
    params: { id: String(s2.orderId) },
    body: { status: "  DELIVERED  " },
  });
  assert(
    "PUT /api/orders/:id/status with uppercase/padded '  DELIVERED  ' also rejected with HTTP 400",
    res.statusCode === 400 &&
      res.body?.code === "MANUAL_DELIVERY_DISABLED_USE_OVERRIDE"
  );
  assert(
    "Blocked ordinary admin call does not alter VendorOrder or credit wallet",
    getVO(s2.voId).status === "in_transit" && getWallet(s2.vendorId).balance === 0
  );

  // ── TEST 3: Unauthorized Administrators Cannot Use Advanced Delivery Override ──
  console.log("\n--- TEST 3: Delivery Override Permission Enforcement ---");
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: { _id: oid(), isAdmin: false, role: "customer" },
    params: { id: String(s2.voId) },
    body: { reason: "Customer trying to override" },
  });
  assert("Non-admin user rejected with 403", res.statusCode === 403);

  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: { _id: oid(), isAdmin: true, role: "vendor_onboarder" },
    params: { id: String(s2.voId) },
    body: { reason: "Sub-admin onboarder trying to override" },
  });
  assert("Sub-admin (vendor_onboarder) rejected with 403", res.statusCode === 403);

  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: { _id: oid(), isAdmin: true, role: "admin", canOverrideDelivery: false },
    params: { id: String(s2.voId) },
    body: { reason: "Admin with revoked override permission" },
  });
  assert(
    "Admin with canOverrideDelivery=false rejected with 403",
    res.statusCode === 403 && res.body?.code === "DELIVERY_OVERRIDE_FORBIDDEN"
  );

  // ── TEST 4: Authorized Override Requires Mandatory Reason ──
  console.log("\n--- TEST 4: Mandatory Reason Validation on Delivery Override ---");
  const authorizedAdmin = {
    _id: oid(),
    email: "ops-director@siraba.com",
    isAdmin: true,
    role: "admin",
    canOverrideDelivery: true,
  };
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(s2.voId) },
    body: { reason: "   " },
  });
  assert(
    "Blank reason rejected with 400 OVERRIDE_REASON_REQUIRED",
    res.statusCode === 400 && res.body?.code === "OVERRIDE_REASON_REQUIRED"
  );

  // ── TEST 5 & 8: Override Operates on Individual VendorOrder & Writes Audit Trail ──
  console.log("\n--- TEST 5 & 8: Individual VendorOrder Override & Audit Trail ---");
  const vendor2Id = oid();
  const vo2Id = oid();
  store.Vendor.set(
    String(vendor2Id),
    new Vendor({
      _id: vendor2Id,
      businessName: "Second Vendor",
      email: `v2_${vendor2Id}@siraba.test`,
      password: "hashed",
      contactPerson: "V2",
      phone: "9876543211",
      status: "approved",
      wallet: { balance: 0, pendingBalance: 450, transactions: [] },
    }).toObject()
  );
  store.VendorOrder.set(
    String(vo2Id),
    new VendorOrder({
      _id: vo2Id,
      order: s2.orderId,
      vendor: vendor2Id,
      items: [{ name: "Item 2", quantity: 1, price: 500 }],
      subtotal: 500,
      commission: 50,
      netAmount: 450,
      status: "in_transit",
      fulfillmentStatus: "in_transit",
      settlementStatus: "pending",
      payoutStatus: "pending",
    }).toObject()
  );

  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    ip: "10.0.0.42",
    params: { id: String(s2.voId) },
    body: {
      reason: "POD signed by customer; Shiprocket webhook permanently failed",
      reference: "TICKET-9921 / AWB-POD-88",
    },
  });
  assert("Authorized override on VO1 returns 200", res.statusCode === 200);
  assert(
    "VO1 fulfillmentStatus='delivered' and settlementStatus='settled'",
    getVO(s2.voId).fulfillmentStatus === "delivered" &&
      getVO(s2.voId).settlementStatus === "settled" &&
      getVO(s2.voId).settlementSource === "admin_delivery_override"
  );
  assert(
    "VO1 vendor wallet credited (+900)",
    getWallet(s2.vendorId).balance === 900
  );
  assert(
    "Sibling VO2 in same parent Order remains 'in_transit' and unsettled (balance 0)",
    getVO(vo2Id).status === "in_transit" &&
      getVO(vo2Id).settlementStatus === "pending" &&
      getWallet(vendor2Id).balance === 0
  );
  assert(
    "Parent Order stays 'Shipped' while VO2 is still in_transit",
    getOrder(s2.orderId).status === "Shipped"
  );
  const overrides = getVO(s2.voId).deliveryOverrides;
  assert(
    "Audit record written with adminId, reason, reference, previous/new status, and source",
    Array.isArray(overrides) &&
      overrides.length === 1 &&
      String(overrides[0].adminId) === String(authorizedAdmin._id) &&
      overrides[0].previousFulfillmentStatus === "in_transit" &&
      overrides[0].newFulfillmentStatus === "delivered" &&
      overrides[0].reason.includes("POD signed by customer") &&
      overrides[0].reference === "TICKET-9921 / AWB-POD-88" &&
      overrides[0].source === "admin_delivery_override"
  );

  // ── TEST 6: Repeated Overrides & Late Webhooks Cannot Generate Duplicate Earnings ──
  console.log("\n--- TEST 6: Idempotency Across Repeated Override, Webhook & Manual Calls ---");
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(s2.voId) },
    body: {
      reason: "Second override attempt by another admin",
      reference: "DUP-CHECK",
    },
  });
  assert(
    "Repeated override does NOT credit wallet a second time (balance remains 900)",
    getWallet(s2.vendorId).balance === 900 &&
      getWallet(s2.vendorId).transactions.length === 2
  );
  await postWebhook({
    shipment_id: s2.shipmentId,
    current_status: "DELIVERED",
    event_id: "evt_late_wh_after_override",
  });
  assert(
    "Late Shiprocket DELIVERED webhook after override does NOT double-credit",
    getWallet(s2.vendorId).balance === 900 &&
      getWallet(s2.vendorId).transactions.length === 2
  );
  const vendorSelfDeliverRes = await invoke(vendorRouter, "put", "/orders/:id/status", {
    vendor: { _id: s2.vendorId },
    params: { id: String(s2.voId) },
    body: { status: "delivered" },
  });
  assert(
    "Vendor manual 'delivered' call is strictly blocked with 403 and does NOT double-credit",
    vendorSelfDeliverRes.statusCode === 403 &&
      getWallet(s2.vendorId).balance === 900 &&
      getWallet(s2.vendorId).transactions.length === 2
  );

  // ── TEST 7: Overriding Refunded, Cancelled, RTO, or Unpaid Online Orders Blocked ──
  console.log("\n--- TEST 7: Override Blocked for Cancelled, RTO, Returned & Unpaid Orders ---");
  const sCancelled = seedScenario({ voStatus: "cancelled" });
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(sCancelled.voId) },
    body: { reason: "Trying to override cancelled order" },
  });
  assert(
    "Override on cancelled order rejected with 400 and 0 wallet credit",
    res.statusCode === 400 && getWallet(sCancelled.vendorId).balance === 0
  );

  const sRto = seedScenario({ voStatus: "rto" });
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(sRto.voId) },
    body: { reason: "Trying to override RTO order" },
  });
  assert(
    "Override on RTO order rejected with 400 and 0 wallet credit",
    res.statusCode === 400 && getWallet(sRto.vendorId).balance === 0
  );

  const sReturned = seedScenario({ voStatus: "in_transit", returnStatus: "Refunded" });
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(sReturned.voId) },
    body: { reason: "Trying to override refunded order" },
  });
  assert(
    "Override on refunded order rejected with 400 and 0 wallet credit",
    res.statusCode === 400 && getWallet(sReturned.vendorId).balance === 0
  );

  const sUnpaidOnline = seedScenario({
    voStatus: "in_transit",
    paymentMethod: "Online",
    isPaid: false,
    paymentStatus: "created",
  });
  res = await invoke(adminRouter, "post", "/vendor-orders/:id/delivery-override", {
    user: authorizedAdmin,
    params: { id: String(sUnpaidOnline.voId) },
    body: { reason: "Trying to override unpaid online order" },
  });
  assert(
    "Override on unpaid online order rejected with 400 PAYMENT_NOT_VERIFIED",
    res.statusCode === 400 &&
      res.body?.code === "PAYMENT_NOT_VERIFIED" &&
      getWallet(sUnpaidOnline.vendorId).balance === 0
  );

  // ── TEST 9: Webhook Retry Recovery, Read-Only Wallet, RTO Reversal, Payouts & Backfill ──
  console.log("\n--- TEST 9: Webhook Retry Recovery, Read-Only GET /wallet, RTO & Payouts ---");
  const sRetry = seedScenario();
  hooks.failNextVendorOrderSave = true;
  res = await postWebhook({
    shipment_id: sRetry.shipmentId,
    current_status: "DELIVERED",
    event_id: "evt_retry_recovery",
  });
  assert("Transient DB error during webhook returns 500", res.statusCode === 500);
  res = await postWebhook({
    shipment_id: sRetry.shipmentId,
    current_status: "DELIVERED",
    event_id: "evt_retry_recovery",
  });
  assert(
    "Retry with same event_id succeeds and credits wallet (+900)",
    res.statusCode === 200 &&
      getVO(sRetry.voId).status === "delivered" &&
      getWallet(sRetry.vendorId).balance === 900
  );

  // Read-only GET /wallet verification
  const savesBefore = writeCounters.VendorSave + writeCounters.VendorUpdate;
  res = await invoke(vendorRouter, "get", "/wallet", {
    vendor: { _id: sRetry.vendorId },
    query: {},
  });
  assert(
    "GET /api/vendors/wallet performs 0 DB writes and returns accurate balance",
    res.statusCode === 200 &&
      writeCounters.VendorSave + writeCounters.VendorUpdate === savesBefore &&
      res.body.balance === 900 &&
      res.body.pendingBalance === 0
  );

  // RTO after delivery reverses credit & does not re-add to pendingBalance
  res = await postWebhook({
    shipment_id: sRetry.shipmentId,
    current_status: "RTO INITIATED",
    event_id: "evt_rto_after_deliv",
  });
  assert(
    "RTO after delivery reverses wallet balance (900 -> 0) and marks settlementStatus='reversed'",
    res.statusCode === 200 &&
      getVO(sRetry.voId).status === "rto" &&
      getVO(sRetry.voId).settlementStatus === "reversed" &&
      getWallet(sRetry.vendorId).balance === 0
  );
  res = await invoke(vendorRouter, "get", "/wallet", {
    vendor: { _id: sRetry.vendorId },
    query: {},
  });
  assert(
    "GET /api/vendors/wallet excludes RTO orders from pendingBalance (pending=0)",
    res.body.pendingBalance === 0 && res.body.balance === 0
  );

  // Numeric payout request reservation & admin payout rejection idempotency
  const sPayout = seedScenario({ balance: 2000, pending: 0, totalPayouts: 500 });
  res = await invoke(vendorRouter, "post", "/wallet/payout", {
    vendor: { _id: sPayout.vendorId },
    body: { amount: "600" },
  });
  assert(
    "POST /wallet/payout reserves '600' atomically (balance=1400, reservedBalance=600, totalPayouts stays 500 until disbursed)",
    res.statusCode === 200 &&
      getWallet(sPayout.vendorId).balance === 1400 &&
      getWallet(sPayout.vendorId).reservedBalance === 600 &&
      getWallet(sPayout.vendorId).totalPayouts === 500
  );
  const payoutTxnId = getWallet(sPayout.vendorId).transactions[0]._id;
  res = await invoke(adminRouter, "put", "/payouts/:vendorId/:transactionId", {
    user: authorizedAdmin,
    params: { vendorId: String(sPayout.vendorId), transactionId: String(payoutTxnId) },
    body: { status: "rejected", note: "Incorrect IFSC" },
  });
  assert(
    "Admin payout rejection refunds +600 to balance (1400 -> 2000) and clears reservedBalance (600 -> 0)",
    res.statusCode === 200 &&
      getWallet(sPayout.vendorId).balance === 2000 &&
      getWallet(sPayout.vendorId).reservedBalance === 0
  );
  res = await invoke(adminRouter, "put", "/payouts/:vendorId/:transactionId", {
    user: authorizedAdmin,
    params: { vendorId: String(sPayout.vendorId), transactionId: String(payoutTxnId) },
    body: { status: "rejected", note: "Duplicate click" },
  });
  assert(
    "Duplicate admin payout rejection blocked with 400 (balance remains 2000)",
    res.statusCode === 400 && getWallet(sPayout.vendorId).balance === 2000
  );

  // Historical Reconciliation Backfill
  const sLegacyStranded = seedScenario({ voStatus: "delivered", parentStatus: "Delivered" });
  const dryReport = await runReconciliation({ execute: false });
  assert(
    "Reconciliation dry-run detects stranded delivered order without mutating wallet",
    dryReport.summary.strandedCount >= 1 &&
      getWallet(sLegacyStranded.vendorId).balance === 0
  );
  const execReport = await runReconciliation({ execute: true, confirmBackup: true });
  assert(
    "Reconciliation execute backfills stranded order once (+900)",
    execReport.summary.settledCount >= 1 &&
      getWallet(sLegacyStranded.vendorId).balance === 900 &&
      getVO(sLegacyStranded.voId).settlementStatus === "settled"
  );

  console.log(`\n==================================================================`);
  console.log(`  TOTAL: ${passed} PASSED, ${failed} FAILED`);
  console.log(`==================================================================\n`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error("Test suite error:", err);
  process.exit(1);
});

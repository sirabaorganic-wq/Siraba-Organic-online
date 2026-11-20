const mongoose = require("mongoose");
const Vendor = require("../models/Vendor");
const VendorOrder = require("../models/VendorOrder");
const Order = require("../models/Order");
const VendorTransfer = require("../models/VendorTransfer");
const FinancialIdempotencyLock = require("../models/FinancialIdempotencyLock");

/**
 * Statuses that do not represent active in-flight fulfillment orders.
 */
const NON_EARNING_FULFILLMENT_STATUSES = [
  "delivered",
  "cancelled",
  "returned",
  "rto",
  "shipment_failed",
  "shipment_blocked_pickup_unverified",
];

const INELIGIBLE_FULFILLMENT_STATUSES = ["cancelled", "returned", "rto"];
const INELIGIBLE_RETURN_STATUSES = [
  "Requested",
  "Approved",
  "Returned",
  "Refunded",
  "Pending",
  "Processing",
  "Completed",
];

const ACTIVE_PAYOUT_STATUSES = [
  "requested",
  "under_review",
  "approved",
  "processing",
  "pending",
  "frozen",
];

const TERMINAL_PAYOUT_STATUSES = ["completed", "rejected", "failed"];

const PERMITTED_PAYOUT_TRANSITIONS = {
  pending: ["under_review", "approved", "rejected"],
  requested: ["under_review", "approved", "rejected"],
  under_review: ["approved", "rejected"],
  approved: ["processing", "rejected"],
  processing: ["completed", "failed"],
  frozen: ["under_review", "rejected", "failed"],
  completed: [],
  rejected: [],
  failed: [],
};

/**
 * Runtime-configurable settlement policy (PF-03).
 * Default return window hold is 7 days unless overridden by env SETTLEMENT_RETURN_WINDOW_DAYS
 * or setSettlementPolicyConfig().
 */
const settlementPolicyConfig = {
  defaultReturnWindowDays: 7,
  requireCodRemittanceVerification: true,
};

function getSettlementPolicyConfig() {
  const envDays = process.env.SETTLEMENT_RETURN_WINDOW_DAYS;
  const resolvedDays =
    envDays !== undefined && envDays !== "" && !Number.isNaN(Number(envDays))
      ? Math.max(0, Number(envDays))
      : settlementPolicyConfig.defaultReturnWindowDays;

  return {
    returnWindowDays: resolvedDays,
    returnWindowHoldDays: resolvedDays,
    requireCodRemittanceVerification:
      settlementPolicyConfig.requireCodRemittanceVerification,
    source:
      envDays !== undefined && envDays !== ""
        ? "env:SETTLEMENT_RETURN_WINDOW_DAYS"
        : "policy:defaultReturnWindowDays",
  };
}

function setSettlementPolicyConfig(updates = {}) {
  const daysInput =
    updates.defaultReturnWindowDays !== undefined
      ? updates.defaultReturnWindowDays
      : updates.returnWindowHoldDays;
  if (daysInput !== undefined && !Number.isNaN(Number(daysInput))) {
    settlementPolicyConfig.defaultReturnWindowDays = Math.max(
      0,
      Number(daysInput)
    );
  }
  if (updates.requireCodRemittanceVerification !== undefined) {
    settlementPolicyConfig.requireCodRemittanceVerification = Boolean(
      updates.requireCodRemittanceVerification
    );
  }
  return getSettlementPolicyConfig();
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function hasValidCurrencyPrecision(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === "") return false;
  if (typeof rawVal === "boolean" || typeof rawVal === "object") return false;
  const num = Number(rawVal);
  if (!Number.isFinite(num) || num <= 0) return false;
  const str = String(rawVal).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) return false;
  return true;
}

function sessionOpts(session) {
  return session ? { session } : {};
}

async function readWithSession(queryOrPromise, session) {
  if (
    session &&
    queryOrPromise &&
    typeof queryOrPromise.session === "function"
  ) {
    return queryOrPromise.session(session);
  }
  return queryOrPromise;
}

function isStrictTransactionRequired() {
  if (process.env.NODE_ENV === "production") return true;
  if (process.env.REQUIRE_MONGO_TRANSACTIONS === "true") return true;
  if (process.env.ALLOW_NON_TRANSACTIONAL_FALLBACK === "true") return false;
  return mongoose.connection?.readyState === 1;
}

/**
 * Execute financial work inside a MongoDB ACID transaction (PF-04).
 * Fails closed in production or when REQUIRE_MONGO_TRANSACTIONS is active.
 */
async function runInTransaction(workFn, options = {}) {
  if (options.session) {
    return workFn(options.session);
  }

  const strict = isStrictTransactionRequired();

  if (
    typeof mongoose.startSession !== "function" ||
    mongoose.connection?.readyState !== 1
  ) {
    if (strict) {
      const err = new Error(
        "FINANCIAL_TRANSACTION_UNAVAILABLE: Active MongoDB replica-set connection is required for financial operations."
      );
      err.statusCode = 503;
      err.code = "FINANCIAL_TRANSACTION_UNAVAILABLE";
      throw err;
    }
    return workFn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(
      async () => {
        result = await workFn(session);
      },
      {
        readPreference: "primary",
        readConcern: { level: "majority" },
        writeConcern: { w: "majority" },
      }
    );
    return result;
  } catch (err) {
    const msg = String(err?.message || "");
    const isTopologyUnsupported =
      msg.includes("Transaction numbers are only allowed on a replica set") ||
      msg.includes("transactions are not supported") ||
      msg.includes("Sessions are not supported");

    if (isTopologyUnsupported) {
      if (strict) {
        const txErr = new Error(
          `MONGO_TRANSACTION_REQUIRED: MongoDB replica-set transactions are required (${msg}).`
        );
        txErr.statusCode = 503;
        txErr.code = "MONGO_TRANSACTION_REQUIRED";
        throw txErr;
      }
      return workFn(null);
    }
    throw err;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch (_ignored) {}
    }
  }
}

/**
 * Acquire a database-level idempotency lock in FinancialIdempotencyLock (PF-06).
 * Returns { acquired: true } or { acquired: false } if duplicate key (E11000).
 */
async function acquireIdempotencyLock(lockDoc, session) {
  if (!FinancialIdempotencyLock || typeof FinancialIdempotencyLock.create !== "function") {
    return { acquired: true };
  }
  try {
    if (typeof FinancialIdempotencyLock.findOne === "function") {
      const existing = await readWithSession(
        FinancialIdempotencyLock.findOne({ idempotencyKey: lockDoc.idempotencyKey }),
        session
      );
      if (existing) {
        return { acquired: false, existing };
      }
    }
    if (mongoose.connection?.readyState === 1) {
      const created = await FinancialIdempotencyLock.create(
        [lockDoc],
        sessionOpts(session)
      );
      return { acquired: true, lock: Array.isArray(created) ? created[0] : created };
    }
    const created = await FinancialIdempotencyLock.create(lockDoc);
    return { acquired: true, lock: created };
  } catch (err) {
    if (err?.code === 11000 || String(err?.message || "").includes("E11000")) {
      return { acquired: false };
    }
    throw err;
  }
}

/**
 * Resolve applicable return-window configuration for a VendorOrder (PF-03).
 */
function resolveReturnWindowPolicy(vendorOrder, vendor, options = {}) {
  if (
    options.returnWindowDays !== undefined &&
    !Number.isNaN(Number(options.returnWindowDays))
  ) {
    return {
      returnWindowDays: Math.max(0, Number(options.returnWindowDays)),
      policySource: "options:explicit_override",
    };
  }
  if (
    vendorOrder?.returnWindowDaysApplied !== undefined &&
    vendorOrder?.returnWindowDaysApplied !== null &&
    !Number.isNaN(Number(vendorOrder.returnWindowDaysApplied))
  ) {
    return {
      returnWindowDays: Math.max(0, Number(vendorOrder.returnWindowDaysApplied)),
      policySource: vendorOrder.returnWindowPolicySource || "vendor_order:persisted",
    };
  }
  if (
    vendor?.shopSettings?.returnWindowDays !== undefined &&
    !Number.isNaN(Number(vendor.shopSettings.returnWindowDays))
  ) {
    return {
      returnWindowDays: Math.max(0, Number(vendor.shopSettings.returnWindowDays)),
      policySource: "vendor:shopSettings.returnWindowDays",
    };
  }
  const globalPolicy = getSettlementPolicyConfig();
  return {
    returnWindowDays: globalPolicy.returnWindowDays,
    policySource: globalPolicy.source,
  };
}

/**
 * Verify whether a VendorOrder and its parent Order meet all financial,
 * payment, COD remittance (PF-02), fulfillment, and return-window (PF-03) rules.
 */
function evaluateSettlementEligibility(vendorOrder, parentOrder, options = {}) {
  if (!vendorOrder) {
    return { eligible: false, reason: "vendor_order_not_found" };
  }

  const fulfillment = String(
    vendorOrder.fulfillmentStatus || vendorOrder.status || ""
  ).toLowerCase();
  const statusLower = String(vendorOrder.status || "").toLowerCase();

  if (
    INELIGIBLE_FULFILLMENT_STATUSES.includes(fulfillment) ||
    INELIGIBLE_FULFILLMENT_STATUSES.includes(statusLower)
  ) {
    return {
      eligible: false,
      reason: `ineligible_fulfillment_status:${fulfillment}`,
    };
  }

  if (fulfillment !== "delivered" && statusLower !== "delivered") {
    return { eligible: false, reason: `not_delivered:${fulfillment}` };
  }

  if (
    vendorOrder.returnStatus &&
    INELIGIBLE_RETURN_STATUSES.includes(vendorOrder.returnStatus)
  ) {
    return {
      eligible: false,
      reason: `ineligible_return_status:${vendorOrder.returnStatus}`,
    };
  }

  if (
    vendorOrder.settlementStatus === "reversed" ||
    vendorOrder.payoutStatus === "refunded"
  ) {
    return { eligible: false, reason: "already_reversed_or_refunded" };
  }

  if (parentOrder) {
    if (parentOrder.isRefunded) {
      return { eligible: false, reason: "parent_order_refunded" };
    }
    const parentStatus = String(parentOrder.status || "").toLowerCase();
    if (["cancelled", "returned", "refunded"].includes(parentStatus)) {
      return { eligible: false, reason: `parent_order_${parentStatus}` };
    }
    if (
      parentOrder.returnStatus &&
      INELIGIBLE_RETURN_STATUSES.includes(parentOrder.returnStatus)
    ) {
      return {
        eligible: false,
        reason: `parent_return_${parentOrder.returnStatus}`,
      };
    }

    const paymentMethodUpper = String(parentOrder.paymentMethod || "").toUpperCase();
    const isCod = paymentMethodUpper === "COD";

    if (isCod) {
      // PF-02: COD orders require verified COD remittance before release to withdrawable balance
      const isCodRemitted =
        settlementPolicyConfig.requireCodRemittanceVerification === false ||
        (vendorOrder.codRemittanceStatus === "remitted" &&
          Boolean(
            vendorOrder.codRemittanceReference &&
              String(vendorOrder.codRemittanceReference).trim().length >= 3
          ));

      if (!isCodRemitted) {
        return {
          eligible: false,
          awaitingCodRemittance: true,
          code: "AWAITING_COD_REMITTANCE",
          reason: "awaiting_cod_remittance",
        };
      }
    } else {
      // Online / Prepaid payment verification
      if (!parentOrder.isPaid && parentOrder.paymentStatus !== "captured") {
        return {
          eligible: false,
          code: "PAYMENT_NOT_VERIFIED",
          reason: "payment_not_verified",
        };
      }
    }
  } else if (
    settlementPolicyConfig.requireCodRemittanceVerification !== false &&
    (vendorOrder.codRemittanceStatus === "awaiting_remittance" ||
      vendorOrder.codRemittanceStatus === "pending")
  ) {
    return {
      eligible: false,
      awaitingCodRemittance: true,
      code: "AWAITING_COD_REMITTANCE",
      reason: "awaiting_cod_remittance",
    };
  }

  // PF-03: Check Return-Window Hold maturity
  const { returnWindowDays, policySource } = resolveReturnWindowPolicy(
    vendorOrder,
    options.vendor,
    options
  );
  const deliveredAt = vendorOrder.deliveredAt
    ? new Date(vendorOrder.deliveredAt)
    : new Date();
  const holdUntil = vendorOrder.holdUntil
    ? new Date(vendorOrder.holdUntil)
    : new Date(deliveredAt.getTime() + returnWindowDays * 24 * 60 * 60 * 1000);
  const asOfDate = options.asOfDate ? new Date(options.asOfDate) : new Date();

  if (returnWindowDays > 0 && asOfDate < holdUntil) {
    return {
      eligible: false,
      onHold: true,
      holdRequired: true,
      code: "RETURN_WINDOW_HOLD_ACTIVE",
      reason: "return_window_hold_active",
      holdUntil,
      returnWindowDays,
      returnWindowDaysApplied: returnWindowDays,
      policySource,
      returnWindowPolicySource: policySource,
    };
  }

  return {
    eligible: true,
    reason: "eligible",
    holdUntil,
    returnWindowDays,
    policySource,
  };
}

/**
 * Apply atomic wallet credit to Vendor document inside an active transaction (PF-04, PF-06).
 */
async function applyAtomicVendorCredit(
  vendorId,
  claimedVO,
  source,
  earningKey,
  commissionKey,
  wasPreviouslyOnHold,
  wasPreviouslyAwaitingCod,
  session
) {
  const subtotal = round2(claimedVO.subtotal);
  const commission = round2(claimedVO.commission);
  const netAmount = round2(
    claimedVO.netAmount !== undefined && claimedVO.netAmount !== null
      ? claimedVO.netAmount
      : subtotal - commission
  );

  const vendor = await readWithSession(
    Vendor.findById(vendorId, null, sessionOpts(session)),
    session
  );
  if (!vendor) {
    const err = new Error("Vendor not found during atomic settlement credit");
    err.code = "VENDOR_NOT_FOUND";
    throw err;
  }

  if (!vendor.wallet) {
    vendor.wallet = {
      balance: 0,
      reservedBalance: 0,
      pendingBalance: 0,
      holdBalance: 0,
      awaitingCodRemittanceBalance: 0,
      reconciliationDebt: 0,
      totalEarnings: 0,
      totalCommissionPaid: 0,
      totalPayouts: 0,
      transactions: [],
    };
  }
  if (!Array.isArray(vendor.wallet.transactions)) {
    vendor.wallet.transactions = [];
  }

  // Secondary Idempotency Guard: Check if this VendorOrder already has an order_earning entry
  const alreadyCreditedInWallet = vendor.wallet.transactions.some(
    (t) =>
      t.idempotencyKey === earningKey ||
      (t.type === "order_earning" &&
        (String(t.orderId) === String(claimedVO._id) ||
          (t.vendorOrderId && String(t.vendorOrderId) === String(claimedVO._id))))
  );

  if (alreadyCreditedInWallet) {
    return {
      credited: false,
      reason: "wallet_transaction_already_exists",
      balance: round2(vendor.wallet.balance),
    };
  }

  // Acquire top-level FinancialIdempotencyLock (PF-06)
  const lockRes = await acquireIdempotencyLock(
    {
      idempotencyKey: earningKey,
      operationType: "settlement_credit",
      vendor: vendor._id,
      vendorOrder: claimedVO._id,
      amount: netAmount,
      metadata: { subtotal, commission, source },
    },
    session
  );
  if (!lockRes.acquired) {
    return {
      credited: false,
      reason: "idempotency_lock_already_exists",
      balance: round2(vendor.wallet.balance),
    };
  }

  const prevBalance = round2(vendor.wallet.balance);
  const prevPending = round2(vendor.wallet.pendingBalance);
  const prevHold = round2(vendor.wallet.holdBalance);
  const prevCodHold = round2(vendor.wallet.awaitingCodRemittanceBalance);

  const newBalance = round2(prevBalance + netAmount);
  const newPending = Math.max(0, round2(prevPending - netAmount));
  const newHold = wasPreviouslyOnHold
    ? Math.max(0, round2(prevHold - netAmount))
    : prevHold;
  const newCodHold = wasPreviouslyAwaitingCod
    ? Math.max(0, round2(prevCodHold - netAmount))
    : prevCodHold;
  const now = new Date();

  const earningTxn = {
    type: "order_earning",
    amount: subtotal,
    description: `Order #${String(claimedVO._id).slice(-8)} settled (${source})`,
    orderId: claimedVO._id,
    vendorOrderId: claimedVO._id,
    idempotencyKey: earningKey,
    status: "completed",
    balanceAfter: round2(prevBalance + subtotal),
    createdAt: now,
  };

  const commissionTxn = {
    type: "commission",
    amount: -commission,
    description: `Commission for Order #${String(claimedVO._id).slice(-8)}`,
    orderId: claimedVO._id,
    vendorOrderId: claimedVO._id,
    idempotencyKey: commissionKey,
    status: "completed",
    balanceAfter: newBalance,
    createdAt: now,
  };

  if (
    typeof Vendor.findOneAndUpdate === "function" &&
    mongoose.connection?.readyState === 1
  ) {
    const updatedVendor = await Vendor.findOneAndUpdate(
      {
        _id: vendor._id,
        "wallet.transactions.idempotencyKey": { $ne: earningKey },
      },
      {
        $inc: {
          "wallet.balance": netAmount,
          "wallet.totalEarnings": netAmount,
          "wallet.totalCommissionPaid": commission,
          "metrics.completedOrders": 1,
          "metrics.totalRevenue": subtotal,
          "metrics.totalCommission": commission,
        },
        $set: {
          "wallet.pendingBalance": newPending,
          "wallet.holdBalance": newHold,
          "wallet.awaitingCodRemittanceBalance": newCodHold,
          "metrics.pendingOrders": Math.max(
            0,
            (vendor.metrics?.pendingOrders || 0) - 1
          ),
        },
        $push: {
          "wallet.transactions": {
            $each: [earningTxn, commissionTxn],
          },
        },
      },
      { new: true, ...sessionOpts(session) }
    );

    if (!updatedVendor) {
      return {
        credited: false,
        reason: "concurrent_duplicate_blocked",
        balance: prevBalance,
      };
    }

    return {
      credited: true,
      netAmount,
      subtotal,
      commission,
      balance: round2(updatedVendor.wallet.balance),
      pendingBalance: round2(updatedVendor.wallet.pendingBalance),
      holdBalance: round2(updatedVendor.wallet.holdBalance),
    };
  }

  // Fallback for explicit non-transactional test mode
  vendor.wallet.pendingBalance = newPending;
  vendor.wallet.holdBalance = newHold;
  vendor.wallet.awaitingCodRemittanceBalance = newCodHold;
  vendor.wallet.balance = newBalance;
  vendor.wallet.totalEarnings = round2(
    (vendor.wallet.totalEarnings || 0) + netAmount
  );
  vendor.wallet.totalCommissionPaid = round2(
    (vendor.wallet.totalCommissionPaid || 0) + commission
  );
  vendor.wallet.transactions.push(earningTxn);
  vendor.wallet.transactions.push(commissionTxn);

  vendor.metrics = vendor.metrics || {};
  vendor.metrics.completedOrders = (vendor.metrics.completedOrders || 0) + 1;
  vendor.metrics.pendingOrders = Math.max(
    0,
    (vendor.metrics.pendingOrders || 0) - 1
  );
  vendor.metrics.totalRevenue = round2(
    (vendor.metrics.totalRevenue || 0) + subtotal
  );
  vendor.metrics.totalCommission = round2(
    (vendor.metrics.totalCommission || 0) + commission
  );

  await vendor.save(sessionOpts(session));
  return {
    credited: true,
    netAmount,
    subtotal,
    commission,
    balance: newBalance,
    pendingBalance: newPending,
    holdBalance: newHold,
  };
}

/**
 * Canonical, idempotent settlement entry point for a delivered VendorOrder.
 * Enforces:
 * - PF-01: Never accepts "vendor_manual" as a settlement trigger.
 * - PF-02: Holds COD orders in "awaiting_cod_remittance" until remittance is verified.
 * - PF-03: Holds delivered orders in "eligible_on_hold" until return window (holdUntil) matures.
 * - PF-04: Runs inside an ACID transaction with full session propagation.
 */
async function settleVendorOrderDelivery(vendorOrderId, options = {}) {
  const source = options.source || "shiprocket_webhook";

  // PF-01 Defense-in-Depth: Block any attempt to invoke settlement from a vendor manual trigger
  if (source === "vendor_manual") {
    const err = new Error(
      "VENDOR_SELF_SETTLEMENT_FORBIDDEN: Vendors cannot trigger order delivery settlement."
    );
    err.statusCode = 403;
    err.code = "VENDOR_SELF_SETTLEMENT_FORBIDDEN";
    throw err;
  }

  const claimKey = `deliver:${String(vendorOrderId)}`;
  const earningKey = `${claimKey}:earning`;
  const commissionKey = `${claimKey}:commission`;

  return runInTransaction(async (session) => {
    const vendorOrder = await readWithSession(
      VendorOrder.findById(vendorOrderId, null, sessionOpts(session)),
      session
    );
    if (!vendorOrder) {
      return { settled: false, reason: "vendor_order_not_found" };
    }

    // Fast idempotency check: Already settled
    if (
      vendorOrder.settlementStatus === "settled" ||
      vendorOrder.payoutStatus === "completed" ||
      vendorOrder.payoutStatus === "paid" ||
      vendorOrder.settlementIdempotencyKey === claimKey
    ) {
      return {
        settled: false,
        reason: "already_settled",
        settlementStatus: vendorOrder.settlementStatus || "settled",
        payoutStatus: vendorOrder.payoutStatus,
      };
    }

    const parentOrder = vendorOrder.order
      ? await readWithSession(
          Order.findById(vendorOrder.order, null, sessionOpts(session)),
          session
        )
      : null;

    const vendor = vendorOrder.vendor
      ? await readWithSession(
          Vendor.findById(vendorOrder.vendor, null, sessionOpts(session)),
          session
        )
      : null;

    // Mutual Exclusion Guard (INV-7): Check if already transferred via Razorpay Route
    if (typeof VendorTransfer?.findOne === "function") {
      const existingTransfer = await readWithSession(
        VendorTransfer.findOne(
          {
            vendor_order_id: vendorOrder._id,
            status: { $in: ["initiated", "processed", "pending"] },
          },
          null,
          sessionOpts(session)
        ),
        session
      );
      if (existingTransfer) {
        vendorOrder.settlementStatus = "settled";
        vendorOrder.settledAt = new Date();
        vendorOrder.settlementSource = "razorpay_route";
        vendorOrder.settlementIdempotencyKey = claimKey;
        await vendorOrder.save(sessionOpts(session));
        return {
          settled: false,
          reason: "settled_via_razorpay_route",
          settlementStatus: "settled",
          payoutStatus: vendorOrder.payoutStatus,
        };
      }
    }

    const eligibility = evaluateSettlementEligibility(vendorOrder, parentOrder, {
      ...options,
      vendor,
    });

    const netAmount = round2(
      vendorOrder.netAmount ??
        round2(vendorOrder.subtotal) - round2(vendorOrder.commission)
    );

    // PF-02: COD Order Awaiting Remittance Verification
    if (!eligibility.eligible && eligibility.awaitingCodRemittance) {
      const wasAlreadyAwaitingCod =
        vendorOrder.settlementStatus === "awaiting_cod_remittance";
      const { returnWindowDays, policySource } = resolveReturnWindowPolicy(
        vendorOrder,
        vendor,
        options
      );
      const deliveredAt = vendorOrder.deliveredAt || new Date();
      const holdUntil =
        vendorOrder.holdUntil ||
        new Date(new Date(deliveredAt).getTime() + returnWindowDays * 86400000);

      vendorOrder.fulfillmentStatus = "delivered";
      vendorOrder.settlementStatus = "awaiting_cod_remittance";
      vendorOrder.codRemittanceStatus = "awaiting_remittance";
      vendorOrder.holdUntil = holdUntil;
      vendorOrder.returnWindowDaysApplied = returnWindowDays;
      vendorOrder.returnWindowPolicySource = policySource;
      await vendorOrder.save(sessionOpts(session));

      if (vendor && !wasAlreadyAwaitingCod) {
        vendor.wallet = vendor.wallet || {};
        vendor.wallet.awaitingCodRemittanceBalance = round2(
          (vendor.wallet.awaitingCodRemittanceBalance || 0) + netAmount
        );
        await vendor.save(sessionOpts(session));
      }

      return {
        settled: false,
        awaitingCodRemittance: true,
        reason: "awaiting_cod_remittance",
        settlementStatus: "awaiting_cod_remittance",
        codRemittanceStatus: "awaiting_remittance",
        holdUntil,
        payoutStatus: vendorOrder.payoutStatus || "pending",
      };
    }

    // PF-03: Return-Window Hold Active
    if (!eligibility.eligible && eligibility.onHold) {
      const wasAlreadyOnHold =
        vendorOrder.settlementStatus === "eligible_on_hold";
      const wasAwaitingCod =
        vendorOrder.settlementStatus === "awaiting_cod_remittance";

      vendorOrder.fulfillmentStatus = "delivered";
      vendorOrder.settlementStatus = "eligible_on_hold";
      vendorOrder.holdUntil = eligibility.holdUntil;
      vendorOrder.returnWindowDaysApplied = eligibility.returnWindowDays;
      vendorOrder.returnWindowPolicySource = eligibility.policySource;
      await vendorOrder.save(sessionOpts(session));

      if (vendor && !wasAlreadyOnHold) {
        vendor.wallet = vendor.wallet || {};
        vendor.wallet.holdBalance = round2(
          (vendor.wallet.holdBalance || 0) + netAmount
        );
        if (wasAwaitingCod) {
          vendor.wallet.awaitingCodRemittanceBalance = Math.max(
            0,
            round2((vendor.wallet.awaitingCodRemittanceBalance || 0) - netAmount)
          );
        }
        await vendor.save(sessionOpts(session));
      }

      return {
        settled: false,
        onHold: true,
        reason: "return_window_hold_active",
        settlementStatus: "eligible_on_hold",
        holdUntil: eligibility.holdUntil,
        returnWindowDaysApplied: eligibility.returnWindowDays,
        payoutStatus: vendorOrder.payoutStatus || "pending",
      };
    }

    if (!eligibility.eligible) {
      return {
        settled: false,
        reason: eligibility.reason,
        settlementStatus: vendorOrder.settlementStatus || "pending",
        payoutStatus: vendorOrder.payoutStatus || "pending",
      };
    }

    const wasPreviouslyOnHold =
      vendorOrder.settlementStatus === "eligible_on_hold";
    const wasPreviouslyAwaitingCod =
      vendorOrder.settlementStatus === "awaiting_cod_remittance";

    // Step 1: Atomic Claim on VendorOrder (CAS Guard)
    let claimedVO = null;
    if (
      typeof VendorOrder.findOneAndUpdate === "function" &&
      mongoose.connection?.readyState === 1
    ) {
      claimedVO = await VendorOrder.findOneAndUpdate(
        {
          _id: vendorOrder._id,
          status: "delivered",
          settlementStatus: { $nin: ["settled", "reversed"] },
          payoutStatus: { $nin: ["completed", "paid", "refunded"] },
          settlementIdempotencyKey: { $ne: claimKey },
        },
        {
          $set: {
            fulfillmentStatus: "delivered",
            settlementStatus: "settled",
            settledAt: new Date(),
            settlementSource: source,
            settlementIdempotencyKey: claimKey,
            holdUntil: eligibility.holdUntil || vendorOrder.holdUntil,
            returnWindowDaysApplied: eligibility.returnWindowDays,
            returnWindowPolicySource: eligibility.policySource,
          },
        },
        { new: true, ...sessionOpts(session) }
      );
      if (!claimedVO) {
        return { settled: false, reason: "already_settled_concurrently" };
      }
    } else {
      vendorOrder.fulfillmentStatus = "delivered";
      vendorOrder.settlementStatus = "settled";
      vendorOrder.settledAt = new Date();
      vendorOrder.settlementSource = source;
      vendorOrder.settlementIdempotencyKey = claimKey;
      vendorOrder.holdUntil = eligibility.holdUntil || vendorOrder.holdUntil;
      vendorOrder.returnWindowDaysApplied = eligibility.returnWindowDays;
      vendorOrder.returnWindowPolicySource = eligibility.policySource;
      await vendorOrder.save(sessionOpts(session));
      claimedVO = vendorOrder;
    }

    // Step 2: Atomic Credit on Vendor Wallet (within the same transaction)
    const creditResult = await applyAtomicVendorCredit(
      claimedVO.vendor,
      claimedVO,
      source,
      earningKey,
      commissionKey,
      wasPreviouslyOnHold,
      wasPreviouslyAwaitingCod,
      session
    );

    return {
      settled: creditResult.credited,
      reason: creditResult.credited ? "settled" : creditResult.reason,
      settlementStatus: "settled",
      payoutStatus: claimedVO.payoutStatus,
      netAmount: creditResult.netAmount,
      balance: creditResult.balance,
      pendingBalance: creditResult.pendingBalance,
      holdBalance: creditResult.holdBalance,
    };
  }, options);
}

/**
 * Verify COD Remittance (CRF / UTR) for a delivered COD VendorOrder and trigger
 * settlement eligibility evaluation (PF-02).
 */
async function verifyCodRemittance(
  vendorOrderId,
  {
    remittanceReference,
    remittedAmount,
    remittedAt = new Date(),
    adminUser = null,
    source = "admin_verified",
    asOfDate = null,
    returnWindowDays = undefined,
    session = null,
  } = {}
) {
  const cleanRef =
    typeof remittanceReference === "string" ? remittanceReference.trim() : "";
  if (!cleanRef || cleanRef.length < 4) {
    const err = new Error(
      "COD_REMITTANCE_REFERENCE_REQUIRED: A valid COD remittance UTR or CRF reference (minimum 4 characters) is required."
    );
    err.statusCode = 400;
    err.code = "COD_REMITTANCE_REFERENCE_REQUIRED";
    throw err;
  }

  return runInTransaction(
    async (txSession) => {
      const vendorOrder = await readWithSession(
        VendorOrder.findById(vendorOrderId, null, sessionOpts(txSession)),
        txSession
      );
      if (!vendorOrder) {
        const err = new Error("VendorOrder not found");
        err.statusCode = 404;
        throw err;
      }

      const netAmount = round2(
        vendorOrder.netAmount ??
          round2(vendorOrder.subtotal) - round2(vendorOrder.commission)
      );
      if (remittedAmount !== undefined && remittedAmount !== null) {
        const parsedAmt = round2(Number(remittedAmount));
        if (!Number.isFinite(parsedAmt) || parsedAmt < netAmount) {
          const err = new Error(
            `Remitted amount (₹${parsedAmt}) cannot be less than vendor net receivable (₹${netAmount}).`
          );
          err.statusCode = 400;
          err.code = "INVALID_REMITTED_AMOUNT";
          throw err;
        }
      }

      if (vendorOrder.codRemittanceStatus !== "remitted") {
        vendorOrder.codRemittanceStatus = "remitted";
        vendorOrder.codRemittanceReference = cleanRef;
        vendorOrder.codRemittedAmount =
          remittedAmount !== undefined ? round2(remittedAmount) : round2(vendorOrder.subtotal);
        vendorOrder.codRemittedAt = remittedAt ? new Date(remittedAt) : new Date();
        if (adminUser?._id) {
          vendorOrder.codRemittedBy = adminUser._id;
        }
        vendorOrder.codRemittanceSource = source;
        await vendorOrder.save(sessionOpts(txSession));
      }

      if (vendorOrder.order) {
        const parentOrder = await readWithSession(
          Order.findById(vendorOrder.order, null, sessionOpts(txSession)),
          txSession
        );
        if (parentOrder && !parentOrder.isPaid) {
          parentOrder.isPaid = true;
          parentOrder.paidAt = vendorOrder.codRemittedAt;
          parentOrder.paymentStatus = "captured";
          await parentOrder.save(sessionOpts(txSession));
        }
      }

      const settlement = await settleVendorOrderDelivery(vendorOrder._id, {
        source: "cod_remittance_verified",
        session: txSession,
        asOfDate,
        returnWindowDays,
      });

      return {
        codRemittanceStatus: vendorOrder.codRemittanceStatus,
        codRemittanceReference: vendorOrder.codRemittanceReference,
        settlement,
      };
    },
    { session }
  );
}

/**
 * Release all VendorOrders in "eligible_on_hold" whose holdUntil timestamp has matured (PF-03).
 */
async function releaseMatureHeldSettlements({ asOfDate = new Date(), vendorId = null } = {}) {
  const now = new Date(asOfDate);
  const query = {
    status: "delivered",
    settlementStatus: "eligible_on_hold",
    holdUntil: { $lte: now },
  };
  if (vendorId) {
    query.vendor = vendorId;
  }

  const eligibleOrders = await VendorOrder.find(query);
  const results = [];

  for (const vo of eligibleOrders) {
    if (vo.holdUntil && new Date(vo.holdUntil) <= now) {
      const res = await settleVendorOrderDelivery(vo._id, {
        source: "return_hold_matured",
        asOfDate: now,
      });
      results.push({ vendorOrderId: vo._id, ...res });
    }
  }

  return {
    checkedCount: eligibleOrders.length,
    releasedCount: results.filter((r) => r.settled).length,
    results,
  };
}

/**
 * Activate a VendorOrder's pending earnings only AFTER online payment capture succeeds (PF-10).
 */
async function activateVendorOrderAfterPaymentCapture(orderOrVendorOrderId, options = {}) {
  return runInTransaction(async (session) => {
    let targetVendorOrders = [];
    const singleVO = await readWithSession(
      VendorOrder.findById(orderOrVendorOrderId, null, sessionOpts(session)),
      session
    );
    if (singleVO) {
      targetVendorOrders = [singleVO];
    } else {
      targetVendorOrders = await readWithSession(
        VendorOrder.find({ order: orderOrVendorOrderId }, null, sessionOpts(session)),
        session
      );
    }

    if (!targetVendorOrders || targetVendorOrders.length === 0) {
      return {
        activated: false,
        activatedCount: 0,
        reason: "vendor_order_not_found",
      };
    }

    let activatedCount = 0;
    const results = [];

    for (const vendorOrder of targetVendorOrders) {
      if (vendorOrder.settlementStatus !== "awaiting_payment") {
        results.push({
          vendorOrderId: vendorOrder._id,
          activated: false,
          reason: "already_activated",
          settlementStatus: vendorOrder.settlementStatus,
        });
        continue;
      }

      const lockKey = `payment_capture_pending:${String(vendorOrder._id)}`;
      const lockRes = await acquireIdempotencyLock(
        {
          idempotencyKey: lockKey,
          operationType: "online_payment_pending_credit",
          vendor: vendorOrder.vendor,
          vendorOrder: vendorOrder._id,
          amount: round2(vendorOrder.netAmount),
        },
        session
      );
      if (!lockRes.acquired) {
        results.push({
          vendorOrderId: vendorOrder._id,
          activated: false,
          reason: "already_activated_lock",
        });
        continue;
      }

      vendorOrder.settlementStatus = "pending";
      if (vendorOrder.status === "awaiting_payment") {
        vendorOrder.status = "pending";
        vendorOrder.fulfillmentStatus = "pending";
      }
      await vendorOrder.save(sessionOpts(session));

      const vendor = await readWithSession(
        Vendor.findById(vendorOrder.vendor, null, sessionOpts(session)),
        session
      );
      if (vendor) {
        vendor.wallet = vendor.wallet || {};
        vendor.wallet.pendingBalance = round2(
          (vendor.wallet.pendingBalance || 0) + round2(vendorOrder.netAmount)
        );
        await vendor.save(sessionOpts(session));
      }

      activatedCount++;
      results.push({
        vendorOrderId: vendorOrder._id,
        activated: true,
        netAmount: round2(vendorOrder.netAmount),
        pendingBalance: vendor?.wallet?.pendingBalance || 0,
      });
    }

    return {
      activated: activatedCount > 0,
      activatedCount,
      results,
    };
  }, options);
}

/**
 * Idempotently reverse a VendorOrder's financial impact upon cancellation, return, refund, or RTO.
 * Enforces PF-03 & PF-04:
 * - Never allows a reversal to silently create an unreconciled negative vendor balance!
 * - If a settled order is reversed after its earnings were already reserved or disbursed in a payout,
 *   deducts down to ₹0 available balance, records the shortfall in `wallet.reconciliationDebt`,
 *   flags `vendorOrder.reconciliationRequired = true`, and freezes active pending payouts for Admin review.
 */
async function reverseVendorOrderSettlement(vendorOrderId, options = {}) {
  const {
    reason = "order_reversed",
    source = "system",
    newFulfillmentStatus = null,
    newReturnStatus = null,
    recordPendingTransaction = true,
  } = options;

  const reverseKey = `reverse:${String(vendorOrderId)}`;

  return runInTransaction(async (session) => {
    const vendorOrder = await readWithSession(
      VendorOrder.findById(vendorOrderId, null, sessionOpts(session)),
      session
    );
    if (!vendorOrder) {
      return { reversed: false, reason: "vendor_order_not_found" };
    }

    const previousSettlementStatus = vendorOrder.settlementStatus || "pending";
    const wasAlreadyReversed =
      previousSettlementStatus === "reversed" ||
      vendorOrder.payoutStatus === "refunded";

    const wasSettledInWallet =
      !wasAlreadyReversed &&
      (previousSettlementStatus === "settled" ||
        vendorOrder.payoutStatus === "completed");

    const wasOnHold =
      !wasAlreadyReversed && previousSettlementStatus === "eligible_on_hold";
    const wasAwaitingCod =
      !wasAlreadyReversed &&
      previousSettlementStatus === "awaiting_cod_remittance";
    const wasAwaitingPayment =
      !wasAlreadyReversed && previousSettlementStatus === "awaiting_payment";

    if (newFulfillmentStatus) {
      vendorOrder.status = newFulfillmentStatus;
      vendorOrder.fulfillmentStatus = newFulfillmentStatus;
      if (newFulfillmentStatus === "cancelled" && !vendorOrder.cancelledAt) {
        vendorOrder.cancelledAt = new Date();
      }
    }
    if (newReturnStatus) {
      vendorOrder.returnStatus = newReturnStatus;
    }

    if (wasAlreadyReversed) {
      await vendorOrder.save(sessionOpts(session));
      return { reversed: false, reason: "already_reversed" };
    }

    vendorOrder.settlementStatus = "reversed";
    vendorOrder.payoutStatus = "refunded";
    vendorOrder.reversedAt = new Date();

    const vendor = await readWithSession(
      Vendor.findById(vendorOrder.vendor, null, sessionOpts(session)),
      session
    );
    if (!vendor) {
      await vendorOrder.save(sessionOpts(session));
      return { reversed: true, reason: "vendor_not_found_order_updated" };
    }

    if (!vendor.wallet) {
      vendor.wallet = {
        balance: 0,
        reservedBalance: 0,
        pendingBalance: 0,
        holdBalance: 0,
        awaitingCodRemittanceBalance: 0,
        reconciliationDebt: 0,
        totalEarnings: 0,
        totalCommissionPaid: 0,
        totalPayouts: 0,
        transactions: [],
      };
    }
    if (!Array.isArray(vendor.wallet.transactions)) {
      vendor.wallet.transactions = [];
    }

    const alreadyHasReversalTx = vendor.wallet.transactions.some(
      (t) =>
        t.idempotencyKey === reverseKey ||
        ([
          "refund_debit",
          "admin_refund_debit",
          "reconciliation_debit",
          "pending_cancelled",
          "admin_pending_cancelled",
        ].includes(t.type) &&
          (String(t.orderId) === String(vendorOrder._id) ||
            (t.vendorOrderId &&
              String(t.vendorOrderId) === String(vendorOrder._id))))
    );

    if (alreadyHasReversalTx) {
      await vendorOrder.save(sessionOpts(session));
      return { reversed: false, reason: "reversal_transaction_already_exists" };
    }

    const subtotal = round2(vendorOrder.subtotal);
    const commission = round2(vendorOrder.commission);
    const deductionAmount = round2(
      vendorOrder.netAmount !== undefined && vendorOrder.netAmount !== null
        ? vendorOrder.netAmount
        : subtotal - commission
    );

    const lockRes = await acquireIdempotencyLock(
      {
        idempotencyKey: reverseKey,
        operationType: "settlement_reversal",
        vendor: vendor._id,
        vendorOrder: vendorOrder._id,
        amount: deductionAmount,
        metadata: { reason, source, wasSettledInWallet },
      },
      session
    );
    if (!lockRes.acquired) {
      return { reversed: false, reason: "reversal_lock_already_exists" };
    }

    let reconciliationShortfall = 0;
    let frozenPayoutsCount = 0;

    if (wasSettledInWallet) {
      const currentAvailable = round2(vendor.wallet.balance || 0);

      if (currentAvailable >= deductionAmount) {
        vendor.wallet.balance = round2(currentAvailable - deductionAmount);
      } else {
        // PF-03: Never create a silent negative available balance!
        // Deduct available balance down to 0, record the shortfall in reconciliationDebt,
        // flag the VendorOrder, and freeze any active payout requests for Admin review.
        reconciliationShortfall = round2(deductionAmount - currentAvailable);
        vendor.wallet.balance = 0;
        vendor.wallet.reconciliationDebt = round2(
          (vendor.wallet.reconciliationDebt || 0) + reconciliationShortfall
        );
        vendor.wallet.payoutsFrozen = true;
        vendor.wallet.payoutsFrozenReason = `Reversal of Order #${String(
          vendorOrder._id
        ).slice(-8)} (${reason}) exceeded available balance by ₹${reconciliationShortfall}. Active payouts frozen for Admin reconciliation.`;

        vendorOrder.reconciliationRequired = true;
        vendorOrder.reconciliationReason = `Shortfall of ₹${reconciliationShortfall} after reversing settled order (${reason}).`;
        vendorOrder.settlementStatus = "reconciliation_required";

        const now = new Date();
        for (const tx of vendor.wallet.transactions) {
          if (
            tx.type === "payout" &&
            ["requested", "under_review", "approved", "processing", "pending"].includes(
              tx.status
            )
          ) {
            const prevSt = tx.status;
            tx.status = "frozen";
            tx.frozenAt = now;
            tx.frozenReason = vendor.wallet.payoutsFrozenReason;
            tx.auditTrail = tx.auditTrail || [];
            tx.auditTrail.push({
              action: "auto_frozen_on_reversal",
              fromStatus: prevSt,
              toStatus: "frozen",
              actorRole: "system",
              note: vendor.wallet.payoutsFrozenReason,
              timestamp: now,
            });
            frozenPayoutsCount++;
          }
        }
      }

      vendor.wallet.totalEarnings = Math.max(
        0,
        round2((vendor.wallet.totalEarnings || 0) - deductionAmount)
      );
      vendor.wallet.totalCommissionPaid = Math.max(
        0,
        round2((vendor.wallet.totalCommissionPaid || 0) - commission)
      );

      const txType =
        reconciliationShortfall > 0
          ? "reconciliation_debit"
          : source.startsWith("admin")
          ? "admin_refund_debit"
          : "refund_debit";

      vendor.wallet.transactions.push({
        type: txType,
        amount: -deductionAmount,
        description:
          reconciliationShortfall > 0
            ? `Reversal (${reason}) for Order #${String(vendorOrder._id).slice(
                -8
              )} — ₹${reconciliationShortfall} moved to reconciliation debt`
            : `Reversal (${reason}) for Order #${String(vendorOrder._id).slice(
                -8
              )}`,
        orderId: vendorOrder._id,
        vendorOrderId: vendorOrder._id,
        idempotencyKey: reverseKey,
        status: "completed",
        balanceAfter: vendor.wallet.balance,
        createdAt: new Date(),
      });

      vendor.metrics = vendor.metrics || {};
      vendor.metrics.refundedOrders = (vendor.metrics.refundedOrders || 0) + 1;
      vendor.metrics.totalRevenue = Math.max(
        0,
        round2((vendor.metrics.totalRevenue || 0) - subtotal)
      );
      vendor.metrics.totalCommission = Math.max(
        0,
        round2((vendor.metrics.totalCommission || 0) - commission)
      );
    } else {
      if (!wasAwaitingPayment) {
        vendor.wallet.pendingBalance = Math.max(
          0,
          round2((vendor.wallet.pendingBalance || 0) - deductionAmount)
        );
      }
      if (wasOnHold) {
        vendor.wallet.holdBalance = Math.max(
          0,
          round2((vendor.wallet.holdBalance || 0) - deductionAmount)
        );
      }
      if (wasAwaitingCod) {
        vendor.wallet.awaitingCodRemittanceBalance = Math.max(
          0,
          round2(
            (vendor.wallet.awaitingCodRemittanceBalance || 0) - deductionAmount
          )
        );
      }

      if (recordPendingTransaction && !wasAwaitingPayment) {
        const txType = source.startsWith("admin")
          ? "admin_pending_cancelled"
          : "pending_cancelled";
        vendor.wallet.transactions.push({
          type: txType,
          amount: -deductionAmount,
          description: `Pending Order #${String(vendorOrder._id).slice(
            -8
          )} reversed (${reason})`,
          orderId: vendorOrder._id,
          vendorOrderId: vendorOrder._id,
          idempotencyKey: reverseKey,
          status: "completed",
          balanceAfter: round2(vendor.wallet.balance || 0),
          createdAt: new Date(),
        });
      }

      vendor.metrics = vendor.metrics || {};
      vendor.metrics.pendingOrders = Math.max(
        0,
        (vendor.metrics.pendingOrders || 0) - 1
      );
      if (newFulfillmentStatus === "cancelled") {
        vendor.metrics.cancelledOrders =
          (vendor.metrics.cancelledOrders || 0) + 1;
      } else {
        vendor.metrics.refundedOrders =
          (vendor.metrics.refundedOrders || 0) + 1;
      }
    }

    await vendorOrder.save(sessionOpts(session));
    await vendor.save(sessionOpts(session));

    return {
      reversed: true,
      wasSettledInWallet,
      deductionAmount,
      reconciliationRequired: Boolean(vendorOrder.reconciliationRequired),
      reconciliationShortfall,
      reconciliationDebt: round2(vendor.wallet.reconciliationDebt || 0),
      payoutsFrozen: Boolean(vendor.wallet.payoutsFrozen),
      frozenPayoutsCount,
      balance: vendor.wallet.balance,
      pendingBalance: vendor.wallet.pendingBalance,
      holdBalance: vendor.wallet.holdBalance || 0,
    };
  }, options);
}

/**
 * Controlled Administrative Delivery Override for an individual VendorOrder (PF-04).
 * Executes atomically inside a single MongoDB transaction.
 */
async function executeAdminDeliveryOverride(
  vendorOrderId,
  {
    adminUser,
    reason,
    reference = "",
    ipAddress = "",
    asOfDate = null,
    returnWindowDays = undefined,
  } = {}
) {
  const isRestrictedRole =
    adminUser &&
    ["vendor_onboarder", "blog_creator", "subadmin", "customer"].includes(
      adminUser.role !== "customer"
        ? adminUser.role
        : adminUser.isAdmin
        ? "admin"
        : "customer"
    );

  if (
    !adminUser ||
    adminUser.isAdmin !== true ||
    adminUser.isBlocked ||
    isRestrictedRole ||
    adminUser.canOverrideDelivery === false
  ) {
    const err = new Error(
      "Not authorized to perform administrative delivery override."
    );
    err.statusCode = 403;
    err.code = "DELIVERY_OVERRIDE_FORBIDDEN";
    throw err;
  }

  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!cleanReason || cleanReason.length < 5) {
    const err = new Error(
      "A mandatory reason (minimum 5 characters) is required for administrative delivery override."
    );
    err.statusCode = 400;
    err.code = "OVERRIDE_REASON_REQUIRED";
    throw err;
  }

  const cleanReference = typeof reference === "string" ? reference.trim() : "";

  return runInTransaction(async (session) => {
    const vendorOrder = await readWithSession(
      VendorOrder.findById(vendorOrderId, null, sessionOpts(session)),
      session
    );
    if (!vendorOrder) {
      const err = new Error("VendorOrder not found");
      err.statusCode = 404;
      throw err;
    }

    const parentOrder = vendorOrder.order
      ? await readWithSession(
          Order.findById(vendorOrder.order, null, sessionOpts(session)),
          session
        )
      : null;

    const currentFulfillment = String(
      vendorOrder.fulfillmentStatus || vendorOrder.status || ""
    ).toLowerCase();
    const statusLower = String(vendorOrder.status || "").toLowerCase();

    if (
      INELIGIBLE_FULFILLMENT_STATUSES.includes(currentFulfillment) ||
      INELIGIBLE_FULFILLMENT_STATUSES.includes(statusLower)
    ) {
      const err = new Error(
        `Cannot override delivery for a ${currentFulfillment} order.`
      );
      err.statusCode = 400;
      err.code = "OVERRIDE_INELIGIBLE_STATUS";
      throw err;
    }

    if (
      vendorOrder.returnStatus &&
      INELIGIBLE_RETURN_STATUSES.includes(vendorOrder.returnStatus)
    ) {
      const err = new Error(
        `Cannot override delivery for an order with returnStatus '${vendorOrder.returnStatus}'.`
      );
      err.statusCode = 400;
      err.code = "OVERRIDE_INELIGIBLE_RETURN";
      throw err;
    }

    if (
      vendorOrder.settlementStatus === "reversed" ||
      vendorOrder.payoutStatus === "refunded"
    ) {
      const err = new Error(
        "Cannot override delivery for a refunded or reversed vendor order."
      );
      err.statusCode = 400;
      err.code = "OVERRIDE_ALREADY_REFUNDED";
      throw err;
    }

    if (parentOrder) {
      if (parentOrder.isRefunded) {
        const err = new Error(
          "Cannot override delivery because the parent order has been refunded."
        );
        err.statusCode = 400;
        err.code = "PARENT_ORDER_REFUNDED";
        throw err;
      }
      const parentStatusLower = String(parentOrder.status || "").toLowerCase();
      if (["cancelled", "returned", "refunded"].includes(parentStatusLower)) {
        const err = new Error(
          `Cannot override delivery because the parent order is ${parentOrder.status}.`
        );
        err.statusCode = 400;
        err.code = "PARENT_ORDER_INELIGIBLE";
        throw err;
      }

      const isOnline =
        parentOrder.paymentMethod === "Online" ||
        parentOrder.paymentMethod === "Razorpay" ||
        (parentOrder.paymentStatus &&
          parentOrder.paymentStatus !== "not_applicable");

      if (
        isOnline &&
        !parentOrder.isPaid &&
        parentOrder.paymentStatus !== "captured"
      ) {
        const err = new Error(
          "Cannot override delivery for an unpaid online order."
        );
        err.statusCode = 400;
        err.code = "PAYMENT_NOT_VERIFIED";
        throw err;
      }
    }

    const previousFulfillmentStatus =
      vendorOrder.fulfillmentStatus || vendorOrder.status;
    const previousSettlementStatus = vendorOrder.settlementStatus || "pending";
    const auditEntry = {
      adminId: adminUser._id,
      adminEmail: adminUser.email || "",
      timestamp: new Date(),
      previousFulfillmentStatus,
      newFulfillmentStatus: "delivered",
      previousSettlementStatus,
      reason: cleanReason,
      reference: cleanReference,
      source: "admin_delivery_override",
      ipAddress: ipAddress || "",
    };

    if (!Array.isArray(vendorOrder.deliveryOverrides)) {
      vendorOrder.deliveryOverrides = [];
    }
    vendorOrder.deliveryOverrides.push(auditEntry);
    vendorOrder.status = "delivered";
    vendorOrder.fulfillmentStatus = "delivered";
    if (!vendorOrder.deliveredAt) {
      vendorOrder.deliveredAt = new Date();
    }

    await vendorOrder.save(sessionOpts(session));

    // Invoke Centralized Idempotent Settlement Service inside the SAME transaction
    const settlementResult = await settleVendorOrderDelivery(vendorOrder._id, {
      source: "admin_delivery_override",
      session,
      asOfDate,
      returnWindowDays,
    });

    if (parentOrder) {
      const siblingVendorOrders = await readWithSession(
        VendorOrder.find({ order: parentOrder._id }, null, sessionOpts(session)),
        session
      );
      const allDelivered =
        siblingVendorOrders.length > 0 &&
        siblingVendorOrders.every(
          (vo) => (vo.fulfillmentStatus || vo.status) === "delivered"
        );

      if (allDelivered) {
        parentOrder.status = "Delivered";
        parentOrder.isDelivered = true;
        if (!parentOrder.deliveredAt) {
          parentOrder.deliveredAt = new Date();
        }
        await parentOrder.save(sessionOpts(session));
      }
    }

    const refreshedVO = await readWithSession(
      VendorOrder.findById(vendorOrder._id, null, sessionOpts(session)),
      session
    );
    return {
      vendorOrder: refreshedVO,
      auditEntry,
      settlement: settlementResult,
    };
  });
}

/**
 * Compute read-only wallet breakdown & conservation invariants for a vendor (Section 9).
 * Never mutates the database.
 */
async function computeVendorWalletBreakdown(vendorId, { session = null } = {}) {
  const vendor = await readWithSession(
    Vendor.findById(vendorId, null, sessionOpts(session)),
    session
  );
  const allVendorOrders = await readWithSession(
    VendorOrder.find({ vendor: vendorId }, null, sessionOpts(session)),
    session
  );

  let pendingFulfillmentBalance = 0;
  let holdBalance = 0;
  let awaitingCodRemittanceBalance = 0;
  let netSettledOrderEarnings = 0;
  let pendingOrderCount = 0;
  let holdOrderCount = 0;
  let awaitingCodOrderCount = 0;
  let settledOrderCount = 0;

  for (const vo of allVendorOrders) {
    const net = round2(
      vo.netAmount ?? round2(vo.subtotal) - round2(vo.commission)
    );
    const fulfillment = String(
      vo.fulfillmentStatus || vo.status || ""
    ).toLowerCase();
    const settlement = vo.settlementStatus || "pending";

    if (
      settlement === "reversed" ||
      vo.payoutStatus === "refunded" ||
      INELIGIBLE_FULFILLMENT_STATUSES.includes(fulfillment)
    ) {
      continue;
    }

    if (
      settlement === "settled" ||
      vo.payoutStatus === "completed" ||
      vo.payoutStatus === "paid"
    ) {
      if (vo.settlementSource !== "razorpay_route") {
        netSettledOrderEarnings = round2(netSettledOrderEarnings + net);
        settledOrderCount++;
      }
      continue;
    }

    if (settlement === "awaiting_payment") {
      continue;
    }

    if (settlement === "eligible_on_hold") {
      holdBalance = round2(holdBalance + net);
      holdOrderCount++;
      continue;
    }

    if (settlement === "awaiting_cod_remittance") {
      awaitingCodRemittanceBalance = round2(awaitingCodRemittanceBalance + net);
      awaitingCodOrderCount++;
      continue;
    }

    if (!NON_EARNING_FULFILLMENT_STATUSES.includes(fulfillment)) {
      pendingFulfillmentBalance = round2(pendingFulfillmentBalance + net);
      pendingOrderCount++;
    }
  }

  const totalPendingPipeline = round2(
    pendingFulfillmentBalance + holdBalance + awaitingCodRemittanceBalance
  );

  const txns = vendor?.wallet?.transactions || [];
  const activeReservedFromTxns = round2(
    txns
      .filter(
        (t) =>
          t.type === "payout" &&
          ACTIVE_PAYOUT_STATUSES.includes(t.status) &&
          !t.reservationReleased
      )
      .reduce((sum, t) => sum + Math.abs(Number(t.amount) || 0), 0)
  );

  const completedDisbursedFromTxns = round2(
    txns
      .filter((t) => t.type === "payout" && t.status === "completed")
      .reduce((sum, t) => sum + Math.abs(Number(t.amount) || 0), 0)
  );

  const availableBalance = round2(vendor?.wallet?.balance || 0);
  const reservedBalance =
    vendor?.wallet?.reservedBalance !== undefined
      ? round2(vendor.wallet.reservedBalance)
      : activeReservedFromTxns;
  const totalDisbursed = completedDisbursedFromTxns;
  const reconciliationDebt = round2(vendor?.wallet?.reconciliationDebt || 0);

  // Conservation Invariant:
  // Available + Reserved + Disbursed == NetSettledOrderEarnings + ReconciliationDebt
  const lhs = round2(availableBalance + reservedBalance + totalDisbursed);
  const rhs = round2(netSettledOrderEarnings + reconciliationDebt);
  const invariantDiscrepancy = round2(lhs - rhs);

  return {
    availableBalance,
    reservedBalance,
    computedReservedBalance: activeReservedFromTxns,
    pendingBalance: totalPendingPipeline,
    pendingFulfillmentBalance,
    holdBalance,
    awaitingCodRemittanceBalance,
    totalDisbursed,
    computedTotalDisbursed: totalDisbursed,
    totalEarnings: round2(vendor?.wallet?.totalEarnings || netSettledOrderEarnings),
    totalCommissionPaid: round2(vendor?.wallet?.totalCommissionPaid || 0),
    netSettledOrderEarnings,
    reconciliationDebt,
    payoutsFrozen: Boolean(vendor?.wallet?.payoutsFrozen),
    payoutsFrozenReason: vendor?.wallet?.payoutsFrozenReason || "",
    pendingOrderCount,
    holdOrderCount,
    awaitingCodOrderCount,
    settledOrderCount,
    conservationValid: Math.abs(invariantDiscrepancy) <= 0.01,
    invariantBalanced: Math.abs(invariantDiscrepancy) <= 0.01,
    invariantLeft: lhs,
    invariantRight: rhs,
    invariantDelta: invariantDiscrepancy,
    invariantDiscrepancy,
  };
}

/**
 * Backwards-compatible wrapper for computeVendorPendingBalance.
 */
async function computeVendorPendingBalance(vendorId, options = {}) {
  const breakdown = await computeVendorWalletBreakdown(vendorId, options);
  return {
    pendingBalance: breakdown.pendingBalance,
    pendingFulfillmentBalance: breakdown.pendingFulfillmentBalance,
    holdBalance: breakdown.holdBalance,
    awaitingCodRemittanceBalance: breakdown.awaitingCodRemittanceBalance,
    pendingOrderCount:
      breakdown.pendingOrderCount +
      breakdown.holdOrderCount +
      breakdown.awaitingCodOrderCount,
  };
}

/**
 * Submit a vendor payout request for Admin review (PF-05, PF-07, Section 1 & 2).
 * - Strictly reserves balance atomically in a SINGLE query (never initiates a bank transfer).
 * - Blocks duplicate active payout requests and enforces idempotency keys.
 * - Sets initial status to "requested".
 */
async function requestVendorPayout(vendorId, rawAmount, options = {}) {
  if (!hasValidCurrencyPrecision(rawAmount)) {
    const err = new Error(
      "Invalid payout amount: must be a positive number with at most 2 decimal places."
    );
    err.statusCode = 400;
    err.code = "INVALID_PAYOUT_AMOUNT";
    throw err;
  }

  const amount = round2(Number(rawAmount));
  if (amount < 500) {
    const err = new Error("Minimum payout amount is ₹500");
    err.statusCode = 400;
    err.code = "MINIMUM_PAYOUT_NOT_MET";
    throw err;
  }

  const clientIdempotencyKey =
    typeof options.idempotencyKey === "string" && options.idempotencyKey.trim()
      ? `payout_req:${String(vendorId)}:${options.idempotencyKey.trim()}`
      : null;

  return runInTransaction(async (session) => {
    const vendor = await readWithSession(
      Vendor.findById(vendorId, null, sessionOpts(session)),
      session
    );
    if (!vendor) {
      const err = new Error("Vendor not found");
      err.statusCode = 404;
      throw err;
    }

    if (vendor.status !== "approved") {
      const err = new Error("Only approved vendors can submit payout requests");
      err.statusCode = 403;
      err.code = "VENDOR_NOT_APPROVED";
      throw err;
    }

    if (vendor.wallet?.payoutsFrozen) {
      const err = new Error(
        vendor.wallet.payoutsFrozenReason ||
          "Payout requests are temporarily frozen pending Admin account reconciliation."
      );
      err.statusCode = 403;
      err.code = "VENDOR_PAYOUTS_FROZEN";
      throw err;
    }

    if (!vendor.bankDetails?.accountNumber || !vendor.bankDetails?.ifscCode) {
      const err = new Error("Please complete bank details first");
      err.statusCode = 400;
      err.code = "BANK_DETAILS_INCOMPLETE";
      throw err;
    }

    const txns = vendor.wallet?.transactions || [];

    // 1. Check client idempotency key first (idempotent replay returns existing request)
    if (clientIdempotencyKey) {
      const existingByKey = txns.find(
        (t) => t.idempotencyKey === clientIdempotencyKey && t.type === "payout"
      );
      if (existingByKey) {
        return {
          message:
            "Payout request already submitted and is pending Admin review",
          idempotentReplay: true,
          newBalance: round2(vendor.wallet.balance),
          reservedBalance: round2(vendor.wallet.reservedBalance || 0),
          transactionId: existingByKey._id,
          status: existingByKey.status,
        };
      }
    }

    // 2. PF-07: Prevent multiple concurrent active payout requests
    const activeRequest = txns.find(
      (t) =>
        t.type === "payout" &&
        ACTIVE_PAYOUT_STATUSES.includes(t.status) &&
        !t.reservationReleased
    );
    if (activeRequest) {
      const err = new Error(
        `An active payout request of ₹${Math.abs(
          activeRequest.amount
        )} is already ${activeRequest.status.replace(
          "_",
          " "
        )}. Please wait for Admin review before submitting another request.`
      );
      err.statusCode = 409;
      err.code = "ACTIVE_PAYOUT_REQUEST_EXISTS";
      throw err;
    }

    const currentBalance = round2(vendor.wallet?.balance || 0);
    if (amount > currentBalance) {
      const err = new Error("Insufficient available balance");
      err.statusCode = 400;
      err.code = "INSUFFICIENT_BALANCE";
      throw err;
    }

    const txnId = new mongoose.Types.ObjectId();
    const effectiveKey =
      clientIdempotencyKey || `payout_req:${String(vendor._id)}:${String(txnId)}`;

    const lockRes = await acquireIdempotencyLock(
      {
        idempotencyKey: effectiveKey,
        operationType: "payout_request_reservation",
        vendor: vendor._id,
        transactionId: txnId,
        amount,
      },
      session
    );
    if (!lockRes.acquired) {
      const err = new Error("Duplicate payout request detected");
      err.statusCode = 409;
      err.code = "DUPLICATE_PAYOUT_REQUEST";
      throw err;
    }

    const rawAcc = String(vendor.bankDetails.accountNumber);
    const accountTail = rawAcc.slice(-4);
    const maskedAcc = `****${accountTail}`;
    const newBalance = round2(currentBalance - amount);
    const newReserved = round2((vendor.wallet?.reservedBalance || 0) + amount);
    const now = new Date();

    const payoutTxn = {
      _id: txnId,
      type: "payout",
      amount: -amount,
      requestedAmount: amount,
      availableBalanceAtRequest: currentBalance,
      reservedAmount: amount,
      reservationReleased: false,
      idempotencyKey: effectiveKey,
      description: `Payout request for Admin review (Bank a/c ${maskedAcc})`,
      status: "requested",
      balanceAfter: newBalance,
      bankDetailsSnapshot: {
        accountHolderName: vendor.bankDetails.accountHolderName || "",
        accountNumberMasked: maskedAcc,
        accountNumber: rawAcc,
        ifscCode: vendor.bankDetails.ifscCode || "",
        bankName: vendor.bankDetails.bankName || "",
        upiId: vendor.bankDetails.upiId || "",
      },
      auditTrail: [
        {
          action: "payout_requested",
          fromStatus: null,
          toStatus: "requested",
          actorId: vendor.user || vendor._id,
          actorRole: "vendor",
          note: "Vendor submitted payout request for Admin review",
          timestamp: now,
        },
      ],
      createdAt: now,
    };

    // PF-05: SINGLE atomic findOneAndUpdate combining balance reservation ($inc) and record creation ($push)
    if (
      typeof Vendor.findOneAndUpdate === "function" &&
      mongoose.connection?.readyState === 1
    ) {
      const updatedVendor = await Vendor.findOneAndUpdate(
        {
          _id: vendor._id,
          status: "approved",
          "wallet.payoutsFrozen": { $ne: true },
          "wallet.balance": { $gte: amount },
          "wallet.transactions.idempotencyKey": { $ne: effectiveKey },
          "wallet.transactions": {
            $not: {
              $elemMatch: {
                type: "payout",
                status: { $in: ACTIVE_PAYOUT_STATUSES },
                reservationReleased: { $ne: true },
              },
            },
          },
        },
        {
          $inc: {
            "wallet.balance": -amount,
            "wallet.reservedBalance": amount,
          },
          $push: {
            "wallet.transactions": payoutTxn,
          },
        },
        { new: true, ...sessionOpts(session) }
      );

      if (!updatedVendor) {
        const err = new Error(
          "Unable to reserve payout balance (insufficient balance or another payout request is already active)."
        );
        err.statusCode = 409;
        err.code = "PAYOUT_RESERVATION_CONFLICT";
        throw err;
      }

      return {
        message:
          "Payout request submitted for Admin review. Funds are reserved and will be disbursed after Admin verification.",
        newBalance: round2(updatedVendor.wallet.balance),
        reservedBalance: round2(updatedVendor.wallet.reservedBalance),
        transactionId: txnId,
        transaction: payoutTxn,
        status: "requested",
      };
    }

    // Fallback for explicit non-transactional test mode
    vendor.wallet.balance = newBalance;
    vendor.wallet.reservedBalance = newReserved;
    vendor.wallet.transactions.push(payoutTxn);
    await vendor.save(sessionOpts(session));

    return {
      message:
        "Payout request submitted for Admin review. Funds are reserved and will be disbursed after Admin verification.",
      newBalance: vendor.wallet.balance,
      reservedBalance: vendor.wallet.reservedBalance,
      transactionId: txnId,
      transaction: payoutTxn,
      status: "requested",
    };
  }, options);
}

/**
 * Admin-Only Payout Lifecycle State Machine (Section 1, 2, 3 PF-05):
 * Permitted states: requested -> under_review -> approved -> processing -> completed
 * Additional transitions: requested/under_review/approved/frozen -> rejected; processing/frozen -> failed
 *
 * CRITICAL RULES:
 * 1. Approving a request transitions it to "approved" (NEVER "completed").
 * 2. Marking a payout "completed" is ONLY allowed from "processing" and REQUIRES a valid UTR (`payoutReference`).
 * 3. Rejecting or failing a payout requires a mandatory reason and releases the reserved balance back to `wallet.balance` atomically ONCE.
 */
async function transitionAdminPayout(
  vendorId,
  transactionId,
  {
    status,
    note = "",
    reason = "",
    payoutReference = "",
    paymentMethod = "BANK_TRANSFER",
    disbursementProof = "",
    adminUser = null,
    adminUserId = null,
    session = null,
  } = {}
) {
  const actorId = adminUser?._id || adminUserId || null;

  // Enforce Admin Authorization if adminUser object is passed
  if (adminUser) {
    const isRestrictedRole = [
      "vendor_onboarder",
      "blog_creator",
      "subadmin",
      "customer",
    ].includes(
      adminUser.role !== "customer"
        ? adminUser.role
        : adminUser.isAdmin
        ? "admin"
        : "customer"
    );
    if (!adminUser.isAdmin || adminUser.isBlocked || isRestrictedRole) {
      const err = new Error("Not authorized to manage vendor payouts.");
      err.statusCode = 403;
      err.code = "ADMIN_PAYOUT_FORBIDDEN";
      throw err;
    }
  }

  const targetStatus = String(status || "")
    .trim()
    .toLowerCase();
  const validTargetStatuses = [
    "under_review",
    "approved",
    "processing",
    "completed",
    "rejected",
    "failed",
  ];

  if (!validTargetStatuses.includes(targetStatus)) {
    const err = new Error(
      `Invalid payout status transition target '${status}'. Permitted targets: ${validTargetStatuses.join(
        ", "
      )}`
    );
    err.statusCode = 400;
    err.code = "INVALID_PAYOUT_STATUS";
    throw err;
  }

  const cleanNote = String(reason || note || "").trim();
  const cleanUtr = String(payoutReference || "").trim();
  const cleanMethod = String(paymentMethod || "BANK_TRANSFER")
    .trim()
    .toUpperCase();

  if (
    (targetStatus === "rejected" || targetStatus === "failed") &&
    cleanNote.length < 3
  ) {
    const err = new Error(
      `A mandatory reason (minimum 3 characters) is required when marking a payout as ${targetStatus}.`
    );
    err.statusCode = 400;
    err.code = "PAYOUT_REASON_REQUIRED";
    throw err;
  }

  if (targetStatus === "completed") {
    if (!cleanUtr || !/^[A-Za-z0-9\-_/]{6,64}$/.test(cleanUtr)) {
      const err = new Error(
        "PAYOUT_UTR_REQUIRED: A valid bank UTR / reference number (6–64 alphanumeric characters) is mandatory before marking a payout completed."
      );
      err.statusCode = 400;
      err.code = "PAYOUT_UTR_REQUIRED";
      throw err;
    }
  }

  return runInTransaction(
    async (txSession) => {
      const vendor = await readWithSession(
        Vendor.findById(vendorId, null, sessionOpts(txSession)),
        txSession
      );
      if (!vendor) {
        const err = new Error("Vendor not found");
        err.statusCode = 404;
        throw err;
      }

      const transaction = vendor.wallet?.transactions?.id
        ? vendor.wallet.transactions.id(transactionId)
        : vendor.wallet?.transactions?.find(
            (t) => String(t._id) === String(transactionId)
          );

      if (!transaction) {
        const err = new Error("Payout transaction not found");
        err.statusCode = 404;
        throw err;
      }

      if (transaction.type !== "payout") {
        const err = new Error("This is not a payout transaction");
        err.statusCode = 400;
        throw err;
      }

      const currentStatus = transaction.status || "requested";

      if (TERMINAL_PAYOUT_STATUSES.includes(currentStatus)) {
        const err = new Error(
          `Transaction is already in terminal state '${currentStatus}' and cannot be transitioned to '${targetStatus}'.`
        );
        err.statusCode = 400;
        err.code = "PAYOUT_ALREADY_TERMINAL";
        throw err;
      }

      const allowedTargets = PERMITTED_PAYOUT_TRANSITIONS[currentStatus] || [];
      if (!allowedTargets.includes(targetStatus)) {
        const err = new Error(
          `Invalid payout state transition from '${currentStatus}' to '${targetStatus}'. Allowed transitions from '${currentStatus}': [${allowedTargets.join(
            ", "
          )}].`
        );
        err.statusCode = 400;
        err.code = "INVALID_PAYOUT_STATE_TRANSITION";
        throw err;
      }

      const payoutAmount = round2(
        Math.abs(Number(transaction.requestedAmount || transaction.amount) || 0)
      );
      const now = new Date();

      const auditEntry = {
        action: `payout_${targetStatus}`,
        fromStatus: currentStatus,
        toStatus: targetStatus,
        actorId,
        actorRole: "admin",
        note: cleanNote,
        payoutReference: cleanUtr || undefined,
        paymentMethod: targetStatus === "completed" || targetStatus === "processing" ? cleanMethod : undefined,
        timestamp: now,
      };

      // =====================================================================
      // BRANCH 1: Non-Terminal Review / Approval / Processing Transitions
      // =====================================================================
      if (["under_review", "approved", "processing"].includes(targetStatus)) {
        if (targetStatus === "approved" || targetStatus === "processing") {
          if (vendor.wallet?.payoutsFrozen) {
            const err = new Error(
              "Cannot approve or process payout while vendor account is frozen for reconciliation."
            );
            err.statusCode = 409;
            err.code = "VENDOR_PAYOUTS_FROZEN";
            throw err;
          }
          const reserved = round2(vendor.wallet?.reservedBalance || 0);
          if (
            reserved < payoutAmount &&
            currentStatus !== "pending"
          ) {
            const err = new Error(
              `Insufficient reserved payout balance (reserved: ₹${reserved}, required: ₹${payoutAmount}).`
            );
            err.statusCode = 409;
            err.code = "INSUFFICIENT_RESERVED_BALANCE";
            throw err;
          }
        }

        if (
          typeof Vendor.findOneAndUpdate === "function" &&
          mongoose.connection?.readyState === 1
        ) {
          const setFields = {
            "wallet.transactions.$.status": targetStatus,
            "wallet.transactions.$.processedAt": now,
          };
          if (actorId) setFields["wallet.transactions.$.processedBy"] = actorId;
          if (targetStatus === "under_review") {
            setFields["wallet.transactions.$.reviewedAt"] = now;
            if (actorId) setFields["wallet.transactions.$.reviewedBy"] = actorId;
          } else if (targetStatus === "approved") {
            setFields["wallet.transactions.$.approvedAt"] = now;
            if (actorId) setFields["wallet.transactions.$.approvedBy"] = actorId;
          } else if (targetStatus === "processing") {
            setFields["wallet.transactions.$.processingAt"] = now;
            setFields["wallet.transactions.$.paymentMethod"] = cleanMethod;
            if (actorId)
              setFields["wallet.transactions.$.processingBy"] = actorId;
          }

          const updatedVendor = await Vendor.findOneAndUpdate(
            {
              _id: vendor._id,
              "wallet.transactions": {
                $elemMatch: {
                  _id: transaction._id,
                  type: "payout",
                  status: currentStatus,
                },
              },
            },
            {
              $set: setFields,
              $push: {
                "wallet.transactions.$.auditTrail": auditEntry,
              },
            },
            { new: true, ...sessionOpts(txSession) }
          );

          if (!updatedVendor) {
            const err = new Error(
              "Concurrent payout state modification detected; please refresh."
            );
            err.statusCode = 409;
            err.code = "CONCURRENT_PAYOUT_MODIFICATION";
            throw err;
          }

          const updatedTx = updatedVendor.wallet.transactions.find(
            (t) => String(t._id) === String(transaction._id)
          );
          return {
            vendor: updatedVendor,
            transaction: updatedTx,
            payoutAmount,
            previousStatus: currentStatus,
            resolvedStatus: targetStatus,
            payoutReference: updatedTx?.payoutReference || "",
          };
        }

        // Fallback for non-transactional test mode
        transaction.status = targetStatus;
        transaction.processedAt = now;
        if (actorId) transaction.processedBy = actorId;
        if (targetStatus === "under_review") {
          transaction.reviewedAt = now;
          if (actorId) transaction.reviewedBy = actorId;
        } else if (targetStatus === "approved") {
          transaction.approvedAt = now;
          if (actorId) transaction.approvedBy = actorId;
        } else if (targetStatus === "processing") {
          transaction.processingAt = now;
          transaction.paymentMethod = cleanMethod;
          if (actorId) transaction.processingBy = actorId;
        }
        transaction.auditTrail = transaction.auditTrail || [];
        transaction.auditTrail.push(auditEntry);
        await vendor.save(sessionOpts(txSession));

        return {
          vendor,
          transaction,
          payoutAmount,
          previousStatus: currentStatus,
          resolvedStatus: targetStatus,
          payoutReference: transaction.payoutReference || "",
        };
      }

      // =====================================================================
      // BRANCH 2: Disbursed / Completed (Requires processing status + UTR)
      // =====================================================================
      if (targetStatus === "completed") {
        const completeKey = `payout_complete:${String(transaction._id)}`;
        const lockRes = await acquireIdempotencyLock(
          {
            idempotencyKey: completeKey,
            operationType: "payout_disbursement_completed",
            vendor: vendor._id,
            transactionId: transaction._id,
            amount: payoutAmount,
            metadata: { payoutReference: cleanUtr, paymentMethod: cleanMethod },
          },
          txSession
        );
        if (!lockRes.acquired) {
          const err = new Error("Payout disbursement has already been completed.");
          err.statusCode = 409;
          err.code = "PAYOUT_ALREADY_COMPLETED";
          throw err;
        }

        const currentReserved = round2(vendor.wallet?.reservedBalance || 0);
        const reservedDecrement = Math.min(currentReserved, payoutAmount);

        if (
          typeof Vendor.findOneAndUpdate === "function" &&
          mongoose.connection?.readyState === 1
        ) {
          const updatedVendor = await Vendor.findOneAndUpdate(
            {
              _id: vendor._id,
              "wallet.transactions": {
                $elemMatch: {
                  _id: transaction._id,
                  type: "payout",
                  status: currentStatus,
                  reservationReleased: { $ne: true },
                },
              },
            },
            {
              $inc: {
                "wallet.reservedBalance": -reservedDecrement,
                "wallet.totalPayouts": payoutAmount,
              },
              $set: {
                "wallet.lastPayoutDate": now,
                "wallet.transactions.$.status": "completed",
                "wallet.transactions.$.reservationReleased": true,
                "wallet.transactions.$.payoutReference": cleanUtr,
                "wallet.transactions.$.paymentMethod": cleanMethod,
                "wallet.transactions.$.disbursementProof": disbursementProof || "",
                "wallet.transactions.$.disbursedAt": now,
                "wallet.transactions.$.processedAt": now,
                ...(actorId
                  ? {
                      "wallet.transactions.$.disbursedBy": actorId,
                      "wallet.transactions.$.processedBy": actorId,
                    }
                  : {}),
              },
              $push: {
                "wallet.transactions.$.auditTrail": auditEntry,
              },
            },
            { new: true, ...sessionOpts(txSession) }
          );

          if (!updatedVendor) {
            const err = new Error(
              "Concurrent payout completion detected or payout is no longer in processing state."
            );
            err.statusCode = 409;
            err.code = "CONCURRENT_PAYOUT_COMPLETION";
            throw err;
          }

          const updatedTx = updatedVendor.wallet.transactions.find(
            (t) => String(t._id) === String(transaction._id)
          );
          return {
            vendor: updatedVendor,
            transaction: updatedTx,
            payoutAmount,
            previousStatus: currentStatus,
            resolvedStatus: "completed",
            payoutReference: cleanUtr,
          };
        }

        // Fallback for non-transactional test mode
        transaction.status = "completed";
        transaction.reservationReleased = true;
        transaction.payoutReference = cleanUtr;
        transaction.paymentMethod = cleanMethod;
        transaction.disbursementProof = disbursementProof || "";
        transaction.disbursedAt = now;
        transaction.processedAt = now;
        if (actorId) {
          transaction.disbursedBy = actorId;
          transaction.processedBy = actorId;
        }
        if (cleanNote) {
          transaction.description += ` | Admin Note: ${cleanNote}`;
        }
        transaction.auditTrail = transaction.auditTrail || [];
        transaction.auditTrail.push(auditEntry);

        vendor.wallet.reservedBalance = Math.max(
          0,
          round2(currentReserved - reservedDecrement)
        );
        vendor.wallet.totalPayouts = round2(
          (Number(vendor.wallet.totalPayouts) || 0) + payoutAmount
        );
        vendor.wallet.lastPayoutDate = now;
        await vendor.save(sessionOpts(txSession));

        return {
          vendor,
          transaction,
          payoutAmount,
          previousStatus: currentStatus,
          resolvedStatus: "completed",
          payoutReference: cleanUtr,
        };
      }

      // =====================================================================
      // BRANCH 3: Rejected or Failed (Atomic Single-Release Reservation Refund)
      // =====================================================================
      const releaseKey = `payout_release:${String(transaction._id)}`;
      if (
        transaction.reservationReleased ||
        vendor.wallet.transactions.some((t) => t.idempotencyKey === releaseKey)
      ) {
        const err = new Error(
          "Payout reservation has already been released to the vendor wallet."
        );
        err.statusCode = 409;
        err.code = "RESERVATION_ALREADY_RELEASED";
        throw err;
      }

      const lockRes = await acquireIdempotencyLock(
        {
          idempotencyKey: releaseKey,
          operationType: "payout_reservation_release",
          vendor: vendor._id,
          transactionId: transaction._id,
          amount: payoutAmount,
          metadata: { targetStatus, reason: cleanNote },
        },
        txSession
      );
      if (!lockRes.acquired) {
        const err = new Error(
          "Concurrent payout rejection/failure detected: reservation already released."
        );
        err.statusCode = 409;
        err.code = "RESERVATION_ALREADY_RELEASED";
        throw err;
      }

      const currentBalance = round2(vendor.wallet?.balance || 0);
      const currentReserved = round2(vendor.wallet?.reservedBalance || 0);
      const reservedDecrement = Math.min(currentReserved, payoutAmount);
      const newBalance = round2(currentBalance + payoutAmount);

      const releaseLedgerTxn = {
        type: "payout_reservation_release",
        amount: payoutAmount,
        description: `Reserved funds released for ${targetStatus} payout #${String(
          transaction._id
        ).slice(-6)} — Reason: ${cleanNote}`,
        idempotencyKey: releaseKey,
        status: "completed",
        balanceAfter: newBalance,
        createdAt: now,
      };

      if (
        typeof Vendor.findOneAndUpdate === "function" &&
        mongoose.connection?.readyState === 1
      ) {
        const setFields = {
          "wallet.transactions.$.status": targetStatus,
          "wallet.transactions.$.reservationReleased": true,
          "wallet.transactions.$.reservationReleaseKey": releaseKey,
          "wallet.transactions.$.processedAt": now,
        };
        if (actorId) setFields["wallet.transactions.$.processedBy"] = actorId;
        if (targetStatus === "rejected") {
          setFields["wallet.transactions.$.rejectionReason"] = cleanNote;
          setFields["wallet.transactions.$.rejectedAt"] = now;
          if (actorId) setFields["wallet.transactions.$.rejectedBy"] = actorId;
        } else {
          setFields["wallet.transactions.$.failureReason"] = cleanNote;
          setFields["wallet.transactions.$.failedAt"] = now;
          if (actorId) setFields["wallet.transactions.$.failedBy"] = actorId;
        }

        const updatedVendor = await Vendor.findOneAndUpdate(
          {
            _id: vendor._id,
            "wallet.transactions.idempotencyKey": { $ne: releaseKey },
            "wallet.transactions": {
              $elemMatch: {
                _id: transaction._id,
                type: "payout",
                status: currentStatus,
                reservationReleased: { $ne: true },
              },
            },
          },
          {
            $inc: {
              "wallet.balance": payoutAmount,
              "wallet.reservedBalance": -reservedDecrement,
            },
            $set: setFields,
            $push: {
              "wallet.transactions.$.auditTrail": auditEntry,
            },
          },
          { new: true, ...sessionOpts(txSession) }
        );

        if (!updatedVendor) {
          const err = new Error(
            "Concurrent payout status change detected; reservation was not released twice."
          );
          err.statusCode = 409;
          err.code = "CONCURRENT_PAYOUT_MODIFICATION";
          throw err;
        }

        // Append the release ledger audit transaction
        await Vendor.updateOne(
          { _id: vendor._id },
          { $push: { "wallet.transactions": releaseLedgerTxn } },
          sessionOpts(txSession)
        );

        const updatedTx = updatedVendor.wallet.transactions.find(
          (t) => String(t._id) === String(transaction._id)
        );
        return {
          vendor: updatedVendor,
          transaction: updatedTx,
          payoutAmount,
          previousStatus: currentStatus,
          resolvedStatus: targetStatus,
          payoutReference: "",
        };
      }

      // Fallback for non-transactional test mode
      transaction.status = targetStatus;
      transaction.reservationReleased = true;
      transaction.reservationReleaseKey = releaseKey;
      transaction.processedAt = now;
      if (actorId) transaction.processedBy = actorId;
      if (targetStatus === "rejected") {
        transaction.rejectionReason = cleanNote;
        transaction.rejectedAt = now;
        if (actorId) transaction.rejectedBy = actorId;
      } else {
        transaction.failureReason = cleanNote;
        transaction.failedAt = now;
        if (actorId) transaction.failedBy = actorId;
      }
      transaction.description += ` | ${
        targetStatus === "rejected" ? "Rejected" : "Failed"
      }: ${cleanNote}`;
      transaction.auditTrail = transaction.auditTrail || [];
      transaction.auditTrail.push(auditEntry);

      vendor.wallet.balance = newBalance;
      vendor.wallet.reservedBalance = Math.max(
        0,
        round2(currentReserved - reservedDecrement)
      );
      vendor.wallet.transactions.push(releaseLedgerTxn);

      await vendor.save(sessionOpts(txSession));
      return {
        vendor,
        transaction,
        payoutAmount,
        previousStatus: currentStatus,
        resolvedStatus: targetStatus,
        payoutReference: "",
      };
    },
    { session }
  );
}

/**
 * Backwards-compatible alias for transitionAdminPayout.
 */
async function resolveAdminPayout(vendorId, transactionId, options = {}) {
  return transitionAdminPayout(vendorId, transactionId, options);
}

module.exports = {
  NON_EARNING_FULFILLMENT_STATUSES,
  INELIGIBLE_FULFILLMENT_STATUSES,
  INELIGIBLE_RETURN_STATUSES,
  ACTIVE_PAYOUT_STATUSES,
  TERMINAL_PAYOUT_STATUSES,
  PERMITTED_PAYOUT_TRANSITIONS,
  round2,
  hasValidCurrencyPrecision,
  getSettlementPolicyConfig,
  setSettlementPolicyConfig,
  resolveReturnWindowPolicy,
  runInTransaction,
  evaluateSettlementEligibility,
  settleVendorOrderDelivery,
  verifyCodRemittance,
  releaseMatureHeldSettlements,
  activateVendorOrderAfterPaymentCapture,
  reverseVendorOrderSettlement,
  executeAdminDeliveryOverride,
  computeVendorWalletBreakdown,
  computeVendorPendingBalance,
  requestVendorPayout,
  transitionAdminPayout,
  resolveAdminPayout,
};

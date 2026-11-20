const mongoose = require("mongoose");
const Vendor = require("../models/Vendor");
const VendorOrder = require("../models/VendorOrder");
const Order = require("../models/Order");
const FinancialIdempotencyLock = require("../models/FinancialIdempotencyLock");
const VendorTransfer = require("../models/VendorTransfer");
const WebhookLog = require("../models/WebhookLog");
const {
  round2,
  INELIGIBLE_FULFILLMENT_STATUSES,
  INELIGIBLE_RETURN_STATUSES,
  resolveReturnWindowPolicy,
  computeVendorWalletBreakdown,
} = require("./settlementService");

/**
 * Canonical Reconciliation Classifications (Section 3, A–I)
 */
const RECONCILIATION_CLASSIFICATIONS = {
  SETTLED_SUCCESSFULLY: "SETTLED_SUCCESSFULLY",
  SETTLEMENT_MISSING: "SETTLEMENT_MISSING",
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  AWAITING_COD_REMITTANCE: "AWAITING_COD_REMITTANCE",
  RETURN_WINDOW_HOLD: "RETURN_WINDOW_HOLD",
  RECONCILIATION_REQUIRED: "RECONCILIATION_REQUIRED",
  ALREADY_REVERSED: "ALREADY_REVERSED",
  TRANSFERRED_EXTERNAL_RAIL: "TRANSFERRED_EXTERNAL_RAIL",
  INELIGIBLE: "INELIGIBLE",
};

const CLASSIFICATION_LABELS = {
  SETTLED_SUCCESSFULLY: "Settled Successfully",
  SETTLEMENT_MISSING: "Settlement Missing",
  AWAITING_PAYMENT: "Awaiting Payment",
  AWAITING_COD_REMITTANCE: "Awaiting COD Remittance",
  RETURN_WINDOW_HOLD: "Return-Window Hold",
  RECONCILIATION_REQUIRED: "Reconciliation Required",
  ALREADY_REVERSED: "Already Reversed",
  TRANSFERRED_EXTERNAL_RAIL: "Transferred Through External Payment Rail",
  INELIGIBLE: "Ineligible",
};

const EARNING_TXN_TYPES = [
  "order_earning",
  "vendor_earning",
  "credit",
  "earning",
];
const COMMISSION_TXN_TYPES = ["commission", "order_commission"];
const REVERSAL_TXN_TYPES = [
  "refund_debit",
  "admin_refund_debit",
  "reconciliation_debit",
  "pending_cancelled",
  "admin_pending_cancelled",
  "reversal",
];

/**
 * Mask customer PII for Admin reconciliation table & export (Section 2).
 */
function maskCustomerInfo(shippingAddress = {}, userDoc = null) {
  const rawName =
    shippingAddress?.name ||
    (shippingAddress?.firstName
      ? `${shippingAddress.firstName} ${shippingAddress.lastName || ""}`.trim()
      : "") ||
    userDoc?.name ||
    "Customer";
  const nameParts = String(rawName).trim().split(/\s+/);
  const maskedName =
    nameParts.length > 1
      ? `${nameParts[0]} ${nameParts[nameParts.length - 1].charAt(0)}.`
      : String(rawName);

  const rawPhone = String(shippingAddress?.phone || userDoc?.phone || "").trim();
  const maskedPhone =
    rawPhone.length >= 4
      ? `${"*".repeat(Math.max(4, rawPhone.length - 4))}${rawPhone.slice(-4)}`
      : rawPhone || "N/A";

  const rawEmail = String(
    shippingAddress?.email || userDoc?.email || ""
  ).trim();
  let maskedEmail = "";
  if (rawEmail && rawEmail.includes("@")) {
    const [local, domain] = rawEmail.split("@");
    maskedEmail = `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
  }

  return {
    name: maskedName,
    maskedName,
    phoneMasked: maskedPhone,
    maskedPhone,
    emailMasked: maskedEmail,
    maskedEmail,
    city: shippingAddress?.city || "",
    state: shippingAddress?.state || "",
    postalCode: shippingAddress?.postalCode || "",
  };
}

/**
 * Build an O(1) lookup index of a vendor's wallet transactions keyed by
 * VendorOrder ID, Order ID, idempotencyKey, and legacy 8-character suffix.
 * Avoids N+1 iteration over wallet transactions across thousands of orders.
 */
function buildVendorWalletTransactionIndex(walletTransactions = []) {
  const byOrderId = new Map();
  const byIdempotencyKey = new Map();
  const byShortSuffix = new Map();

  const addToMapList = (map, key, item) => {
    if (!key) return;
    const strKey = String(key);
    let arr = map.get(strKey);
    if (!arr) {
      arr = [];
      map.set(strKey, arr);
    }
    if (!arr.includes(item)) {
      arr.push(item);
    }
  };

  for (const txn of walletTransactions) {
    if (!txn) continue;
    if (txn.vendorOrderId) {
      addToMapList(byOrderId, String(txn.vendorOrderId), txn);
    }
    if (txn.orderId) {
      addToMapList(byOrderId, String(txn.orderId), txn);
    }
    if (txn.idempotencyKey) {
      addToMapList(byIdempotencyKey, String(txn.idempotencyKey), txn);
    }
    if (typeof txn.description === "string") {
      const match = txn.description.match(/#([a-fA-F0-9]{8})\b/);
      if (match && match[1]) {
        addToMapList(byShortSuffix, match[1].toLowerCase(), txn);
      }
    }
  }

  return {
    byOrderId,
    byIdempotencyKey,
    byShortSuffix,
    allTransactions: walletTransactions,
  };
}

/**
 * Retrieve and categorize all wallet transactions associated with a specific VendorOrder.
 * Supports both modern idempotent settlement entries and legacy historical transaction formats.
 */
function matchOrderWalletTransactions(
  vendorOrder,
  parentOrder,
  siblingCount = 1,
  txIndex
) {
  const voIdStr = String(vendorOrder._id);
  const parentIdStr = vendorOrder.order
    ? String(vendorOrder.order._id || vendorOrder.order)
    : "";
  const shortVoId = voIdStr.slice(-8).toLowerCase();
  const claimKey = `deliver:${voIdStr}`;
  const earningKey = `${claimKey}:earning`;
  const commissionKey = `${claimKey}:commission`;
  const reverseKey = `reverse:${voIdStr}`;

  const matchedMap = new Map();
  const addTxn = (t, matchSource) => {
    if (!t) return;
    const key = t._id ? String(t._id) : `${t.type}:${t.createdAt}:${t.amount}:${t.idempotencyKey || ""}`;
    if (!matchedMap.has(key)) {
      matchedMap.set(key, { txn: t, matchSource });
    }
  };

  // 1. Direct match by VendorOrder._id
  for (const t of txIndex.byOrderId.get(voIdStr) || []) {
    addTxn(t, "vendorOrderId_direct");
  }

  // 2. Match by deterministic idempotency keys
  for (const k of [earningKey, commissionKey, reverseKey, claimKey]) {
    for (const t of txIndex.byIdempotencyKey.get(k) || []) {
      addTxn(t, "idempotency_key");
    }
  }

  // 3. Legacy fallback: Match by parent Order._id ONLY if it is unambiguously for this vendorOrder
  // (either single VendorOrder on the parent Order, or legacy transaction without vendorOrderId)
  if (parentIdStr && parentIdStr !== voIdStr) {
    for (const t of txIndex.byOrderId.get(parentIdStr) || []) {
      if (!t.vendorOrderId || String(t.vendorOrderId) === voIdStr) {
        if (siblingCount === 1) {
          addTxn(t, "legacy_parent_order_id");
        } else {
          // Multi-vendor parent order: only match if amount matches this VendorOrder's subtotal or netAmount
          const absAmt = round2(Math.abs(Number(t.amount) || 0));
          const voSubtotal = round2(vendorOrder.subtotal || 0);
          const voNet = round2(
            vendorOrder.netAmount ??
              voSubtotal - round2(vendorOrder.commission || 0)
          );
          if (
            Math.abs(absAmt - voSubtotal) <= 0.01 ||
            Math.abs(absAmt - voNet) <= 0.01
          ) {
            addTxn(t, "legacy_parent_order_amount_matched");
          }
        }
      }
    }
  }

  // 4. Legacy fallback: Match by #last8 description suffix if no direct ID was stored on the legacy transaction
  if (shortVoId.length === 8) {
    for (const t of txIndex.byShortSuffix.get(shortVoId) || []) {
      if (!t.vendorOrderId && !t.orderId) {
        addTxn(t, "legacy_description_suffix");
      }
    }
  }

  const allMatched = Array.from(matchedMap.values());
  const earningTxns = [];
  const commissionTxns = [];
  const reversalTxns = [];
  const otherTxns = [];

  for (const entry of allMatched) {
    const { txn, matchSource } = entry;
    const formatted = {
      _id: txn._id ? String(txn._id) : null,
      type: txn.type,
      amount: round2(txn.amount),
      description: txn.description || "",
      idempotencyKey: txn.idempotencyKey || null,
      status: txn.status || "completed",
      balanceAfter:
        txn.balanceAfter !== undefined && txn.balanceAfter !== null
          ? round2(txn.balanceAfter)
          : null,
      createdAt: txn.createdAt || null,
      matchSource,
    };

    if (EARNING_TXN_TYPES.includes(txn.type) && Number(txn.amount) > 0) {
      earningTxns.push(formatted);
    } else if (COMMISSION_TXN_TYPES.includes(txn.type)) {
      commissionTxns.push(formatted);
    } else if (
      REVERSAL_TXN_TYPES.includes(txn.type) ||
      (txn.idempotencyKey && String(txn.idempotencyKey).startsWith("reverse:")) ||
      (txn.type === "debit" &&
        /refund|revers|return|rto|cancel/i.test(String(txn.description || "")))
    ) {
      reversalTxns.push(formatted);
    } else {
      otherTxns.push(formatted);
    }
  }

  // Compute actual net wallet credit from earning and commission entries
  const grossEarningCredited = round2(
    earningTxns.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  // Commission transactions in Siraba are stored as negative numbers (-commission); handle both sign conventions safely
  const totalCommissionDebited = round2(
    commissionTxns.reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0)
  );

  let actualNetWalletCredit = 0;
  let isLegacyFormat = false;

  const voSubtotal = round2(vendorOrder.subtotal || 0);
  const voCommission = round2(vendorOrder.commission || 0);
  const voExpectedNet = round2(
    vendorOrder.netAmount ??
      vendorOrder.vendorEarnings ??
      voSubtotal - voCommission
  );

  if (earningTxns.length > 0) {
    if (commissionTxns.length > 0) {
      // If earningTxns recorded the gross subtotal (canonical settlementService behavior), subtract commission.
      // If earningTxns already recorded the net amount directly, do not double-subtract commission.
      if (
        Math.abs(grossEarningCredited - voExpectedNet) <= 0.01 &&
        voCommission > 0
      ) {
        actualNetWalletCredit = grossEarningCredited;
      } else {
        actualNetWalletCredit = round2(
          grossEarningCredited - totalCommissionDebited
        );
      }
    } else {
      actualNetWalletCredit = grossEarningCredited;
    }

    const hasModernEarningKey = earningTxns.some(
      (t) =>
        t.idempotencyKey === earningKey ||
        String(t.idempotencyKey || "").startsWith("deliver:")
    );
    if (!hasModernEarningKey) {
      isLegacyFormat = true;
    }
  }

  const totalReversedAmount = round2(
    reversalTxns.reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0)
  );

  return {
    earningTxns,
    earningTransactions: earningTxns,
    commissionTxns,
    commissionTransactions: commissionTxns,
    reversalTxns,
    reversalTransactions: reversalTxns,
    otherTxns,
    grossEarningCredited,
    totalCommissionDebited,
    actualNetWalletCredit,
    totalReversedAmount,
    hasWalletCredit: earningTxns.length > 0 && actualNetWalletCredit > 0,
    duplicateCreditCount: earningTxns.length > 1 ? earningTxns.length : 0,
    hasReversalTxn: reversalTxns.length > 0,
    isLegacyFormat,
  };
}

/**
 * Evaluate and classify a single VendorOrder against all authoritative financial sources
 * (VendorOrder, Parent Order, Vendor Wallet, FinancialIdempotencyLock, VendorTransfer, WebhookLog).
 * Pure function over pre-fetched documents — performs ZERO database writes.
 */
function classifyVendorOrderReconciliation({
  vendorOrder,
  parentOrder,
  vendor,
  siblingCount = 1,
  txIndex,
  idempotencyLocks = [],
  vendorTransfers = [],
  webhookLogs = [],
  asOfDate = new Date(),
}) {
  const voIdStr = String(vendorOrder._id);
  const parentOrderIdStr = vendorOrder.order
    ? String(vendorOrder.order._id || vendorOrder.order)
    : null;

  const fulfillmentStatus = String(
    vendorOrder.fulfillmentStatus || vendorOrder.status || "pending"
  ).toLowerCase();
  const legacyStatus = String(vendorOrder.status || "pending").toLowerCase();
  const isDelivered =
    fulfillmentStatus === "delivered" || legacyStatus === "delivered";

  const hasItemsOrPositiveSubtotal =
    (Array.isArray(vendorOrder.items) && vendorOrder.items.length > 0) ||
    Number(vendorOrder.subtotal) > 0 ||
    Number(vendorOrder.grossSubtotal) > 0;

  const hasValidSubtotal =
    vendorOrder.subtotal !== undefined &&
    vendorOrder.subtotal !== null &&
    Number.isFinite(Number(vendorOrder.subtotal)) &&
    Number(vendorOrder.subtotal) >= 0 &&
    hasItemsOrPositiveSubtotal;

  const subtotal = hasValidSubtotal ? round2(vendorOrder.subtotal) : 0;
  const discountShare = round2(vendorOrder.discountShare || 0);
  const grossSubtotal = round2(
    vendorOrder.grossSubtotal !== undefined && vendorOrder.grossSubtotal !== null
      ? vendorOrder.grossSubtotal
      : subtotal + discountShare
  );
  const commission = round2(vendorOrder.commission || 0);
  const expectedNetEarnings = round2(
    vendorOrder.netAmount !== undefined &&
      vendorOrder.netAmount !== null &&
      Number.isFinite(Number(vendorOrder.netAmount))
      ? vendorOrder.netAmount
      : vendorOrder.vendorEarnings !== undefined &&
        vendorOrder.vendorEarnings !== null &&
        Number.isFinite(Number(vendorOrder.vendorEarnings))
      ? vendorOrder.vendorEarnings
      : subtotal - commission
  );

  const hasFinancialDataCorruption =
    !hasValidSubtotal ||
    expectedNetEarnings < 0 ||
    round2(subtotal - commission) !== expectedNetEarnings;

  // Match wallet transactions
  const walletMatch = matchOrderWalletTransactions(
    vendorOrder,
    parentOrder,
    siblingCount,
    txIndex
  );

  // Categorize idempotency locks
  const settlementCreditLocks = idempotencyLocks.filter(
    (l) =>
      l.operationType === "settlement_credit" ||
      l.operationType === "delivery_settlement" ||
      String(l.idempotencyKey || "").startsWith("deliver:")
  );
  const reversalLocks = idempotencyLocks.filter(
    (l) =>
      l.operationType === "settlement_reversal" ||
      String(l.idempotencyKey || "").startsWith("reverse:")
  );

  // Categorize external Razorpay Route transfers
  const activeOrProcessedTransfers = vendorTransfers.filter((vt) =>
    ["processed", "initiated", "pending", "created"].includes(vt.status)
  );
  const failedTransfers = vendorTransfers.filter((vt) =>
    ["failed", "permanently_failed"].includes(vt.status)
  );

  // Determine payment method & payment capture status
  const rawPaymentMethod = parentOrder?.paymentMethod || "";
  const isCod =
    String(rawPaymentMethod).toUpperCase() === "COD" ||
    vendorOrder.codRemittanceStatus === "awaiting_remittance" ||
    vendorOrder.codRemittanceStatus === "remitted";
  const paymentMethodLabel = rawPaymentMethod
    ? isCod
      ? "COD"
      : "Prepaid"
    : vendorOrder.codRemittanceStatus &&
      vendorOrder.codRemittanceStatus !== "not_applicable"
    ? "COD"
    : "Unknown";

  const pStatusNorm = String(parentOrder?.paymentStatus || "")
    .trim()
    .toLowerCase();
  const isOnlinePaid = Boolean(
    parentOrder &&
      (parentOrder.isPaid ||
        ["captured", "paid", "completed", "success"].includes(pStatusNorm))
  );
  const isCodRemitted = Boolean(
    vendorOrder.codRemittanceVerified === true ||
      (vendorOrder.codRemittanceStatus === "remitted" &&
        vendorOrder.codRemittanceReference &&
        String(vendorOrder.codRemittanceReference).trim().length >= 3) ||
      (isCod &&
        Boolean(vendorOrder.codRemittanceReference) &&
        String(vendorOrder.codRemittanceReference).trim().length >= 3)
  );

  // Evaluate Return-Window Hold
  const { returnWindowDays, policySource } = resolveReturnWindowPolicy(
    vendorOrder,
    vendor
  );
  const deliveredAtDate = vendorOrder.deliveredAt
    ? new Date(vendorOrder.deliveredAt)
    : null;
  const computedHoldUntil = vendorOrder.holdUntil
    ? new Date(vendorOrder.holdUntil)
    : deliveredAtDate && returnWindowDays > 0
    ? new Date(deliveredAtDate.getTime() + returnWindowDays * 86400000)
    : null;
  const nowDate = new Date(asOfDate);
  const isExplicitHoldStatus = ["eligible_on_hold", "on_hold"].includes(
    String(vendorOrder.settlementStatus || "").toLowerCase()
  );
  const isWithinReturnHold = Boolean(
    computedHoldUntil &&
      nowDate < computedHoldUntil &&
      (returnWindowDays > 0 || isExplicitHoldStatus)
  );
  const isReturnHoldExpired = Boolean(
    !isWithinReturnHold &&
      (!computedHoldUntil || nowDate >= computedHoldUntil)
  );

  // Check ineligibility conditions
  const hasIneligibleFulfillment =
    INELIGIBLE_FULFILLMENT_STATUSES.includes(fulfillmentStatus) ||
    INELIGIBLE_FULFILLMENT_STATUSES.includes(legacyStatus);
  const hasIneligibleReturn = Boolean(
    vendorOrder.returnStatus &&
      INELIGIBLE_RETURN_STATUSES.includes(vendorOrder.returnStatus)
  );
  const hasParentRefundOrCancel = Boolean(
    parentOrder &&
      (parentOrder.isRefunded ||
        ["cancelled", "returned", "refunded"].includes(
          String(parentOrder.status || "").toLowerCase()
        ))
  );

  const isReversedState =
    vendorOrder.settlementStatus === "reversed" ||
    vendorOrder.payoutStatus === "refunded" ||
    walletMatch.hasReversalTxn ||
    reversalLocks.length > 0;

  let classification = RECONCILIATION_CLASSIFICATIONS.INELIGIBLE;
  let subClassification = null;
  let diagnosis = {
    code: "UNKNOWN",
    title: "Insufficient Evidence — Manual Investigation Required",
    explanation:
      "Insufficient Evidence — Manual Investigation Required: Underlying records do not establish a deterministic settlement state.",
    requiresAction: false,
    hasMissingEarnings: false,
  };

  // =========================================================================
  // CLASSIFICATION DECISION TREE (Section 3: A through I)
  // =========================================================================

  // 1. Check Post-Disbursement / Explicit Reconciliation Flag First
  if (
    vendorOrder.reconciliationRequired ||
    vendorOrder.settlementStatus === "reconciliation_required"
  ) {
    classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
    subClassification = "EXPLICIT_RECONCILIATION_FLAG";
    diagnosis = {
      code: "EXPLICIT_RECONCILIATION_REQUIRED",
      title: "Explicit Reconciliation Flagged on VendorOrder",
      explanation:
        vendorOrder.reconciliationReason ||
        "Order was flagged for manual financial reconciliation (e.g., post-disbursement reversal debt or balance shortfall).",
      requiresAction: true,
      hasMissingEarnings: !walletMatch.hasWalletCredit && !isReversedState,
    };
  }
  // 2. Check Already Reversed (G)
  else if (isReversedState) {
    // Verify there isn't an unreversed duplicate credit or mismatch
    if (
      walletMatch.hasWalletCredit &&
      !walletMatch.hasReversalTxn &&
      vendorOrder.settlementStatus === "reversed"
    ) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "REVERSED_STATUS_WITHOUT_DEBIT_TXN";
      diagnosis = {
        code: "REVERSED_WITHOUT_WALLET_DEBIT",
        title: "Marked Reversed Without Matching Wallet Debit",
        explanation:
          "VendorOrder settlementStatus is marked 'reversed', and a wallet earning credit exists, but no corresponding reversal debit transaction was found in the vendor wallet.",
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else {
      classification = RECONCILIATION_CLASSIFICATIONS.ALREADY_REVERSED;
      subClassification = "REVERSED";
      const revReason =
        vendorOrder.returnReason ||
        walletMatch.reversalTxns[0]?.description ||
        (fulfillmentStatus === "rto"
          ? "RTO (Return to Origin)"
          : fulfillmentStatus === "cancelled"
          ? "Order Cancelled"
          : "Order Returned / Refunded");
      diagnosis = {
        code: "ALREADY_REVERSED",
        title: "Earnings Previously Settled or Pending and Subsequently Reversed",
        explanation: `Settlement was reversed (${revReason}). Reversed amount: ₹${
          walletMatch.totalReversedAmount || expectedNetEarnings
        }.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
  }
  // 3. Check External Payment Rail / Razorpay Route Transfer (H)
  else if (
    activeOrProcessedTransfers.length > 0 ||
    vendorOrder.settlementSource === "razorpay_route"
  ) {
    if (walletMatch.hasWalletCredit) {
      // Double credit across both Razorpay Route and internal wallet!
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "DOUBLE_CREDIT_EXTERNAL_AND_WALLET";
      diagnosis = {
        code: "DOUBLE_CREDIT_EXTERNAL_AND_WALLET",
        title: "Duplicate Credit Across External Transfer Rail and Internal Wallet",
        explanation:
          "Both a Razorpay Route VendorTransfer record and an internal Vendor Wallet credit exist for this VendorOrder. Immediate reconciliation is required.",
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else if (
      vendorOrder.settlementSource === "razorpay_route" &&
      activeOrProcessedTransfers.length === 0
    ) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "MISSING_VENDOR_TRANSFER_RECORD";
      diagnosis = {
        code: "MISSING_VENDOR_TRANSFER_RECORD",
        title: "Marked Settled via Razorpay Route But No Transfer Record Found",
        explanation:
          "VendorOrder settlementSource is 'razorpay_route', but no active or processed VendorTransfer document exists and no wallet credit was found.",
        requiresAction: true,
        hasMissingEarnings: true,
      };
    } else {
      const primaryTransfer = activeOrProcessedTransfers[0];
      classification = RECONCILIATION_CLASSIFICATIONS.TRANSFERRED_EXTERNAL_RAIL;
      subClassification = `RAZORPAY_ROUTE_${String(
        primaryTransfer.status
      ).toUpperCase()}`;
      diagnosis = {
        code: "TRANSFERRED_VIA_RAZORPAY_ROUTE",
        title: "Transferred Through External Payment Rail (Razorpay Route)",
        explanation: `Order earnings are managed via Razorpay Route transfer (${
          primaryTransfer.razorpay_transfer_id || primaryTransfer._id
        }, status: '${primaryTransfer.status}', amount: ₹${round2(
          (primaryTransfer.amount || 0) / 100
        )}). Excluded from internal wallet settlement to prevent double payout.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
  }
  // 4. Check Ineligible Orders (I) — Not delivered or cancelled/returned/RTO
  else if (
    !isDelivered ||
    hasIneligibleFulfillment ||
    hasIneligibleReturn ||
    hasParentRefundOrCancel
  ) {
    if (walletMatch.hasWalletCredit) {
      // Credited despite being undelivered or cancelled/returned without reversal!
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "CREDITED_DESPITE_INELIGIBLE_STATUS";
      diagnosis = {
        code: "CREDITED_DESPITE_INELIGIBLE_STATUS",
        title: "Wallet Credited Despite Ineligible Fulfillment/Return Status",
        explanation: `Vendor wallet has an unreversed earning credit of ₹${walletMatch.actualNetWalletCredit}, but VendorOrder status is '${fulfillmentStatus}' (returnStatus: '${
          vendorOrder.returnStatus || "None"
        }').`,
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else {
      classification = RECONCILIATION_CLASSIFICATIONS.INELIGIBLE;
      subClassification = !isDelivered
        ? `NOT_DELIVERED_${fulfillmentStatus.toUpperCase()}`
        : "CANCELLED_OR_RETURNED";
      diagnosis = {
        code: "INELIGIBLE_FOR_SETTLEMENT",
        title: "Order Ineligible for Vendor Settlement",
        explanation: !isDelivered
          ? `VendorOrder fulfillment status is '${fulfillmentStatus}' (not delivered).`
          : `VendorOrder is ineligible due to fulfillmentStatus '${fulfillmentStatus}', returnStatus '${
              vendorOrder.returnStatus || "None"
            }', or parent order refund/cancellation.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
  }
  // 5. Delivered Orders — Check Incomplete / Corrupted Historical Data (Scenario 15)
  else if (hasFinancialDataCorruption || !parentOrder) {
    classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
    subClassification = "INSUFFICIENT_EVIDENCE";
    diagnosis = {
      code: !parentOrder
        ? "MISSING_PARENT_ORDER_EVIDENCE"
        : "INCOMPLETE_OR_CORRUPTED_FINANCIAL_DATA",
      title: "Insufficient Evidence — Manual Investigation Required",
      explanation: !parentOrder
        ? "Insufficient Evidence — Manual Investigation Required: Parent Order record could not be found to verify payment capture or COD status."
        : `Insufficient Evidence — Manual Investigation Required: Financial fields on VendorOrder are incomplete or inconsistent (subtotal: ${vendorOrder.subtotal}, commission: ${vendorOrder.commission}, netAmount: ${vendorOrder.netAmount}).`,
      requiresAction: true,
      hasMissingEarnings: !walletMatch.hasWalletCredit,
    };
  }
  // 5B. Check Active Return-Window Hold (E — Scenario 5) when order is in hold state (eligible_on_hold / on_hold)
  else if (
    isWithinReturnHold &&
    vendorOrder.settlementStatus !== "settled"
  ) {
    classification = RECONCILIATION_CLASSIFICATIONS.RETURN_WINDOW_HOLD;
    subClassification = "ACTIVE_RETURN_WINDOW_HOLD";
    diagnosis = {
      code: "WITHIN_RETURN_WINDOW_HOLD",
      title: "Order Is Within Active Return-Window Hold",
      explanation: `Delivered order is eligible, but its return window has not expired yet (holdUntil: ${computedHoldUntil.toISOString()}). Earnings of ₹${expectedNetEarnings} remain held until the return window matures.`,
      requiresAction: false,
      hasMissingEarnings: false,
    };
  }
  // 6. Delivered Order WITH Wallet Credit Present — Verify Integrity (A vs F)
  else if (walletMatch.hasWalletCredit) {
    const creditDiff = round2(
      walletMatch.actualNetWalletCredit - expectedNetEarnings
    );
    const hasAmountMismatch = Math.abs(creditDiff) > 0.01;
    const hasDuplicateCredits = walletMatch.duplicateCreditCount > 1;

    // Check if order was credited despite unpaid online payment or unverified COD
    const creditedWithoutPayment =
      (!isCod && !isOnlinePaid) ||
      (isCod &&
        !isCodRemitted &&
        vendorOrder.settlementStatus === "awaiting_cod_remittance");

    // Check if modern settlement claims idempotency key but FinancialIdempotencyLock is missing (Scenario 8)
    const hasModernClaim = Boolean(
      vendorOrder.settlementIdempotencyKey ||
        walletMatch.earningTxns.some((t) =>
          String(t.idempotencyKey || "").startsWith("deliver:")
        )
    );
    const isMissingModernLock =
      hasModernClaim && settlementCreditLocks.length === 0;

    if (hasDuplicateCredits) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "DUPLICATE_WALLET_CREDIT";
      diagnosis = {
        code: "DUPLICATE_WALLET_CREDIT",
        title: "Duplicate Earning Credits Found in Vendor Wallet",
        explanation: `Found ${walletMatch.duplicateCreditCount} earning credit transactions totaling ₹${walletMatch.actualNetWalletCredit} for a single VendorOrder (expected ₹${expectedNetEarnings}).`,
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else if (hasAmountMismatch) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "WALLET_CREDIT_AMOUNT_MISMATCH";
      diagnosis = {
        code: "WALLET_CREDIT_AMOUNT_MISMATCH",
        title: "Wallet Credit Amount Does Not Match Expected Vendor Earnings",
        explanation: `Expected net vendor earnings of ₹${expectedNetEarnings} (subtotal ₹${subtotal} - commission ₹${commission}), but wallet was credited ₹${walletMatch.actualNetWalletCredit} (difference: ₹${creditDiff}).`,
        requiresAction: true,
        hasMissingEarnings: creditDiff < -0.01,
      };
    } else if (creditedWithoutPayment) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "CREDITED_WITHOUT_PAYMENT_VERIFICATION";
      diagnosis = {
        code: "CREDITED_WITHOUT_PAYMENT_VERIFICATION",
        title: "Wallet Credited Without Verified Payment / COD Remittance",
        explanation: isCod
          ? "Vendor wallet was credited before COD remittance verification was recorded."
          : "Vendor wallet was credited even though parent online Order payment is not marked captured/paid.",
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else if (isMissingModernLock) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification = "MISSING_IDEMPOTENCY_LOCK";
      diagnosis = {
        code: "WALLET_CREDITED_MISSING_IDEMPOTENCY_LOCK",
        title: "Wallet Credited But FinancialIdempotencyLock Record Is Missing",
        explanation:
          "Vendor wallet contains the expected earning credit with a modern settlement key, but the corresponding FinancialIdempotencyLock document is missing from the database.",
        requiresAction: true,
        hasMissingEarnings: false,
      };
    } else {
      // Valid Settlement (Modern or Legacy Format — Scenario 1 & Scenario 9)
      classification = RECONCILIATION_CLASSIFICATIONS.SETTLED_SUCCESSFULLY;
      subClassification = walletMatch.isLegacyFormat
        ? "SETTLED_LEGACY_FORMAT"
        : "SETTLED_CANONICAL";
      diagnosis = {
        code: walletMatch.isLegacyFormat
          ? "SETTLED_LEGACY_TRANSACTION_FORMAT"
          : "SETTLED_SUCCESSFULLY",
        title: walletMatch.isLegacyFormat
          ? "Settled Successfully (Legacy Wallet Transaction Format)"
          : "Settled Successfully",
        explanation: walletMatch.isLegacyFormat
          ? `Historical order earnings of ₹${expectedNetEarnings} were validly credited to the vendor wallet under a legacy transaction format (${
              walletMatch.earningTxns[0]?.type || "credit"
            }).`
          : `Order earnings of ₹${expectedNetEarnings} were settled and verified with matching wallet credit and idempotency lock.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
  }
  // 7. Delivered Order WITHOUT Wallet Credit — Determine Why Credit Is Absent
  else {
    // 7A. Check if VendorOrder claims `settlementStatus: "settled"` (or payout completed)
    //     OR if `FinancialIdempotencyLock` exists, yet NO wallet credit exists! (Scenario 7)
    if (
      vendorOrder.settlementStatus === "settled" ||
      vendorOrder.payoutStatus === "completed" ||
      vendorOrder.payoutStatus === "paid" ||
      settlementCreditLocks.length > 0
    ) {
      classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
      subClassification =
        settlementCreditLocks.length > 0
          ? "LOCK_EXISTS_WITHOUT_WALLET_CREDIT"
          : "SETTLED_STATUS_WITHOUT_WALLET_CREDIT";
      diagnosis = {
        code:
          settlementCreditLocks.length > 0
            ? "SETTLEMENT_LOCKED_BUT_WALLET_CREDIT_MISSING"
            : "MARKED_SETTLED_BUT_WALLET_CREDIT_MISSING",
        title:
          settlementCreditLocks.length > 0
            ? "Settlement Attempted (Lock Exists), But Wallet Credit Was Not Committed"
            : "Settlement Status Indicates Settled, But Wallet Transaction Is Missing",
        explanation:
          settlementCreditLocks.length > 0
            ? `A FinancialIdempotencyLock record (${settlementCreditLocks[0].idempotencyKey}) exists for ₹${settlementCreditLocks[0].amount}, but no corresponding earning credit transaction exists in the vendor's wallet.`
            : `VendorOrder settlementStatus is '${vendorOrder.settlementStatus}' (payoutStatus: '${vendorOrder.payoutStatus}'), but no corresponding earning credit of ₹${expectedNetEarnings} was found in the vendor's wallet.`,
        requiresAction: true,
        hasMissingEarnings: true,
      };
    }
    // 7B. Check Awaiting Online Payment Capture (C)
    else if (!isCod && !isOnlinePaid) {
      classification = RECONCILIATION_CLASSIFICATIONS.AWAITING_PAYMENT;
      subClassification = "UNCAPTURED_ONLINE_PAYMENT";
      diagnosis = {
        code: "AWAITING_ONLINE_PAYMENT_CAPTURE",
        title: "Online Payment Has Not Been Captured",
        explanation: `Parent Order paymentMethod is '${rawPaymentMethod}', but isPaid is false and paymentStatus is '${
          parentOrder.paymentStatus || "unknown"
        }'. Earnings must not be credited until payment capture is confirmed.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
    // 7C. Check Awaiting COD Remittance (D — Scenario 3)
    else if (isCod && !isCodRemitted) {
      classification = RECONCILIATION_CLASSIFICATIONS.AWAITING_COD_REMITTANCE;
      subClassification = "COD_REMITTANCE_UNVERIFIED";
      diagnosis = {
        code: "AWAITING_COD_REMITTANCE",
        title: "COD Order Delivered — Awaiting Courier COD Remittance Verification",
        explanation: `COD order was delivered, but courier COD remittance (CRF/UTR) has not been verified yet (codRemittanceStatus: '${
          vendorOrder.codRemittanceStatus || "not_applicable"
        }'). Earnings of ₹${expectedNetEarnings} remain unavailable until remittance is verified.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
    // 7D. Check Active Return-Window Hold (E — Scenario 5)
    else if (isWithinReturnHold) {
      classification = RECONCILIATION_CLASSIFICATIONS.RETURN_WINDOW_HOLD;
      subClassification = "ACTIVE_RETURN_WINDOW_HOLD";
      diagnosis = {
        code: "WITHIN_RETURN_WINDOW_HOLD",
        title: "Order Is Within Active Return-Window Hold",
        explanation: `Delivered order is eligible, but its ${returnWindowDays}-day return window has not expired yet (holdUntil: ${computedHoldUntil.toISOString()}). Earnings of ₹${expectedNetEarnings} remain held.`,
        requiresAction: false,
        hasMissingEarnings: false,
      };
    }
    // 7E. Check if Delivered Date is completely missing on a historical delivered order
    //     when returnWindowDays > 0 and holdUntil is also missing (Scenario 15 ambiguity)
    else if (!deliveredAtDate && !vendorOrder.holdUntil && returnWindowDays > 0) {
      const fallbackDate = vendorOrder.updatedAt || vendorOrder.createdAt;
      const fallbackAgeDays = fallbackDate
        ? (nowDate.getTime() - new Date(fallbackDate).getTime()) / 86400000
        : 999;

      if (fallbackAgeDays >= returnWindowDays) {
        classification = RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING;
        subClassification = "HISTORICAL_DELIVERED_NEVER_SETTLED";
        diagnosis = {
          code: "HISTORICAL_DELIVERED_NEVER_SETTLED",
          title: "Delivered Successfully, But Settlement Service Was Never Triggered",
          explanation: `Historical order was marked delivered (missing explicit deliveredAt timestamp, order age ${Math.floor(
            fallbackAgeDays
          )} days exceeds ${returnWindowDays}-day return window), payment is verified, but no wallet credit of ₹${expectedNetEarnings} was ever generated.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      } else {
        classification = RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED;
        subClassification = "MISSING_DELIVERY_TIMESTAMP";
        diagnosis = {
          code: "MISSING_DELIVERY_TIMESTAMP",
          title: "Insufficient Evidence — Missing Delivery Timestamp on Recent Order",
          explanation:
            "Insufficient Evidence — Manual Investigation Required: VendorOrder is marked delivered without a deliveredAt or holdUntil timestamp, preventing deterministic return-window verification.",
          requiresAction: true,
          hasMissingEarnings: true,
        };
      }
    }
    // 7F. True Missing Settlement! (B — Scenarios 2, 4, 6)
    //     Delivered + Payment/COD Remittance Verified + Return Window Expired + No Wallet Credit + No Route Transfer
    else {
      classification = RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING;

      const failedWebhook = webhookLogs.find((w) =>
        ["failed", "unmatched_pending_retry"].includes(w.status)
      );

      if (
        (isExplicitHoldStatus || Boolean(vendorOrder.holdUntil)) &&
        isReturnHoldExpired
      ) {
        subClassification = "EXPIRED_RETURN_WINDOW_HOLD";
        diagnosis = {
          code: "EXPIRED_RETURN_HOLD_NOT_RELEASED",
          title: "Return-Window Hold Expired, But Settlement Was Never Released to Wallet",
          explanation: `Order was placed on hold with holdUntil ${
            computedHoldUntil ? computedHoldUntil.toISOString() : "N/A"
          }, which has already expired, but earnings of ₹${expectedNetEarnings} have not been credited to the vendor's available wallet balance.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      } else if (failedTransfers.length > 0) {
        subClassification = "EXTERNAL_TRANSFER_FAILED_UNSETTLED";
        diagnosis = {
          code: "EXTERNAL_TRANSFER_FAILED_NO_WALLET_CREDIT",
          title: "External Razorpay Route Transfer Failed and Wallet Was Never Credited",
          explanation: `Razorpay Route transfer attempt failed (${
            failedTransfers[0].last_error || failedTransfers[0].status
          }) and no fallback wallet credit of ₹${expectedNetEarnings} was generated.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      } else if (failedWebhook) {
        subClassification = "WEBHOOK_FAILURE_UNSETTLED";
        diagnosis = {
          code: "SHIPROCKET_WEBHOOK_FAILED_OR_UNMATCHED",
          title: "Shiprocket Delivery Webhook Failed or Remained Unmatched",
          explanation: `Shiprocket webhook event (${failedWebhook.eventId}) recorded status '${failedWebhook.status}' (${
            failedWebhook.lastError || "settlement not completed"
          }), leaving ₹${expectedNetEarnings} uncredited.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      } else if (isCod && isCodRemitted) {
        subClassification = "COD_REMITTED_BUT_UNSETTLED";
        diagnosis = {
          code: "COD_REMITTED_BUT_NOT_CREDITED",
          title: "COD Remittance Verified, But Wallet Credit Was Never Generated",
          explanation: `COD remittance was verified (Ref: ${vendorOrder.codRemittanceReference}) and return window has elapsed, but expected earnings of ₹${expectedNetEarnings} were never credited to the vendor wallet.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      } else {
        subClassification = "DELIVERED_NEVER_SETTLED";
        diagnosis = {
          code: "DELIVERED_NEVER_SETTLED",
          title: "Delivered Successfully, But Settlement Service Was Never Triggered",
          explanation: `Order was delivered${
            deliveredAtDate ? ` on ${deliveredAtDate.toISOString()}` : ""
          }, payment eligibility and ${returnWindowDays}-day return window are satisfied, but no vendor earnings credit of ₹${expectedNetEarnings} exists in the wallet.`,
          requiresAction: true,
          hasMissingEarnings: true,
        };
      }
    }
  }

  const primaryEarningTxn = walletMatch.earningTxns[0] || null;
  const primaryTransfer = activeOrProcessedTransfers[0] || vendorTransfers[0] || null;
  const customerInfo = maskCustomerInfo(
    vendorOrder.shippingAddress || vendorOrder.customer || parentOrder?.shippingInfo,
    parentOrder?.user
  );

  const formattedTransfers = vendorTransfers.map((vt) => {
    const rawAmt = Number(vt.amount || 0);
    const amountInr = rawAmt > 10000 ? round2(rawAmt / 100) : round2(rawAmt);
    return {
      _id: String(vt._id),
      razorpayTransferId:
        vt.razorpay_transfer_id || vt.razorpayTransferId || null,
      razorpayPaymentId:
        vt.razorpay_payment_id || vt.razorpayPaymentId || null,
      linkedAccountId: vt.razorpay_linked_account_id || null,
      amount: amountInr,
      amountInr,
      grossAmountInr: round2((vt.gross_amount || 0) / 100),
      commissionAmountInr:
        vt.commissionAllocated !== undefined
          ? round2(vt.commissionAllocated)
          : round2((vt.commission_amount || 0) / 100),
      status: vt.status,
      onHoldUntil: vt.onHoldUntil || vt.on_hold_until || null,
      attempts: vt.attempts || 0,
      lastError: vt.last_error || null,
      processedAt: vt.processed_at || null,
    };
  });

  const formattedLocks = idempotencyLocks.map((l) => ({
    _id: String(l._id),
    key: l.idempotencyKey,
    idempotencyKey: l.idempotencyKey,
    operationType: l.operationType,
    status: l.status || "completed",
    amount: round2(l.amount),
    transactionId: l.transactionId ? String(l.transactionId) : null,
    createdAt: l.createdAt || null,
    metadata: l.metadata || null,
  }));

  const formattedWebhooks = webhookLogs.map((w) => ({
    eventId: w.eventId,
    eventType: w.event_type || null,
    awb: w.awbCode || w.awb || null,
    currentStatus: w.currentStatus || w.status || null,
    processingStatus: w.status || null,
    status: w.status,
    attempts: w.attempts || 1,
    lastError: w.lastError || null,
    receivedAt: w.processedAt || w.createdAt || null,
    processedAt: w.processedAt || w.createdAt || null,
  }));

  const shipmentObj = {
    shipmentId:
      vendorOrder.shipment?.shipmentId || vendorOrder.shipmentId || null,
    awbCode:
      vendorOrder.shipment?.awbCode ||
      vendorOrder.awbCode ||
      vendorOrder.trackingNumber ||
      null,
    courierName:
      vendorOrder.shipment?.courierName ||
      vendorOrder.courierName ||
      vendorOrder.shippingCarrier ||
      null,
  };

  return {
    vendorOrderId: voIdStr,
    vendorOrderShortId: voIdStr.slice(-8).toUpperCase(),
    orderId: parentOrderIdStr,
    parentOrderId: parentOrderIdStr,
    parentOrderShortId: parentOrderIdStr
      ? parentOrderIdStr.slice(-8).toUpperCase()
      : "N/A",
    siblingVendorOrderCount: siblingCount,
    isMultiVendorParentOrder: siblingCount > 1,
    vendorId: String(vendorOrder.vendor?._id || vendorOrder.vendor || ""),
    orderDate: vendorOrder.createdAt || parentOrder?.createdAt || null,
    deliveredAt: vendorOrder.deliveredAt || null,
    settledAt:
      vendorOrder.settledAt ||
      primaryEarningTxn?.createdAt ||
      primaryTransfer?.processed_at ||
      null,
    reversedAt:
      vendorOrder.reversedAt ||
      walletMatch.reversalTxns[0]?.createdAt ||
      null,
    customer: customerInfo,
    paymentMethod: paymentMethodLabel,
    paymentMethodRaw: rawPaymentMethod || "N/A",
    paymentStatus: parentOrder?.paymentStatus || (parentOrder?.isPaid ? "Paid" : "unknown"),
    isCod,
    codRemittanceVerified: isCodRemitted,
    codRemittanceReference: vendorOrder.codRemittanceReference || null,
    paymentDetails: {
      rawPaymentMethod: rawPaymentMethod || "N/A",
      isPaid: isOnlinePaid,
      paymentStatus: parentOrder?.paymentStatus || "unknown",
      paidAt: parentOrder?.paidAt || null,
      razorpayOrderId: parentOrder?.razorpay_order_id || null,
      paymentId: parentOrder?.paymentResult?.id || null,
      isParentRefunded: Boolean(parentOrder?.isRefunded),
      parentStatus: parentOrder?.status || "Unknown",
    },
    codRemittance: {
      status:
        vendorOrder.codRemittanceStatus ||
        (isCodRemitted ? "remitted" : isCod ? "awaiting_remittance" : "not_applicable"),
      reference: vendorOrder.codRemittanceReference || null,
      remittedAmount:
        vendorOrder.codRemittedAmount !== undefined &&
        vendorOrder.codRemittedAmount !== null
          ? round2(vendorOrder.codRemittedAmount)
          : null,
      remittedAt: vendorOrder.codRemittedAt || null,
      source: vendorOrder.codRemittanceSource || null,
    },
    holdUntil: computedHoldUntil,
    holdActive: isWithinReturnHold,
    holdExpired: isReturnHoldExpired,
    returnWindow: {
      holdUntil: computedHoldUntil,
      returnWindowDaysApplied: returnWindowDays,
      policySource,
      isWithinReturnHold,
      isReturnHoldExpired,
      returnStatus: vendorOrder.returnStatus || "None",
      returnReason: vendorOrder.returnReason || null,
    },
    financials: {
      grossSubtotal,
      discountShare,
      discountFundedBy: vendorOrder.discountFundedBy || "vendor",
      platformDiscountSubsidy: round2(vendorOrder.platformDiscountSubsidy || 0),
      subtotal,
      tax: round2(vendorOrder.tax || 0),
      commission,
      effectiveCommissionRate:
        vendorOrder.commissionRateAtOrder ?? vendor?.commissionRate ?? 10,
      commissionRateAtOrder:
        vendorOrder.commissionRateAtOrder ?? vendor?.commissionRate ?? null,
      planAtOrder: vendorOrder.planAtOrder || null,
      expectedNetEarnings,
      actualWalletCredit: walletMatch.actualNetWalletCredit,
      grossEarningCredited: walletMatch.grossEarningCredited,
      totalCommissionDebited: walletMatch.totalCommissionDebited,
      totalReversedAmount: walletMatch.totalReversedAmount,
      discrepancyAmount: round2(
        expectedNetEarnings - walletMatch.actualNetWalletCredit
      ),
    },
    isDelivered,
    fulfillmentStatus,
    legacyStatus,
    settlementStatus: vendorOrder.settlementStatus || "pending",
    settlementSource: vendorOrder.settlementSource || null,
    settlementIdempotencyKey: vendorOrder.settlementIdempotencyKey || null,
    payoutStatus: vendorOrder.payoutStatus || "pending",
    payoutReference:
      vendorOrder.payoutReference ||
      primaryTransfer?.razorpay_transfer_id ||
      primaryTransfer?.razorpayTransferId ||
      primaryEarningTxn?.idempotencyKey ||
      null,
    payoutDate: vendorOrder.payoutDate || null,
    walletCreditFound: walletMatch.hasWalletCredit,
    walletEvidence: walletMatch,
    walletCredit: {
      credited: walletMatch.hasWalletCredit,
      amount: walletMatch.actualNetWalletCredit,
      isLegacyFormat: walletMatch.isLegacyFormat,
      duplicateCreditCount: walletMatch.duplicateCreditCount,
      earningTransactions: walletMatch.earningTxns,
      commissionTransactions: walletMatch.commissionTxns,
      reversalTransactions: walletMatch.reversalTxns,
    },
    externalTransferFound: activeOrProcessedTransfers.length > 0,
    externalTransfers: formattedTransfers,
    vendorTransfers: formattedTransfers,
    idempotencyLockFound: settlementCreditLocks.length > 0,
    idempotencyLocks: formattedLocks,
    shipment: shipmentObj,
    deliveryOverrides: vendorOrder.deliveryOverrides || [],
    webhookLogs: formattedWebhooks,
    logistics: {
      ...shipmentObj,
      shiprocketOrderId: vendorOrder.shiprocketOrderId || null,
      shiprocketStatus: vendorOrder.shiprocketStatus || null,
      deliveryOverrides: vendorOrder.deliveryOverrides || [],
      webhookEvents: formattedWebhooks,
    },
    classification,
    classificationLabel:
      CLASSIFICATION_LABELS[classification] || classification,
    subClassification,
    hasMissingEarnings: Boolean(diagnosis.hasMissingEarnings),
    requiresInvestigation:
      classification === RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING ||
      classification === RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED,
    diagnosis,
  };
}

/**
 * Batch-load all supporting records (Parent Orders, sibling counts, FinancialIdempotencyLocks,
 * VendorTransfers, WebhookLogs) for a slice of VendorOrders without N+1 queries.
 */
async function batchFetchSupportingRecords(vendorOrders = []) {
  if (!vendorOrders || vendorOrders.length === 0) {
    return {
      parentOrderMap: new Map(),
      siblingCountMap: new Map(),
      locksByVoId: new Map(),
      transfersByVoId: new Map(),
      webhooksByVoId: new Map(),
    };
  }

  const voIds = vendorOrders.map((vo) => vo._id);
  const parentOrderIds = Array.from(
    new Set(
      vendorOrders
        .map((vo) => (vo.order ? String(vo.order._id || vo.order) : null))
        .filter(Boolean)
    )
  );

  // 1. Batch fetch Parent Orders
  const parentOrderMap = new Map();
  if (parentOrderIds.length > 0 && typeof Order.find === "function") {
    const rawOrders = await Order.find({ _id: { $in: parentOrderIds } });
    for (const o of rawOrders || []) {
      parentOrderMap.set(String(o._id), o);
    }
  }

  // 2. Batch fetch sibling VendorOrder counts per Parent Order (to prevent multi-vendor double counting)
  const siblingCountMap = new Map();
  if (parentOrderIds.length > 0 && typeof VendorOrder.find === "function") {
    const siblingVOs = await VendorOrder.find({
      order: { $in: parentOrderIds },
    });
    for (const svo of siblingVOs || []) {
      const pKey = String(svo.order?._id || svo.order);
      siblingCountMap.set(pKey, (siblingCountMap.get(pKey) || 0) + 1);
    }
  }

  // 3. Batch fetch FinancialIdempotencyLocks (supports both `vendorOrder` and `vendorOrderId` field names)
  const locksByVoId = new Map();
  if (typeof FinancialIdempotencyLock.find === "function") {
    const rawLocks = await FinancialIdempotencyLock.find({
      $or: [
        { vendorOrder: { $in: voIds } },
        { vendorOrderId: { $in: voIds } },
      ],
    });
    for (const lock of rawLocks || []) {
      const k = String(lock.vendorOrder || lock.vendorOrderId || "");
      if (!k) continue;
      if (!locksByVoId.has(k)) locksByVoId.set(k, []);
      locksByVoId.get(k).push(lock);
    }
  }

  // 4. Batch fetch VendorTransfers (supports both `vendor_order_id` and `orderId`)
  const transfersByVoId = new Map();
  if (typeof VendorTransfer.find === "function") {
    const trOr = [{ vendor_order_id: { $in: voIds } }];
    if (parentOrderIds.length > 0) {
      trOr.push({ orderId: { $in: parentOrderIds } });
      trOr.push({ order_id: { $in: parentOrderIds } });
    }
    const rawTransfers = await VendorTransfer.find({ $or: trOr });
    for (const vt of rawTransfers || []) {
      if (vt.vendor_order_id) {
        const k = String(vt.vendor_order_id);
        if (!transfersByVoId.has(k)) transfersByVoId.set(k, []);
        transfersByVoId.get(k).push(vt);
      } else if (vt.orderId || vt.order_id) {
        const pIdStr = String(vt.orderId || vt.order_id);
        const vtVendorStr = vt.vendorId || vt.vendor_id
          ? String(vt.vendorId || vt.vendor_id)
          : null;
        for (const vo of vendorOrders) {
          const voParentStr = vo.order ? String(vo.order._id || vo.order) : "";
          const voVendorStr = vo.vendor ? String(vo.vendor._id || vo.vendor) : "";
          if (
            voParentStr === pIdStr &&
            (!vtVendorStr || vtVendorStr === voVendorStr)
          ) {
            const k = String(vo._id);
            if (!transfersByVoId.has(k)) transfersByVoId.set(k, []);
            transfersByVoId.get(k).push(vt);
          }
        }
      }
    }
  }

  // 5. Batch fetch Shiprocket WebhookLogs
  const webhooksByVoId = new Map();
  if (typeof WebhookLog.find === "function") {
    const shipmentIds = vendorOrders
      .map((vo) => (vo.shipmentId ? String(vo.shipmentId) : null))
      .filter(Boolean);
    const awbCodes = vendorOrders
      .map((vo) => (vo.awbCode ? String(vo.awbCode) : null))
      .filter(Boolean);
    const srOrderIds = vendorOrders
      .map((vo) =>
        vo.shiprocketOrderId ? String(vo.shiprocketOrderId) : String(vo._id)
      )
      .filter(Boolean);

    const orClauses = [];
    if (shipmentIds.length > 0) {
      orClauses.push({ shipmentId: { $in: shipmentIds } });
    }
    if (awbCodes.length > 0) {
      orClauses.push({ awbCode: { $in: awbCodes } });
    }
    if (srOrderIds.length > 0) {
      orClauses.push({ shiprocketOrderId: { $in: srOrderIds } });
    }

    if (orClauses.length > 0) {
      const rawLogs = await WebhookLog.find({ $or: orClauses });
      for (const vo of vendorOrders) {
        const voKey = String(vo._id);
        const matched = (rawLogs || []).filter(
          (w) =>
            (vo.shipmentId && String(w.shipmentId) === String(vo.shipmentId)) ||
            (vo.awbCode && String(w.awbCode) === String(vo.awbCode)) ||
            (vo.shiprocketOrderId &&
              String(w.shiprocketOrderId) === String(vo.shiprocketOrderId)) ||
            String(w.shiprocketOrderId) === voKey
        );
        if (matched.length > 0) {
          webhooksByVoId.set(voKey, matched);
        }
      }
    }
  }

  return {
    parentOrderMap,
    siblingCountMap,
    locksByVoId,
    transfersByVoId,
    webhooksByVoId,
  };
}

/**
 * Search/List vendors for the Admin Vendor Settlement Reconciliation selector (Section 1).
 * Strictly Read-Only.
 */
async function listVendorsForReconciliation({
  search = "",
  page = 1,
  limit = 20,
} = {}) {
  const query = {};
  const trimmed = String(search || "").trim();

  if (trimmed) {
    const orConditions = [
      { businessName: { $regex: trimmed, $options: "i" } },
      { email: { $regex: trimmed, $options: "i" } },
      { contactPerson: { $regex: trimmed, $options: "i" } },
    ];
    if (mongoose.Types.ObjectId.isValid(trimmed)) {
      orConditions.push({ _id: new mongoose.Types.ObjectId(trimmed) });
    }
    query.$or = orConditions;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const allMatching = await Vendor.find(query);
  const sorted = (allMatching || []).sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
  const total = sorted.length;
  const paged = sorted.slice((pageNum - 1) * limitNum, pageNum * limitNum);

  const vendorSummaries = [];
  for (const v of paged) {
    const deliveredOrders = await VendorOrder.find({
      vendor: v._id,
      $or: [{ status: "delivered" }, { fulfillmentStatus: "delivered" }],
    });
    vendorSummaries.push({
      _id: String(v._id),
      businessName: v.businessName,
      email: v.email,
      contactPerson: v.contactPerson || "",
      status: v.status,
      commissionRate: v.commissionRate ?? 10,
      deliveredOrderCount: (deliveredOrders || []).length,
      availableBalance: round2(v.wallet?.balance || 0),
      reservedBalance: round2(v.wallet?.reservedBalance || 0),
      totalPayouts: round2(v.wallet?.totalPayouts || 0),
      payoutsFrozen: Boolean(v.wallet?.payoutsFrozen),
    });
  }

  return {
    vendors: vendorSummaries,
    page: pageNum,
    pages: Math.max(1, Math.ceil(total / limitNum)),
    total,
  };
}

/**
 * Reconcile a vendor's historical orders and compute the 10 authoritative summary cards,
 * filtered/paginated order rows, and classification counts.
 *
 * STRICTLY READ-ONLY: Does not mutate Vendor, VendorOrder, Order, Wallet, or Locks.
 */
async function getVendorSettlementReconciliation(
  vendorId,
  {
    startDate = null,
    endDate = null,
    orderIdSearch = "",
    settlementStatus = "",
    fulfillmentStatus = "delivered",
    paymentMethod = "",
    classificationFilter = "",
    onlyMissingEarnings = false,
    sortBy = "deliveredAt",
    sortOrder = "desc",
    page = 1,
    limit = 25,
    asOfDate = new Date(),
  } = {}
) {
  if (!vendorId) {
    const err = new Error("vendorId is required for settlement reconciliation");
    err.statusCode = 400;
    throw err;
  }

  const vendor = await Vendor.findById(vendorId);
  if (!vendor) {
    const err = new Error("Vendor not found");
    err.statusCode = 404;
    throw err;
  }

  // Build database-level query for VendorOrders belonging to this vendor
  const dbQuery = { vendor: vendor._id };

  const fulfillmentNorm = String(fulfillmentStatus || "delivered")
    .trim()
    .toLowerCase();
  if (fulfillmentNorm && fulfillmentNorm !== "all") {
    if (fulfillmentNorm === "delivered") {
      dbQuery.$or = [
        { fulfillmentStatus: "delivered" },
        { status: "delivered" },
      ];
    } else {
      dbQuery.$or = [
        { fulfillmentStatus: fulfillmentNorm },
        { status: fulfillmentNorm },
      ];
    }
  }

  if (settlementStatus && settlementStatus !== "all") {
    dbQuery.settlementStatus = String(settlementStatus).trim();
  }

  const rawVendorOrders = await VendorOrder.find(dbQuery);

  // Apply date range & orderId search filtering (compatible with both MongoDB and in-memory test harnesses)
  const startBound = startDate ? new Date(startDate) : null;
  const endBound = endDate ? new Date(endDate) : null;
  if (endBound && String(endDate).length <= 10) {
    endBound.setHours(23, 59, 59, 999);
  }
  const searchTrimmed = String(orderIdSearch || "").trim().toLowerCase();

  const dateAndIdFilteredOrders = (rawVendorOrders || []).filter((vo) => {
    if (startBound || endBound) {
      const refDate = new Date(
        vo.deliveredAt || vo.createdAt || vo.updatedAt || Date.now()
      );
      if (startBound && refDate < startBound) return false;
      if (endBound && refDate > endBound) return false;
    }
    if (searchTrimmed) {
      const voId = String(vo._id || "").toLowerCase();
      const ordId = String(vo.order?._id || vo.order || "").toLowerCase();
      const awb = String(vo.awbCode || vo.trackingNumber || "").toLowerCase();
      const srId = String(vo.shiprocketOrderId || "").toLowerCase();
      if (
        !voId.includes(searchTrimmed) &&
        !ordId.includes(searchTrimmed) &&
        !awb.includes(searchTrimmed) &&
        !srId.includes(searchTrimmed)
      ) {
        return false;
      }
    }
    return true;
  });

  // Batch fetch all supporting records in O(1) queries (Zero N+1)
  const {
    parentOrderMap,
    siblingCountMap,
    locksByVoId,
    transfersByVoId,
    webhooksByVoId,
  } = await batchFetchSupportingRecords(dateAndIdFilteredOrders);

  const txIndex = buildVendorWalletTransactionIndex(
    vendor.wallet?.transactions || []
  );

  // Classify all matching orders and compute authoritative Vendor Summary Cards (Section 1)
  const classifiedOrders = [];

  for (const vo of dateAndIdFilteredOrders) {
    const voKey = String(vo._id);
    const pKey = vo.order ? String(vo.order._id || vo.order) : "";
    const parentOrder = pKey ? parentOrderMap.get(pKey) || null : null;
    const siblingCount = pKey ? siblingCountMap.get(pKey) || 1 : 1;

    const item = classifyVendorOrderReconciliation({
      vendorOrder: vo,
      parentOrder,
      vendor,
      siblingCount,
      txIndex,
      idempotencyLocks: locksByVoId.get(voKey) || [],
      vendorTransfers: transfersByVoId.get(voKey) || [],
      webhookLogs: webhooksByVoId.get(voKey) || [],
      asOfDate,
    });

    // Optional paymentMethod filter (Prepaid vs COD)
    if (paymentMethod && paymentMethod !== "all") {
      const pmNorm = String(paymentMethod).trim().toLowerCase();
      if (pmNorm === "cod" && !item.isCod) continue;
      if (
        (pmNorm === "prepaid" || pmNorm === "online") &&
        (item.isCod || item.paymentMethod === "Unknown")
      ) {
        continue;
      }
    }

    classifiedOrders.push(item);
  }

  // Compute Summary Cards (1–10) across all matching orders for this vendor before classification tab filtering
  const walletBreakdown = await computeVendorWalletBreakdown(vendor._id);

  let totalSuccessfullyDeliveredOrders = 0;
  let totalDeliveredOrderValue = 0;
  let totalVendorEarningsExpected = 0;
  let totalVendorEarningsSettled = 0;
  let totalEarningsAwaitingSettlement = 0;
  let earningsAwaitingCodRemittance = 0;
  let earningsUnderReturnWindowHold = 0;
  let earningsRequiringReconciliation = 0;

  const classificationCounts = {
    ALL_DELIVERED: 0,
    SETTLED_SUCCESSFULLY: 0,
    SETTLEMENT_MISSING: 0,
    AWAITING_PAYMENT: 0,
    AWAITING_COD_REMITTANCE: 0,
    RETURN_WINDOW_HOLD: 0,
    RECONCILIATION_REQUIRED: 0,
    ALREADY_REVERSED: 0,
    TRANSFERRED_EXTERNAL_RAIL: 0,
    INELIGIBLE: 0,
    MISSING_VENDOR_EARNINGS: 0,
  };

  for (const item of classifiedOrders) {
    const isDeliv =
      item.fulfillmentStatus === "delivered" ||
      item.legacyStatus === "delivered";
    const net = item.financials.expectedNetEarnings;
    const sub = item.financials.subtotal;

    if (isDeliv) {
      classificationCounts.ALL_DELIVERED++;
      totalSuccessfullyDeliveredOrders++;
      totalDeliveredOrderValue = round2(totalDeliveredOrderValue + sub);
    }

    if (classificationCounts[item.classification] !== undefined) {
      classificationCounts[item.classification]++;
    }
    if (item.hasMissingEarnings) {
      classificationCounts.MISSING_VENDOR_EARNINGS++;
    }

    // Expected earnings exclude reversed and ineligible orders
    if (
      isDeliv &&
      ![
        RECONCILIATION_CLASSIFICATIONS.ALREADY_REVERSED,
        RECONCILIATION_CLASSIFICATIONS.INELIGIBLE,
      ].includes(item.classification)
    ) {
      totalVendorEarningsExpected = round2(totalVendorEarningsExpected + net);
    }

    switch (item.classification) {
      case RECONCILIATION_CLASSIFICATIONS.SETTLED_SUCCESSFULLY:
        totalVendorEarningsSettled = round2(
          totalVendorEarningsSettled + item.financials.actualWalletCredit
        );
        break;
      case RECONCILIATION_CLASSIFICATIONS.TRANSFERRED_EXTERNAL_RAIL:
        totalVendorEarningsSettled = round2(totalVendorEarningsSettled + net);
        break;
      case RECONCILIATION_CLASSIFICATIONS.SETTLEMENT_MISSING:
      case RECONCILIATION_CLASSIFICATIONS.AWAITING_PAYMENT:
        totalEarningsAwaitingSettlement = round2(
          totalEarningsAwaitingSettlement + net
        );
        break;
      case RECONCILIATION_CLASSIFICATIONS.AWAITING_COD_REMITTANCE:
        earningsAwaitingCodRemittance = round2(
          earningsAwaitingCodRemittance + net
        );
        break;
      case RECONCILIATION_CLASSIFICATIONS.RETURN_WINDOW_HOLD:
        earningsUnderReturnWindowHold = round2(
          earningsUnderReturnWindowHold + net
        );
        break;
      case RECONCILIATION_CLASSIFICATIONS.RECONCILIATION_REQUIRED:
        earningsRequiringReconciliation = round2(
          earningsRequiringReconciliation + net
        );
        break;
      default:
        break;
    }
  }

  // Apply classification filter & "Only Show Orders With Missing Vendor Earnings" filter
  const postFilteredOrders = classifiedOrders.filter((item) => {
    if (
      onlyMissingEarnings === true ||
      String(onlyMissingEarnings).toLowerCase() === "true"
    ) {
      if (!item.hasMissingEarnings) return false;
    }

    if (
      classificationFilter &&
      classificationFilter !== "all" &&
      classificationFilter !== "all_delivered"
    ) {
      if (classificationFilter === "MISSING_VENDOR_EARNINGS") {
        return item.hasMissingEarnings;
      }
      if (item.classification !== classificationFilter) {
        return false;
      }
    } else if (classificationFilter === "all_delivered") {
      if (
        item.fulfillmentStatus !== "delivered" &&
        item.legacyStatus !== "delivered"
      ) {
        return false;
      }
    }

    return true;
  });

  // Sort orders
  const dir = String(sortOrder).toLowerCase() === "asc" ? 1 : -1;
  postFilteredOrders.sort((a, b) => {
    if (sortBy === "expectedNetEarnings") {
      return (
        (a.financials.expectedNetEarnings - b.financials.expectedNetEarnings) *
        dir
      );
    }
    if (sortBy === "subtotal") {
      return (a.financials.subtotal - b.financials.subtotal) * dir;
    }
    if (sortBy === "orderDate") {
      return (
        (new Date(a.orderDate || 0).getTime() -
          new Date(b.orderDate || 0).getTime()) *
        dir
      );
    }
    const dateA = new Date(a.deliveredAt || a.orderDate || 0).getTime();
    const dateB = new Date(b.deliveredAt || b.orderDate || 0).getTime();
    return (dateA - dateB) * dir;
  });

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 25));
  const totalFiltered = postFilteredOrders.length;
  const paginatedOrders = postFilteredOrders.slice(
    (pageNum - 1) * limitNum,
    pageNum * limitNum
  );

  const completedPayoutRequestsSum = round2(
    (vendor.wallet?.payoutRequests || [])
      .filter((pr) => pr && pr.status === "completed")
      .reduce((sum, pr) => sum + Number(pr.amount || 0), 0)
  );
  const completedPayoutTxnsSum = round2(
    (vendor.wallet?.transactions || [])
      .filter((t) => t && t.type === "payout" && t.status === "completed")
      .reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0)
  );
  const activeReservedRequestsSum = round2(
    (vendor.wallet?.payoutRequests || [])
      .filter(
        (pr) =>
          pr &&
          ["requested", "pending", "under_review", "approved", "processing"].includes(
            pr.status
          )
      )
      .reduce((sum, pr) => sum + Number(pr.amount || 0), 0)
  );

  const effectiveReservedForPayout = round2(
    Math.max(
      walletBreakdown.reservedBalance || 0,
      vendor.wallet?.reservedBalance || 0,
      activeReservedRequestsSum
    )
  );
  const effectiveSuccessfullyDisbursed = round2(
    Math.max(
      walletBreakdown.totalDisbursed || 0,
      vendor.wallet?.totalPayouts || 0,
      completedPayoutRequestsSum,
      completedPayoutTxnsSum
    )
  );

  return {
    readOnlyMode: true,
    generatedAt: new Date(asOfDate).toISOString(),
    vendor: {
      _id: String(vendor._id),
      businessName: vendor.businessName,
      email: vendor.email,
      contactPerson: vendor.contactPerson || "",
      phone: vendor.phone || "",
      status: vendor.status,
      commissionRate: vendor.commissionRate ?? 10,
      effectiveCommissionRate: vendor.commissionRate ?? 10,
      pricingTier: vendor.pricingTier || "standard",
      plan: vendor.subscription?.plan || "starter",
      subscriptionPlan: vendor.subscription?.plan || "starter",
      payoutsFrozen: Boolean(vendor.wallet?.payoutsFrozen),
      reconciliationDebt: round2(vendor.wallet?.reconciliationDebt || 0),
    },
    summaryCards: {
      totalSuccessfullyDeliveredOrders,
      totalDeliveredOrderValue,
      totalVendorEarningsExpected,
      totalVendorEarningsSettled,
      totalEarningsAwaitingSettlement,
      earningsAwaitingCodRemittance,
      earningsUnderReturnWindowHold,
      earningsRequiringReconciliation,
      totalReservedForPayout: effectiveReservedForPayout,
      totalAmountReservedForPayout: effectiveReservedForPayout,
      totalSuccessfullyDisbursed: effectiveSuccessfullyDisbursed,
    },
    walletSnapshot: {
      availableBalance: walletBreakdown.availableBalance,
      reservedBalance: effectiveReservedForPayout,
      reservedForPayout: effectiveReservedForPayout,
      pendingBalance: walletBreakdown.pendingBalance,
      holdBalance: walletBreakdown.holdBalance,
      awaitingCodRemittanceBalance:
        walletBreakdown.awaitingCodRemittanceBalance,
      reconciliationDebt: walletBreakdown.reconciliationDebt,
      totalDisbursed: effectiveSuccessfullyDisbursed,
      payoutsFrozen: walletBreakdown.payoutsFrozen,
      payoutsFrozenReason: walletBreakdown.payoutsFrozenReason,
      conservationValid: walletBreakdown.conservationValid,
      invariantDelta: walletBreakdown.invariantDelta,
    },
    classificationCounts,
    orders: paginatedOrders,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalFiltered,
      pages: Math.max(1, Math.ceil(totalFiltered / limitNum)),
    },
  };
}

/**
 * Inspect a single VendorOrder in full forensic detail for the Admin Missing Settlement
 * Investigation Panel (Section 4).
 * Strictly Read-Only.
 */
async function getVendorOrderReconciliationDetail(
  vendorOrderId,
  { asOfDate = new Date() } = {}
) {
  if (!vendorOrderId) {
    const err = new Error("vendorOrderId is required");
    err.statusCode = 400;
    throw err;
  }

  const vendorOrder = await VendorOrder.findById(vendorOrderId);
  if (!vendorOrder) {
    const err = new Error("VendorOrder not found");
    err.statusCode = 404;
    throw err;
  }

  const vendor = vendorOrder.vendor
    ? await Vendor.findById(vendorOrder.vendor)
    : null;

  const {
    parentOrderMap,
    siblingCountMap,
    locksByVoId,
    transfersByVoId,
    webhooksByVoId,
  } = await batchFetchSupportingRecords([vendorOrder]);

  const voKey = String(vendorOrder._id);
  const pKey = vendorOrder.order
    ? String(vendorOrder.order._id || vendorOrder.order)
    : "";
  const parentOrder = pKey ? parentOrderMap.get(pKey) || null : null;
  const siblingCount = pKey ? siblingCountMap.get(pKey) || 1 : 1;

  const txIndex = buildVendorWalletTransactionIndex(
    vendor?.wallet?.transactions || []
  );

  const item = classifyVendorOrderReconciliation({
    vendorOrder,
    parentOrder,
    vendor,
    siblingCount,
    txIndex,
    idempotencyLocks: locksByVoId.get(voKey) || [],
    vendorTransfers: transfersByVoId.get(voKey) || [],
    webhookLogs: webhooksByVoId.get(voKey) || [],
    asOfDate,
  });

  const walletBreakdown = vendor
    ? await computeVendorWalletBreakdown(vendor._id)
    : null;

  return {
    readOnlyMode: true,
    investigatedAt: new Date(asOfDate).toISOString(),
    vendor: vendor
      ? {
          _id: String(vendor._id),
          businessName: vendor.businessName,
          email: vendor.email,
          contactPerson: vendor.contactPerson || "",
          status: vendor.status,
          commissionRate: vendor.commissionRate ?? 10,
        }
      : null,
    walletSnapshot: walletBreakdown
      ? {
          availableBalance: walletBreakdown.availableBalance,
          reservedBalance: walletBreakdown.reservedBalance,
          pendingBalance: walletBreakdown.pendingBalance,
          holdBalance: walletBreakdown.holdBalance,
          awaitingCodRemittanceBalance:
            walletBreakdown.awaitingCodRemittanceBalance,
          reconciliationDebt: walletBreakdown.reconciliationDebt,
          totalDisbursed: walletBreakdown.totalDisbursed,
          conservationValid: walletBreakdown.conservationValid,
          invariantDelta: walletBreakdown.invariantDelta,
        }
      : null,
    reconciliation: item,
    order: item,
  };
}

/**
 * Generate CSV export string for a vendor's settlement reconciliation report (Section 6).
 * Strictly Read-Only.
 */
async function exportVendorSettlementReconciliationCsv(
  vendorId,
  filterOptions = {}
) {
  const report = await getVendorSettlementReconciliation(vendorId, {
    ...filterOptions,
    page: 1,
    limit: 10000,
  });

  const escapeCsv = (val) => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    "Parent Order ID",
    "VendorOrder ID",
    "Vendor ID",
    "Vendor Name",
    "Order Date",
    "Delivered Date",
    "Customer (Masked)",
    "Payment Method",
    "Gross Subtotal (INR)",
    "Discount Share (INR)",
    "Order Subtotal (INR)",
    "Commission (INR)",
    "Expected Vendor Earnings (INR)",
    "Actual Wallet Credit (INR)",
    "Discrepancy (INR)",
    "Fulfillment Status",
    "Settlement Status",
    "Settlement Date",
    "Wallet Credited",
    "Payout Reference",
    "Reconciliation Classification",
    "Missing Earnings Flag",
    "Diagnosis Code",
    "Diagnosis Summary",
  ];

  const rows = [headers.map(escapeCsv).join(",")];

  for (const ord of report.orders) {
    const row = [
      ord.orderId || "",
      ord.vendorOrderId,
      ord.vendorId,
      report.vendor.businessName,
      ord.orderDate ? new Date(ord.orderDate).toISOString() : "",
      ord.deliveredAt ? new Date(ord.deliveredAt).toISOString() : "",
      `${ord.customer.name} (${ord.customer.phoneMasked})`,
      ord.paymentMethod,
      ord.financials.grossSubtotal.toFixed(2),
      ord.financials.discountShare.toFixed(2),
      ord.financials.subtotal.toFixed(2),
      ord.financials.commission.toFixed(2),
      ord.financials.expectedNetEarnings.toFixed(2),
      ord.financials.actualWalletCredit.toFixed(2),
      ord.financials.discrepancyAmount.toFixed(2),
      ord.fulfillmentStatus,
      ord.settlementStatus,
      ord.settledAt ? new Date(ord.settledAt).toISOString() : "",
      ord.walletCredit.credited ? "YES" : "NO",
      ord.payoutReference || "",
      ord.classificationLabel,
      ord.hasMissingEarnings ? "YES" : "NO",
      ord.diagnosis.code,
      ord.diagnosis.explanation,
    ];
    rows.push(row.map(escapeCsv).join(","));
  }

  return {
    csv: rows.join("\n"),
    filename: `vendor_settlement_reconciliation_${String(vendorId).slice(-8)}_${
      new Date().toISOString().split("T")[0]
    }.csv`,
    rowCount: report.orders.length,
    vendor: report.vendor,
  };
}

module.exports = {
  RECONCILIATION_CLASSIFICATIONS,
  CLASSIFICATION_LABELS,
  maskCustomerInfo,
  buildVendorWalletTransactionIndex,
  matchOrderWalletTransactions,
  classifyVendorOrderReconciliation,
  listVendorsForReconciliation,
  getVendorSettlementReconciliation,
  getVendorOrderReconciliationDetail,
  exportVendorSettlementReconciliationCsv,
};

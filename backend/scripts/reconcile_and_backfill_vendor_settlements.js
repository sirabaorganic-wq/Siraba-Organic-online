/**
 * SIRABA ORGANIC — HISTORICAL VENDOR SETTLEMENT RECONCILIATION & BACKFILL SCRIPT (PF-09 HARDENED)
 *
 * Usage:
 *   Dry-Run (default, strictly read-only):
 *     node backend/scripts/reconcile_and_backfill_vendor_settlements.js --dry-run
 *
 *   Execute Idempotent Backfill (requires explicit confirmation flags):
 *     node backend/scripts/reconcile_and_backfill_vendor_settlements.js --execute --confirm-backup
 */

const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const connectDB = require("../config/db");
const Vendor = require("../models/Vendor");
const VendorOrder = require("../models/VendorOrder");
const VendorTransfer = require("../models/VendorTransfer");
const Order = require("../models/Order");
const {
  settleVendorOrderDelivery,
  computeVendorWalletBreakdown,
  evaluateSettlementEligibility,
  runInTransaction,
  round2,
} = require("../services/settlementService");

async function runReconciliation({
  execute = false,
  confirmBackup = false,
  asOfDate = new Date(),
} = {}) {
  if (execute && !confirmBackup) {
    throw new Error(
      "Refusing to execute writes without --confirm-backup flag. Run with --dry-run first."
    );
  }

  const report = {
    mode: execute ? "EXECUTE" : "DRY_RUN",
    timestamp: new Date().toISOString(),
    strandedDeliveredOrders: [],
    transferredViaRouteOrders: [],
    awaitingCodRemittanceOrders: [],
    onHoldOrders: [],
    statusDriftOrders: [],
    ineligibleDeliveredOrders: [],
    vendorWalletAdjustments: [],
    invariantViolations: [],
    summary: {
      totalDeliveredExamined: 0,
      strandedCount: 0,
      strandedTotalNetAmount: 0,
      transferredViaRouteCount: 0,
      transferredViaRouteNetAmount: 0,
      awaitingCodRemittanceCount: 0,
      awaitingCodRemittanceNetAmount: 0,
      onHoldCount: 0,
      onHoldNetAmount: 0,
      statusDriftCount: 0,
      ineligibleCount: 0,
      settledCount: 0,
      invariantViolationCount: 0,
    },
  };

  // 1. Inspect all delivered VendorOrders
  const deliveredOrders = await VendorOrder.find({
    $or: [{ status: "delivered" }, { fulfillmentStatus: "delivered" }],
  });

  report.summary.totalDeliveredExamined = deliveredOrders.length;

  for (const vo of deliveredOrders) {
    const netAmount = round2(
      vo.netAmount ?? (Number(vo.subtotal) || 0) - (Number(vo.commission) || 0)
    );

    const isAlreadySettled =
      vo.settlementStatus === "settled" ||
      vo.settlementStatus === "reversed" ||
      vo.settlementStatus === "reconciliation_required" ||
      vo.payoutStatus === "refunded";

    // PF-09 Check 1: Always inspect VendorTransfer during BOTH dry-run and execute
    const existingTransfer = await VendorTransfer.findOne({
      vendor_order_id: vo._id,
      status: { $in: ["initiated", "processed", "pending"] },
    });

    if (existingTransfer) {
      report.transferredViaRouteOrders.push({
        vendorOrderId: String(vo._id),
        orderId: String(vo.order),
        vendorId: String(vo.vendor),
        netAmount,
        transferStatus: existingTransfer.status,
        razorpayTransferId: existingTransfer.razorpay_transfer_id || null,
        settlementStatus: vo.settlementStatus,
      });
      report.summary.transferredViaRouteCount++;
      report.summary.transferredViaRouteNetAmount = round2(
        report.summary.transferredViaRouteNetAmount + netAmount
      );

      if (execute && vo.settlementStatus !== "settled") {
        await runInTransaction(async (session) => {
          await VendorOrder.updateOne(
            { _id: vo._id },
            {
              $set: {
                fulfillmentStatus: "delivered",
                settlementStatus: "settled",
                settledAt: existingTransfer.processed_at || vo.deliveredAt || new Date(),
                settlementIdempotencyKey: `deliver:${String(vo._id)}`,
              },
            },
            session ? { session } : {}
          );
        });
      }
      continue;
    }

    const vendor = await Vendor.findById(vo.vendor);
    const hasEarningTxn = Boolean(
      vendor?.wallet?.transactions?.some(
        (t) =>
          t.type === "order_earning" &&
          (String(t.orderId) === String(vo._id) ||
            (t.vendorOrderId && String(t.vendorOrderId) === String(vo._id)))
      )
    );

    if (hasEarningTxn && vo.settlementStatus !== "settled" && !isAlreadySettled) {
      // Subcase 1B: Wallet already has the earning transaction (legacy manual delivery),
      // synchronize settlementStatus metadata atomically without crediting wallet again.
      report.statusDriftOrders.push({
        vendorOrderId: String(vo._id),
        vendorId: String(vo.vendor),
        netAmount,
        payoutStatus: vo.payoutStatus,
      });
      report.summary.statusDriftCount++;

      if (execute) {
        await runInTransaction(async (session) => {
          await VendorOrder.updateOne(
            { _id: vo._id },
            {
              $set: {
                fulfillmentStatus: "delivered",
                settlementStatus: "settled",
                settledAt: vo.settledAt || vo.payoutDate || vo.deliveredAt || new Date(),
                settlementIdempotencyKey:
                  vo.settlementIdempotencyKey || `deliver:${String(vo._id)}`,
              },
            },
            session ? { session } : {}
          );
        });
      }
      continue;
    }

    if (isAlreadySettled || hasEarningTxn) {
      continue;
    }

    const parentOrder = vo.order ? await Order.findById(vo.order) : null;
    const eligibility = evaluateSettlementEligibility(vo, parentOrder, {
      asOfDate,
    });

    // PF-09 Check 2: Delivered COD orders awaiting remittance verification
    if (!eligibility.eligible && eligibility.code === "AWAITING_COD_REMITTANCE") {
      report.awaitingCodRemittanceOrders.push({
        vendorOrderId: String(vo._id),
        orderId: String(vo.order),
        vendorId: String(vo.vendor),
        netAmount,
        codRemittanceStatus: vo.codRemittanceStatus || "pending",
        reason: eligibility.reason,
      });
      report.summary.awaitingCodRemittanceCount++;
      report.summary.awaitingCodRemittanceNetAmount = round2(
        report.summary.awaitingCodRemittanceNetAmount + netAmount
      );

      if (execute && vo.settlementStatus !== "awaiting_cod_remittance") {
        await settleVendorOrderDelivery(vo._id, {
          source: "reconciliation_backfill",
          asOfDate,
        });
      }
      continue;
    }

    if (!eligibility.eligible) {
      report.ineligibleDeliveredOrders.push({
        vendorOrderId: String(vo._id),
        vendorId: String(vo.vendor),
        netAmount,
        code: eligibility.code || "INELIGIBLE",
        reason: eligibility.reason,
      });
      report.summary.ineligibleCount++;
      continue;
    }

    // PF-09 Check 3: Delivered orders still inside the return-window hold period
    if (eligibility.holdRequired) {
      report.onHoldOrders.push({
        vendorOrderId: String(vo._id),
        orderId: String(vo.order),
        vendorId: String(vo.vendor),
        netAmount,
        holdUntil: eligibility.holdUntil,
        returnWindowDaysApplied: eligibility.returnWindowDaysApplied,
        returnWindowPolicySource: eligibility.returnWindowPolicySource,
      });
      report.summary.onHoldCount++;
      report.summary.onHoldNetAmount = round2(
        report.summary.onHoldNetAmount + netAmount
      );

      if (execute && vo.settlementStatus !== "eligible_on_hold") {
        await settleVendorOrderDelivery(vo._id, {
          source: "reconciliation_backfill",
          asOfDate,
        });
      }
      continue;
    }

    // Subcase 1A: True Stranded Delivered Order (eligible now, hold elapsed, never credited)
    report.strandedDeliveredOrders.push({
      vendorOrderId: String(vo._id),
      orderId: String(vo.order),
      vendorId: String(vo.vendor),
      subtotal: round2(vo.subtotal),
      commission: round2(vo.commission),
      netAmount,
      deliveredAt: vo.deliveredAt,
    });
    report.summary.strandedCount++;
    report.summary.strandedTotalNetAmount = round2(
      report.summary.strandedTotalNetAmount + netAmount
    );

    if (execute) {
      const res = await settleVendorOrderDelivery(vo._id, {
        source: "reconciliation_backfill",
        asOfDate,
      });
      if (res.settled) {
        report.summary.settledCount++;
      }
    }
  }

  // 2. Inspect Vendor Wallets for bucket drift and conservation invariant violations
  const vendors = await Vendor.find({});
  for (const vendor of vendors) {
    const breakdown = await computeVendorWalletBreakdown(vendor._id);

    const storedPending = round2(vendor.wallet?.pendingBalance || 0);
    const storedHold = round2(vendor.wallet?.holdBalance || 0);
    const storedCodHold = round2(vendor.wallet?.awaitingCodRemittanceBalance || 0);
    const storedReserved = round2(vendor.wallet?.reservedBalance || 0);
    const storedTotalPayouts = round2(vendor.wallet?.totalPayouts || 0);

    const hasMetadataDrift =
      Math.abs(storedPending - breakdown.pendingBalance) > 0.01 ||
      Math.abs(storedHold - breakdown.holdBalance) > 0.01 ||
      Math.abs(storedCodHold - breakdown.awaitingCodRemittanceBalance) > 0.01 ||
      Math.abs(storedReserved - breakdown.computedReservedBalance) > 0.01 ||
      Math.abs(storedTotalPayouts - breakdown.computedTotalDisbursed) > 0.01;

    if (!breakdown.conservationValid) {
      report.invariantViolations.push({
        vendorId: String(vendor._id),
        businessName: vendor.businessName,
        availableBalance: breakdown.availableBalance,
        reservedBalance: breakdown.computedReservedBalance,
        totalDisbursed: breakdown.computedTotalDisbursed,
        netSettledOrderEarnings: breakdown.netSettledOrderEarnings,
        reconciliationDebt: breakdown.reconciliationDebt,
        invariantLeft: breakdown.invariantLeft,
        invariantRight: breakdown.invariantRight,
        invariantDelta: breakdown.invariantDelta,
      });
      report.summary.invariantViolationCount++;
    }

    if (hasMetadataDrift) {
      report.vendorWalletAdjustments.push({
        vendorId: String(vendor._id),
        businessName: vendor.businessName,
        storedPendingBalance: storedPending,
        computedPendingBalance: breakdown.pendingBalance,
        storedHoldBalance: storedHold,
        computedHoldBalance: breakdown.holdBalance,
        storedAwaitingCodRemittanceBalance: storedCodHold,
        computedAwaitingCodRemittanceBalance:
          breakdown.awaitingCodRemittanceBalance,
        storedReservedBalance: storedReserved,
        computedReservedBalance: breakdown.computedReservedBalance,
        storedTotalPayouts,
        computedTotalPayouts: breakdown.computedTotalDisbursed,
        conservationValid: breakdown.conservationValid,
        invariantDelta: breakdown.invariantDelta,
      });

      if (execute && vendor.wallet) {
        await runInTransaction(async (session) => {
          await Vendor.updateOne(
            { _id: vendor._id },
            {
              $set: {
                "wallet.pendingBalance": breakdown.pendingBalance,
                "wallet.holdBalance": breakdown.holdBalance,
                "wallet.awaitingCodRemittanceBalance":
                  breakdown.awaitingCodRemittanceBalance,
                "wallet.reservedBalance": breakdown.computedReservedBalance,
                "wallet.totalPayouts": breakdown.computedTotalDisbursed,
              },
            },
            session ? { session } : {}
          );
        });
      }
    }
  }

  return report;
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const execute = args.includes("--execute");
    const confirmBackup = args.includes("--confirm-backup");

    await connectDB();
    const report = await runReconciliation({ execute, confirmBackup });

    const logsDir = path.join(__dirname, "../logs");
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    const outPath = path.join(
      logsDir,
      `reconciliation_report_${Date.now()}.json`
    );
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`Reconciliation (${report.mode}) complete. Summary:`, report.summary);
    console.log(`Report written to: ${outPath}`);
    process.exit(0);
  })().catch((err) => {
    console.error("Reconciliation error:", err);
    process.exit(1);
  });
}

module.exports = { runReconciliation };

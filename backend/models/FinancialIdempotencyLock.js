const mongoose = require("mongoose");

/**
 * Top-level idempotency lock & audit ledger entry for all vendor financial mutations.
 * Solves PF-06: Because MongoDB multikey unique indexes on embedded arrays
 * (Vendor.wallet.transactions[]) only enforce uniqueness across distinct Vendor
 * documents—not duplicate elements within the same Vendor document—this top-level
 * collection provides a true database-level unique constraint on `idempotencyKey`.
 */
const financialIdempotencyLockSchema = new mongoose.Schema(
  {
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    operationType: {
      type: String,
      enum: [
        "settlement_credit",
        "settlement_reversal",
        "cod_remittance_verification",
        "payout_request_reservation",
        "payout_reservation_release",
        "payout_disbursement_completed",
        "online_payment_pending_credit",
      ],
      required: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      index: true,
    },
    vendorOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VendorOrder",
      index: true,
    },
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
    },
    amount: {
      type: Number,
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "FinancialIdempotencyLock",
  financialIdempotencyLockSchema
);


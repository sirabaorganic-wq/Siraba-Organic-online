const mongoose = require("mongoose");

/**
 * Invoice Model
 * Represents an immutable, persistent financial and tax document issued for orders or vendor orders.
 */
const invoiceSchema = mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    invoiceType: {
      type: String,
      enum: [
        "CUSTOMER_TAX_INVOICE",
        "VENDOR_SETTLEMENT_STATEMENT",
        "VENDOR_COMMISSION_INVOICE",
        "CREDIT_NOTE",
      ],
      required: true,
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: false,
      default: null,
    },
    vendorOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VendorOrder",
      default: null,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      default: null,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
      default: null,
    },
    status: {
      type: String,
      enum: ["draft", "issued", "paid", "cancelled", "refunded", "staging_preview"],
      default: "issued",
      index: true,
    },
    // Distinct financial reconciliation / payment status
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid", "overdue"],
      default: "unpaid",
      index: true,
    },
    // Monthly billing period (Asia/Kolkata)
    billingPeriod: {
      year: { type: Number, index: true },
      month: { type: Number, index: true },
      startDate: { type: Date },
      endDate: { type: Date },
      timezone: { type: String, default: "Asia/Kolkata" },
    },
    // Monthly vendor commission financial reconciliation tracking
    commissionPrincipalAmount: { type: Number, default: 0 },
    commissionPrincipalAdjusted: { type: Number, default: 0 },
    commissionPrincipalOutstanding: { type: Number, default: 0 },
    commissionGSTAmount: { type: Number, default: 0 },
    commissionGSTAdjusted: { type: Number, default: 0 },
    commissionGSTOutstanding: { type: Number, default: 0 },
    totalInvoiceAmount: { type: Number, default: 0 },
    totalAdjustedAmount: { type: Number, default: 0 },
    totalOutstandingAmount: { type: Number, default: 0 },

    commissionBreakdown: {
      eligibleCommissionBase: { type: Number, default: 0 },
      effectiveRate: { type: Number, default: 0 },
      rateSource: { type: String, enum: ["admin", "package", "mixed"], default: "admin" },
      sacCode: { type: String, default: "998311" },
      gstRate: { type: Number, default: 18 },
      isInterState: { type: Boolean, default: false },
      supplierState: { type: String },
      customerState: { type: String },
      cgstAmount: { type: Number, default: 0 },
      sgstAmount: { type: Number, default: 0 },
      igstAmount: { type: Number, default: 0 },
    },

    vendorOrders: [{ type: mongoose.Schema.Types.ObjectId, ref: "VendorOrder" }],

    orderAnnexure: [
      {
        vendorOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "VendorOrder" },
        orderNumber: { type: String },
        orderDate: { type: Date },
        deliveredDate: { type: Date },
        subtotal: { type: Number },
        commissionRate: { type: Number },
        commissionSource: { type: String },
        commissionAmount: { type: Number },
        gstRate: { type: Number },
        gstAmount: { type: Number },
        cgstAmount: { type: Number, default: 0 },
        sgstAmount: { type: Number, default: 0 },
        igstAmount: { type: Number, default: 0 },
        netAmount: { type: Number },
        commissionAlreadyDeducted: { type: Boolean, default: true },
      },
    ],

    adjustmentTransactions: [
      {
        transactionId: { type: String },
        walletTransactionId: { type: mongoose.Schema.Types.ObjectId },
        type: { type: String },
        amount: { type: Number, required: true },
        target: { type: String, enum: ["commission_principal", "gst", "total"], default: "gst" },
        method: { type: String },
        reference: { type: String },
        date: { type: Date, default: Date.now },
        note: { type: String },
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      },
    ],
    issuedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    financialYear: {
      type: String,
      required: true,
      index: true,
    },
    sequenceNumber: {
      type: Number,
    },
    currency: {
      type: String,
      default: "INR",
    },

    // ── Seller Snapshot (Immutable at issuance) ───────────────────────────
    sellerSnapshot: {
      vendorId: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor" },
      legalName: { type: String, required: true },
      tradeName: { type: String },
      address: { type: String },
      city: { type: String },
      state: { type: String },
      stateCode: { type: String },
      postalCode: { type: String },
      country: { type: String, default: "India" },
      gstin: { type: String },
      pan: { type: String },
      email: { type: String },
      phone: { type: String },
      isMarketplaceFacilitator: { type: Boolean, default: false },
      facilitatorName: { type: String, default: "Siraba Organic" },
    },

    // ── Operator Snapshot (Immutable Marketplace Operator snapshot) ────────
    operatorSnapshot: {
      legalName: { type: String, default: "Siraba Organic Private Limited" },
      tradeName: { type: String, default: "Siraba Organic" },
      address: { type: String },
      city: { type: String },
      state: { type: String },
      stateCode: { type: String },
      postalCode: { type: String },
      country: { type: String, default: "India" },
      fullAddress: { type: String },
      gstin: { type: String },
      pan: { type: String },
      cin: { type: String },
      email: { type: String },
      phone: { type: String },
      isMarketplaceFacilitator: { type: Boolean, default: true },
      facilitatorName: { type: String, default: "Siraba Organic" },
      snapshotAt: { type: Date },
    },

    // ── Buyer Snapshot (Immutable at issuance) ────────────────────────────
    buyerSnapshot: {
      name: { type: String, required: true },
      email: { type: String },
      phone: { type: String },
      gstin: { type: String },
      gstClaimed: { type: Boolean, default: false },
      billingAddress: {
        name: { type: String },
        address: { type: String },
        city: { type: String },
        state: { type: String },
        stateCode: { type: String },
        postalCode: { type: String },
        country: { type: String, default: "India" },
        phone: { type: String },
      },
      shippingAddress: {
        name: { type: String },
        address: { type: String },
        city: { type: String },
        state: { type: String },
        stateCode: { type: String },
        postalCode: { type: String },
        country: { type: String, default: "India" },
        phone: { type: String },
      },
    },

    // ── Line Items Snapshot (Immutable at issuance) ───────────────────────
    itemsSnapshot: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: { type: String, required: true },
        sku: { type: String },
        hsnCode: { type: String },
        hsn: { type: String },
        quantity: { type: Number, required: true },
        unitPrice: { type: Number, required: true },
        lineTotal: { type: Number, required: true },
        taxRate: { type: Number, default: 0 },
        taxAmount: { type: Number, default: 0 },
        discountAmount: { type: Number, default: 0 },
        taxableAmount: { type: Number },
        cgstAmount: { type: Number, default: 0 },
        sgstAmount: { type: Number, default: 0 },
        igstAmount: { type: Number, default: 0 },
      },
    ],

    // ── Pricing & Discount Snapshots ──────────────────────────────────────
    pricingSnapshot: {
      itemsSubtotal: { type: Number, required: true },
      grossAmount: { type: Number, required: true },
    },

    discountSnapshot: {
      couponCode: { type: String },
      discountAmount: { type: Number, default: 0 },
      discountedSubtotal: { type: Number, required: true },
    },

    // ── Tax Snapshot ──────────────────────────────────────────────────────
    taxSnapshot: {
      gstEnabled: { type: Boolean, default: true },
      gstPercentage: { type: Number, default: 18 },
      taxPrice: { type: Number, default: 0 },
      isInterState: { type: Boolean, default: false },
      supplierState: { type: String },
      customerState: { type: String },
      cgstAmount: { type: Number, default: 0 },
      sgstAmount: { type: Number, default: 0 },
      igstAmount: { type: Number, default: 0 },
      pricingModel: { type: String, enum: ["GST_INCLUSIVE", "GST_EXCLUSIVE", "GST_EXTRA_OVER_COMMISSION"], default: "GST_INCLUSIVE" },
    },

    // ── Credit Note / Refund Reference ───────────────────────────────────
    originalInvoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
    },
    creditNoteDetails: {
      reason: { type: String },
      refundAmount: { type: Number },
      refundReference: { type: String },
      itemsRefunded: [
        {
          product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
          name: { type: String },
          quantity: { type: Number },
          amount: { type: Number },
        },
      ],
    },

    // ── Shipping Snapshot ─────────────────────────────────────────────────
    shippingSnapshot: {
      shippingPrice: { type: Number, default: 0 },
      isFreeShipping: { type: Boolean, default: false },
      carrier: { type: String },
      trackingNumber: { type: String },
    },

    // ── Totals & Financial Reconciliation Snapshot ────────────────────────
    totalsSnapshot: {
      subtotal: { type: Number, required: true },
      discountAmount: { type: Number, default: 0 },
      taxableSubtotal: { type: Number, required: true },
      taxPrice: { type: Number, default: 0 },
      cgstAmount: { type: Number, default: 0 },
      sgstAmount: { type: Number, default: 0 },
      igstAmount: { type: Number, default: 0 },
      shippingPrice: { type: Number, default: 0 },
      grandTotal: { type: Number, required: true },
      commissionAmount: { type: Number, default: 0 },
      commissionRate: { type: Number, default: 0 },
      netPayoutAmount: { type: Number, default: 0 },
    },

    // ── PDF Metadata ──────────────────────────────────────────────────────
    pdfStatus: {
      type: String,
      enum: ["not_generated", "generated", "failed"],
      default: "generated",
    },
    pdfStorageReference: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

// ── Compound Indexes for Idempotency & Lookups ───────────────────────────
// Guarantees only one order-level invoice of a given type exists per Order or VendorOrder
invoiceSchema.index(
  { invoiceType: 1, order: 1, vendorOrder: 1 },
  {
    unique: true,
    partialFilterExpression: {
      invoiceType: { $nin: ["CREDIT_NOTE", "VENDOR_COMMISSION_INVOICE"] },
      order: { $exists: true, $ne: null },
    },
  }
);

// Guarantees exactly one monthly commission invoice per eligible vendor per billing period
invoiceSchema.index(
  { invoiceType: 1, vendor: 1, "billingPeriod.year": 1, "billingPeriod.month": 1 },
  {
    unique: true,
    partialFilterExpression: {
      invoiceType: "VENDOR_COMMISSION_INVOICE",
      "billingPeriod.year": { $exists: true },
    },
  }
);

// Rapid lookups by customer, vendor, billing period
invoiceSchema.index({ customer: 1, createdAt: -1 });
invoiceSchema.index({ vendor: 1, createdAt: -1 });
invoiceSchema.index({ vendor: 1, "billingPeriod.year": -1, "billingPeriod.month": -1 });
invoiceSchema.index({ order: 1 });
invoiceSchema.index({ vendorOrder: 1 });
invoiceSchema.index({ invoiceType: 1, paymentStatus: 1 });

module.exports = mongoose.model("Invoice", invoiceSchema);

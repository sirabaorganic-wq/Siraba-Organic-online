const mongoose = require("mongoose");

// Vendor Order Schema - Orders assigned to specific vendors
const vendorOrderSchema = mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
    },

    // Items from this vendor in the order
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: { type: String, required: true },
        quantity: { type: Number, required: true },
        price: { type: Number, required: true },
        image: { type: String },
        sku: { type: String },
        hsnCode: { type: String },
        hsn: { type: String },
        taxRate: { type: Number, default: 18 },
        taxAmount: { type: Number, default: 0 },
        taxableAmount: { type: Number },
        discountAmount: { type: Number, default: 0 },
        cgstAmount: { type: Number, default: 0 },
        sgstAmount: { type: Number, default: 0 },
        igstAmount: { type: Number, default: 0 },
      },
    ],

    // Vendor-specific order details & coupon/discount allocation (PF-10)
    grossSubtotal: { type: Number },
    discountShare: { type: Number, default: 0 },
    discountFundedBy: {
      type: String,
      enum: ["vendor", "platform", "none"],
      default: "vendor",
    },
    platformDiscountSubsidy: { type: Number, default: 0 },
    subtotal: { type: Number, required: true }, // Attributable vendor subtotal (net of vendor-funded discount)
    tax: { type: Number, default: 0 },
    commission: { type: Number, default: 0 },
    commissionRateAtOrder: { type: Number },
    commissionSourceAtOrder: {
      type: String,
      enum: ["admin", "package"],
      default: "admin",
    },
    planAtOrder: { type: String },
    commissionSnapshot: {
      rate: { type: Number },
      source: { type: String, enum: ["admin", "package"], default: "admin" },
      plan: { type: String },
      baseAmount: { type: Number },
      commissionAmount: { type: Number },
      sacCode: { type: String, default: "998311" },
      gstRate: { type: Number, default: 18 },
      appliedAt: { type: Date, default: Date.now },
    },
    netAmount: { type: Number, required: true }, // subtotal - commission

    // Tax breakdown snapshot
    taxBreakdown: {
      isInterState: { type: Boolean, default: false },
      supplierState: { type: String },
      customerState: { type: String },
      cgst: { type: Number, default: 0 },
      sgst: { type: Number, default: 0 },
      igst: { type: Number, default: 0 },
      totalTax: { type: Number, default: 0 },
      pricingModel: { type: String, enum: ["GST_INCLUSIVE", "GST_EXCLUSIVE"], default: "GST_INCLUSIVE" },
    },
    pricingModel: { type: String, enum: ["GST_INCLUSIVE", "GST_EXCLUSIVE"], default: "GST_INCLUSIVE" },

    // Shipping Economics Snapshot
    shippingThresholdAtOrder: { type: Number, default: 999 },
    isFreeShippingEligible: { type: Boolean, default: false },
    customerShippingCharge: { type: Number, default: 0 },
    estimatedShippingCost: { type: Number, default: 0 },
    shippingSubsidy: { type: Number, default: 0 },
    estimatedGatewayFee: { type: Number, default: 0 },
    expectedNetContribution: { type: Number, default: 0 },

    // Status tracking (Fulfillment & Shipment lifecycle)
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "processing",
        "pickup_scheduled",
        "pickup_pending",
        "pickup_failed",
        "partially_shipped",
        "shipped",
        "in_transit",
        "out_for_delivery",
        "delivery_failed",
        "delivered",
        "cancelled",
        "returned",
        "rto",
        "partially_failed",
        "shipment_failed",
        "shipment_blocked_pickup_unverified"
      ],
      default: "pending",
    },

    // Explicit Fulfillment Status (independent from settlementStatus and payoutStatus)
    fulfillmentStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "processing",
        "pickup_scheduled",
        "pickup_pending",
        "pickup_failed",
        "partially_shipped",
        "shipped",
        "in_transit",
        "out_for_delivery",
        "delivery_failed",
        "delivered",
        "cancelled",
        "returned",
        "rto",
        "partially_failed",
        "shipment_failed",
        "shipment_blocked_pickup_unverified"
      ],
      default: "pending",
    },

    // Detailed error tracking
    shipmentError: {
      code: { type: String },
      message: { type: String },
      timestamp: { type: Date }
    },

    // Shipping info
    trackingNumber: { type: String },
    shippingCarrier: { type: String },
    pickupScheduledAt: { type: Date },
    pickupTokenNumber: { type: String },
    pickedUpAt: { type: Date },
    shippedAt: { type: Date },
    deliveredAt: { type: Date },
    estimatedDeliveryDate: { type: Date },
    shiprocketOrderId: { type: String },
    shipmentId: { type: String },
    awbCode: { type: String },
    courierId: { type: String },
    courierName: { type: String },
    shiprocketStatus: { type: String },
    shippingRoutingCode: { type: String },
    labelUrl: { type: String },

    // Customer-Controlled Courier Selection & Quote Audit Fields
    selectedCourierCompanyId: { type: Number, index: true },
    selectedCourierName: { type: String },
    selectedCourierServiceMode: { type: String, enum: ["Surface", "Air", "Express", "Standard", "Other"], default: "Surface" },
    quotedShippingCharge: { type: Number, default: 0 },
    actualShippingCharge: { type: Number },
    courierQuoteReference: { type: String },
    courierQuoteExpiresAt: { type: Date },
    courierAssignmentStatus: {
      type: String,
      enum: ["pending", "assigned", "failed", "retrying", "manual_intervention_required"],
      default: "pending",
      index: true,
    },
    courierAssignmentFailureReason: { type: String },

    // Persisted tracking scan event history from Shiprocket
    trackingEvents: [
      {
        status: { type: String },
        rawStatus: { type: String },
        activity: { type: String },
        location: { type: String },
        timestamp: { type: Date },
        eventId: { type: String },
      },
    ],

    // Customer info (copied for vendor reference)
    shippingAddress: {
      name: { type: String },
      address: { type: String },
      city: { type: String },
      state: { type: String },
      postalCode: { type: String },
      country: { type: String },
      phone: { type: String },
    },

    // Notes
    vendorNotes: { type: String },
    customerNotes: { type: String },

    // Internal Vendor Wallet Settlement Lifecycle (independent of bank payoutStatus)
    settlementStatus: {
      type: String,
      enum: [
        "unsettled",
        "awaiting_payment",
        "pending",
        "awaiting_cod_remittance",
        "eligible_on_hold",
        "eligible",
        "settled",
        "reversed",
        "ineligible",
        "reconciliation_required",
      ],
      default: "pending",
      index: true,
    },
    settledAt: { type: Date },
    reversedAt: { type: Date },
    settlementSource: {
      type: String,
      enum: [
        "shiprocket_webhook",
        "admin_delivery_override",
        "cod_remittance_verified",
        "return_hold_matured",
        "vendor_manual",
        "admin_manual",
        "reconciliation_backfill",
        "razorpay_route",
      ],
    },
    settlementIdempotencyKey: { type: String },

    // Return-Window Hold Tracking (PF-03)
    holdUntil: { type: Date, index: true },
    returnWindowDaysApplied: { type: Number },
    returnWindowPolicySource: { type: String },

    // COD Remittance Verification (PF-02)
    codRemittanceStatus: {
      type: String,
      enum: ["not_applicable", "awaiting_remittance", "remitted", "disputed", "failed"],
      default: "not_applicable",
      index: true,
    },
    codRemittanceReference: { type: String },
    codRemittedAmount: { type: Number },
    codRemittedAt: { type: Date },
    codRemittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    codRemittanceSource: { type: String },

    // Post-Disbursement Reversal / Reconciliation Tracking (PF-03)
    reconciliationRequired: { type: Boolean, default: false },
    reconciliationReason: { type: String },

    // Administrative Delivery Override Audit Trail
    deliveryOverrides: [
      {
        adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        adminEmail: { type: String },
        timestamp: { type: Date, default: Date.now },
        previousFulfillmentStatus: { type: String },
        newFulfillmentStatus: { type: String },
        previousSettlementStatus: { type: String },
        reason: { type: String, required: true },
        reference: { type: String },
        source: { type: String, default: "admin_delivery_override" },
        ipAddress: { type: String },
      },
    ],

    // Payout (Vendor withdrawal & bank disbursement lifecycle)
    payoutStatus: {
      type: String,
      enum: [
        "unrequested",
        "pending",
        "requested",
        "under_review",
        "approved",
        "processing",
        "completed",
        "paid",
        "rejected",
        "failed",
        "refunded",
      ],
      default: "pending",
    },
    payoutDate: { type: Date },
    payoutReference: { type: String },

    // Return tracking
    returnStatus: {
      type: String,
      enum: [
        "None",
        "Requested",
        "Approved",
        "Rejected",
        "Returned",
        "Refunded",
        "Pending",
        "Processing",
        "Completed",
      ],
      default: "None",
    },
    returnReason: { type: String },
    returnRequestedAt: { type: Date },
  },
  {
    timestamps: true,
  },
);

// ==================== INDEXES ====================
// Indexes aligned with ACTUAL query patterns

// 1. CRITICAL: Vendor orders list (vendorRoutes.js line 667)
// Query: { vendor: ObjectId, status? }
// Sort: createdAt: -1
vendorOrderSchema.index({ vendor: 1, status: 1, createdAt: -1 });

// 2. Vendor single order (vendorRoutes.js line 692)
// Query: { _id: ObjectId, vendor: ObjectId }
vendorOrderSchema.index({ vendor: 1, _id: 1 });

// 3. Order reference lookup (paymentRoutes.js line 64)
// Query: { order: ObjectId }
vendorOrderSchema.index({ order: 1 });

// 4. Vendor returns (vendorRoutes.js line 1209)
// Query: { vendor: ObjectId, returnStatus }
// Sort: createdAt: -1
vendorOrderSchema.index({ vendor: 1, returnStatus: 1, createdAt: -1 });

// 5. Payout queries (vendorRoutes.js line 1557)
// Query: { vendor: ObjectId, payoutStatus: 'pending' }
vendorOrderSchema.index({ vendor: 1, payoutStatus: 1 });

// 6. Admin vendor orders (adminRoutes.js line 658)
// Query: { vendor?, status? }
// Sort: createdAt: -1
vendorOrderSchema.index({ status: 1, createdAt: -1 });

// 7. Shipping tracking
vendorOrderSchema.index({ trackingNumber: 1 }, { sparse: true });
vendorOrderSchema.index({ shiprocketOrderId: 1 }, { sparse: true });

// 8. Date-based queries
vendorOrderSchema.index({ createdAt: -1 });
vendorOrderSchema.index({ deliveredAt: 1 }, { sparse: true });
vendorOrderSchema.index({ settlementIdempotencyKey: 1 }, { unique: true, sparse: true });
vendorOrderSchema.index({ vendor: 1, settlementStatus: 1, status: 1 });
vendorOrderSchema.index({ vendor: 1, fulfillmentStatus: 1, deliveredAt: -1 });
vendorOrderSchema.index({ vendor: 1, settlementStatus: 1, deliveredAt: -1 });

// Keep status and fulfillmentStatus synchronized on save
vendorOrderSchema.pre("save", function () {
  if (this.isModified("status") && !this.isModified("fulfillmentStatus")) {
    this.fulfillmentStatus = this.status;
  } else if (this.isModified("fulfillmentStatus") && !this.isModified("status")) {
    this.status = this.fulfillmentStatus;
  } else if (!this.fulfillmentStatus && this.status) {
    this.fulfillmentStatus = this.status;
  }
});

module.exports = mongoose.model("VendorOrder", vendorOrderSchema);

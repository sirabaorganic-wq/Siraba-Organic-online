const mongoose = require("mongoose");

const orderSchema = mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orderItems: [
      {
        name: { type: String, required: true },
        quantity: { type: Number, required: true },
        image: { type: String, required: true },
        price: { type: Number, required: true },
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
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
    shippingAddress: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
      address: { type: String, trim: true },
      addressLine2: { type: String, trim: true },
      landmark: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      postalCode: { type: String, trim: true },
      country: { type: String, default: "India", trim: true },
      addressType: { type: String },
      addressId: { type: mongoose.Schema.Types.ObjectId },
    },
    paymentMethod: { type: String, default: "COD" }, // COD, Online
    itemsPrice: { type: Number, required: true, default: 0.0 },
    taxPrice: { type: Number, required: true, default: 0.0 },
    shippingPrice: { type: Number, required: true, default: 0.0 },
    totalPrice: { type: Number, required: true, default: 0.0 },
    isPaid: { type: Boolean, required: true, default: false },
    paidAt: { type: Date },
    isDelivered: { type: Boolean, required: true, default: false },
    deliveredAt: { type: Date },
    status: { type: String, default: "Pending" }, // Pending, Approved, Shipped, Delivered

    // ── Detailed Tax Breakdown Snapshot ───────────────────────────────────
    taxBreakdown: {
      isInterState: { type: Boolean, default: false },
      supplierState: { type: String, default: "Jammu and Kashmir" },
      customerState: { type: String },
      cgst: { type: Number, default: 0 },
      sgst: { type: Number, default: 0 },
      igst: { type: Number, default: 0 },
      totalTax: { type: Number, default: 0 },
      pricingModel: { type: String, enum: ["GST_INCLUSIVE", "GST_EXCLUSIVE"], default: "GST_INCLUSIVE" },
    },
    pricingModel: { type: String, enum: ["GST_INCLUSIVE", "GST_EXCLUSIVE"], default: "GST_INCLUSIVE" },

    // ── Razorpay Payment State Machine ─────────────────────────────────────
    // Tracks the payment lifecycle independently of order fulfillment status.
    // 'not_applicable' = COD orders (no online payment required)
    paymentStatus: {
      type: String,
      enum: [
        'not_applicable',   // COD orders
        'created',          // Razorpay order created, awaiting payment
        'authorized',       // Payment authorized but not captured
        'captured',         // Payment captured & confirmed ✓
        'failed',           // Payment failed ✗
        'refunded',         // Fully refunded
        'partially_refunded', // Partially refunded
      ],
      default: 'not_applicable',
      index: true,
    },
    // Cross-reference to Razorpay order (used for quick lookup from webhook)
    razorpay_order_id: {
      type: String,
      sparse: true,
    },
    // Payment result details stored for audit trail
    paymentResult: {
      id: { type: String },          // razorpay_payment_id
      status: { type: String },
      update_time: { type: String },
      email_address: { type: String },
    },
    // Auto-expire unpaid online orders after 30 minutes
    expiresAt: {
      type: Date,
    },
    couponCode: { type: String },
    discountAmount: { type: Number, default: 0.0 },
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
    isRefunded: { type: Boolean, default: false },
    refundAmount: { type: Number, default: 0 },
    refundDate: { type: Date },
    gstClaimed: { type: Boolean, default: false },
    buyerGstNumber: { type: String },
    sellerGstNumber: { type: String },
  },
  {
    timestamps: true,
  },
);

// ==================== INDEXES ====================
// Indexes aligned with ACTUAL query patterns

// 1. CRITICAL: User order history (orderRoutes.js line 220)
// Query: { user: ObjectId }
// Sort: createdAt: -1 (implicit)
orderSchema.index({ user: 1, createdAt: -1 });

// 2. Admin all orders (orderRoutes.js line 228)
// Query: {} with populate
// Sort: createdAt: -1 (implicit)
orderSchema.index({ createdAt: -1 });

// 3. Order status filtering
// Query: { status: 'Pending'|'Shipped'|etc }
orderSchema.index({ status: 1, createdAt: -1 });

// 4. User + status combined
orderSchema.index({ user: 1, status: 1 });

// 5. Return/refund management
orderSchema.index({ returnStatus: 1 });
orderSchema.index({ user: 1, returnStatus: 1 });

// 6. Payment status
orderSchema.index({ isPaid: 1 });

// 7. Delivery status
orderSchema.index({ isDelivered: 1 });

// 8. Refund status
orderSchema.index({ isRefunded: 1 });

// 9. Payment state machine queries
orderSchema.index({ paymentStatus: 1, createdAt: -1 });

// 10. Razorpay order ID cross-lookup (for webhooks)
orderSchema.index({ razorpay_order_id: 1 }, { sparse: true });

// 11. Expiry queries: find unpaid online orders to expire
orderSchema.index({ expiresAt: 1, paymentStatus: 1 }, { sparse: true });

module.exports = mongoose.model("Order", orderSchema);

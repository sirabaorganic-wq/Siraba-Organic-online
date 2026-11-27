const mongoose = require("mongoose");

// Compliance Document Schema
const complianceDocSchema = mongoose.Schema({
  name: { type: String, required: true },
  type: {
    type: String,
    enum: [
      "business_license",
      "gst_certificate",
      "fssai_license",
      "organic_certification",
      "pan_card",
      "bank_details",
      "cancelled_cheque",
      "other",
      "business_legal_identity",
      "organic_certificate",
      "product_specification",
      "product_label_packaging",
      "representative_product_image",
      "laboratory_report_coa",
      "npop_certificate",
      "nabl_certificate",
      "product_scope_certificate",
      "usda_organic_certificate",
      "other_organic_certificate",
      "eu_organic_certificate",
      "jas_organic_certificate",
      "india_organic_certificate",
      "fair_trade_certificate",
      "rainforest_alliance_certificate",
      "other_international_organic",
      "product_list",
      "product_labels",
      "packaging_information",
      "batch_identification",
      "product_images",
      "certificate_of_analysis",
      "product_specification_sheets",
      "shelf_life_documentation",
      "ingredient_declaration",
      "pesticide_residue_report",
      "heavy_metal_report",
      "microbiological_report",
      "product_quality_report",
      "farm_to_fork_records",
      "source_farm_documentation",
      "procurement_records",
      "supply_chain_documentation",
      "batch_traceability_system",
      "organic_compliance_records",
      "food_grade_packaging",
      "fssai_compliant_labeling",
      "certification_claims_display",
      "batch_number_documentation",
      "manufacturing_details",
      "best_before_expiry",
    ],
    required: true,
  },
  fileUrl: { type: String, required: true },
  status: {
    type: String,
    enum: ["pending", "approved", "rejected", "expired"],
    default: "pending",
  },
  expiryDate: { type: Date },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: { type: Date },
  rejectionReason: { type: String },
  uploadedAt: { type: Date, default: Date.now },
});

// Payout Audit Trail Entry Schema
const payoutAuditEntrySchema = mongoose.Schema(
  {
    action: { type: String, required: true },
    fromStatus: { type: String },
    toStatus: { type: String, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String, default: "admin" },
    note: { type: String },
    payoutReference: { type: String },
    paymentMethod: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Wallet Transaction Schema
const walletTransactionSchema = mongoose.Schema({
  type: {
    type: String,
    enum: [
      "credit",
      "debit",
      "commission",
      "payout",
      "payout_reservation_release",
      "refund",
      "adjustment",
      "order_earning",
      "refund_debit",
      "pending_cancelled",
      "admin_refund_debit",
      "admin_pending_cancelled",
      "reconciliation_debit",
      "commitment_shortfall",
      "subscription_fee",
      "subscription_revenue",
      "order_commission",
      "enterprise_commitment",
      "enterprise_commitment_adjustment",
      "vendor_earning",
      "vendor_payout",
      "PLATFORM_COMMISSION",
      "PLATFORM_COMMISSION_GST",
      "COMMISSION_REVERSAL",
      "COMMISSION_GST_REVERSAL",
      "MONTHLY_INVOICE_ADJUSTMENT",
      "platform_commission",
      "platform_commission_gst",
      "commission_reversal",
      "commission_gst_reversal",
      "monthly_invoice_adjustment",
    ],
    required: true,
  },
  amount: { type: Number, required: true },
  description: { type: String },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  vendorOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "VendorOrder" },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice" },
  invoiceNumber: { type: String },
  billingPeriod: { type: String },
  idempotencyKey: { type: String },
  payoutReference: { type: String },
  paymentMethod: { type: String },
  disbursementProof: { type: String },
  requestedAmount: { type: Number },
  availableBalanceAtRequest: { type: Number },
  reservedAmount: { type: Number, default: 0 },
  reservationReleased: { type: Boolean, default: false },
  reservationReleaseKey: { type: String },
  bankDetailsSnapshot: {
    accountHolderName: { type: String },
    accountNumberMasked: { type: String },
    accountNumber: { type: String },
    ifscCode: { type: String },
    bankName: { type: String },
    upiId: { type: String },
  },
  rejectionReason: { type: String },
  failureReason: { type: String },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: { type: Date },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  approvedAt: { type: Date },
  processingBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  processingAt: { type: Date },
  disbursedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  disbursedAt: { type: Date },
  rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  rejectedAt: { type: Date },
  failedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  failedAt: { type: Date },
  frozenAt: { type: Date },
  frozenReason: { type: String },
  processedAt: { type: Date },
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  auditTrail: [payoutAuditEntrySchema],
  status: {
    type: String,
    enum: [
      "requested",
      "under_review",
      "approved",
      "processing",
      "completed",
      "rejected",
      "failed",
      "frozen",
      "pending",
    ],
    default: "completed",
  },
  balanceAfter: { type: Number },
  createdAt: { type: Date, default: Date.now },
});

// Shop Settings Schema
const shopSettingsSchema = mongoose.Schema({
  shopName: { type: String },
  shopSlug: { type: String, unique: true, sparse: true },
  tagline: { type: String },
  shopDescription: { type: String },
  shopBanner: { type: String },
  shopLogo: { type: String },
  returnPolicy: { type: String },
  shippingPolicy: { type: String },
  minOrderValue: { type: Number, default: 0 },
  processingTime: { type: String, default: "2-3 business days" },
  socialLinks: {
    facebook: { type: String },
    instagram: { type: String },
    twitter: { type: String },
    youtube: { type: String },
    website: { type: String },
  },
  isPublished: { type: Boolean, default: false },
});

// Subscription Plan Schema
const subscriptionSchema = mongoose.Schema({
  plan: {
    type: String,
    enum: ["starter", "professional", "business", "enterprise"],
    default: "starter",
  },
  status: {
    type: String,
    enum: ["active", "cancelled", "expired", "pending_downgrade"],
    default: "active",
  },
  effectiveFrom: { type: Date, default: Date.now },
  currentPeriodStart: { type: Date },
  currentPeriodEnd: { type: Date },
  billingProvider: { type: String, default: "razorpay" },
  billingReference: { type: String },
  startDate: { type: Date },
  endDate: { type: Date },
  isActive: { type: Boolean, default: false },
  autoRenew: { type: Boolean, default: true },
  paymentHistory: [
    {
      amount: { type: Number },
      paymentDate: { type: Date },
      paymentMethod: { type: String },
      transactionId: { type: String },
      status: { type: String, enum: ["pending", "completed", "failed"] },
    },
  ],
  upcomingPlan: {
    type: String,
    enum: ["starter", "professional", "business", "enterprise"],
  },
  upcomingPlanDate: { type: Date },
});

// Vendor Product/Inventory Schema
const vendorProductSchema = mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    sku: { type: String, required: true },
    stockQuantity: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 10 },
    costPrice: { type: Number, required: true },
    sellingPrice: { type: Number, required: true },
    isActive: { type: Boolean, default: true },
    lastRestocked: { type: Date },
    batchNumber: { type: String },
    expiryDate: { type: Date },
  },
  { timestamps: true },
);

// Bank Details Schema
const bankDetailsSchema = mongoose.Schema({
  accountHolderName: { type: String },
  accountNumber: { type: String },
  bankName: { type: String },
  ifscCode: { type: String },
  branchName: { type: String },
  accountType: { type: String, enum: ["savings", "current"], default: "current" },
  upiId: { type: String },
});

// Pickup / Warehouse Address Schema
const pickupAddressSchema = mongoose.Schema({
  facilityName: { type: String },
  contactPerson: { type: String },
  phone: { type: String },
  addressLine1: { type: String },
  addressLine2: { type: String },
  city: { type: String },
  state: { type: String },
  pincode: { type: String },
  country: { type: String, default: "India" },
  shiprocketLocationName: { type: String },
});

// Vendor Schema
const vendorSchema = mongoose.Schema(
  {
    // Account Info
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },

    // Business Info
    businessName: { type: String, required: true },
    businessType: {
      type: String,
      enum: [
        "manufacturer",
        "distributor",
        "farmer",
        "processor",
        "wholesaler",
      ],
      required: true,
    },
    businessDescription: { type: String },
    logo: { type: String },

    // Contact Info
    contactPerson: { type: String, required: true },
    phone: { type: String, required: true },
    isEmailVerified: { type: Boolean, default: false },
    isPhoneVerified: { type: Boolean, default: false },
    alternatePhone: { type: String },
    website: { type: String },

    // Address
    address: {
      street: { type: String },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, default: "India" },
    },
    
    // Shiprocket Setup
    shiprocket_pickup_code: { type: String },
    shiprocketPickup: {
      status: {
        type: String,
        enum: ["unregistered", "pending", "pending_phone", "registered", "failed"],
        default: "unregistered"
      },
      locationName: { type: String },
      locationId: { type: String },
      registeredAt: { type: Date },
      lastVerifiedAt: { type: Date },
      lastError: { type: String },
      // Shiprocket's raw status field (2=active/primary, 1=pending phone verification)
      shiprocketStatus: { type: Number },
      // Shiprocket's phone_verified field (1=verified, 0=unverified)
      // When phoneVerified=0, Shiprocket marks orders from this pickup as "Unverified".
      // Action: vendor must complete phone OTP in the Shiprocket Seller Panel.
      phoneVerified: { type: Number },
    },

    // Razorpay Route — for automatic split payments
    // Vendors must be onboarded as Razorpay Route Linked Accounts.
    // Value format: "acc_XXXXXXXXXXXXXXXXXX"
    // Set this after vendor completes Route onboarding via Razorpay Dashboard.
    razorpay_linked_account_id: { type: String, sparse: true },

    // Legal Info
    gstNumber: { type: String },
    panNumber: { type: String },
    fssaiNumber: { type: String },
    isBusinessRegistered: { type: String, enum: ["yes", "no", "other"], default: "yes" },
    gstApplicable: { type: String, enum: ["yes", "no", "na"], default: "yes" },
    authorizedSignatoryName: { type: String },

    // Organic Certification Details (New Onboarding Prototype)
    organicCertification: {
      certificationRoute: { type: String }, // npop, pgs, usda, eu, other
      certificationBody: { type: String },
      certificateNumber: { type: String },
      certificateValidUntil: { type: Date },
      certificationsByRoute: {
        npop: {
          certificationBody: { type: String },
          certificateNumber: { type: String },
          certificateValidUntil: { type: Date },
        },
        usda: {
          certificationBody: { type: String },
          certificateNumber: { type: String },
          certificateValidUntil: { type: Date },
        },
        pgs: {
          certificationBody: { type: String },
          certificateNumber: { type: String },
          certificateValidUntil: { type: Date },
        },
        eu: {
          certificationBody: { type: String },
          certificateNumber: { type: String },
          certificateValidUntil: { type: Date },
        },
        other: {
          certificationBody: { type: String },
          certificateNumber: { type: String },
          certificateValidUntil: { type: Date },
        },
      },
    },

    // Representative Product (New Onboarding Prototype)
    representativeProduct: {
      productName: { type: String },
      productCategory: { type: String },
      certificationCoverage: { type: String }, // yes, no, unsure
    },

    // Traceability Declarations (New Onboarding Prototype)
    maintainsTraceabilityRecords: { type: String, enum: ["yes", "no"] },
    canProvideBatchSourceEvidence: { type: String, enum: ["yes", "no"] },
    onboardingSubmittedAt: { type: Date },

    // GST Claim Feature
    claim_gst: {
      type: Boolean,
      default: false,
      required: true
    },
    gst_claimed_at: {
      type: Date
    },

    // Compliance Documents
    complianceDocuments: [complianceDocSchema],

    // Inventory
    inventory: [vendorProductSchema],

    // Bank Details
    bankDetails: bankDetailsSchema,

    // Pickup / Warehouse Address for Shipping & Fulfillment
    pickupAddress: pickupAddressSchema,

    // Vendor Status
    status: {
      type: String,
      enum: ["pending", "under_review", "subadmin_approved", "subadmin_rejected", "approved", "suspended", "rejected"],
      default: "pending",
    },
    onboardingStep: { type: Number, default: 1 }, // Track onboarding progress (1-7)
    onboardingComplete: { type: Boolean, default: false },

    // Legal Agreements Execution Tracking (Additive Foundation)
    agreements: {
      marketplaceAgreement: {
        status: {
          type: String,
          enum: ["pending", "executed"],
          default: "pending",
        },
        currentAgreement: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "LegalAgreement",
        },
        executedVersion: { type: String },
        executedAt: { type: Date },
      },
      mutualNda: {
        isRequired: {
          type: Boolean,
          default: false,
        },
        status: {
          type: String,
          enum: ["not_applicable", "pending", "executed"],
          default: "not_applicable",
        },
        currentAgreement: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "LegalAgreement",
        },
        executedVersion: { type: String },
        executedAt: { type: Date },
      },
    },

    // Performance Metrics
    metrics: {
      totalOrders: { type: Number, default: 0 },
      completedOrders: { type: Number, default: 0 },
      cancelledOrders: { type: Number, default: 0 },
      totalRevenue: { type: Number, default: 0 },
      averageRating: { type: Number, default: 0 },
      totalReviews: { type: Number, default: 0 },
      onTimeDeliveryRate: { type: Number, default: 100 },
    },

    // Commission & Pricing
    commissionRate: { type: Number, default: 10 }, // Percentage commission
    commissionSource: {
      type: String,
      enum: ["admin", "package"],
      default: "admin",
    },
    commissionConfigSnapshot: {
      source: { type: String, enum: ["admin", "package"], default: "admin" },
      rate: { type: Number, default: 10 },
      plan: { type: String },
      updatedAt: { type: Date, default: Date.now },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    },
    pricingTier: {
      type: String,
      enum: ["standard", "premium", "enterprise"],
      default: "standard",
    },

    // Subscription Plan
    subscription: subscriptionSchema,

    // Wallet
    wallet: {
      balance: { type: Number, default: 0 }, // Available withdrawable balance
      reservedBalance: { type: Number, default: 0 }, // Reserved in active payout requests
      pendingBalance: { type: Number, default: 0 }, // Total unsettled earnings pipeline
      holdBalance: { type: Number, default: 0 }, // Earnings in return-window hold
      awaitingCodRemittanceBalance: { type: Number, default: 0 }, // COD earnings awaiting remittance
      reconciliationDebt: { type: Number, default: 0 }, // Post-disbursement reversal debt awaiting reconciliation
      payoutsFrozen: { type: Boolean, default: false },
      payoutsFrozenReason: { type: String },
      totalEarnings: { type: Number, default: 0 },
      totalCommissionPaid: { type: Number, default: 0 },
      totalPayouts: { type: Number, default: 0 }, // Total completed/disbursed payouts
      lastPayoutDate: { type: Date },
      transactions: [walletTransactionSchema],
    },

    // Shop Settings
    shopSettings: shopSettingsSchema,

    // Categories vendor can sell in
    allowedCategories: [{ type: String }],

    // Organic Certifications
    certifications: [{
      type: String,
      enum: ["USDA Organic", "EU Organic", "NPOP"],
    }],
    certificationsVerified: { type: Boolean, default: false },
    certificationsVerifiedAt: { type: Date },
    certificationsVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    // Admin Notes
    adminNotes: [
      {
        note: { type: String },
        addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        addedAt: { type: Date, default: Date.now },
      },
    ],

    // Approval Info
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    subadminApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    subadminApprovedAt: { type: Date },
    rejectionReason: { type: String },

    // Password Reset
    resetPasswordToken: { type: String },
    resetPasswordExpire: { type: Date },

    // Activity
    lastLogin: { type: Date },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
  },
);

// ==================== INDEXES ====================
// Indexes aligned with ACTUAL query patterns

// NOTE: email index created automatically by unique: true - no duplicate needed

// 1. Public vendor shop (vendorRoutes.js line 2043)
// Query: { "shopSettings.shopSlug": slug, status: "approved", "shopSettings.isPublished": true }
vendorSchema.index(
  {
    "shopSettings.shopSlug": 1,
    status: 1,
    "shopSettings.isPublished": 1,
  },
  { sparse: true },
);

// 2. Admin vendor list (adminRoutes.js line 17)
// Query: { status?, search in businessName/email/contactPerson }
// Sort: createdAt: -1
vendorSchema.index({ status: 1, createdAt: -1 });

// 3. Text search for admin vendor search
vendorSchema.index({
  businessName: "text",
  email: "text",
  contactPerson: "text",
});

// 4. Reset password token
vendorSchema.index({ resetPasswordToken: 1 }, { sparse: true });

// 5. Active vendors
vendorSchema.index({ isActive: 1 });

// 6. Onboarding tracking
vendorSchema.index({ onboardingComplete: 1 });

// 7. Subscription queries
vendorSchema.index({ "subscription.isActive": 1 });

// 8. Wallet transaction idempotency, vendorOrder lookup & payout lookup
vendorSchema.index({ "wallet.transactions.idempotencyKey": 1 }, { sparse: true });
vendorSchema.index({ "wallet.transactions.vendorOrderId": 1 }, { sparse: true });
vendorSchema.index({ "wallet.transactions.type": 1, "wallet.transactions.status": 1 });

module.exports = mongoose.model("Vendor", vendorSchema);

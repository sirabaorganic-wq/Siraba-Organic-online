const mongoose = require("mongoose");
const Invoice = require("../models/Invoice");
const VendorOrder = require("../models/VendorOrder");
const Vendor = require("../models/Vendor");
const GSTSettings = require("../models/GSTSettings");
const { generateNextInvoiceNumber } = require("../utils/invoiceNumberGenerator");
const {
  getStateCode,
  determineJurisdiction,
  calculateApplicableServiceGST,
  DEFAULT_COMMISSION_SAC_CODE,
  DEFAULT_SERVICE_COMMISSION_GST_RATE,
} = require("../utils/gstEngine");
const { getPlatformCorporateDetails } = require("../config/platformCorporateConfig");
const fs = require("fs").promises;
const path = require("path");
const handlebars = require("handlebars");
const {
  renderHtmlToPdf,
  buildPureJsPdf,
  htmlToTextBlocks,
} = require("../utils/puppeteerHelper");

/**
 * ============================================================================
 * SIRABA ORGANIC — MONTHLY VENDOR COMMISSION BILLING SERVICE
 * (GST EXTRA OVER COMMISSION MODEL)
 * File: backend/services/vendorCommissionBillingService.js
 * ============================================================================
 *
 * Client-Approved Business Rule:
 * GST IS CHARGED EXTRA OVER THE CONFIGURED PLATFORM COMMISSION RATE.
 *
 * Example:
 * - Vendor monthly eligible commission base: ₹50,000
 * - Configured platform commission: 10%
 * - Platform commission: ₹5,000 (taxable service value)
 * - Applicable GST on commission: 18% (₹900)
 * - Total monthly commission tax invoice: ₹5,900
 *
 * Deductions Reconciliation:
 * - Siraba already deducts platform commission from vendor earnings at order settlement.
 * - This service NEVER introduces a second commission deduction.
 * - For each monthly invoice, reconciles:
 *   1. Commission principal invoiced (e.g. ₹5,000)
 *   2. Commission principal already deducted (e.g. ₹5,000) -> Commission Outstanding: ₹0
 *   3. Applicable GST invoiced separately (e.g. ₹900)
 *   4. GST amount already collected/adjusted (e.g. ₹0) -> GST Outstanding: ₹900
 *   5. Remaining vendor payable / outstanding: ₹900
 * - Invoices are NOT marked paid merely because commission principal was deducted.
 * - Does NOT automatically debit vendor wallet upon invoice generation.
 */

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

/**
 * Compute Asia/Kolkata (IST = UTC+05:30) month boundaries.
 *
 * @param {number} year
 * @param {number} month 1-12
 * @returns {{ startDate: Date, endDate: Date, year: number, month: number, timezone: string }}
 */
function getKolkataMonthBoundaries(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!y || isNaN(y) || !m || isNaN(m) || m < 1 || m > 12) {
    throw new Error(`Invalid billing period: year=${year}, month=${month}`);
  }

  const pad = (n) => String(n).padStart(2, "0");
  const lastDay = new Date(y, m, 0).getDate();

  // Create explicit ISO timestamps with +05:30 offset
  const startIso = `${y}-${pad(m)}-01T00:00:00.000+05:30`;
  const endIso = `${y}-${pad(m)}-${pad(lastDay)}T23:59:59.999+05:30`;

  return {
    startDate: new Date(startIso),
    endDate: new Date(endIso),
    year: y,
    month: m,
    timezone: "Asia/Kolkata",
  };
}

/**
 * Convert number to INR words for invoice display.
 */
function numberToWordsINR(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) return "";
  const num = Math.round(Number(amount) * 100) / 100;
  if (num === 0) return "Zero Rupees Only";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  function convertTwoDigits(n) {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  }

  function convertThreeDigits(n) {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    let res = "";
    if (hundred > 0) res += ones[hundred] + " Hundred";
    if (rest > 0) res += (res ? " and " : "") + convertTwoDigits(rest);
    return res;
  }

  const integerPart = Math.floor(num);
  const paisePart = Math.round((num - integerPart) * 100);

  const crore = Math.floor(integerPart / 10000000);
  const lakh = Math.floor((integerPart % 10000000) / 100000);
  const thousand = Math.floor((integerPart % 100000) / 1000);
  const remainder = integerPart % 1000;

  let words = "";
  if (crore > 0) words += convertThreeDigits(crore) + " Crore ";
  if (lakh > 0) words += convertThreeDigits(lakh) + " Lakh ";
  if (thousand > 0) words += convertThreeDigits(thousand) + " Thousand ";
  if (remainder > 0) words += convertThreeDigits(remainder) + " ";

  words = words.trim() + " Rupees";
  if (paisePart > 0) {
    words += " and " + convertTwoDigits(paisePart) + " Paise";
  }
  return words + " Only";
}

/**
 * Generate one independent monthly commission tax invoice for an eligible vendor.
 * Guarantees idempotency and preserves historical snapshots.
 *
 * @param {object} params
 * @param {string|mongoose.Types.ObjectId} params.vendorId
 * @param {number} params.year
 * @param {number} params.month
 * @param {boolean} [params.force=false]
 * @param {ClientSession} [params.session=null]
 * @returns {Promise<{ invoice: Invoice, alreadyExisted: boolean, eligibleOrdersCount: number }>}
 */
async function generateMonthlyVendorCommissionInvoice({
  vendorId,
  year,
  month,
  force = false,
  session = null,
  isStagingPreview = false,
}) {
  const { startDate, endDate } = getKolkataMonthBoundaries(year, month);

  // 1. Idempotency Gate: Return existing monthly invoice if already issued
  const existingInvoice = await Invoice.findOne({
    invoiceType: "VENDOR_COMMISSION_INVOICE",
    vendor: vendorId,
    "billingPeriod.year": year,
    "billingPeriod.month": month,
    status: { $ne: "cancelled" },
  }).session(session);

  if (existingInvoice && !force) {
    return {
      invoice: existingInvoice,
      alreadyExisted: true,
      eligibleOrdersCount: existingInvoice.orderAnnexure?.length || 0,
    };
  }

  // 2. Fetch Vendor
  const vendor = await Vendor.findById(vendorId).session(session);
  if (!vendor) {
    const err = new Error(`Vendor not found for id ${vendorId}`);
    err.statusCode = 404;
    throw err;
  }

  // 3. Query eligible vendor orders for the completed billing period
  // Eligible orders: Settled orders in this billing period that were not cancelled/returned
  const eligibleVendorOrders = await VendorOrder.find({
    vendor: vendorId,
    status: { $nin: ["cancelled", "returned", "rto"] },
    $or: [
      { settledAt: { $gte: startDate, $lte: endDate } },
      { deliveredAt: { $gte: startDate, $lte: endDate }, settlementStatus: "settled" },
      { createdAt: { $gte: startDate, $lte: endDate }, settlementStatus: "settled" },
    ],
  })
    .populate("order", "orderNumber createdAt isPaid paymentMethod")
    .session(session);

  if (!eligibleVendorOrders || eligibleVendorOrders.length === 0) {
    return {
      invoice: null,
      alreadyExisted: false,
      eligibleOrdersCount: 0,
      message: `No eligible settled vendor orders found for ${year}-${String(month).padStart(2, "0")}`,
    };
  }

  const gstSettings = await GSTSettings.getInstance();

  // 4. Statutory Supplier Validation Guard (Phase 5 requirement)
  const hasVerifiedSupplierGstin = Boolean(
    gstSettings.admin_gst_number &&
    gstSettings.admin_gst_number.trim().length === 15 &&
    !gstSettings.admin_gst_number.includes("01AABCS1429B1Z1")
  );
  const hasVerifiedSupplierAddress = Boolean(
    gstSettings.company_address?.state &&
    gstSettings.company_address?.street &&
    !gstSettings.company_address?.street.includes("123 Saffron Valley")
  );

  const isStatutoryConfigValid = hasVerifiedSupplierGstin && hasVerifiedSupplierAddress;

  if (!isStatutoryConfigValid && !isStagingPreview) {
    const err = new Error(
      "STATUTORY ISSUANCE BLOCKED: Supplier GSTIN and registered corporate address are unverified in GSTSettings. A legally binding commission tax invoice cannot be finalized with placeholder credentials. Pass isStagingPreview: true to generate a clearly marked staging audit preview."
    );
    err.statusCode = 422;
    err.code = "SUPPLIER_IDENTITY_UNVERIFIED";
    throw err;
  }

  // Resolve Seller (Siraba Organic) & Buyer (Vendor) Details
  // Strictly prefer registered business address state over warehouse pickup address state for B2B transactions
  const supplierState = gstSettings.company_address?.state || "Haryana";
  const recipientState = vendor.address?.state || vendor.pickupAddress?.state || "Rajasthan";
  const { isInterState } = determineJurisdiction(supplierState, recipientState);

  const sacCode = gstSettings.platform_commission_sac || DEFAULT_COMMISSION_SAC_CODE;
  let serviceGstRate = DEFAULT_SERVICE_COMMISSION_GST_RATE;
  if (gstSettings.gst_enabled === false) {
    serviceGstRate = 0;
  } else if (typeof gstSettings.platform_commission_gst_percentage === "number") {
    serviceGstRate = gstSettings.platform_commission_gst_percentage;
  }

  // 5. Aggregate actual recorded commission transactions (Preserve Historical Rates)
  // CRITICAL REQUIREMENT:
  // "The monthly billing service must aggregate actual recorded commission transactions
  // rather than applying the current vendor commission percentage to all historical monthly sales."
  let totalEligibleBase = 0;
  let totalCommissionPrincipal = 0;
  let totalCommissionDeducted = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCommissionGst = 0;

  const appliedRateSources = new Set();
  const appliedRates = new Set();
  const vendorOrderIds = [];

  const orderAnnexure = eligibleVendorOrders.map((vo) => {
    vendorOrderIds.push(vo._id);

    // Attributable gross sales base
    const orderSubtotal = round2(vo.subtotal || vo.grossSubtotal || 0);
    totalEligibleBase += orderSubtotal;

    // Use preserved snapshot or persisted rate on VendorOrder
    let appliedRate = 10;
    let appliedSource = "admin";
    let plan = vo.planAtOrder || vendor.subscription?.plan || "starter";

    if (vo.commissionSnapshot && typeof vo.commissionSnapshot.rate === "number") {
      appliedRate = vo.commissionSnapshot.rate;
      appliedSource = vo.commissionSnapshot.source || "admin";
      plan = vo.commissionSnapshot.plan || plan;
    } else if (vo.commissionRateAtOrder !== undefined && vo.commissionRateAtOrder !== null) {
      appliedRate = vo.commissionRateAtOrder;
      appliedSource = vo.commissionSourceAtOrder || "admin";
    } else if (vendor.commissionSource === "package") {
      appliedRate = vendor.commissionRate || 10;
      appliedSource = "package";
    } else {
      appliedRate = vendor.commissionRate || 10;
      appliedSource = "admin";
    }

    appliedRateSources.add(appliedSource);
    appliedRates.add(appliedRate);

    // Actual recorded commission amount on this order
    const commissionAmount =
      vo.commission !== undefined && vo.commission !== null
        ? round2(vo.commission)
        : round2((orderSubtotal * appliedRate) / 100);

    totalCommissionPrincipal += commissionAmount;

    // Reconciliation check: was commission principal already deducted?
    // In settlementService, settled orders have commission deducted at settlement time
    const commissionAlreadyDeducted = vo.settlementStatus === "settled" || vo.payoutStatus === "completed";
    if (commissionAlreadyDeducted) {
      totalCommissionDeducted += commissionAmount;
    }

    // Line-level GST Extra calculation
    const lineGst = calculateApplicableServiceGST({
      taxableAmount: commissionAmount,
      sacCode,
      supplierState,
      recipientState,
      gstRate: serviceGstRate,
      gstSettings,
    });

    totalCommissionGst += lineGst.totalTax;
    totalCgst += lineGst.cgstAmount;
    totalSgst += lineGst.sgstAmount;
    totalIgst += lineGst.igstAmount;

    const netAmount =
      vo.netAmount !== undefined && vo.netAmount !== null
        ? round2(vo.netAmount)
        : round2(orderSubtotal - commissionAmount);

    return {
      vendorOrderId: vo._id,
      orderNumber: vo.order?.orderNumber || String(vo._id).slice(-8).toUpperCase(),
      orderDate: vo.createdAt,
      deliveredDate: vo.deliveredAt || vo.settledAt || vo.createdAt,
      subtotal: orderSubtotal,
      commissionRate: appliedRate,
      commissionSource: appliedSource,
      commissionAmount,
      gstRate: lineGst.gstRate,
      gstAmount: lineGst.totalTax,
      cgstAmount: lineGst.cgstAmount,
      sgstAmount: lineGst.sgstAmount,
      igstAmount: lineGst.igstAmount,
      netAmount,
      settlementStatus: vo.settlementStatus,
      commissionAlreadyDeducted,
    };
  });

  totalEligibleBase = round2(totalEligibleBase);
  totalCommissionPrincipal = round2(totalCommissionPrincipal);
  totalCommissionDeducted = round2(totalCommissionDeducted);
  totalCommissionGst = round2(totalCommissionGst);
  totalCgst = round2(totalCgst);
  totalSgst = round2(totalSgst);
  totalIgst = round2(totalIgst);

  // Overall Commission GST calculation from aggregate taxable commission
  const aggregateGst = calculateApplicableServiceGST({
    taxableAmount: totalCommissionPrincipal,
    sacCode,
    supplierState,
    recipientState,
    gstRate: serviceGstRate,
    gstSettings,
  });

  const finalGstAmount = aggregateGst.totalTax;
  const finalCgst = aggregateGst.cgstAmount;
  const finalSgst = aggregateGst.sgstAmount;
  const finalIgst = aggregateGst.igstAmount;

  // 6. Existing Payout Deduction Reconciliation
  // 1. Commission principal invoiced = totalCommissionPrincipal
  // 2. Commission principal already deducted = totalCommissionDeducted
  // 3. Commission principal outstanding = totalCommissionPrincipal - totalCommissionDeducted
  const commissionPrincipalOutstanding = round2(
    Math.max(0, totalCommissionPrincipal - totalCommissionDeducted)
  );

  // 4. Applicable GST invoiced separately = finalGstAmount
  // 5. GST amount already collected/adjusted = 0 (initially upon generation)
  const commissionGSTAmount = finalGstAmount;
  const commissionGSTAdjusted = 0;
  const commissionGSTOutstanding = commissionGSTAmount;

  // 6. Totals
  const totalInvoiceAmount = round2(totalCommissionPrincipal + commissionGSTAmount);
  const totalAdjustedAmount = round2(totalCommissionDeducted + commissionGSTAdjusted);
  const totalOutstandingAmount = round2(
    commissionPrincipalOutstanding + commissionGSTOutstanding
  );

  // 7. Payment status:
  // Paid ONLY when complete invoice obligation has been reconciled through valid accounting entries!
  let paymentStatus = "unpaid";
  if (totalOutstandingAmount === 0) {
    paymentStatus = "paid";
  } else if (totalAdjustedAmount > 0) {
    paymentStatus = "partially_paid";
  } else {
    paymentStatus = "unpaid";
  }

  // 8. Generate sequential invoice number (e.g. SO-COMM/26-27/000001)
  const invoiceDate = endDate > new Date() ? new Date() : endDate;
  const { invoiceNumber, financialYear, sequenceNumber } =
    await generateNextInvoiceNumber("VENDOR_COMMISSION_INVOICE", invoiceDate);

  const corpDetails = getPlatformCorporateDetails({ date: invoiceDate, gstSettings });

  // 9. Build Immutable Seller (Platform) Snapshot
  const sellerSnapshot = {
    legalName: corpDetails.legalName,
    tradeName: corpDetails.tradeName,
    address: corpDetails.address,
    city: corpDetails.city,
    state: corpDetails.state,
    stateCode: corpDetails.stateCode,
    postalCode: corpDetails.postalCode,
    country: corpDetails.country,
    fullAddress: corpDetails.fullAddress,
    gstin: isStatutoryConfigValid ? corpDetails.gstin : "UNVERIFIED_PENDING_REGISTRATION",
    email: corpDetails.financeEmail,
    phone: corpDetails.phone,
    isMarketplaceFacilitator: true,
    facilitatorName: corpDetails.tradeName,
    isStatutoryVerified: isStatutoryConfigValid,
  };

  // 10. Build Immutable Buyer (Vendor Partner) Snapshot
  // Strictly use registered business address (vendor.address) for statutory B2B billing
  const vendorBillingAddress = vendor.address || {};
  const vendorPan = vendor.panNumber || (vendor.gstNumber && vendor.gstNumber.length === 15 ? vendor.gstNumber.substring(2, 12) : "");

  const buyerSnapshot = {
    name: vendor.businessName || vendor.storeName || "Vendor Partner",
    legalName: vendor.businessName || vendor.storeName || "Vendor Partner",
    tradeName: vendor.brandName || vendor.shopSettings?.shopName || vendor.businessName || "",
    email: vendor.email || "",
    phone: vendor.phone || "",
    gstin: vendor.gstNumber || "",
    panNumber: vendorPan,
    gstClaimed: !!vendor.gstNumber,
    billingAddress: vendorBillingAddress,
    shippingAddress: vendorBillingAddress,
    stateCode: getStateCode(recipientState),
  };

  // 11. Determine effective rate summary for display
  const effectiveRate =
    appliedRates.size === 1
      ? Array.from(appliedRates)[0]
      : totalEligibleBase > 0
      ? round2((totalCommissionPrincipal / totalEligibleBase) * 100)
      : 10;

  const rateSource =
    appliedRateSources.size === 1 ? Array.from(appliedRateSources)[0] : "mixed";

  const commissionBreakdown = {
    eligibleCommissionBase: totalEligibleBase,
    effectiveRate,
    rateSource,
    sacCode,
    gstRate: aggregateGst.gstRate,
    isInterState,
    supplierState,
    customerState: recipientState,
    cgstAmount: finalCgst,
    sgstAmount: finalSgst,
    igstAmount: finalIgst,
  };

  // 12. Build single line item representing monthly marketplace facilitation service
  const itemsSnapshot = [
    {
      name: `Platform Facilitation & Commission Services (${new Date(startDate).toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" })})`,
      sku: "SRB-COMM-SVC-MONTHLY",
      hsn: sacCode,
      hsnCode: sacCode,
      quantity: 1,
      unitPrice: totalCommissionPrincipal,
      lineTotal: totalCommissionPrincipal,
      taxableAmount: totalCommissionPrincipal,
      taxRate: aggregateGst.gstRate,
      taxAmount: finalGstAmount,
      cgstAmount: finalCgst,
      sgstAmount: finalSgst,
      igstAmount: finalIgst,
    },
  ];

  // 13. Create & persist immutable Invoice document
  const invoiceDoc = new Invoice({
    invoiceNumber,
    invoiceType: "VENDOR_COMMISSION_INVOICE",
    order: null, // Monthly invoice aggregates across orders
    vendorOrder: null,
    vendor: vendor._id,
    customer: vendor.user || null,
    status: isStagingPreview ? "staging_preview" : "issued",
    isStagingPreview: Boolean(isStagingPreview),
    paymentStatus,
    issuedAt: invoiceDate,
    financialYear,
    sequenceNumber,
    currency: "INR",
    billingPeriod: {
      year,
      month,
      startDate,
      endDate,
      timezone: "Asia/Kolkata",
    },
    commissionPrincipalAmount: totalCommissionPrincipal,
    commissionPrincipalAdjusted: totalCommissionDeducted,
    commissionPrincipalOutstanding,
    commissionGSTAmount,
    commissionGSTAdjusted,
    commissionGSTOutstanding,
    totalInvoiceAmount,
    totalAdjustedAmount,
    totalOutstandingAmount,
    commissionBreakdown,
    vendorOrders: vendorOrderIds,
    orderAnnexure,
    adjustmentTransactions: [],
    sellerSnapshot,
    buyerSnapshot,
    itemsSnapshot,
    pricingSnapshot: {
      itemsSubtotal: totalCommissionPrincipal,
      grossAmount: totalCommissionPrincipal,
    },
    discountSnapshot: {
      discountAmount: 0,
      discountedSubtotal: totalCommissionPrincipal,
    },
    taxSnapshot: {
      gstEnabled: gstSettings.gst_enabled !== false,
      gstPercentage: aggregateGst.gstRate,
      taxPrice: finalGstAmount,
      isInterState,
      supplierState,
      customerState: recipientState,
      cgstAmount: finalCgst,
      sgstAmount: finalSgst,
      igstAmount: finalIgst,
      pricingModel: "GST_EXTRA_OVER_COMMISSION",
    },
    shippingSnapshot: {
      shippingPrice: 0,
      isFreeShipping: true,
    },
    totalsSnapshot: {
      subtotal: totalCommissionPrincipal,
      discountAmount: 0,
      taxableSubtotal: totalCommissionPrincipal,
      taxPrice: finalGstAmount,
      cgstAmount: finalCgst,
      sgstAmount: finalSgst,
      igstAmount: finalIgst,
      shippingPrice: 0,
      grandTotal: totalInvoiceAmount,
      commissionAmount: totalCommissionPrincipal,
      commissionRate: effectiveRate,
      commissionPrincipalAmount: totalCommissionPrincipal,
      commissionPrincipalAdjusted: totalCommissionDeducted,
      commissionPrincipalOutstanding,
      commissionGSTAmount,
      commissionGSTAdjusted,
      commissionGSTOutstanding,
      totalAdjustedAmount,
      totalOutstandingAmount,
    },
    pdfStatus: "not_generated",
  });

  await invoiceDoc.save({ session });

  return {
    invoice: invoiceDoc,
    alreadyExisted: false,
    eligibleOrdersCount: eligibleVendorOrders.length,
  };
}

/**
 * Execute automated monthly billing run across all eligible vendors.
 * Retries failed vendors independently without aborting other vendors.
 *
 * @param {object} params
 * @param {number} [params.year] Default previous month
 * @param {number} [params.month] Default previous month
 * @returns {Promise<object>} Billing run summary
 */
async function runMonthlyBillingForAllVendors({ year = null, month = null } = {}) {
  const now = new Date();
  let targetYear = year;
  let targetMonth = month;

  if (!targetYear || !targetMonth) {
    // Default to previous month
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    targetYear = prevDate.getFullYear();
    targetMonth = prevDate.getMonth() + 1;
  }

  const vendors = await Vendor.find({
    status: { $in: ["approved", "active"] },
  }).select("_id storeName businessName email");

  const results = [];
  let successfulCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const vendor of vendors) {
    try {
      const res = await generateMonthlyVendorCommissionInvoice({
        vendorId: vendor._id,
        year: targetYear,
        month: targetMonth,
        force: false,
      });

      if (res.invoice) {
        successfulCount++;
        results.push({
          vendorId: vendor._id,
          storeName: vendor.storeName || vendor.businessName,
          status: "success",
          invoiceNumber: res.invoice.invoiceNumber,
          alreadyExisted: res.alreadyExisted,
          totalInvoiceAmount: res.invoice.totalInvoiceAmount,
          outstandingAmount: res.invoice.totalOutstandingAmount,
          eligibleOrdersCount: res.eligibleOrdersCount,
        });
      } else {
        skippedCount++;
        results.push({
          vendorId: vendor._id,
          storeName: vendor.storeName || vendor.businessName,
          status: "skipped",
          reason: res.message,
        });
      }
    } catch (err) {
      failedCount++;
      results.push({
        vendorId: vendor._id,
        storeName: vendor.storeName || vendor.businessName,
        status: "failed",
        error: err.message,
      });
    }
  }

  return {
    year: targetYear,
    month: targetMonth,
    totalVendors: vendors.length,
    successfulCount,
    failedCount,
    skippedCount,
    results,
  };
}

/**
 * Reconcile a payment or adjustment against an outstanding commission tax invoice.
 * Reconciles GST or commission principal without double collection.
 *
 * @param {object} params
 * @param {string|mongoose.Types.ObjectId} params.invoiceId
 * @param {number} params.amount Amount being adjusted
 * @param {string} [params.adjustmentType='MONTHLY_INVOICE_ADJUSTMENT']
 * @param {string} [params.target='gst'] 'gst' | 'commission_principal' | 'total'
 * @param {string} [params.method='bank_transfer'] 'bank_transfer' | 'wallet_deduction' | 'offline_cheque' | 'credit_note_offset'
 * @param {string} [params.reference=''] Bank UTR / Transaction reference
 * @param {string} [params.note=''] Audit note
 * @param {mongoose.Types.ObjectId} [params.adminId]
 * @param {ClientSession} [params.session=null]
 * @returns {Promise<Invoice>}
 */
async function adjustInvoicePayment({
  invoiceId,
  amount,
  adjustmentType = "MONTHLY_INVOICE_ADJUSTMENT",
  target = "gst",
  method = "bank_transfer",
  reference = "",
  note = "",
  adminId = null,
  session = null,
}) {
  const adjAmount = round2(amount);
  if (isNaN(adjAmount) || adjAmount <= 0) {
    const err = new Error("Adjustment amount must be a positive number");
    err.statusCode = 400;
    throw err;
  }

  const invoice = await Invoice.findById(invoiceId).session(session);
  if (!invoice) {
    const err = new Error("Commission invoice not found");
    err.statusCode = 404;
    throw err;
  }

  if (invoice.invoiceType !== "VENDOR_COMMISSION_INVOICE") {
    const err = new Error("Adjustment can only be recorded against VENDOR_COMMISSION_INVOICE");
    err.statusCode = 400;
    throw err;
  }

  // Prevent double collection
  if (adjAmount > invoice.totalOutstandingAmount) {
    const err = new Error(
      `Adjustment amount ₹${adjAmount} exceeds total outstanding invoice amount ₹${invoice.totalOutstandingAmount}`
    );
    err.statusCode = 400;
    throw err;
  }

  let adjustedGst = 0;
  let adjustedPrincipal = 0;

  if (target === "gst") {
    if (adjAmount > invoice.commissionGSTOutstanding) {
      const err = new Error(
        `Adjustment amount ₹${adjAmount} exceeds outstanding GST amount ₹${invoice.commissionGSTOutstanding}`
      );
      err.statusCode = 400;
      throw err;
    }
    adjustedGst = adjAmount;
  } else if (target === "commission_principal") {
    if (adjAmount > invoice.commissionPrincipalOutstanding) {
      const err = new Error(
        `Adjustment amount ₹${adjAmount} exceeds outstanding commission principal ₹${invoice.commissionPrincipalOutstanding}`
      );
      err.statusCode = 400;
      throw err;
    }
    adjustedPrincipal = adjAmount;
  } else {
    // Total target: first adjust GST outstanding, then principal
    adjustedGst = Math.min(adjAmount, invoice.commissionGSTOutstanding);
    adjustedPrincipal = round2(adjAmount - adjustedGst);
  }

  // If method is wallet_deduction, adjust vendor wallet ledger per agreement
  let walletTxnId = null;
  if (method === "wallet_deduction") {
    const vendor = await Vendor.findById(invoice.vendor).session(session);
    if (!vendor) {
      const err = new Error("Vendor not found for wallet adjustment");
      err.statusCode = 404;
      throw err;
    }

    if ((vendor.wallet?.balance || 0) < adjAmount) {
      const err = new Error(
        `Insufficient vendor wallet balance (₹${vendor.wallet?.balance || 0}) to deduct ₹${adjAmount}`
      );
      err.statusCode = 400;
      throw err;
    }

    vendor.wallet.balance = round2((vendor.wallet.balance || 0) - adjAmount);

    const txnType = target === "gst" ? "PLATFORM_COMMISSION_GST" : "MONTHLY_INVOICE_ADJUSTMENT";
    const walletTxn = {
      type: txnType,
      amount: -adjAmount,
      description: `Adjustment for Invoice #${invoice.invoiceNumber} (${target.toUpperCase()}) - ${note || reference}`,
      invoiceId: invoice._id,
      invoiceNumber: invoice.invoiceNumber,
      billingPeriod: `${invoice.billingPeriod?.year}-${invoice.billingPeriod?.month}`,
      idempotencyKey: `adj:${invoice._id}:${Date.now()}`,
      status: "completed",
      balanceAfter: vendor.wallet.balance,
      createdAt: new Date(),
    };

    vendor.wallet.transactions.push(walletTxn);
    await vendor.save({ session });
    walletTxnId = walletTxn._id;
  }

  // Update Invoice financial state
  invoice.commissionGSTAdjusted = round2((invoice.commissionGSTAdjusted || 0) + adjustedGst);
  invoice.commissionGSTOutstanding = round2(
    Math.max(0, invoice.commissionGSTAmount - invoice.commissionGSTAdjusted)
  );

  invoice.commissionPrincipalAdjusted = round2(
    (invoice.commissionPrincipalAdjusted || 0) + adjustedPrincipal
  );
  invoice.commissionPrincipalOutstanding = round2(
    Math.max(0, invoice.commissionPrincipalAmount - invoice.commissionPrincipalAdjusted)
  );

  invoice.totalAdjustedAmount = round2(
    invoice.commissionPrincipalAdjusted + invoice.commissionGSTAdjusted
  );
  invoice.totalOutstandingAmount = round2(
    invoice.commissionPrincipalOutstanding + invoice.commissionGSTOutstanding
  );

  // Update paymentStatus
  if (invoice.totalOutstandingAmount === 0) {
    invoice.paymentStatus = "paid";
  } else if (invoice.totalAdjustedAmount > 0) {
    invoice.paymentStatus = "partially_paid";
  } else {
    invoice.paymentStatus = "unpaid";
  }

  invoice.adjustmentTransactions.push({
    transactionId: `ADJ-${Date.now()}`,
    walletTransactionId: walletTxnId,
    type: adjustmentType,
    amount: adjAmount,
    target,
    method,
    reference,
    date: new Date(),
    note,
    performedBy: adminId,
  });

  await invoice.save({ session });
  return invoice;
}

/**
 * Handle commission reversal and credit note generation when an order is refunded/cancelled.
 * Preserves original commission rate and snapshot without mutating the original invoice.
 *
 * @param {object} params
 * @param {string|mongoose.Types.ObjectId} params.vendorOrderId
 * @param {number} params.refundAmount
 * @param {string} [params.reason='Order Refunded / Cancelled']
 * @param {ClientSession} [params.session=null]
 * @returns {Promise<{ creditNote: Invoice, reversedCommission: number, reversedGST: number }>}
 */
async function processCommissionRefundAndCreditNote({
  vendorOrderId,
  refundAmount,
  reason = "Order Refunded / Cancelled",
  session = null,
}) {
  const vo = await VendorOrder.findById(vendorOrderId).populate("vendor").session(session);
  if (!vo) {
    throw new Error(`VendorOrder not found for id ${vendorOrderId}`);
  }

  // Find original commission invoice if issued
  const origInvoice = await Invoice.findOne({
    invoiceType: "VENDOR_COMMISSION_INVOICE",
    "orderAnnexure.vendorOrderId": vo._id,
    status: { $ne: "cancelled" },
  }).session(session);

  // Use original snapshot rate
  const origRate =
    vo.commissionSnapshot?.rate ||
    vo.commissionRateAtOrder ||
    (vo.vendor?.commissionRate || 10);

  const safeRefund = round2(refundAmount || vo.subtotal || 0);
  const reversedCommission = round2((safeRefund * origRate) / 100);

  const gstSettings = await GSTSettings.getInstance();
  const supplierState = origInvoice?.sellerSnapshot?.state || gstSettings.company_address?.state || "Jammu and Kashmir";
  const recipientState = origInvoice?.buyerSnapshot?.billingAddress?.state || vo.vendor?.address?.state || "Jammu and Kashmir";
  const sacCode = origInvoice?.commissionBreakdown?.sacCode || DEFAULT_COMMISSION_SAC_CODE;
  const gstRate = origInvoice?.commissionBreakdown?.gstRate || DEFAULT_SERVICE_COMMISSION_GST_RATE;

  const reversedGstCalc = calculateApplicableServiceGST({
    taxableAmount: reversedCommission,
    sacCode,
    supplierState,
    recipientState,
    gstRate,
    gstSettings,
  });

  const reversedGST = reversedGstCalc.totalTax;
  const totalReversal = round2(reversedCommission + reversedGST);

  // Generate credit note sequential number
  const { invoiceNumber, financialYear, sequenceNumber } =
    await generateNextInvoiceNumber("CREDIT_NOTE", new Date());

  const creditNote = new Invoice({
    invoiceNumber,
    invoiceType: "CREDIT_NOTE",
    order: vo.order,
    vendorOrder: vo._id,
    vendor: vo.vendor?._id || vo.vendor,
    customer: vo.vendor?.user || null,
    status: isStagingPreview ? "staging_preview" : "issued",
    isStagingPreview: Boolean(isStagingPreview),
    paymentStatus: "paid",
    issuedAt: new Date(),
    financialYear,
    sequenceNumber,
    currency: "INR",
    originalInvoice: origInvoice?._id || null,
    creditNoteDetails: {
      reason,
      refundAmount: safeRefund,
      refundReference: `COMM-REV-${String(vo._id).slice(-8).toUpperCase()}`,
      itemsRefunded: [
        {
          name: "Platform Commission & GST Reversal",
          quantity: 1,
          amount: totalReversal,
        },
      ],
    },
    sellerSnapshot: origInvoice?.sellerSnapshot || {
      legalName: "Siraba Organic",
      state: supplierState,
      stateCode: getStateCode(supplierState),
      country: "India",
    },
    buyerSnapshot: origInvoice?.buyerSnapshot || {
      name: vo.vendor?.businessName || "Vendor Partner",
      stateCode: getStateCode(recipientState),
    },
    itemsSnapshot: [
      {
        name: `Reversal of Platform Commission & GST on Order #${String(vo._id).slice(-8).toUpperCase()}`,
        sku: "SRB-COMM-REV",
        hsn: sacCode,
        hsnCode: sacCode,
        quantity: 1,
        unitPrice: reversedCommission,
        lineTotal: reversedCommission,
        taxableAmount: reversedCommission,
        taxRate: reversedGstCalc.gstRate,
        taxAmount: reversedGST,
        cgstAmount: reversedGstCalc.cgstAmount,
        sgstAmount: reversedGstCalc.sgstAmount,
        igstAmount: reversedGstCalc.igstAmount,
      },
    ],
    pricingSnapshot: {
      itemsSubtotal: reversedCommission,
      grossAmount: reversedCommission,
    },
    discountSnapshot: {
      discountAmount: 0,
      discountedSubtotal: reversedCommission,
    },
    taxSnapshot: {
      gstEnabled: true,
      gstPercentage: reversedGstCalc.gstRate,
      taxPrice: reversedGST,
      isInterState: reversedGstCalc.isInterState,
      supplierState,
      customerState: recipientState,
      cgstAmount: reversedGstCalc.cgstAmount,
      sgstAmount: reversedGstCalc.sgstAmount,
      igstAmount: reversedGstCalc.igstAmount,
      pricingModel: "GST_EXTRA_OVER_COMMISSION",
    },
    totalsSnapshot: {
      subtotal: reversedCommission,
      discountAmount: 0,
      taxableSubtotal: reversedCommission,
      taxPrice: reversedGST,
      cgstAmount: reversedGstCalc.cgstAmount,
      sgstAmount: reversedGstCalc.sgstAmount,
      igstAmount: reversedGstCalc.igstAmount,
      shippingPrice: 0,
      grandTotal: totalReversal,
      commissionAmount: reversedCommission,
      commissionRate: origRate,
    },
    totalInvoiceAmount: totalReversal,
  });

  await creditNote.save({ session });

  // Update vendor ledger with COMMISSION_REVERSAL and COMMISSION_GST_REVERSAL
  const vendor = await Vendor.findById(vo.vendor?._id || vo.vendor).session(session);
  if (vendor) {
    vendor.wallet.transactions.push({
      type: "COMMISSION_REVERSAL",
      amount: reversedCommission, // Credit back to vendor
      description: `Reversal of commission on refunded order #${String(vo._id).slice(-8).toUpperCase()}`,
      vendorOrderId: vo._id,
      idempotencyKey: `comm_rev:${vo._id}:${Date.now()}`,
      status: "completed",
      balanceAfter: round2((vendor.wallet.balance || 0) + reversedCommission),
      createdAt: new Date(),
    });

    if (reversedGST > 0) {
      vendor.wallet.transactions.push({
        type: "COMMISSION_GST_REVERSAL",
        amount: reversedGST,
        description: `Reversal of commission GST on refunded order #${String(vo._id).slice(-8).toUpperCase()}`,
        vendorOrderId: vo._id,
        idempotencyKey: `comm_gst_rev:${vo._id}:${Date.now()}`,
        status: "completed",
        balanceAfter: round2((vendor.wallet.balance || 0) + reversedCommission),
        createdAt: new Date(),
      });
    }

    await vendor.save({ session });
  }

  return {
    creditNote,
    reversedCommission,
    reversedGST,
    totalReversal,
  };
}

/**
 * Render monthly commission tax invoice HTML using template.
 *
 * @param {Invoice} invoiceDoc
 * @returns {Promise<string>}
 */
async function renderCommissionInvoiceHtml(invoiceDoc) {
  const templatePath = path.join(
    __dirname,
    "../templates/invoices/commission-invoice-template.html"
  );
  const logoPath = path.join(__dirname, "../templates/invoices/logo.png");
  const stampPath = path.join(
    __dirname,
    "../templates/invoices/sirabastamp-optimized.png"
  );

  const templateContent = await fs.readFile(templatePath, "utf8");

  let logoBase64 = "";
  try {
    const logoBuffer = await fs.readFile(logoPath);
    logoBase64 = logoBuffer.toString("base64");
  } catch (err) {
    // optional logo
  }

  let stampBase64 = "";
  try {
    const stampBuffer = await fs.readFile(stampPath);
    stampBase64 = stampBuffer.toString("base64");
  } catch (err) {
    // optional stamp
  }

  const seller = invoiceDoc.sellerSnapshot || {};
  const buyer = invoiceDoc.buyerSnapshot || {};
  const totals = invoiceDoc.totalsSnapshot || {};
  const breakdown = invoiceDoc.commissionBreakdown || {};

  const taxableValue = totals.taxableSubtotal || totals.commissionAmount || 0;
  const isInterState = invoiceDoc.taxSnapshot?.isInterState ?? breakdown.isInterState;
  const igstAmount = totals.igstAmount || 0;
  const cgstAmount = totals.cgstAmount || 0;
  const sgstAmount = totals.sgstAmount || 0;
  const grandTotal = totals.grandTotal || invoiceDoc.totalInvoiceAmount || (taxableValue + (totals.taxPrice || 0));

  const billingMonthStr = invoiceDoc.billingPeriod?.month
    ? new Date(invoiceDoc.billingPeriod.year, invoiceDoc.billingPeriod.month - 1, 1).toLocaleString("en-IN", {
        month: "long",
        year: "numeric",
      })
    : "";

  const corpDetails = getPlatformCorporateDetails({
    date: invoiceDoc.issuedAt,
    isPreview: Boolean(invoiceDoc.isStagingPreview || invoiceDoc.status === "staging_preview" || invoiceDoc.status === "preview"),
  });

  const templateData = {
    isStagingPreview: Boolean(invoiceDoc.isStagingPreview || invoiceDoc.status === "staging_preview"),
    logoBase64,
    stampBase64,
    invoiceNumber: invoiceDoc.invoiceNumber,
    invoiceDate: new Date(invoiceDoc.issuedAt).toLocaleDateString("en-IN"),
    billingPeriod: billingMonthStr,
    facilitatorLegalName: seller.legalName || corpDetails.legalName,
    facilitatorAddress: seller.address || corpDetails.address,
    facilitatorCityState: `${seller.city || corpDetails.city}, ${seller.state || corpDetails.state} – ${seller.postalCode || corpDetails.postalCode}, India`,
    facilitatorStateCode: seller.stateCode || corpDetails.stateCode,
    facilitatorGSTIN: seller.gstin || corpDetails.gstin,
    facilitatorPAN: seller.gstin && seller.gstin.length === 15 ? seller.gstin.substring(2, 12) : corpDetails.pan,
    facilitatorCIN: corpDetails.cin,
    facilitatorEmail: seller.email || corpDetails.financeEmail,
    vendorLegalName: buyer.legalName || buyer.name || "Vendor Partner",
    vendorTradeName: buyer.tradeName || "",
    vendorAddress: buyer.billingAddress?.street || buyer.billingAddress?.address || "",
    vendorCityState: `${buyer.billingAddress?.city || ""}, ${buyer.billingAddress?.state || ""} ${buyer.billingAddress?.postalCode || ""}`.trim(),
    vendorGSTIN: buyer.gstin || "",
    vendorPAN: buyer.panNumber || (buyer.gstin && buyer.gstin.length === 15 ? buyer.gstin.substring(2, 12) : ""),
    vendorPhone: buyer.phone || "",
    vendorEmail: buyer.email || "",
    placeOfSupply: `${buyer.billingAddress?.state || breakdown.customerState || "Rajasthan"} (State Code: ${buyer.stateCode || "08"})`,
    supplyType: isInterState ? "Inter-State Supply (IGST)" : "Intra-State Supply (CGST + SGST)",
    commissionRate: breakdown.effectiveRate || totals.commissionRate || 10,
    rateSource: breakdown.rateSource || "admin",
    sacCode: breakdown.sacCode || DEFAULT_COMMISSION_SAC_CODE,
    eligibleCommissionBase: `₹${(breakdown.eligibleCommissionBase || 0).toFixed(2)}`,
    taxableValue: `₹${taxableValue.toFixed(2)}`,
    subtotal: `₹${taxableValue.toFixed(2)}`,
    isInterState,
    igstAmount: `₹${igstAmount.toFixed(2)}`,
    cgstAmount: `₹${cgstAmount.toFixed(2)}`,
    sgstAmount: `₹${sgstAmount.toFixed(2)}`,
    totalTax: `₹${(totals.taxPrice || 0).toFixed(2)}`,
    grandTotal: `₹${grandTotal.toFixed(2)}`,
    amountInWords: numberToWordsINR(grandTotal),

    // Reconciliation Summary Data
    commissionPrincipalAmount: `₹${(invoiceDoc.commissionPrincipalAmount || taxableValue).toFixed(2)}`,
    commissionPrincipalAdjusted: `₹${(invoiceDoc.commissionPrincipalAdjusted || 0).toFixed(2)}`,
    commissionPrincipalOutstanding: `₹${(invoiceDoc.commissionPrincipalOutstanding || 0).toFixed(2)}`,
    commissionGSTAmount: `₹${(invoiceDoc.commissionGSTAmount || totals.taxPrice || 0).toFixed(2)}`,
    commissionGSTAdjusted: `₹${(invoiceDoc.commissionGSTAdjusted || 0).toFixed(2)}`,
    commissionGSTOutstanding: `₹${(invoiceDoc.commissionGSTOutstanding || totals.taxPrice || 0).toFixed(2)}`,
    totalAdjustedAmount: `₹${(invoiceDoc.totalAdjustedAmount || 0).toFixed(2)}`,
    totalOutstandingAmount: `₹${(invoiceDoc.totalOutstandingAmount || 0).toFixed(2)}`,
    paymentStatus: (invoiceDoc.paymentStatus || "unpaid").toUpperCase(),

    // Order Annexure
    orderAnnexure: (invoiceDoc.orderAnnexure || []).map((o, idx) => ({
      index: idx + 1,
      orderNumber: o.orderNumber,
      orderDate: new Date(o.orderDate).toLocaleDateString("en-IN"),
      deliveredDate: o.deliveredDate ? new Date(o.deliveredDate).toLocaleDateString("en-IN") : "-",
      subtotal: `₹${o.subtotal.toFixed(2)}`,
      commissionRate: o.commissionRate,
      commissionSource: o.commissionSource,
      commissionAmount: `₹${o.commissionAmount.toFixed(2)}`,
      gstAmount: `₹${o.gstAmount.toFixed(2)}`,
      netAmount: `₹${o.netAmount.toFixed(2)}`,
      commissionAlreadyDeducted: o.commissionAlreadyDeducted ? "Yes (Settled)" : "No",
    })),
  };

  const template = handlebars.compile(templateContent);
  return template(templateData);
}

/**
 * Generate PDF buffer for a commission invoice document.
 *
 * @param {Invoice} invoiceDoc
 * @returns {Promise<Buffer>}
 */
async function generateCommissionInvoicePdf(invoiceDoc) {
  const html = await renderCommissionInvoiceHtml(invoiceDoc);
  try {
    return await renderHtmlToPdf(html);
  } catch (err) {
    console.warn(`[vendorCommissionBillingService] Puppeteer render failed (${err.message}). Generating pure-JS fallback PDF...`);
    const textBlocks = htmlToTextBlocks(
      html,
      `COMMISSION TAX INVOICE #${invoiceDoc.invoiceNumber}`
    );
    return buildPureJsPdf(
      `COMMISSION TAX INVOICE #${invoiceDoc.invoiceNumber}`,
      textBlocks
    );
  }
}

/**
 * Generate CSV representation of monthly order annexure.
 *
 * @param {Invoice} invoiceDoc
 * @returns {string} CSV text
 */
function generateMonthlyOrderAnnexureCsv(invoiceDoc) {
  const headers = [
    "S.No",
    "Order Number",
    "Order Date",
    "Delivered Date",
    "Attributable Subtotal (INR)",
    "Applied Commission %",
    "Commission Source",
    "Platform Commission (INR)",
    "Service GST Rate %",
    "Service GST (INR)",
    "CGST (INR)",
    "SGST (INR)",
    "IGST (INR)",
    "Net Payout (INR)",
    "Principal Commission Deducted",
  ];

  const rows = (invoiceDoc.orderAnnexure || []).map((o, idx) => [
    idx + 1,
    `"${o.orderNumber || ''}"`,
    o.orderDate ? new Date(o.orderDate).toISOString().slice(0, 10) : "",
    o.deliveredDate ? new Date(o.deliveredDate).toISOString().slice(0, 10) : "",
    o.subtotal.toFixed(2),
    o.commissionRate,
    o.commissionSource,
    o.commissionAmount.toFixed(2),
    o.gstRate,
    o.gstAmount.toFixed(2),
    (o.cgstAmount || 0).toFixed(2),
    (o.sgstAmount || 0).toFixed(2),
    (o.igstAmount || 0).toFixed(2),
    o.netAmount.toFixed(2),
    o.commissionAlreadyDeducted ? "YES" : "NO",
  ]);

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
}

module.exports = {
  getKolkataMonthBoundaries,
  generateMonthlyVendorCommissionInvoice,
  runMonthlyBillingForAllVendors,
  adjustInvoicePayment,
  processCommissionRefundAndCreditNote,
  renderCommissionInvoiceHtml,
  generateCommissionInvoicePdf,
  generateMonthlyOrderAnnexureCsv,
};
